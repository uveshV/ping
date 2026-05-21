import dotenv from 'dotenv';
dotenv.config(); // Load environment variables from .env file
import express from 'express'
import { WebSocket, WebSocketServer } from 'ws'
const DB_TYPE = process.env.DB_TYPE || 'sqlite'
const dbModule = DB_TYPE === 'mongodb' ? './db/mongodb.js' : './db/sqlite.js'
const { default: db } = await import(dbModule)
import crypto from 'crypto'
import passport from 'passport'
import { Strategy as GoogleStrategy } from 'passport-google-oauth20'
import countries from 'i18n-iso-countries'
import { createRequire } from 'module'
import fetch from 'node-fetch'
import adminRouter, { setWss } from './admin-panel/admin-routes.js'
import blogRouter from './blog-routes.js'
import { Profile } from './db/schemas.js'

const require = createRequire(import.meta.url)
const enLocale = require('i18n-iso-countries/langs/en.json')

const SERVER_PORT = process.env.SERVER_PORT

if (!SERVER_PORT) {
  throw new Error('Forgot to initialze some variables')
}

Array.prototype.random = function () {
  return this[Math.floor(Math.random() * this.length)]
}

Array.prototype.shuffle = function () {
  for (let i = this.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
      ;[this[i], this[j]] = [this[j], this[i]]
  }
  return this
}

WebSocket.prototype.init = function () {
  this.channels = new Map()
  this.on('message', (message) => {
    try {
      const { channel, data } = JSON.parse(message.toString())
      this.propagate(channel, data)
    } catch (e) {
      console.error(e)
    }
  })
}

WebSocket.prototype.register = function (channel, callback) {
  this.channels.set(channel, callback)
}

WebSocket.prototype.propagate = function (channel, data) {
  const callback = this.channels.get(channel)
  if (callback) {
    callback(data)
  } else if (this.peer) {
    // redirect message to peer
    return this.peer.send(JSON.stringify({ channel, data }))
  }
}

const app = express()
const port = SERVER_PORT

// Serve new premium pages as the primary routes
import path from 'path'
import { fileURLToPath } from 'url'
const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

app.get('/', (_, res) => res.sendFile(path.join(__dirname, 'public', 'home-new.html')))
app.get('/login', (_, res) => res.redirect('/'))
app.get('/signup', (_, res) => res.redirect('/'))
app.get('/chat', (_, res) => res.sendFile(path.join(__dirname, 'public', 'chat-new.html')))
app.get('/dashboard', (_, res) => res.redirect('/video'))
app.get('/friends', (_, res) => res.sendFile(path.join(__dirname, 'public', 'friends.html')))

app.use(express.static('./public', { extensions: ['html'] }))
app.use('/models', express.static('./models'))
app.use(express.json())

// Mount admin panel API routes
app.use('/api/admin', adminRouter)
app.use('/', blogRouter)

// Initialize Passport
app.use(passport.initialize())

// Configure Google OAuth Strategy
passport.use(new GoogleStrategy({
  clientID: process.env.GOOGLE_CLIENT_ID,
  clientSecret: process.env.GOOGLE_CLIENT_SECRET,
  callbackURL: process.env.GOOGLE_CALLBACK_URL
},
  async (accessToken, refreshToken, profile, done) => {
    try {
      // Check if user already exists with this Google ID
      let user = await db.getUserByGoogleId(profile.id)

      if (!user) {
        // If not found by Google ID, check by email
        const email = profile.emails?.[0]?.value;
        if (email) {
          user = await db.getUserByEmail(email);
        }

        if (user) {
          // Link the googleId to the existing user account
          await db.linkGoogleId(user.id, profile.id);
          user = await db.getUserById(user.id);
        } else {
          // Create new user
          const userId = await db.createUser({
            email,
            username: profile.displayName || `user_${profile.id.slice(0, 8)}`,
            password: null,
            googleId: profile.id,
            isGuest: false
          })
          if (profile.photos?.[0]?.value) {
            await db.updateProfile(userId, { avatarUrl: profile.photos[0].value })
          }
          user = await db.getUserById(userId)
        }
      }
      if (user?.id && profile.photos?.[0]?.value) {
        await db.updateProfile(user.id, { avatarUrl: profile.photos[0].value })
      }

      return done(null, user)
    } catch (error) {
      console.error('Google OAuth error:', error)
      return done(error, null)
    }
  }
))

passport.serializeUser((user, done) => {
  done(null, user.id)
})

passport.deserializeUser(async (id, done) => {
  try {
    const user = await db.getUserById(id)
    done(null, user)
  } catch (error) {
    done(error, null)
  }
})

// Helper middleware to check authentication
// Helper middleware to check authentication (Session check only, no ban block)
async function requireAuth(req, res, next) {
  const sessionId = req.headers.authorization?.split(' ')[1] || req.cookies?.sessionId
  if (!sessionId) {
    return res.status(401).json({ error: 'Authentication required' })
  }

  const session = await db.getSession(sessionId)
  if (!session) {
    return res.status(401).json({ error: 'Invalid or expired session' })
  }

  req.userId = session.user_id
  req.sessionId = sessionId
  next()
}

// Authentication + ban enforcement — for matching and interactive features
async function requireAuthUnbanned(req, res, next) {
  await requireAuth(req, res, async () => {
    const banStatus = await checkBanStatus(req.userId)
    if (banStatus.banned) {
      return res.status(403).json({
        error: 'Account suspended',
        banned: true,
        banType: banStatus.banType,
        expires: banStatus.expires,
        message: banStatus.message,
        reason: banStatus.reason
      })
    }
    next()
  })
}

/**
 * Reusable ban status checker. Auto-clears expired temp bans.
 * @param {number} userId
 * @returns {Promise<{banned: boolean, banType: string|null, expires: Date|null, message: string, reason: string}>}
 */
async function checkBanStatus(userId) {
  const profile = await Profile.findOne({ user_id: userId }).lean()
  if (!profile?.banned) {
    return { banned: false, banType: null, expires: null, message: '', reason: '' }
  }

  // Temp ban with expiry
  if (profile.ban_expires) {
    const expiresAt = new Date(profile.ban_expires)
    if (expiresAt <= new Date()) {
      // Ban expired — auto-unban
      await Profile.updateOne({ user_id: userId }, { $set: { banned: false, ban_expires: null, ban_type: null, ban_reason: '' } })
      return { banned: false, banType: null, expires: null, message: '', reason: '' }
    }
    const remaining = Math.ceil((expiresAt - Date.now()) / 60000)
    const hours = Math.floor(remaining / 60)
    const mins = remaining % 60
    const timeStr = hours > 0 ? `${hours}h ${mins}m` : `${mins}m`
    return {
      banned: true,
      banType: 'temp_ban',
      expires: expiresAt,
      message: `Your account is temporarily suspended. Time remaining: ${timeStr}`,
      reason: profile.ban_reason || ''
    }
  }

  // Permanent ban (no expiry)
  return {
    banned: true,
    banType: 'perma_ban',
    expires: null,
    message: 'Your account has been permanently suspended.',
    reason: profile.ban_reason || ''
  }
}

function getSessionIdFromWsRequest(req) {
  try {
    const rawUrl = req.url || '/'
    const parsed = new URL(rawUrl, 'ws://localhost')
    return parsed.searchParams.get('sessionId')
  } catch {
    return null
  }
}

countries.registerLocale(enLocale)

const COUNTRY_NAME_BY_CODE = countries.getNames('en', { select: 'official' })
const SORTED_COUNTRIES = Object.entries(COUNTRY_NAME_BY_CODE)
  .map(([code, name]) => ({ code: code.toLowerCase(), name }))
  .sort((a, b) => a.name.localeCompare(b.name))

function normalizeInterests(rawInterests) {
  const source = Array.isArray(rawInterests)
    ? rawInterests
    : String(rawInterests || '').split(',')
  return [...new Set(
    source
      .map((x) => String(x || '').trim().toLowerCase())
      .filter(Boolean)
  )]
}

function normalizeGender(rawGender) {
  const value = String(rawGender || 'everyone').toLowerCase()
  return ['male', 'female', 'everyone'].includes(value) ? value : 'everyone'
}

function normalizeProfileGender(rawGender) {
  const value = String(rawGender || '').toLowerCase()
  return ['male', 'female', 'other'].includes(value) ? value : ''
}

function normalizeCountry(rawCountry) {
  const value = String(rawCountry || 'any').toLowerCase()
  if (value === 'any') return 'any'
  return COUNTRY_NAME_BY_CODE[value.toUpperCase()] ? value : 'any'
}

function calculateAge(birthDate) {
  const dob = new Date(`${birthDate}T00:00:00Z`)
  if (Number.isNaN(dob.getTime())) return null
  const now = new Date()
  let age = now.getUTCFullYear() - dob.getUTCFullYear()
  const monthDiff = now.getUTCMonth() - dob.getUTCMonth()
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < dob.getUTCDate())) {
    age -= 1
  }
  return age
}

function getClientIp(req) {
  const forwarded = req.headers['x-forwarded-for']
  const raw = Array.isArray(forwarded) ? forwarded[0] : String(forwarded || '')
  return raw.split(',')[0].trim() || req.socket.remoteAddress || ''
}

function normalizeGeoCountry(country = '') {
  const value = String(country || '').trim()
  if (/^[a-z]{2}$/i.test(value)) {
    return COUNTRY_NAME_BY_CODE[value.toUpperCase()] || value.toUpperCase()
  }
  return value
}

async function fetchGeoJson(url) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 3500)
  try {
    const geoRes = await fetch(url, { signal: controller.signal })
    if (!geoRes.ok) return null
    return await geoRes.json()
  } catch {
    return null
  } finally {
    clearTimeout(timeout)
  }
}

function serializeGeoLocation(country, city) {
  return {
    success: true,
    country: normalizeGeoCountry(country),
    city: String(city || '').trim()
  }
}

function serializeProfile(profile) {
  return {
    id: profile.id,
    email: profile.email,
    username: profile.username,
    name: profile.username,
    isGuest: !!profile.is_guest,
    guestId: profile.guest_id,
    bio: profile.bio,
    interests: profile.interests ? profile.interests.split(',') : [],
    avatarUrl: profile.avatar_url,
    gender: profile.gender || '',
    country: profile.country || '',
    city: profile.city || '',
    birthDate: profile.birth_date || '',
    age: profile.age || null,
    loveCount: profile.love_count || 0,
    onboardingCompleted: !!profile.onboarding_completed,
    onlineStatus: profile.online_status,
    lastSeen: profile.last_seen,
    createdAt: profile.created_at
  }
}

function normalizeMatchingPreferences(input = {}) {
  const interests = normalizeInterests(input.interests)
  return {
    gender: normalizeGender(input.gender),
    country: normalizeCountry(input.country),
    interests,
    interestsCsv: interests.join(',')
  }
}

async function ensureWsIdentity(ws) {
  // If the socket has a sessionId but userId is not loaded yet,
  // load it synchronously to avoid anonymous/incorrect matching.
  if (ws.userId || !ws.sessionId) return
  try {
    const session = await db.getSession(ws.sessionId)
    if (!session) return
    ws.userId = session.user_id
    ws.profile = await db.getProfile(ws.userId)
    const savedPrefs = await db.getMatchingPreferences(ws.sessionId)
    ws.matchPreferences = normalizeMatchingPreferences(savedPrefs || ws.matchPreferences || {})
  } catch (e) {
    console.error('ensureWsIdentity error', e)
  }
}

// Auth endpoints
app.post('/api/signup', async (req, res) => {
  try {
    const { email, username, password } = req.body

    if (!email || !username || !password) {
      return res.status(400).json({ error: 'Email, username, and password are required' })
    }

    // Check if user already exists
    const existingUser = await db.getUserByEmail(email)
    if (existingUser) {
      return res.status(409).json({ error: 'User with this email already exists' })
    }

    const userId = await db.createUser({
      email,
      username,
      password,
      isGuest: false
    })

    // Create session
    const sessionId = crypto.randomBytes(32).toString('hex')
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) // 30 days
    await db.createSession(sessionId, userId, expiresAt)

    res.json({
      success: true,
      sessionId,
      userId,
      username,
      isGuest: false
    })
  } catch (error) {
    console.error('Signup error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.post('/api/login', async (req, res) => {
  try {
    const { email, password } = req.body

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' })
    }

    const isValid = await db.verifyPassword(email, password)
    if (!isValid) {
      return res.status(401).json({ error: 'Invalid email or password' })
    }

    const user = await db.getUserByEmail(email)

    // Create session
    const sessionId = crypto.randomBytes(32).toString('hex')
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) // 30 days
    await db.createSession(sessionId, user.id, expiresAt)

    // Update online status
    await db.setOnlineStatus(user.id, true)

    res.json({
      success: true,
      sessionId,
      userId: user.id,
      username: user.username,
      isGuest: user.is_guest
    })
  } catch (error) {
    console.error('Login error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.post('/api/guest-login', async (req, res) => {
  try {
    const guestId = await db.generateGuestId()
    const username = `Guest_${guestId.slice(0, 8)}`

    const userId = await db.createUser({
      email: null,
      username,
      password: null,
      isGuest: true,
      guestId
    })

    // Create session
    const sessionId = crypto.randomBytes(32).toString('hex')
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) // 30 days
    await db.createSession(sessionId, userId, expiresAt)

    // Update online status
    await db.setOnlineStatus(userId, true)

    res.json({
      success: true,
      sessionId,
      userId,
      username,
      isGuest: true,
      guestId
    })
  } catch (error) {
    console.error('Guest login error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

// Google OAuth routes
app.get('/api/auth/google', passport.authenticate('google', {
  scope: ['profile', 'email'],
  session: false
}))

app.get('/api/auth/google/callback',
  passport.authenticate('google', { failureRedirect: '/', session: false }),
  async (req, res) => {
    try {
      // Create session for the authenticated user
      const sessionId = crypto.randomBytes(32).toString('hex')
      const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) // 30 days
      await db.createSession(sessionId, req.user.id, expiresAt)

      // Update online status
      await db.setOnlineStatus(req.user.id, true)

      // Redirect to video onboarding with session token
      res.redirect(`/video?session=${sessionId}`)
    } catch (error) {
      console.error('Google OAuth callback error:', error)
      res.redirect('/?error=auth_failed')
    }
  }
)

app.post('/api/logout', requireAuth, async (req, res) => {
  try {
    const sessionId = req.headers.authorization?.split(' ')[1] || req.cookies?.sessionId
    if (sessionId) {
      await db.deleteSession(sessionId)
    }

    // Update online status
    await db.setOnlineStatus(req.userId, false)

    res.json({ success: true })
  } catch (error) {
    console.error('Logout error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

// User profile endpoints
app.get('/api/profile', requireAuth, async (req, res) => {
  try {
    const profile = await db.getProfile(req.userId)
    if (!profile) {
      return res.status(404).json({ error: 'Profile not found' })
    }

    res.json({ success: true, profile: serializeProfile(profile) })
  } catch (error) {
    console.error('Profile error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.put('/api/profile', requireAuth, async (req, res) => {
  try {
    const { bio, interests, avatarUrl, username, gender, country, city, birthDate, age } = req.body

    await db.updateProfile(req.userId, {
      bio,
      interests: Array.isArray(interests) ? interests.join(',') : interests,
      avatarUrl,
      username,
      gender,
      country,
      city,
      birthDate,
      age
    })

    res.json({ success: true })
  } catch (error) {
    console.error('Update profile error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.get('/api/onboarding', requireAuth, async (req, res) => {
  try {
    const profile = await db.getProfile(req.userId)
    if (!profile) return res.status(404).json({ error: 'Profile not found' })
    res.json({ success: true, profile: serializeProfile(profile) })
  } catch (error) {
    console.error('Onboarding fetch error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.put('/api/onboarding', requireAuth, async (req, res) => {
  try {
    const gender = normalizeProfileGender(req.body?.gender)
    if (!gender) {
      return res.status(400).json({ error: 'Gender is required' })
    }

    // Accept age directly or compute from birthDate
    let age = parseInt(req.body?.age) || null
    const birthDate = String(req.body?.birthDate || '').trim()
    if (!age && birthDate) {
      age = calculateAge(birthDate)
    }
    if (!age || age < 18) {
      return res.status(403).json({ error: 'You must be 18 or older to use video chat' })
    }

    // Auto-use existing username or generate one
    const existingProfile = await db.getProfile(req.userId)
    const name = String(req.body?.name || req.body?.username || existingProfile?.username || '').trim()
      || `User_${String(req.userId).slice(0, 6)}`

    // Country/city are optional (auto-detected on client)
    const country = String(req.body?.country || existingProfile?.country || '').trim()
    const city = String(req.body?.city || existingProfile?.city || '').trim()

    await db.saveOnboarding(req.userId, {
      username: name.slice(0, 40),
      gender,
      country: country.slice(0, 80),
      city: city.slice(0, 80),
      birthDate: birthDate || `${new Date().getFullYear() - age}-01-01`,
      age
    })
    const profile = await db.getProfile(req.userId)
    res.json({ success: true, profile: serializeProfile(profile) })
  } catch (error) {
    console.error('Onboarding save error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.get('/api/geoip', async (req, res) => {
  try {
    const cfCountry = req.headers['cf-ipcountry']
    const cfCity = req.headers['cf-ipcity']
    if (cfCountry && cfCity) {
      return res.json(serializeGeoLocation(cfCountry, decodeURIComponent(String(cfCity || ''))))
    }

    const vercelCountry = req.headers['x-vercel-ip-country']
    const vercelCity = req.headers['x-vercel-ip-city']
    if (vercelCountry && vercelCity) {
      return res.json(serializeGeoLocation(vercelCountry, decodeURIComponent(String(vercelCity || ''))))
    }

    const ip = getClientIp(req).replace('::ffff:', '')
    const isLocalIp = !ip || ip === '::1' || ip === '127.0.0.1' || ip === 'localhost'
    const ipApiUrl = isLocalIp
      ? 'http://ip-api.com/json/?fields=status,country,city,countryCode'
      : `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,country,city,countryCode`
    const geo = await fetchGeoJson(ipApiUrl)
    if (geo?.status === 'success' && (geo.country || geo.countryCode || geo.city)) {
      return res.json(serializeGeoLocation(geo.country || geo.countryCode, geo.city))
    }

    const ipwho = await fetchGeoJson('https://ipwho.is/')
    if (ipwho?.success && (ipwho.country || ipwho.country_code || ipwho.city)) {
      return res.json(serializeGeoLocation(ipwho.country || ipwho.country_code, ipwho.city))
    }

    res.json({ success: true, country: '', city: '' })
  } catch (error) {
    res.json({ success: true, country: '', city: '' })
  }
})

app.post('/api/users/:userId/love', requireAuth, async (req, res) => {
  try {
    const userId = Number(req.params.userId)
    if (!userId) return res.status(400).json({ error: 'Valid userId required' })
    if (userId === req.userId) return res.status(400).json({ error: 'You cannot love yourself' })
    const result = await db.toggleLove(req.userId, userId)
    res.json({ success: true, userId, count: result.count, loved: result.loved })
  } catch (error) {
    console.error('Love score error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.get('/api/countries', (_, res) => {
  res.json({
    success: true,
    countries: SORTED_COUNTRIES
  })
})

function pickKlipyGifUrlFromItem(item) {
  const file = item?.file
  if (!file || typeof file !== 'object') return ''
  const order = ['sd', 'md', 'hd', 'uhd', 'source']
  for (const q of order) {
    const u = file[q]?.gif?.url
    if (u) return u
  }
  for (const k of Object.keys(file)) {
    const u = file[k]?.gif?.url
    if (u) return u
  }
  return ''
}

function pickKlipyPreviewFromItem(item) {
  const file = item?.file
  if (!file || typeof file !== 'object') return ''
  for (const q of ['preview', 'sd', 'md', 'hd']) {
    const u = file[q]?.jpg?.url || file[q]?.webp?.url
    if (u) return u
  }
  return ''
}

function normalizeKlipySearchItems(json) {
  const raw = Array.isArray(json?.data?.data)
    ? json.data.data
    : Array.isArray(json?.data)
      ? json.data
      : Array.isArray(json?.results)
        ? json.results
        : []
  return raw
    .map((item) => {
      const url = pickKlipyGifUrlFromItem(item)
      const preview = pickKlipyPreviewFromItem(item) || url
      return {
        url,
        preview,
        title: item?.title || item?.slug || ''
      }
    })
    .filter((x) => x.url)
}

app.get('/api/gifs/search', requireAuth, async (req, res) => {
  const key = process.env.KLIPY_API_KEY
  if (!key) {
    return res.json({ success: false, items: [], error: 'not_configured' })
  }
  const q = String(req.query.q || '').trim().slice(0, 120)
  const perPage = Math.min(50, Math.max(8, parseInt(req.query.per_page, 10) || 24))
  const page = Math.max(1, parseInt(req.query.page, 10) || 1)
  const usp = new URLSearchParams({
    per_page: String(perPage),
    page: String(page),
    content_filter: 'medium',
    format_filter: 'gif'
  })
  if (q) usp.set('q', q)
  const url = `https://api.klipy.com/api/v1/${encodeURIComponent(key)}/gifs/search?${usp}`
  try {
    const r = await fetch(url, { headers: { Accept: 'application/json' } })
    if (!r.ok) {
      console.error('Klipy HTTP', r.status)
      return res.status(502).json({ success: false, items: [] })
    }
    const json = await r.json()
    const items = normalizeKlipySearchItems(json)
    res.json({ success: true, items })
  } catch (e) {
    console.error('Klipy fetch', e)
    res.status(502).json({ success: false, items: [] })
  }
})

app.get('/api/matching-preferences', requireAuth, async (req, res) => {
  try {
    const saved = await db.getMatchingPreferences(req.sessionId)
    const normalized = normalizeMatchingPreferences(saved || {})
    res.json({
      success: true,
      preferences: {
        gender: normalized.gender,
        country: normalized.country,
        interests: normalized.interests
      }
    })
  } catch (error) {
    console.error('Matching preferences fetch error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.put('/api/matching-preferences', requireAuthUnbanned, async (req, res) => {
  try {
    const normalized = normalizeMatchingPreferences(req.body || {})
    await db.saveMatchingPreferences(req.sessionId, req.userId, {
      gender: normalized.gender,
      country: normalized.country,
      interests: normalized.interestsCsv
    })
    res.json({
      success: true,
      preferences: {
        gender: normalized.gender,
        country: normalized.country,
        interests: normalized.interests
      }
    })
  } catch (error) {
    console.error('Matching preferences update error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.get('/api/users/status', requireAuth, async (req, res) => {
  try {
    const users = await db.getUsersWithStatus()
    res.json({
      success: true,
      users: users.map((u) => ({
        id: u.id,
        username: u.username,
        isGuest: !!u.is_guest,
        online: !!u.online_status,
        country: u.country || 'any',
        gender: u.gender || 'everyone',
        lastSeen: u.last_seen
      }))
    })
  } catch (error) {
    console.error('User status error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.get('/api/blocklist', requireAuth, async (req, res) => {
  try {
    const blocked = await db.getBlockedUsers(req.userId)
    res.json({ success: true, blocked })
  } catch (error) {
    console.error('Blocklist error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.post('/api/block-user', requireAuth, async (req, res) => {
  try {
    const { userId } = req.body
    if (!userId) return res.status(400).json({ error: 'userId required' })
    await db.blockUser(req.userId, userId)
    res.json({ success: true })
  } catch (error) {
    console.error('Block user error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.post('/api/unblock-user', requireAuth, async (req, res) => {
  try {
    const { userId } = req.body
    if (!userId) return res.status(400).json({ error: 'userId required' })
    await db.unblockUser(req.userId, Number(userId))
    // Notify both users so UI updates dynamically
    broadcastToUser(req.userId, 'userUnblocked', { userId: Number(userId) })
    broadcastToUser(Number(userId), 'unblockedBy', { userId: req.userId })
    res.json({ success: true })
  } catch (error) {
    console.error('Unblock user error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

// ═══ Production Report & Moderation System ═══
const REPORT_CATEGORIES = ['nudity','fake_camera','spam','harassment','abuse','underage','violence','bot_fake','other']
const REPORT_COOLDOWN_MS = 30 * 1000 // 30 second cooldown between reports
const reportCooldowns = new Map() // reporter_id -> last report timestamp

// Auto-assign priority based on category
function getReportPriority(category) {
  const critical = ['nudity', 'underage', 'violence']
  const high = ['abuse', 'harassment']
  if (critical.includes(category)) return 'critical'
  if (high.includes(category)) return 'high'
  return 'medium'
}

app.post('/api/report-user', requireAuth, async (req, res) => {
  try {
    const { userId, category, description, chatType, sessionId: chatSessionId } = req.body
    if (!userId) return res.status(400).json({ error: 'userId required' })
    if (!category || !REPORT_CATEGORIES.includes(category)) return res.status(400).json({ error: 'Valid category required', categories: REPORT_CATEGORIES })
    if (userId === req.userId) return res.status(400).json({ error: 'Cannot report yourself' })

    // Cooldown check
    const lastReport = reportCooldowns.get(req.userId)
    if (lastReport && Date.now() - lastReport < REPORT_COOLDOWN_MS) {
      const remaining = Math.ceil((REPORT_COOLDOWN_MS - (Date.now() - lastReport)) / 1000)
      return res.status(429).json({ error: `Please wait ${remaining}s before reporting again`, cooldown: remaining })
    }

    // Duplicate check - same reporter+reported+category in last 24h
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000)
    const { UserReport } = await import('./db/schemas.js')
    const duplicate = await UserReport.findOne({ reporter_id: req.userId, reported_id: userId, category, created_at: { $gte: oneDayAgo } })
    if (duplicate) return res.status(409).json({ error: 'You already reported this user for this reason recently' })

    // Check if reported user is already banned
    const { Profile } = await import('./db/schemas.js')
    const reportedProfile = await Profile.findOne({ user_id: userId })
    if (reportedProfile?.banned) return res.status(400).json({ error: 'This user is already banned' })

    // Create report
    const report = await UserReport.create({
      reporter_id: req.userId,
      reported_id: userId,
      category,
      description: (description || '').slice(0, 500),
      reason: category.replace(/_/g, ' '),
      chat_type: chatType || 'text',
      session_id: chatSessionId || null,
      reporter_ip: req.ip || req.connection?.remoteAddress,
      priority: getReportPriority(category),
      status: 'pending'
    })

    // Update cooldown
    reportCooldowns.set(req.userId, Date.now())

    // Check if reported user has accumulated too many reports -> auto-flag
    const recentReports = await UserReport.countDocuments({ reported_id: userId, created_at: { $gte: oneDayAgo } })
    let autoAction = null
    if (recentReports >= 5) {
      // Auto-escalate priority on all pending reports for this user
      await UserReport.updateMany({ reported_id: userId, status: 'pending' }, { $set: { priority: 'critical' } })
      autoAction = 'escalated'
    }

    res.json({ success: true, reportId: report._id, autoAction })
  } catch (error) {
    console.error('Report user error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

// Get user's moderation history (public - own history)
app.get('/api/moderation/my-status', requireAuth, async (req, res) => {
  try {
    const { UserReport } = await import('./db/schemas.js')
    const { ModerationAction } = await import('./db/admin-schemas.js')
    const profile = await Profile.findOne({ user_id: req.userId })
    const warnings = await ModerationAction.countDocuments({ user_id: req.userId, action: 'warn' })
    const tempBans = await ModerationAction.countDocuments({ user_id: req.userId, action: 'temp_ban' })
    const reports = await UserReport.countDocuments({ reported_id: req.userId })
    res.json({ success: true, warnings, tempBans, totalReports: reports, banned: !!profile?.banned, banExpires: profile?.ban_expires || null })
  } catch (error) { res.status(500).json({ error: 'Server error' }) }
})

// Pre-flight moderation check — frontend calls this before joining chat/video
app.get('/api/moderation/check', async (req, res) => {
  try {
    const sessionId = req.headers.authorization?.split(' ')[1] || req.cookies?.sessionId
    if (!sessionId) return res.json({ success: true, banned: false })
    const session = await db.getSession(sessionId)
    if (!session) return res.json({ success: true, banned: false })
    const banStatus = await checkBanStatus(session.user_id)
    res.json({ success: true, ...banStatus })
  } catch (error) {
    console.error('Moderation check error:', error)
    res.json({ success: true, banned: false })
  }
})

app.get('/api/ban-status', requireAuth, async (req, res) => {
  try {
    const banStatus = await checkBanStatus(req.userId)
    res.json({ success: true, ...banStatus })
  } catch (error) {
    console.error('Ban status API error:', error)
    res.status(500).json({ error: 'Server error' })
  }
})

// Get report categories (public)
app.get('/api/report-categories', (_, res) => {
  res.json({
    success: true,
    categories: [
      { key: 'nudity', label: 'Nudity / NSFW', icon: '🔞', description: 'Explicit or sexual content' },
      { key: 'fake_camera', label: 'Fake Camera', icon: '📹', description: 'Using pre-recorded video or virtual camera' },
      { key: 'spam', label: 'Spam', icon: '📧', description: 'Promoting links, products, or services' },
      { key: 'harassment', label: 'Harassment', icon: '😤', description: 'Bullying, threats, or targeted harassment' },
      { key: 'abuse', label: 'Abuse', icon: '⚠️', description: 'Verbal or emotional abuse' },
      { key: 'underage', label: 'Underage User', icon: '🔒', description: 'User appears to be under 18' },
      { key: 'violence', label: 'Violence', icon: '🚨', description: 'Graphic violence or harmful behavior' },
      { key: 'bot_fake', label: 'Bot / Fake Account', icon: '🤖', description: 'Automated bot or fake profile' },
      { key: 'other', label: 'Other', icon: '📋', description: 'Something else not listed above' }
    ]
  })
})

// WebSocket user registry for realtime social events
const wsUserSockets = new Map() // userId -> Set<ws>

function broadcastToUser(userId, channel, data) {
  const sockets = wsUserSockets.get(userId)
  if (!sockets) return
  const payload = JSON.stringify({ channel, data })
  for (const ws of sockets) {
    if (ws.readyState === 1) ws.send(payload) // WebSocket.OPEN === 1
  }
}

// ═══ Friend Request APIs ═══

app.post('/api/friend-request', requireAuth, async (req, res) => {
  try {
    const { userId } = req.body
    if (!userId) return res.status(400).json({ error: 'userId required' })
    if (Number(userId) === req.userId) return res.status(400).json({ error: 'Cannot add yourself' })

    const result = await db.sendFriendRequest(req.userId, Number(userId))
    if (!result.success) return res.status(400).json({ error: result.error })

    // Create notification for receiver
    const senderProfile = await db.getProfile(req.userId)
    await db.createNotification(
      Number(userId), 'friend_request', req.userId, result.requestId,
      `${senderProfile?.username || 'Someone'} sent you a friend request`
    )

    // Realtime: push to receiver
    broadcastToUser(Number(userId), 'friendRequestReceived', {
      requestId: result.requestId,
      senderId: req.userId,
      username: senderProfile?.username,
      avatarUrl: senderProfile?.avatar_url,
      gender: senderProfile?.gender,
      country: senderProfile?.country
    })

    res.json({ success: true, requestId: result.requestId })
  } catch (error) {
    console.error('Friend request error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.get('/api/friend-requests', requireAuth, async (req, res) => {
  try {
    const requests = await db.getFriendRequests(req.userId)
    res.json({ success: true, requests })
  } catch (error) {
    console.error('Get friend requests error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.get('/api/friend-requests/sent', requireAuth, async (req, res) => {
  try {
    const requests = await db.getSentFriendRequests(req.userId)
    res.json({ success: true, requests })
  } catch (error) {
    console.error('Get sent requests error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.post('/api/friend-request/:id/accept', requireAuth, async (req, res) => {
  try {
    const result = await db.acceptFriendRequest(Number(req.params.id), req.userId)
    if (!result.success) return res.status(400).json({ error: result.error })

    // Notify sender that request was accepted
    const accepterProfile = await db.getProfile(req.userId)
    await db.createNotification(
      result.senderId, 'friend_accepted', req.userId, null,
      `${accepterProfile?.username || 'Someone'} accepted your friend request`
    )

    broadcastToUser(result.senderId, 'friendRequestAccepted', {
      userId: req.userId,
      username: accepterProfile?.username,
      avatarUrl: accepterProfile?.avatar_url
    })

    res.json({ success: true })
  } catch (error) {
    console.error('Accept friend request error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.post('/api/friend-request/:id/reject', requireAuth, async (req, res) => {
  try {
    const result = await db.rejectFriendRequest(Number(req.params.id), req.userId)
    if (!result.success) return res.status(400).json({ error: result.error })
    res.json({ success: true })
  } catch (error) {
    console.error('Reject friend request error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.post('/api/friend-request/:id/cancel', requireAuth, async (req, res) => {
  try {
    const result = await db.cancelFriendRequest(Number(req.params.id), req.userId)
    if (!result.success) return res.status(400).json({ error: result.error })
    res.json({ success: true })
  } catch (error) {
    console.error('Cancel friend request error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.get('/api/friend-status/:userId', requireAuth, async (req, res) => {
  try {
    const targetId = Number(req.params.userId)
    if (!targetId || targetId === req.userId) {
      return res.json({ success: true, status: 'self' })
    }
    const isFriend = await db.areFriends(req.userId, targetId)
    if (isFriend) return res.json({ success: true, status: 'friends' })
    const pending = await db.getPendingFriendRequestStatus(req.userId, targetId)
    if (pending) {
      return res.json({
        success: true,
        status: pending.sender_id === req.userId ? 'request_sent' : 'request_received',
        requestId: pending.id
      })
    }
    res.json({ success: true, status: 'none' })
  } catch (error) {
    console.error('Friend status error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

// ═══ Friends APIs ═══

app.get('/api/friends', requireAuth, async (req, res) => {
  try {
    const friends = await db.getFriends(req.userId)
    res.json({ success: true, friends })
  } catch (error) {
    console.error('Get friends error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.delete('/api/friends/:userId', requireAuth, async (req, res) => {
  try {
    await db.removeFriend(req.userId, Number(req.params.userId))
    res.json({ success: true })
  } catch (error) {
    console.error('Remove friend error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.get('/api/friends/count', requireAuth, async (req, res) => {
  try {
    const count = await db.getFriendCount(req.userId)
    res.json({ success: true, count })
  } catch (error) {
    console.error('Friend count error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

// ═══ Private Message APIs ═══

app.get('/api/friends/:userId/messages', requireAuth, async (req, res) => {
  try {
    const friendId = Number(req.params.userId)
    const isFriend = await db.areFriends(req.userId, friendId)
    if (!isFriend) return res.status(403).json({ error: 'Not friends' })

    const offset = Number(req.query.offset) || 0
    const limit = Math.min(Number(req.query.limit) || 50, 100)
    const messages = await db.getPrivateMessages(req.userId, friendId, limit, offset)
    await db.markMessagesRead(req.userId, friendId)
    res.json({ success: true, messages })
  } catch (error) {
    console.error('Get private messages error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.post('/api/friends/:userId/messages', requireAuth, async (req, res) => {
  try {
    const friendId = Number(req.params.userId)
    const isFriend = await db.areFriends(req.userId, friendId)
    if (!isFriend) return res.status(403).json({ error: 'Not friends' })

    const { content, messageType } = req.body
    if (!content) return res.status(400).json({ error: 'Content required' })

    const msgId = await db.sendPrivateMessage(req.userId, friendId, content, messageType || 'text')

    // Create notification
    const senderProfile = await db.getProfile(req.userId)
    await db.createNotification(
      friendId, 'new_message', req.userId, msgId,
      `${senderProfile?.username || 'Someone'}: ${String(content).slice(0, 60)}`
    )

    // Realtime push
    broadcastToUser(friendId, 'friendMessage', {
      id: msgId,
      senderId: req.userId,
      senderUsername: senderProfile?.username,
      senderAvatar: senderProfile?.avatar_url,
      content,
      messageType: messageType || 'text',
      createdAt: new Date().toISOString()
    })

    res.json({ success: true, messageId: msgId })
  } catch (error) {
    console.error('Send private message error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.get('/api/conversations', requireAuth, async (req, res) => {
  try {
    const conversations = await db.getRecentConversations(req.userId)
    res.json({ success: true, conversations })
  } catch (error) {
    console.error('Conversations error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.post('/api/messages/mark-read', requireAuth, async (req, res) => {
  try {
    const { senderId } = req.body
    if (!senderId) return res.status(400).json({ error: 'senderId required' })
    await db.markMessagesRead(req.userId, Number(senderId))
    res.json({ success: true })
  } catch (error) {
    console.error('Mark read error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

// ═══ Notification APIs ═══

app.get('/api/notifications', requireAuth, async (req, res) => {
  try {
    const notifications = await db.getNotifications(req.userId)
    const unreadCount = await db.getUnreadNotificationCount(req.userId)
    res.json({ success: true, notifications, unreadCount })
  } catch (error) {
    console.error('Notifications error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.post('/api/notifications/read', requireAuth, async (req, res) => {
  try {
    const { ids } = req.body
    await db.markNotificationsRead(req.userId, ids || [])
    res.json({ success: true })
  } catch (error) {
    console.error('Mark notifications read error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.get('/api/notifications/count', requireAuth, async (req, res) => {
  try {
    const count = await db.getUnreadNotificationCount(req.userId)
    const msgCount = await db.getUnreadMessageCount(req.userId)
    const frCount = (await db.getFriendRequests(req.userId)).length
    res.json({ success: true, notifications: count, messages: msgCount, friendRequests: frCount })
  } catch (error) {
    console.error('Notification count error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

// ═══ Chat History by Type ═══

app.get('/api/chat-history/text', requireAuth, async (req, res) => {
  try {
    const history = await db.getChatHistoryByType(req.userId, 'text')
    res.json({ success: true, history })
  } catch (error) {
    console.error('Text chat history error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.get('/api/chat-history/video', requireAuth, async (req, res) => {
  try {
    const history = await db.getChatHistoryByType(req.userId, 'video')
    res.json({ success: true, history })
  } catch (error) {
    console.error('Video chat history error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

// Chat history endpoints
app.get('/api/chat-history', requireAuth, async (req, res) => {
  try {
    const history = await db.getChatHistory(req.userId)

    const formattedHistory = history.map(session => ({
      sessionId: session.session_id,
      chatType: session.chat_type,
      startedAt: session.started_at,
      endedAt: session.ended_at,
      otherUser: {
        id: session.other_user_id,
        username: session.other_username,
        isGuest: session.is_guest,
        guestId: session.guest_id
      },
      lastMessage: session.last_message,
      lastMessageTime: session.last_message_time
    }))

    res.json({
      success: true,
      history: formattedHistory
    })
  } catch (error) {
    console.error('Chat history error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

app.get('/api/messages/:sessionId', requireAuth, async (req, res) => {
  try {
    const { sessionId } = req.params
    const messages = await db.getMessages(sessionId)

    const formattedMessages = messages.map(msg => ({
      id: msg.id,
      content: msg.content,
      timestamp: msg.timestamp,
      sender: {
        id: msg.sender_id,
        username: msg.username,
        isGuest: msg.is_guest,
        guestId: msg.guest_id
      }
    }))

    res.json({
      success: true,
      messages: formattedMessages
    })
  } catch (error) {
    console.error('Messages error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

// Existing endpoints
app.get('/online', (_, res) => {
  res.send({ online: wss.getActiveOnlineCount() })
})

app.post('/feedback', express.json(), async (req, res) => {
  await db.insertFeedback({ feedback: req.body.feedback })
  res.sendStatus(200)
})

function getSocketMatchingPreferences(socket) {
  const normalized = normalizeMatchingPreferences(socket.matchPreferences || {})
  return {
    gender: normalized.gender,
    country: normalized.country,
    interests: normalized.interests
  }
}

function commonInterestsBetween(socketA, socketB) {
  const a = getSocketMatchingPreferences(socketA).interests
  const b = new Set(getSocketMatchingPreferences(socketB).interests)
  return [...new Set(a)].filter((x) => b.has(x))
}

function getTierForPair(requester, candidate) {
  const requesterPrefs = getSocketMatchingPreferences(requester)
  const candidatePrefs = getSocketMatchingPreferences(candidate)
  const overlap = commonInterestsBetween(requester, candidate)
  const hasSameInterests = overlap.length > 0
  // Priority wants SAME preferences (gender/country) + interest overlap.
  // Treat "everyone"/"any" as non-specific and do not count them as "same".
  const hasSameCountry =
    requesterPrefs.country !== 'any' &&
    candidatePrefs.country !== 'any' &&
    requesterPrefs.country === candidatePrefs.country
  const hasSameGender =
    requesterPrefs.gender !== 'everyone' &&
    candidatePrefs.gender !== 'everyone' &&
    requesterPrefs.gender === candidatePrefs.gender

  if (hasSameGender && hasSameCountry && hasSameInterests) return 1
  if (hasSameCountry && hasSameInterests) return 2
  if (hasSameInterests) return 3
  return 4
}

function buildPeerCandidates(user, userInterestMap) {
  // clean stale sockets from queue maps to avoid ghost users
  for (const queuedUser of Array.from(userInterestMap.keys())) {
    if (!queuedUser || queuedUser.readyState !== WebSocket.OPEN) {
      userInterestMap.delete(queuedUser)
    }
  }

  const peers = Array.from(userInterestMap.keys()).filter(
    (candidate) =>
      candidate !== user &&
      candidate.readyState === WebSocket.OPEN &&
      (!user.userId || !candidate.userId || candidate.userId !== user.userId) &&
      !candidate.peer &&
      !candidate._isPaused
  )

  const grouped = new Map([
    [1, []],
    [2, []],
    [3, []],
    [4, []]
  ])
  for (const candidate of peers) {
    grouped.get(getTierForPair(user, candidate)).push(candidate)
  }

  const ordered = []
    ;[1, 2, 3, 4].forEach((tier) => {
      const pool = grouped.get(tier) || []
      pool.shuffle().forEach((candidate) => ordered.push({ tier, candidate }))
    })
  return ordered
}

function addUser(user, interests, interestUserMap, userInterestMap) {
  interests = Array.isArray(interests) ? interests : []
  // remove stale mapping first so old interests do not linger
  deleteUser(user, interestUserMap, userInterestMap)
  userInterestMap.set(user, interests)
  interests.forEach((i) => {
    const users = interestUserMap.get(i)
    if (!users || !users.size) {
      return interestUserMap.set(i, new Set([user]))
    }
    users.add(user)
  })
}

function deleteUser(user, interestUserMap, userInterestMap) {
  const userInterests = userInterestMap.get(user)
  if (!userInterests) return
  userInterests.forEach((interest) => {
    const users = interestUserMap.get(interest)
    if (!users || !users.size) return

    users.delete(user)
  })
  userInterestMap.delete(user)
}

// Create server and WebSocket server
const server = app.listen(port, '0.0.0.0', () => {
  console.log(`Listening on port ${port}`)
})

const wss = new WebSocketServer({ server })
setWss(wss) // Pass WSS to admin routes for live data

wss.textUserInterestMap = new Map()
wss.textInterestUserMap = new Map()
wss.videoUserInterestMap = new Map()
wss.videoInterestUserMap = new Map()
wss.lastPeerByUser = new Map()
wss.recentMatchesByUser = new Map() // userId -> Map(peerId -> expiresAtMs)
wss.recentMatchCooldownMs = 7 * 60 * 1000 // 7 minutes
wss.repeatMatchRelaxThreshold = 10
wss.getActiveOnlineCount = function () {
  const uniqueUsers = new Set()
  let anonymousSockets = 0
  for (const client of this.clients) {
    if (!client || client.readyState !== WebSocket.OPEN) continue
    if (client.userId) {
      uniqueUsers.add(client.userId)
    } else {
      anonymousSockets += 1
    }
  }
  return uniqueUsers.size + anonymousSockets
}

wss.addRecentMatch = function (user1, user2) {
  const key1 = user1.userId || user1
  const key2 = user2.userId || user2
  if (!key1 || !key2) return
  const now = Date.now()
  const expiresAt = now + (this.recentMatchCooldownMs || 0)

  const upsert = (a, b) => {
    let map = this.recentMatchesByUser.get(a)
    if (!map) {
      map = new Map()
      this.recentMatchesByUser.set(a, map)
    }
    map.set(b, expiresAt)
  }
  upsert(key1, key2)
  upsert(key2, key1)
}

wss.isRecentlyMatched = function (user1, user2) {
  // When the live user pool is small, allow faster repeats so matching
  // does not get stuck cycling through an empty candidate set.
  if (this.getActiveOnlineCount() < this.repeatMatchRelaxThreshold) {
    return false
  }

  const key1 = user1.userId || user1
  const key2 = user2.userId || user2
  if (!key1 || !key2) return false
  const now = Date.now()
  const map = this.recentMatchesByUser.get(key1)
  if (!map) return false
  const expiresAt = map.get(key2)
  if (!expiresAt) return false
  if (expiresAt <= now) {
    map.delete(key2)
    if (!map.size) this.recentMatchesByUser.delete(key1)
    return false
  }
  return true
}

wss.on('connection', (ws, req) => {
  console.log('new connection')

  ws.init()
  ws._isPaused = false
  ws._isBanned = false
  ws.userId = null
  ws.sessionId = null
  ws.profile = null
  ws.matchPreferences = normalizeMatchingPreferences({})
  ws.chatType = 'text'
  ws.chatSessionId = null

    ; (async () => {
      const wsSessionId = getSessionIdFromWsRequest(req)
      if (!wsSessionId) return
      ws.sessionId = wsSessionId
      const session = await db.getSession(wsSessionId)
      if (!session) return
      ws.userId = session.user_id

      // ── Ban enforcement on WebSocket connect ──
      const banStatus = await checkBanStatus(ws.userId)
      if (banStatus.banned) {
        ws._isBanned = true
        ws.profile = await db.getProfile(ws.userId)
        await db.setOnlineStatus(ws.userId, true)
        if (!wsUserSockets.has(ws.userId)) wsUserSockets.set(ws.userId, new Set())
        wsUserSockets.get(ws.userId).add(ws)
        ws.send(JSON.stringify({ channel: 'moderation', data: { action: 'banned', banType: banStatus.banType, message: banStatus.message, expires: banStatus.expires, reason: banStatus.reason } }))
        return
      }

      ws.profile = await db.getProfile(ws.userId)
      const savedPrefs = await db.getMatchingPreferences(wsSessionId)
      ws.matchPreferences = normalizeMatchingPreferences(savedPrefs || {})
      await db.setOnlineStatus(ws.userId, true)

      // Register in user socket map for social features
      if (!wsUserSockets.has(ws.userId)) wsUserSockets.set(ws.userId, new Set())
      wsUserSockets.get(ws.userId).add(ws)

      // Notify friends that user is online
      try {
        const friends = await db.getFriends(ws.userId)
        for (const f of friends) {
          broadcastToUser(f.friend_id, 'friendOnline', { userId: ws.userId, username: ws.profile?.username })
        }
      } catch (e) { /* non-critical */ }
    })().catch((e) => console.error('ws auth init error', e))

  ws.register('peopleOnline', () => {
    ws.send(JSON.stringify({ channel: 'peopleOnline', data: wss.getActiveOnlineCount() }))
  })

  ws.register('setMatchingPreferences', async (payload = {}) => {
    await ensureWsIdentity(ws)
    const normalized = normalizeMatchingPreferences(payload)
    ws.matchPreferences = normalized
    ws.lastInterests = normalized.interests
    if (ws.sessionId && ws.userId) {
      try {
        await db.saveMatchingPreferences(ws.sessionId, ws.userId, {
          gender: normalized.gender,
          country: normalized.country,
          interests: normalized.interestsCsv
        })
      } catch (error) {
        console.error('ws save matching preferences error', error)
      }
    }
    ws.send(JSON.stringify({
      channel: 'matchingPreferencesUpdated',
      data: {
        gender: normalized.gender,
        country: normalized.country,
        interests: normalized.interests
      }
    }))
  })

  ws.register('match', async ({ data, interests, filters = {} } = {}) => {
    if (ws._isPaused) return
    if (ws.peer) return
    if (ws._isBanned) return
    await ensureWsIdentity(ws)

    // ── Ban check before matchmaking ──
    if (ws.userId) {
      const banStatus = await checkBanStatus(ws.userId)
      if (banStatus.banned) {
        ws._isBanned = true
        ws.send(JSON.stringify({ channel: 'moderation', data: { action: 'banned', banType: banStatus.banType, message: banStatus.message, expires: banStatus.expires, reason: banStatus.reason } }))
        return
      }
    }
    const mergedPreferences = normalizeMatchingPreferences({
      ...ws.matchPreferences,
      gender: filters?.gender ?? ws.matchPreferences?.gender,
      country: filters?.country ?? ws.matchPreferences?.country,
      interests: interests ?? ws.matchPreferences?.interests
    })
    ws.matchPreferences = mergedPreferences
    ws.lastInterests = mergedPreferences.interests
    ws.chatType = data === 'video' ? 'video' : 'text'
    ws.interestUserMap =
      data === 'video' ? wss.videoInterestUserMap : wss.textInterestUserMap
    ws.userInterestMap =
      data === 'video' ? wss.videoUserInterestMap : wss.textUserInterestMap
    // fresh start each time; avoids duplicate queue entries and stale interests
    deleteUser(ws, ws.interestUserMap, ws.userInterestMap)
    const candidates = buildPeerCandidates(ws, ws.userInterestMap)
    if (!candidates.length) {
      console.log('No peers found')
      console.log(
        `Pushing ${req.socket.remoteAddress}:${req.socket.remotePort} to queue`
      )
      return addUser(ws, ws.lastInterests, ws.interestUserMap, ws.userInterestMap)
    }
    let selected = null
    let selectedCommonInterests = []
    const availableByTier = new Map([
      [1, []],
      [2, []],
      [3, []],
      [4, []]
    ])
    const recentByTier = new Map([
      [1, []],
      [2, []],
      [3, []],
      [4, []]
    ])

    for (const { tier, candidate } of candidates) {
      if (ws.userId && candidate.userId) {
        const blocked = await db.isBlockedEitherWay(ws.userId, candidate.userId)
        if (blocked) continue
      }
      if (wss.isRecentlyMatched(ws, candidate)) {
        recentByTier.get(tier).push(candidate)
        continue
      }
      availableByTier.get(tier).push(candidate)
    }

    for (const tier of [1, 2, 3, 4]) {
      const pool = availableByTier.get(tier) || []
      if (pool.length) {
        selected = pool.random()
        selectedCommonInterests = commonInterestsBetween(ws, selected)
        break
      }
    }
    // If every candidate is under cooldown, fallback by same strict tier order.
    if (!selected) {
      for (const tier of [1, 2, 3, 4]) {
        const pool = recentByTier.get(tier) || []
        if (pool.length) {
          selected = pool.random()
          selectedCommonInterests = commonInterestsBetween(ws, selected)
          break
        }
      }
    }
    if (!selected) {
      return addUser(ws, ws.lastInterests, ws.interestUserMap, ws.userInterestMap)
    }

    console.log('peer available:')
    console.log(
      `matching ${req.socket.remoteAddress}:${req.socket.remotePort} now`
    )
    deleteUser(selected, selected.interestUserMap, selected.userInterestMap)
    // set peer
    ws.peer = selected
    selected.peer = ws
    wss.addRecentMatch(ws, selected)
    if (ws.userId && selected.userId) {
      wss.lastPeerByUser.set(ws.userId, selected.userId)
      wss.lastPeerByUser.set(selected.userId, ws.userId)
      try {
        const sid = await db.createChatSession(ws.userId, selected.userId, ws.chatType)
        ws.chatSessionId = sid
        selected.chatSessionId = sid
      } catch (e) {
        console.error('createChatSession error', e)
      }
    }

    try {
      const wsPublicProfile = ws.userId ? await db.getPublicUserProfile(ws.userId, selected.userId) : null
      const selectedPublicProfile = selected.userId ? await db.getPublicUserProfile(selected.userId, ws.userId) : null
      if (
        ws.readyState !== WebSocket.OPEN ||
        selected.readyState !== WebSocket.OPEN ||
        ws.peer !== selected ||
        selected.peer !== ws
      ) {
        throw new Error('pairing no longer valid during connect broadcast')
      }

      ws.send(
        JSON.stringify({
          channel: 'peerMeta',
          data: {
            userId: selected.userId || null,
            chatType: ws.chatType,
            profile: selectedPublicProfile
          }
        })
      )
      selected.send(
        JSON.stringify({
          channel: 'peerMeta',
          data: {
            userId: ws.userId || null,
            chatType: ws.chatType,
            profile: wsPublicProfile
          }
        })
      )
      ws.send(JSON.stringify({ channel: 'connected', data: selectedCommonInterests }))
      selected.send(
        JSON.stringify({ channel: 'connected', data: selectedCommonInterests })
      )
      if (data === 'video') {
        ws.send(JSON.stringify({ channel: 'begin', data: '' }))
      }
    } catch (error) {
      console.error('connect broadcast failed', error)
      if (ws.chatSessionId) {
        try {
          await db.endChatSession(ws.chatSessionId)
        } catch { }
      }
      ws.chatSessionId = null
      selected.chatSessionId = null
      if (ws.peer === selected) ws.peer = undefined
      if (selected.peer === ws) selected.peer = undefined
      if (!ws._isPaused && ws.interestUserMap && ws.userInterestMap) {
        addUser(ws, ws.lastInterests, ws.interestUserMap, ws.userInterestMap)
      }
      if (!selected._isPaused && selected.interestUserMap && selected.userInterestMap) {
        addUser(selected, selected.lastInterests, selected.interestUserMap, selected.userInterestMap)
      }
      return
    }
  })

  ws.register('pauseMatching', () => {
    ws._isPaused = true
    // disconnect from current peer if any
    if (ws.peer) {
      if (ws.chatSessionId) {
        try {
          db.endChatSession(ws.chatSessionId).catch(() => { })
        } catch { }
        ws.chatSessionId = null
      }
      ws.peer.peer = undefined
      ws.peer.chatSessionId = null
      ws.peer.send(JSON.stringify({ channel: 'disconnect', data: '' }))
      ws.peer = undefined
    }
    // remove from matching queue
    if (ws.interestUserMap && ws.userInterestMap) {
      deleteUser(ws, ws.interestUserMap, ws.userInterestMap)
    }
    ws.send(JSON.stringify({ channel: 'paused', data: true }))
  })

  ws.register('resumeMatching', () => {
    ws._isPaused = false
    ws.send(JSON.stringify({ channel: 'paused', data: false }))
    // User must manually start matching via 'match' channel
  })

  ws.register('reconnectLast', async ({ chatType = 'text' } = {}) => {
    if (!ws.userId) {
      return ws.send(JSON.stringify({ channel: 'reconnectResult', data: { success: false, reason: 'not_authenticated' } }))
    }

    // ── Ban check before reconnect ──
    const banStatus = await checkBanStatus(ws.userId)
    if (banStatus.banned) {
      ws._isBanned = true
      ws.send(JSON.stringify({ channel: 'moderation', data: { action: 'banned', banType: banStatus.banType, message: banStatus.message, expires: banStatus.expires, reason: banStatus.reason } }))
      return ws.send(JSON.stringify({ channel: 'reconnectResult', data: { success: false, reason: 'banned' } }))
    }

    const lastPeerId = wss.lastPeerByUser.get(ws.userId)
    if (!lastPeerId) {
      return ws.send(JSON.stringify({ channel: 'reconnectResult', data: { success: false, reason: 'no_previous_peer' } }))
    }
    // Find the last peer's active socket
    let peerSocket = null
    for (const client of wss.clients) {
      if (client !== ws && client.readyState === WebSocket.OPEN && client.userId === lastPeerId && !client.peer) {
        peerSocket = client
        break
      }
    }
    if (!peerSocket) {
      return ws.send(JSON.stringify({ channel: 'reconnectResult', data: { success: false, reason: 'peer_unavailable' } }))
    }
    // Check blocks
    try {
      const blocked = await db.isBlockedEitherWay(ws.userId, lastPeerId)
      if (blocked) {
        return ws.send(JSON.stringify({ channel: 'reconnectResult', data: { success: false, reason: 'blocked' } }))
      }
    } catch (e) { /* proceed */ }
    // Remove both from matching queues
    if (ws.interestUserMap && ws.userInterestMap) deleteUser(ws, ws.interestUserMap, ws.userInterestMap)
    if (peerSocket.interestUserMap && peerSocket.userInterestMap) deleteUser(peerSocket, peerSocket.interestUserMap, peerSocket.userInterestMap)
    // Pair them
    ws.peer = peerSocket
    peerSocket.peer = ws
    ws.chatType = chatType
    peerSocket.chatType = chatType
    try {
      const sid = await db.createChatSession(ws.userId, peerSocket.userId, chatType)
      ws.chatSessionId = sid
      peerSocket.chatSessionId = sid
    } catch (e) { console.error('reconnect createChatSession error', e) }
    // Send peerMeta to both (like a normal match)
    try {
      const wsProfile = await db.getPublicUserProfile(ws.userId, peerSocket.userId)
      const peerProfile = await db.getPublicUserProfile(peerSocket.userId, ws.userId)
      ws.send(JSON.stringify({ channel: 'peerMeta', data: { userId: peerSocket.userId, chatType, profile: peerProfile } }))
      peerSocket.send(JSON.stringify({ channel: 'peerMeta', data: { userId: ws.userId, chatType, profile: wsProfile } }))
    } catch (e) { console.error('reconnect peerMeta error', e) }
    // Send connected + reconnectResult
    ws.send(JSON.stringify({ channel: 'connected', data: [] }))
    peerSocket.send(JSON.stringify({ channel: 'connected', data: [] }))
    ws.send(JSON.stringify({ channel: 'reconnectResult', data: { success: true } }))
    peerSocket.send(JSON.stringify({ channel: 'reconnectResult', data: { success: true } }))
    // For video, trigger WebRTC begin
    if (chatType === 'video') {
      ws.send(JSON.stringify({ channel: 'begin', data: '' }))
    }
  })

  ws.register('message', async (payload) => {
    if (!ws.peer) return
    const messagePayload = payload && typeof payload === 'object' ? payload : { type: 'text', content: String(payload || '') }
    ws.peer.send(JSON.stringify({ channel: 'message', data: messagePayload }))
    if (ws.chatSessionId && ws.userId && messagePayload.content) {
      await db.addMessage(ws.chatSessionId, ws.userId, messagePayload, messagePayload.type || 'text')
    }
  })

  ws.register('peerReaction', (payload) => {
    if (!ws.peer) return
    ws.peer.send(JSON.stringify({ channel: 'peerReaction', data: payload || {} }))
  })

  ws.register('disconnect', async () => {
    if (ws.interestUserMap && ws.userInterestMap) {
      deleteUser(ws, ws.interestUserMap, ws.userInterestMap)
    }
    if (!ws.peer) return
    if (ws.chatSessionId) {
      try {
        await db.endChatSession(ws.chatSessionId)
      } catch { }
      ws.chatSessionId = null
    }
    ws.peer.peer = undefined
    ws.peer.chatSessionId = null
    ws.peer.send(JSON.stringify({ channel: 'disconnect', data: '' }))
    ws.peer = undefined
    // re-add to queue for instant next
    if (!ws._isPaused && ws.interestUserMap && ws.userInterestMap && ws.lastInterests) {
      addUser(ws, ws.lastInterests, ws.interestUserMap, ws.userInterestMap)
    }
  })
  // Server restarted

  // Friend typing indicator channel
  ws.register('friendTyping', (data) => {
    if (!ws.userId || !data?.friendId) return
    broadcastToUser(Number(data.friendId), 'friendTyping', {
      userId: ws.userId,
      isTyping: !!data.isTyping
    })
  })

  // Face visibility relay — tells stranger when peer's face is hidden
  ws.register('peerFaceHidden', (data) => {
    if (!ws.peer || ws.peer.readyState !== WebSocket.OPEN) return
    ws.peer.send(JSON.stringify({ channel: 'peerFaceHidden', data: { hidden: !!data?.hidden } }))
  })

  ws.on('close', () => {
    console.log(
      `${req.socket.remoteAddress}:${req.socket.remotePort} disconnected`
    )
    if (ws.peer) {
      ws.peer.send(JSON.stringify({ channel: 'disconnect', data: '' }))
      ws.peer.peer = undefined
      ws.peer.chatSessionId = null
    }
    if (!ws.interestUserMap || !ws.userInterestMap) return
    deleteUser(ws, ws.interestUserMap, ws.userInterestMap)
    if (ws.userId) {
      db.setOnlineStatus(ws.userId, false).catch(() => { })
      // Remove from socket registry
      const set = wsUserSockets.get(ws.userId)
      if (set) {
        set.delete(ws)
        if (set.size === 0) {
          wsUserSockets.delete(ws.userId)
          // Notify friends that user went offline
          db.getFriends(ws.userId).then(friends => {
            for (const f of friends) {
              broadcastToUser(f.friend_id, 'friendOffline', { userId: ws.userId })
            }
          }).catch(() => { })
        }
      }
    }
  })
})

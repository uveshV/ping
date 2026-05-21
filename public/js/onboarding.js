const ONBOARDING_KEY = 'pingchatOnboardingProfile'

const GENDER_SYMBOLS = {
  male: '♂',
  female: '♀',
  other: '⚧'
}

function getSessionId() {
  return localStorage.getItem('sessionId') || sessionStorage.getItem('sessionId')
}

function randomGuestName() {
  const words = ['Nova', 'Pixel', 'Echo', 'Vibe', 'Metro', 'Orbit', 'Spark', 'Wave']
  return `${words[Math.floor(Math.random() * words.length)]}${Math.floor(1000 + Math.random() * 9000)}`
}

function countryToFlag(country = '') {
  const value = String(country || '').trim()
  if (/^[a-z]{2}$/i.test(value)) {
    return value
      .toUpperCase()
      .replace(/./g, (char) => String.fromCodePoint(127397 + char.charCodeAt(0)))
  }
  const map = {
    india: '🇮🇳',
    'united states': '🇺🇸',
    usa: '🇺🇸',
    canada: '🇨🇦',
    'united kingdom': '🇬🇧',
    australia: '🇦🇺'
  }
  return map[value.toLowerCase()] || '🌐'
}

function normalizeProfile(profile = {}) {
  return {
    userId: profile.userId || profile.id || localStorage.getItem('userId') || '',
    name: profile.name || profile.username || localStorage.getItem('username') || randomGuestName(),
    email: profile.email || '',
    avatarUrl: profile.avatarUrl || '',
    gender: profile.gender || '',
    country: profile.country || '',
    city: profile.city || '',
    location: {
      city: profile.location?.city || profile.city || '',
      country: profile.location?.country || profile.country || ''
    },
    birthDate: profile.birthDate || '',
    age: profile.age || null,
    loveCount: profile.loveCount || 0,
    onboardingCompleted: !!profile.onboardingCompleted
  }
}

function cacheProfile(profile) {
  const normalized = normalizeProfile(profile)
  localStorage.setItem(ONBOARDING_KEY, JSON.stringify(normalized))
  localStorage.setItem('pingchatLocation', JSON.stringify(normalized.location))
  localStorage.setItem('userId', normalized.userId)
  localStorage.setItem('username', normalized.name)
  localStorage.setItem('onboardingCompleted', normalized.onboardingCompleted ? 'true' : 'false')
  return normalized
}

function readCachedProfile() {
  try {
    return normalizeProfile(JSON.parse(localStorage.getItem(ONBOARDING_KEY) || '{}'))
  } catch {
    return normalizeProfile({})
  }
}

async function fetchJson(url, options = {}) {
  const sessionId = getSessionId()
  const headers = {
    ...(options.headers || {}),
    ...(sessionId ? { Authorization: `Bearer ${sessionId}` } : {})
  }
  const res = await fetch(url, { ...options, headers })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'Request failed')
  return data
}

async function getServerProfile() {
  const data = await fetchJson('/api/onboarding')
  return cacheProfile(data.profile || {})
}

async function getGeoLocation() {
  try {
    const data = await fetchJson('/api/geoip')
    const location = {
      country: String(data.country || '').trim(),
      city: String(data.city || '').trim()
    }
    localStorage.setItem('pingchatLocation', JSON.stringify(location))
    return location
  } catch {
    return { country: '', city: '' }
  }
}

function escapeHtml(value) {
  const span = document.createElement('span')
  span.textContent = String(value || '')
  return span.innerHTML
}

/* ═══ NEW: Simplified Chat Identity Modal ═══
   Shows only: Gender selection + Age dropdown + Start Chatting
   Username auto-generates, Country/City auto-detect */

function createOnboardingModal(profile) {
  const overlay = document.createElement('div')
  overlay.className = 'pd-onboard-backdrop'

  const ageOptions = Array.from({ length: 82 }, (_, i) => i + 18)
    .map(a => `<option value="${a}" ${profile.age == a ? 'selected' : ''}>${a}</option>`)
    .join('')

  overlay.innerHTML = `
    <form class="pd-onboard-card" id="onboarding-form" novalidate>
      <span class="pc-eyebrow pd-onboard-title">Before you match</span>
      <h1 class="pd-onboard-heading">Set your <span class="gradient-word">chat identity</span></h1>

      <div class="pd-field">
        <label class="pd-label" for="onboard-gender">Gender</label>
        <div class="pd-gender-group" id="onboard-gender" role="group" aria-label="Gender">
          ${['male', 'female', 'other'].map(g => `
            <button type="button" class="pd-gender-btn ${profile.gender === g ? 'active' : ''}" data-g="${g}" aria-pressed="${profile.gender === g ? 'true' : 'false'}">
              <span aria-hidden="true">${GENDER_SYMBOLS[g]}</span>${g.charAt(0).toUpperCase() + g.slice(1)}
            </button>
          `).join('')}
        </div>
      </div>

      <div class="pd-field">
        <label class="pd-label" for="onboarding-age">Age</label>
        <select class="pd-select" id="onboarding-age" required>
          <option value="">Select your age</option>
          ${ageOptions}
        </select>
      </div>

      <p id="onboarding-error" class="pd-onboard-error" role="alert"></p>
      <button class="pc-btn pc-btn--primary pc-btn--lg pd-onboard-submit" type="submit">Start Chatting</button>
    </form>
  `

  document.body.appendChild(overlay)

  // Wire gender buttons
  overlay.querySelectorAll('#onboard-gender .pd-gender-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      overlay.querySelectorAll('#onboard-gender .pd-gender-btn').forEach(b => {
        b.classList.remove('active')
        b.setAttribute('aria-pressed', 'false')
      })
      btn.classList.add('active')
      btn.setAttribute('aria-pressed', 'true')
    })
  })

  return overlay
}

async function runOnboarding(profile) {
  // Auto-detect geo in background
  const geoPromise = getGeoLocation()
  const modal = createOnboardingModal(profile)
  const form = modal.querySelector('#onboarding-form')
  const error = modal.querySelector('#onboarding-error')

  return new Promise((resolve) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault()
      error.textContent = ''

      const gender = modal.querySelector('#onboard-gender .active')?.dataset.g || ''
      const age = parseInt(modal.querySelector('#onboarding-age').value) || 0

      if (!gender) {
        error.textContent = 'Please select your gender.'
        return
      }
      if (!age || age < 18) {
        error.textContent = 'You must be 18 or older to use chat.'
        return
      }

      // Get auto-detected location
      const geo = await geoPromise
      const name = profile.name || randomGuestName()

      const payload = {
        name: name.slice(0, 40),
        gender,
        age,
        country: geo.country || '',
        city: geo.city || '',
        // Send a fake birthDate computed from age for backward compat
        birthDate: `${new Date().getFullYear() - age}-01-01`
      }

      try {
        const data = await fetchJson('/api/onboarding', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        })
        const saved = cacheProfile(data.profile || { ...payload, onboardingCompleted: true })
        modal.remove()
        resolve(saved)
      } catch (err) {
        error.textContent = err.message || 'Could not save. Please try again.'
      }
    })
  })
}

export async function ensureOnboardingComplete() {
  let profile = readCachedProfile()
  try {
    profile = await getServerProfile()
  } catch {
    profile = cacheProfile(profile)
  }
  if (profile.onboardingCompleted && profile.name && profile.gender && profile.age >= 18) {
    return profile
  }
  return runOnboarding(profile)
}

export function compactIdentity(profile = {}) {
  const name = profile.name || profile.username || 'Stranger'
  const gender = GENDER_SYMBOLS[String(profile.gender || '').toLowerCase()] || ''
  const flag = countryToFlag(profile.country)
  const place = [profile.country, profile.city].filter(Boolean).join(' - ')
  return { name, gender, flag, place }
}

export function textIdentity(profile = {}) {
  return {
    flag: countryToFlag(profile.country),
    country: profile.country || ''
  }
}

export function profileTags(profile = {}) {
  return [
    profile.gender,
    profile.country,
    profile.name || profile.username
  ].filter(Boolean)
}

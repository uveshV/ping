import { createSocket } from './socket.js'
import { checkAndApplyBanState, handleModerationEvent, showBanBanner, hideBanBanner } from './ban-ui.js'
import { setupFaceFilter } from './faceFilter.js'
import { setupFilterControls, toggleFilterUI } from './filterControls.js'
import { ensureOnboardingComplete } from './onboarding.js'
import {
  toggleEmojiPicker,
  openGifSearchModal,
  closeAnyEmojiPicker,
  isLiveReactionEmoji,
  openReactionTray,
  spawnFloatingReaction
} from './pingchat-media-widgets.js'
import {
  fillCountryIsoMapFromCountriesList,
  peerCountryToIso2,
  peerPlaceSubtitle,
  peerPlaceCountryCityComma,
  mountPeerFlag
} from './peer-display-utils.js'
import * as ModerationEngine from './moderationEngine.js'
import { loadAllAI, warmUpWhenIdle, isAllAIReady } from './lazyAILoader.js'

const $ = (x) => document.querySelector(x)
const isMobileVideo = () => window.matchMedia('(max-width: 767px)').matches
const esc = (x) => {
  const txt = document.createTextNode(x)
  const p = document.createElement('p')
  p.appendChild(txt)
  return p.innerHTML
}

/* ═══════════════════════════════════════════════════════════════
   PHASED STARTUP — render UI instantly, defer everything else
   ═══════════════════════════════════════════════════════════════
   Phase 1 (sync):   DOM queries + UI skeleton (immediate)
   Phase 2 (async):  Onboarding + socket connection (after first paint)
   Phase 3 (user):   Camera/WebRTC (on "Start Chat" click)
   Phase 4 (lazy):   AI/ML resources (after peer connects)
   ═══════════════════════════════════════════════════════════════ */

// ── Phase 1: synchronous UI setup (no awaits, no network) ──
const currentUserProfile = await ensureOnboardingComplete()

// ── Pre-flight ban check before connecting ──
const sessionId = localStorage.getItem('sessionId') || sessionStorage.getItem('sessionId')
if (sessionId) {
  window._banStatePromise = (async () => {
    try {
      const banInfo = await checkAndApplyBanState(sessionId, false)
      if (banInfo.banned) {
        window._banState = banInfo
      }
      return banInfo
    } catch (e) {
      console.error('Ban pre-flight error', e)
      return { banned: false }
    }
  })()
} else {
  window._banStatePromise = Promise.resolve({ banned: false })
}

window.addEventListener('banExpired', () => {
  window._banState = null
  window._banStatePromise = Promise.resolve({ banned: false })
})

// ── Phase 2: socket connection (deferred to after first paint) ──
let ws = null
const debounceTime = 1000

/** @type {boolean} duplicate-init guard for socket */
let _socketInitialized = false

async function initSocket() {
  if (_socketInitialized) return ws
  _socketInitialized = true
  ws = await createSocket()
  wireSocketHandlers()
  console.log('[Startup] Phase 2 complete: socket connected')
  return ws
}



let base = Math.floor(Math.random() * 50 + 30)
const noise = Math.floor(Math.random() * 10 - 5)

if (!sessionStorage.getItem('peopleOnline')) {
  sessionStorage.setItem('peopleOnline', base)
} else {
  base = +sessionStorage.getItem('peopleOnline')
}

let timeout
let pc, ls, faceFilterInstance

/** @type {boolean} duplicate-init guard for camera */
let _cameraInitialized = false

/** @type {boolean} duplicate-init guard for AI resources */
let _aiInitialized = false

/** @type {boolean} tracks if first peer connection has triggered AI load */
let _aiLoadTriggered = false

async function ensureLocalStream() {
  if (ls) return ls

  try {
    ls = await navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: 640, max: 640 },
        height: { ideal: 480, max: 480 },
        frameRate: { ideal: 30, max: 30 }
      },
      audio: true,
    })

    const videoSelf = $('#video-self')
    if (videoSelf) {
      videoSelf.srcObject = ls
      videoSelf.play().catch((e) => console.error('videoSelf play error:', e))
    }

    return ls
  } catch (err) {
    console.error('Unable to obtain local media stream:', err)
    alert('This website needs video and audio permission to work correctly')
    return null
  }
}

const $peopleOnline = $('#peopleOnline p span')
const $msgs = $('#messages')
const $msgArea = $('#message-area')
const $typing = $('#typing')
const $videoPeer = $('#video-peer')
const $loader = $('#peer-video-loader')
const $peer = $('#peer')
const $skipBtn = $('#skip-btn')
const $sendBtn = $('#send-btn')
const $input = $('#message-input')
const $muteBtn = $('#mute-btn')
const $cameraBtn = $('#camera-btn')
const $reconnectBtn = $('#reconnect-btn')
const $pauseBtn = $('#pause-btn')
const $resumeBtn = $('#resume-btn')
const $gifBtn = $('#gif-btn')
const $emojiBtn = $('#emoji-btn')
const $reactionFloatLayer = $('#reaction-float-layer')
const $callTimer = $('#call-timer')
const $peerUserPill = $('#peer-user-pill')
const $startChatCard = $('#start-chat-card')
const $startChatCardBtn = $('#start-chat-card-btn')
const $topStartStopBtn = $('#top-start-stop-btn')
const $matchingGender = $('#matching-gender')
const $matchingCountry = $('#matching-country')
const $matchingInterests = $('#matching-interests')
const $selectedInterestChips = $('#selected-interest-chips')
const $suggestedInterestChips = $('#suggested-interest-chips')
const $interestCount = $('#interest-count')
const $desktopGenderFilter = $('#desktop-gender-filter')
const $desktopCountryFilter = $('#desktop-country-filter')
const $peerLabelFlag = $('#peer-label-flag')
const $peerLabelPlace = $('#peer-label-place')
const $peerLabelGender = $('#peer-label-gender')
const AUTO_SCROLL_BOTTOM_THRESHOLD = 48
let shouldStickToLatest = true

/* ═══════════════════════════════════════════════════════════════
   Blur Preview — stranger video reveal system
   ═══════════════════════════════════════════════════════════════ */
let _blurPreviewTimer = null
const BLUR_REVEAL_DELAY = 2000 // ms before blur lifts

function enableBlurPreview() {
  // Clear any stale timer from a previous stranger
  if (_blurPreviewTimer) {
    clearTimeout(_blurPreviewTimer)
    _blurPreviewTimer = null
    console.log('[BlurPreview] timer cleared')
  }
  if ($videoPeer) {
    $videoPeer.classList.add('blur-preview')
    console.log('[BlurPreview] enabled')
  }
  // Auto-reveal after delay
  _blurPreviewTimer = setTimeout(() => {
    disableBlurPreview()
    _blurPreviewTimer = null
  }, BLUR_REVEAL_DELAY)
}

function disableBlurPreview() {
  if ($videoPeer) {
    $videoPeer.classList.remove('blur-preview')
    console.log('[BlurPreview] disabled')
  }
}

function resetBlurPreview() {
  if (_blurPreviewTimer) {
    clearTimeout(_blurPreviewTimer)
    _blurPreviewTimer = null
    console.log('[BlurPreview] timer cleared')
  }
  if ($videoPeer) {
    // Remove without transition so it doesn't animate out during cleanup
    $videoPeer.classList.remove('blur-preview')
  }
  console.log('[BlurPreview] reset')
}
/* ═══════════════════════════════════════════════════════════════ */

function getActiveScrollContainer() {
  if ($msgs && $msgs.scrollHeight > $msgs.clientHeight) return $msgs
  return $msgArea || $msgs
}

function isMessagesNearBottom() {
  const container = getActiveScrollContainer()
  if (!container) return true
  const distanceFromBottom = container.scrollHeight - (container.scrollTop + container.clientHeight)
  return distanceFromBottom <= AUTO_SCROLL_BOTTOM_THRESHOLD
}

function scrollMessagesToLatest(force = false) {
  const container = getActiveScrollContainer()
  if (!container) return
  if (!force && !shouldStickToLatest) return
  requestAnimationFrame(() => {
    container.scrollTo({
      top: container.scrollHeight,
      behavior: 'smooth'
    })
  })
}

if ($msgArea || $msgs) {
  ;[$msgArea, $msgs].forEach((container) => {
    container?.addEventListener('scroll', () => {
      shouldStickToLatest = isMessagesNearBottom()
    }, { passive: true })
  })
}

if ($msgs) {
  const messageObserver = new MutationObserver(() => {
    scrollMessagesToLatest()
  })
  messageObserver.observe($msgs, { childList: true, subtree: true })
}

function mountGenderIcon(slotEl, genderRaw) {
  if (!slotEl) return
  slotEl.replaceChildren()
  slotEl.classList.add('peer-strip-gender-slot')
  const k = String(genderRaw || '').toLowerCase()
  const wrap = document.createElement('span')
  wrap.className = 'pc-peer-gender-badge'
  const titles = { male: 'Male', female: 'Female', other: 'Other' }
  wrap.setAttribute('title', titles[k] || 'Gender')

  if (k === 'female' || k === 'male') {
    const img = document.createElement('img')
    img.className = 'pc-peer-gender-svg'
    img.src = `/assets/icon/${k}.svg`
    img.alt = titles[k]
    img.setAttribute('width', '22')
    img.setAttribute('height', '22')
    img.setAttribute('aria-hidden', 'true')
    img.style.display = 'block'
    img.style.objectFit = 'contain'
    wrap.appendChild(img)
  } else {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('class', 'pc-peer-gender-svg')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('width', '22')
    svg.setAttribute('height', '22')
    svg.setAttribute('aria-hidden', 'true')

    const path = (d, extra = {}) => {
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'path')
      p.setAttribute('d', d)
      p.setAttribute('fill', 'none')
      p.setAttribute('stroke', 'currentColor')
      p.setAttribute('stroke-width', '2')
      p.setAttribute('stroke-linecap', 'round')
      p.setAttribute('stroke-linejoin', 'round')
      Object.entries(extra).forEach(([a, v]) => p.setAttribute(a, v))
      return p
    }

    svg.appendChild(path('M12 13a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z'))
    svg.appendChild(path('M4 22c1.8-4.2 10.2-4.2 16 0'))
    wrap.appendChild(svg)
  }

  slotEl.appendChild(wrap)
}

const $deskStartBtn = $('#desk-start-btn')
const $deskStopBtn = $('#desk-stop-btn')
const $deskNextBtn = $('#desk-next-btn')
const $deskBackBtn = $('#desk-back-btn')
const $peerIdentityOverlay = $('#peer-identity-overlay')
const $loveBtn = $('#love-btn')
const $loveCount = $('#love-count')
const $peerOverlayGender = $('#peer-overlay-gender')
const $peerOverlayFlag = $('#peer-overlay-flag')
const $peerOverlayPlace = $('#peer-overlay-place')
const $peerFlagBtn = $('#peer-flag-btn')
const $desktopPeerInfo = $('#desktop-peer-info')
const $desktopPeerGender = $('#desktop-peer-gender')
const $desktopPeerFlag = $('#desktop-peer-flag')
const $desktopPeerPlace = $('#desktop-peer-place')
const $desktopLoveBtn = $('#desktop-love-btn')
const $desktopLoveCount = $('#desktop-love-count')
const $mobileReportBtn = $('#mobile-report-btn')
const $mobileSearchStatus = $('#mobile-search-status')

const MOBILE_ADD_FRIEND_ICON_HTML = `<span class="mobile-premium-peer-bar__add-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><path d="M20 8v6M23 11h-6"/></svg></span>`

function isMobileAddFriendBtn(btn) {
  return btn?.id === 'video-add-friend-btn'
}

function syncMobileAddFriendBtn(btn) {
  if (!isMobileAddFriendBtn(btn)) return
  btn.innerHTML = MOBILE_ADD_FRIEND_ICON_HTML
  if (btn.classList.contains('friends')) {
    btn.setAttribute('aria-label', 'Friends')
    btn.title = 'Friends'
  } else if (btn.classList.contains('sent')) {
    btn.setAttribute('aria-label', 'Request sent')
    btn.title = 'Request sent'
  } else {
    btn.setAttribute('aria-label', 'Add friend')
    btn.title = 'Add friend'
  }
}

function applyPeerVisualSlots(profile = {}) {
  const iso = peerCountryToIso2(profile.country)
  const placeLine = peerPlaceSubtitle(profile)
  const overlayPlaceLine = peerPlaceCountryCityComma(profile)
  const flagAlt = String(profile.country || '').trim()

  mountPeerFlag($desktopPeerFlag, iso, flagAlt)
  mountPeerFlag($peerLabelFlag, iso, flagAlt)
  mountPeerFlag($peerOverlayFlag, iso, flagAlt)

  mountGenderIcon($desktopPeerGender, profile.gender)
  mountGenderIcon($peerLabelGender, profile.gender)
  mountGenderIcon($peerOverlayGender, profile.gender)

  if ($desktopPeerPlace) $desktopPeerPlace.textContent = placeLine
  if ($peerLabelPlace) $peerLabelPlace.textContent = placeLine
  if ($peerOverlayPlace) $peerOverlayPlace.textContent = overlayPlaceLine
}

let callTimerInterval = null
let callStartedAt = null
let currentPeerId = null
let currentPeerProfile = null
let isMatchingActive = true
// Mobile video chat state: 'idle' | 'searching' | 'connected' | 'confirming'
let chatState = 'idle'
const STATUS_SEARCHING = 'Searching for a partner...'
const STATUS_DISCONNECTED = 'Disconnected. Press start to rejoin chat.'
const STATUS_CONNECTED = 'You are now talking to a random stranger'
let matchingPreferences = {
  gender: 'everyone',
  country: 'any',
  interests: []
}
let selectedInterests = []
let hasPeerMeta = false
let pendingConnected = false
// State for ESC key confirmation
let escConfirmationActive = false
let escConfirmationTimeout = null
const SUGGESTED_INTERESTS = ['gaming', 'music', 'sports', 'movies', 'crypto', 'tech', 'anime', 'travel', 'fitness', 'coding']
const MAX_INTERESTS = 10
const REPORT_REASONS = ['nudity', 'wrong gender', 'underage', 'spam', 'illegal activity', 'other']

const normalizeInterests = (value) => {
  const raw = Array.isArray(value) ? value : String(value || '').split(/[\s,]+/)
  return [...new Set(raw
    .map((x) => String(x || '').trim().toLowerCase().replace(/^#+/, ''))
    .filter((x) => /^[a-z0-9][a-z0-9_-]{0,23}$/.test(x)))]
}

function syncSelectedInterests(next) {
  selectedInterests = normalizeInterests(next).slice(0, MAX_INTERESTS)
  matchingPreferences.interests = selectedInterests
  renderInterestChips()
}

function flushInterestInput() {
  if (!$matchingInterests?.value) return
  addInterests($matchingInterests.value)
  $matchingInterests.value = ''
}

function addInterests(value) {
  const incoming = normalizeInterests(value)
  if (!incoming.length) return
  const merged = [...selectedInterests]
  incoming.forEach((interest) => {
    if (merged.length < MAX_INTERESTS && !merged.includes(interest)) merged.push(interest)
  })
  syncSelectedInterests(merged)
}

function removeInterest(interest) {
  const chip = $selectedInterestChips?.querySelector(`[data-interest="${interest}"]`)
  if (chip && !chip.classList.contains('chip-exit')) {
    chip.classList.add('chip-exit')
    setTimeout(() => syncSelectedInterests(selectedInterests.filter((item) => item !== interest)), 160)
    return
  }
  syncSelectedInterests(selectedInterests.filter((item) => item !== interest))
}

function createInterestChip(interest, actionLabel, actionText, onAction) {
  const chip = document.createElement('span')
  chip.className = 'interest-chip chip-enter'
  chip.dataset.interest = interest
  const label = document.createElement('span')
  label.textContent = `#${interest}`
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = actionText
  button.setAttribute('aria-label', `${actionLabel} ${interest}`)
  button.addEventListener('click', onAction)
  chip.append(label, button)
  requestAnimationFrame(() => chip.classList.remove('chip-enter'))
  return chip
}

function renderInterestChips() {
  if ($interestCount) $interestCount.textContent = `${selectedInterests.length}/${MAX_INTERESTS}`
  if ($selectedInterestChips) {
    $selectedInterestChips.innerHTML = ''
    if (!selectedInterests.length) {
      const empty = document.createElement('span')
      empty.className = 'interest-empty'
      empty.textContent = 'Add up to 10 tags'
      $selectedInterestChips.appendChild(empty)
    } else {
      selectedInterests.forEach((interest) => {
        $selectedInterestChips.appendChild(createInterestChip(interest, 'Remove', '×', () => removeInterest(interest)))
      })
    }
  }
  if ($suggestedInterestChips) {
    $suggestedInterestChips.innerHTML = ''
    SUGGESTED_INTERESTS
      .filter((interest) => !selectedInterests.includes(interest))
      .forEach((interest) => {
        $suggestedInterestChips.appendChild(createInterestChip(interest, 'Add', '+', () => addInterests(interest)))
      })
  }
}

function setupInterestChipInput() {
  renderInterestChips()
  if (!$matchingInterests) return
  
  const box = $matchingInterests.closest('.unified-interest-box')
  if (box) {
    document.addEventListener('click', (e) => {
      if (box.contains(e.target)) {
        box.classList.add('is-open')
      } else {
        box.classList.remove('is-open')
      }
    })
  }

  $matchingInterests.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',' || e.key === ' ') {
      e.preventDefault()
      flushInterestInput()
    }
    if (e.key === 'Backspace' && !$matchingInterests.value && selectedInterests.length) {
      removeInterest(selectedInterests[selectedInterests.length - 1])
    }
  })
  $matchingInterests.addEventListener('input', () => {
    if (/[\s,]/.test($matchingInterests.value)) flushInterestInput()
  })
  $matchingInterests.addEventListener('blur', flushInterestInput)
}

function readMatchingForm() {
  flushInterestInput()
  const genderValue = ($desktopGenderFilter?.value || $matchingGender?.value || 'everyone').toLowerCase()
  const countryValue = ($desktopCountryFilter?.value || $matchingCountry?.value || 'any').toLowerCase()
  return {
    gender: genderValue,
    country: countryValue,
    interests: selectedInterests
  }
}

function setMatchingFormValues(preferences = {}) {
  const gender = String(preferences.gender || 'everyone').toLowerCase()
  const country = String(preferences.country || 'any').toLowerCase()
  const interests = normalizeInterests(preferences.interests || [])
  if ($matchingGender) $matchingGender.value = gender
  if ($matchingCountry) $matchingCountry.value = country
  if ($desktopGenderFilter) $desktopGenderFilter.value = gender
  if ($desktopCountryFilter) $desktopCountryFilter.value = country
  if ($matchingInterests) $matchingInterests.value = ''
  syncSelectedInterests(interests)
  renderPeerMetaSummary()
}

async function populateCountries() {
  if (!$matchingCountry && !$desktopCountryFilter) return
  const res = await fetch('/api/countries')
  const data = await res.json()
  if (!data?.success || !Array.isArray(data.countries)) return
  fillCountryIsoMapFromCountriesList(data.countries)
  if ($matchingCountry) $matchingCountry.innerHTML = '<option value="any">Any country</option>'
  if ($desktopCountryFilter) $desktopCountryFilter.innerHTML = '<option value="any">All</option>'
  data.countries.forEach((country) => {
    const value = String(country.code || '').toLowerCase()
    if ($matchingCountry) {
      const option = document.createElement('option')
      option.value = value
      option.textContent = country.name
      $matchingCountry.appendChild(option)
    }
    if ($desktopCountryFilter) {
      const option = document.createElement('option')
      option.value = value
      option.textContent = country.name
      $desktopCountryFilter.appendChild(option)
    }
  })
}

async function loadMatchingPreferences() {
  const sessionId = localStorage.getItem('sessionId') || sessionStorage.getItem('sessionId')
  if (!sessionId) return
  const res = await fetch('/api/matching-preferences', {
    headers: {
      Authorization: `Bearer ${sessionId}`
    }
  })
  const data = await res.json()
  if (!data?.success || !data.preferences) return
  matchingPreferences = {
    gender: data.preferences.gender || 'everyone',
    country: data.preferences.country || 'any',
    interests: normalizeInterests(data.preferences.interests || [])
  }
  setMatchingFormValues(matchingPreferences)
}

async function saveMatchingPreferencesFromForm() {
  const sessionId = localStorage.getItem('sessionId') || sessionStorage.getItem('sessionId')
  const next = readMatchingForm()
  matchingPreferences = next
  if (!sessionId) return next
  await fetch('/api/matching-preferences', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${sessionId}`
    },
    body: JSON.stringify(next)
  })
  return next
}

function updateMobileArrowControls() {
  const $backBtn = $('#back-btn')
  const $nextBtn = $('#next-btn')
  if ($backBtn) $backBtn.textContent = '‹ Back'
  if ($nextBtn) $nextBtn.textContent = 'Next ›'
}

function clearChatUI() {
  // clear messages
  $msgs.innerHTML = ''
  // hide typing indicator
  $typing.style.display = 'none'
  // clear input
  $input.value = ''
  // clear peer user pill
  if ($peerUserPill) $peerUserPill.textContent = 'Stranger · Offline'
  // reset peer video
  if ($videoPeer.srcObject) {
    $videoPeer.srcObject.getTracks().forEach(track => track.stop())
    $videoPeer.srcObject = null
  }
  // reset blur preview for next stranger
  resetBlurPreview()
  // end moderation session
  ModerationEngine.endSession()
  // reset current peer id
  currentPeerId = null
  currentPeerProfile = null
  renderPeerMetaSummary(null)
  // stop call timer
  if (callTimerInterval) clearInterval(callTimerInterval)
  callTimerInterval = null
  callStartedAt = null
  if ($callTimer) $callTimer.textContent = '00:00'
}

function renderStatus(text) {
  $msgs.innerHTML = ''
  const status = document.createElement('div')
  status.className = 'message-status'
  status.textContent = text
  $msgs.appendChild(status)
  scrollMessagesToLatest()
}

function setStartCardVisible(show) {
  if (!$startChatCard) return
  $startChatCard.classList.toggle('hidden', !show)
  if ($peer) {
    $peer.classList.toggle('show-start-card', show)
  }
  document.body.classList.toggle('chat-closed', show)
}

// ── Mobile video chat state machine ──────────────────────────
function updateMobileChatButton() {
  const $pauseNavBtn = $('#pause-nav-btn')
  const $pauseNavIcon = $('#pause-nav-icon')
  if (!$pauseNavBtn) return

  switch (chatState) {
    case 'idle':
      if ($pauseNavIcon) $pauseNavIcon.src = '/assets/play.svg'
      $pauseNavBtn.title = 'Start'
      break
    case 'searching':
    case 'connected':
      if ($pauseNavIcon) $pauseNavIcon.src = '/assets/pause.svg'
      $pauseNavBtn.title = 'Stop'
      break
    case 'confirming':
      if ($pauseNavIcon) $pauseNavIcon.src = '/assets/confirm.svg'
      $pauseNavBtn.title = 'Confirm Stop'
      break
  }
}

function setChatState(newState) {
  chatState = newState
  updateMobileChatButton()
  document.body.classList.toggle('match-connected', chatState === 'connected')
  if ($startChatCard) {
    const showCard = chatState === 'idle'
    $startChatCard.classList.toggle('hidden', !showCard)
    document.body.classList.toggle('chat-closed', showCard)
  }
}

function setMatchingControls(isMatching) {
  const label = isMatching ? 'Stop' : 'Start'
  if ($pauseBtn) {
    $pauseBtn.textContent = label
    $pauseBtn.style.display = 'inline-block'
  }
  if ($skipBtn) {
    $skipBtn.textContent = 'Next'
    $skipBtn.style.display = isMatching ? 'inline-block' : 'none'
  }
  if ($resumeBtn) {
    $resumeBtn.style.display = 'none'
  }
  const $pauseMatchBtn = $('#pause-match-btn')
  if ($pauseMatchBtn) {
    $pauseMatchBtn.textContent = 'Stop'
  }
  if ($topStartStopBtn) {
    $topStartStopBtn.textContent = label
    $topStartStopBtn.classList.toggle('is-stop', isMatching)
  }
  if ($deskStopBtn) {
    $deskStopBtn.disabled = false
  }
}

function setDesktopNavConnected(connected) {
  document.body.classList.toggle('match-connected', connected)
}

function renderPeerMetaSummary(peerUserId = currentPeerId) {
  if (!peerUserId || !currentPeerProfile) {
    $peerIdentityOverlay?.classList.add('hidden')
    $desktopPeerInfo?.classList.add('hidden')
    return
  }
  applyPeerVisualSlots(currentPeerProfile)
  if ($loveCount) $loveCount.textContent = currentPeerProfile.loveCount || 0
  if ($desktopLoveCount) $desktopLoveCount.textContent = currentPeerProfile.loveCount || 0
  $loveBtn?.classList.toggle('is-loved', !!currentPeerProfile.lovedByViewer)
  $desktopLoveBtn?.classList.toggle('is-loved', !!currentPeerProfile.lovedByViewer)
  $peerIdentityOverlay?.classList.remove('hidden')
  $desktopPeerInfo?.classList.remove('hidden')
}

function renderSelfIdentity() {
  // Intentionally blank: the video UI must never show the current user's own data.
}

function canSendToPeer() {
  return $sendBtn && !$sendBtn.disabled
}

function setMessageMediaControls(enabled) {
  if ($gifBtn) $gifBtn.disabled = !enabled
  if ($emojiBtn) $emojiBtn.disabled = !enabled
  $('#desk-reactions-btn')?.toggleAttribute('disabled', !enabled)
  $('#reactions-nav-btn')?.toggleAttribute('disabled', !enabled)
  if (!enabled) closeAnyEmojiPicker()
}

function setDisconnectedUI(showCard = true) {
  hasPeerMeta = false
  pendingConnected = false
  clearChatUI()
  stopCallTimer()
  renderStatus(STATUS_DISCONNECTED)
  if ($mobileSearchStatus) $mobileSearchStatus.textContent = STATUS_DISCONNECTED
  setStartCardVisible(showCard)
  $sendBtn.disabled = true
  $input.readOnly = true
  setMessageMediaControls(false)
  isMatchingActive = false
  setMatchingControls(false)
  setDesktopNavConnected(false)
  renderPeerMetaSummary(null)
  setChatState('idle')
}

function setSearchingUI(showCard = false) {
  hasPeerMeta = false
  pendingConnected = false
  renderStatus(STATUS_SEARCHING)
  if ($mobileSearchStatus) $mobileSearchStatus.textContent = 'Searching for a partner in India'
  setStartCardVisible(showCard)
  $sendBtn.disabled = true
  $input.value = ''
  $input.readOnly = true
  setMessageMediaControls(false)
  setDesktopNavConnected(false)
  setChatState('searching')
}

function setConnectedUI() {
  if (isMobileVideo()) {
    if ($msgs) $msgs.innerHTML = ''
  } else {
    renderStatus(STATUS_CONNECTED)
  }
  if ($mobileSearchStatus) $mobileSearchStatus.textContent = ''
  setStartCardVisible(false)
  $sendBtn.disabled = false
  $input.readOnly = false
  setMessageMediaControls(true)
  setDesktopNavConnected(true)
  renderPeerMetaSummary(currentPeerId)
  setChatState('connected')
}

function canShowConnectedUI() {
  const rtcReady = !!pc && pc.iceConnectionState !== 'failed' && pc.connectionState !== 'failed'
  return ws?.readyState === WebSocket.OPEN && hasPeerMeta && !!currentPeerId && rtcReady
}

function stopMatching() {
  resetBlurPreview()
  ModerationEngine.endSession()
  ws?.emit('pauseMatching')
  ws?.emit('disconnect')
  if (pc) {
    pc.close()
    pc = null
  }
  setDisconnectedUI(true)
}

async function startMatching() {
  if (window._banStatePromise) {
    const banInfo = await window._banStatePromise
    if (banInfo?.banned) {
      showBanBanner(banInfo)
      return
    }
  } else if (window._banState?.banned) {
    showBanBanner(window._banState)
    return
  }
  isMatchingActive = true

  // Phase 3: initialize camera on first user-triggered match
  if (!ls) {
    const stream = await initCameraAndFilters()
    if (!stream) {
      console.warn('[Startup] Cannot start matching — camera not available')
      setDisconnectedUI(true)
      return
    }
  }

  ws.emit('resumeMatching')
  setMatchingControls(true)
  await initializeConnection()
}

function resetEscConfirmation() {
  if (escConfirmationTimeout) {
    clearTimeout(escConfirmationTimeout)
    escConfirmationTimeout = null
  }
  escConfirmationActive = false
}

function configureChat() {
  // On mobile, focusing the input on load can force the chat pane open.
  // Only focus when the chat pane is actually visible (desktop by default).
  if (!isMobileVideo()) $input?.focus()

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (!escConfirmationActive) {
        // First press: show confirmation
        escConfirmationActive = true
        console.log('Press ESC again to confirm going to next')
        // Show alert or console message
        if ($input) {
          const originalPlaceholder = $input.placeholder
          $input.placeholder = 'Press ESC again to confirm...'
          escConfirmationTimeout = setTimeout(() => {
            resetEscConfirmation()
            $input.placeholder = originalPlaceholder
          }, 3000)
        }
      } else {
        // Second press: trigger next button
        resetEscConfirmation()
        $deskNextBtn?.click() || $skipBtn?.click()
      }
      e.preventDefault()
    }
  })
  $input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') {
      clearInterval(timeout)
      ws?.emit('typing', false)
      $sendBtn.click()
      return e.preventDefault()
    }
    ws?.emit('typing', true)
  })
  $input.addEventListener('keyup', function (e) {
    clearInterval(timeout)
    timeout = setTimeout(() => {
      ws?.emit('typing', false)
    }, debounceTime)
  })
}

// hide loader when video connected
$videoPeer.addEventListener('play', () => {
  $loader.style.display = 'none'
})

const initializeConnection = async () => {
  hasPeerMeta = false
  pendingConnected = false
  ws.emit('setMatchingPreferences', matchingPreferences)
  setSearchingUI(false)

  const iceConfig = {
    iceServers: [
      {
        urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'],
      },
    ],
  }

  pc = new RTCPeerConnection(iceConfig)
  pc.sentDescription = false

  pc.onicecandidate = (e) => {
    if (!e.candidate) return

    if (!pc.sentRemoteDescription) {
      pc.sentRemoteDescription = true
      console.log(JSON.stringify(pc.localDescription))
      ws.emit('description', pc.localDescription)
    }
    console.log(JSON.stringify(e.candidate))
    ws.emit('iceCandidate', e.candidate)
  }

  pc.oniceconnectionstatechange = async function () {
    if (
      pc.iceConnectionState === 'disconnected' ||
      pc.iceConnectionState === 'closed'
    ) {
      console.log(pc.iceConnectionState)
      pc.close()
      pc = null
    }
  }

  const rs = new MediaStream()

  $videoPeer.srcObject = rs
  $loader.style.display = 'inline-block' // show loader

  if (!ls) {
    const stream = await ensureLocalStream()
    if (!stream) {
      console.warn('initializeConnection aborted because local stream could not be obtained')
      setDisconnectedUI(true)
      return
    }
  }

  const audioTracks = ls?.getAudioTracks() ?? []
  // Send FILTERED video to stranger (with mask visible to them)
  const activeTrack = faceFilterInstance
    ? faceFilterInstance.getFilteredStream()?.getVideoTracks()[0]
    : ls?.getVideoTracks()[0]

  audioTracks.forEach((track) => {
    if (ls) pc.addTrack(track, ls)
  })

  if (activeTrack) {
    console.log('adding track')
    pc.addTrack(activeTrack, ls)
  }

  pc.ontrack = (event) => {
    console.log('received track')
    event.streams[0].getTracks().forEach((track) => {
      rs.addTrack(track)
    })
    console.log('[BlurPreview] remote stream attached')
    enableBlurPreview()

    // ── Phase 4: lazy-load AI after first peer connection ──
    if (!_aiLoadTriggered) {
      _aiLoadTriggered = true
      console.log('[Startup] Phase 4: loading AI resources after peer connection...')
      loadAIResourcesAfterConnection()
    }

    // Start moderation session on remote stream
    ModerationEngine.endSession() // clean any previous
    // Small delay to let the video element start playing AND AI to load
    setTimeout(() => {
      if ($videoPeer && $videoPeer.srcObject) {
        ModerationEngine.startSession($videoPeer, {
          onAutoSkip: () => $skipBtn?.click()
        })
      }
    }, 1500)
  }

  ws.emit('peopleOnline')
  ws.emit('match', {
    data: 'video',
    interests: matchingPreferences.interests,
    filters: {
      gender: matchingPreferences.gender,
      country: matchingPreferences.country
    }
  })
}

function startCallTimer() {
  callStartedAt = Date.now()
  clearInterval(callTimerInterval)
  callTimerInterval = setInterval(() => {
    const elapsed = Math.floor((Date.now() - callStartedAt) / 1000)
    const mm = String(Math.floor(elapsed / 60)).padStart(2, '0')
    const ss = String(elapsed % 60).padStart(2, '0')
    if ($callTimer) $callTimer.textContent = `${mm}:${ss}`
  }, 1000)
}

function stopCallTimer() {
  clearInterval(callTimerInterval)
  callTimerInterval = null
  if ($callTimer) $callTimer.textContent = '00:00'
}

$skipBtn.addEventListener('click', async () => {
  isMatchingActive = true
  setMatchingControls(true)
  setStartCardVisible(false)
  resetBlurPreview()
  ModerationEngine.endSession()
  ws.emit('disconnect')
  if (pc) {
    pc.close()
    pc = null
  }
  clearChatUI()
  stopCallTimer()
  await initializeConnection()
})

$muteBtn?.addEventListener('click', () => {
  if (!ls) return
  const audioTrack = ls.getAudioTracks()[0]
  if (!audioTrack) return
  audioTrack.enabled = !audioTrack.enabled
  $muteBtn.textContent = audioTrack.enabled ? 'Mute' : 'Unmute'
  const micNavBtn = $('#mic-nav-btn')
  if (micNavBtn) micNavBtn.textContent = audioTrack.enabled ? 'Mic' : 'Unmute'
})

$cameraBtn?.addEventListener('click', () => {
  if (!ls) return
  const videoTrack = ls.getVideoTracks()[0]
  if (!videoTrack) return
  videoTrack.enabled = !videoTrack.enabled
  $cameraBtn.textContent = videoTrack.enabled ? 'Camera Off' : 'Camera On'
  const cameraNavBtn = $('#camera-nav-btn')
  if (cameraNavBtn) cameraNavBtn.textContent = videoTrack.enabled ? 'Camera' : 'Cam On'
})

$reconnectBtn?.addEventListener('click', async () => {
  // Use proper reconnect-last socket event instead of just re-matching
  if (!ws || ws.readyState !== WebSocket.OPEN) return
  resetBlurPreview()
  ModerationEngine.endSession()
  ws.emit('disconnect')
  if (pc) { pc.close(); pc = null }
  stopCallTimer()
  renderStatus('Reconnecting to last stranger...')
  if ($mobileSearchStatus) $mobileSearchStatus.textContent = 'Reconnecting...'
  setChatState('searching')
  ws.emit('reconnectLast', { chatType: 'video' })
  // Timeout fallback: if no response in 5s, start fresh
  setTimeout(() => {
    if (chatState === 'searching' && !ws.peer) {
      initializeConnection()
    }
  }, 5000)
})

$pauseBtn?.addEventListener('click', async () => {
  // ── Desktop: original behaviour ──
  if (isMatchingActive) {
    stopMatching()
    return
  }
  await saveMatchingPreferencesFromForm()
  await startMatching()
})

$resumeBtn?.addEventListener('click', async () => {
  await startMatching()
})

// Also update the match-controls button to toggle
$('#pause-match-btn')?.addEventListener('click', () => {
  stopMatching()
})
$('#start-match-btn')?.addEventListener('click', async () => {
  await saveMatchingPreferencesFromForm()
  await startMatching()
})
$topStartStopBtn?.addEventListener('click', () => $pauseBtn?.click())
$startChatCardBtn?.addEventListener('click', async () => {
  await saveMatchingPreferencesFromForm()
  await startMatching()
})
$deskStartBtn?.addEventListener('click', async () => {
  await saveMatchingPreferencesFromForm()
  await startMatching()
})
$deskStopBtn?.addEventListener('click', () => {
  stopMatching()
})
$deskNextBtn?.addEventListener('click', () => $skipBtn?.click())
$deskBackBtn?.addEventListener('click', () => $reconnectBtn?.click())

const syncDesktopAndCardFilters = (source) => {
  if (source === 'desktop') {
    if ($matchingGender && $desktopGenderFilter) $matchingGender.value = $desktopGenderFilter.value
    if ($matchingCountry && $desktopCountryFilter) $matchingCountry.value = $desktopCountryFilter.value
  } else {
    if ($desktopGenderFilter && $matchingGender) $desktopGenderFilter.value = $matchingGender.value
    if ($desktopCountryFilter && $matchingCountry) $desktopCountryFilter.value = $matchingCountry.value
  }
  renderPeerMetaSummary()
}

$desktopGenderFilter?.addEventListener('change', async () => {
  syncDesktopAndCardFilters('desktop')
  await saveMatchingPreferencesFromForm()
})
$desktopCountryFilter?.addEventListener('change', async () => {
  syncDesktopAndCardFilters('desktop')
  await saveMatchingPreferencesFromForm()
})
$matchingGender?.addEventListener('change', () => syncDesktopAndCardFilters('card'))
$matchingCountry?.addEventListener('change', () => syncDesktopAndCardFilters('card'))
$gifBtn?.addEventListener('click', () => {
  if (!canSendToPeer()) return
  openGifSearchModal({
    onPick: (gifUrl) => {
      if (!gifUrl || !canSendToPeer()) return
      ws.emit('message', { type: 'gif', content: gifUrl })
      const msgE = document.createElement('div')
      msgE.className = 'message'
      msgE.innerHTML = `<span class="you">You:</span> <img src="${esc(gifUrl)}" alt="gif" style="max-width:220px;border-radius:8px;" />`
      $msgs.appendChild(msgE)
      scrollMessagesToLatest()
    }
  })
})

$emojiBtn?.addEventListener('click', (e) => {
  e.preventDefault()
  if (!canSendToPeer()) return
  toggleEmojiPicker($emojiBtn, $input)
})

function emitLiveReaction(emoji) {
  if (!canSendToPeer()) return
  if (!isLiveReactionEmoji(emoji) || !$reactionFloatLayer) return
  spawnFloatingReaction($reactionFloatLayer, emoji)
  ws.emit('peerReaction', { emoji })
}

$('#skip-match-btn')?.addEventListener('click', () => $skipBtn?.click())
$('#next-btn')?.addEventListener('click', () => $skipBtn?.click())
$('#reconnect-match-btn')?.addEventListener('click', () => $reconnectBtn?.click())
$('#back-btn')?.addEventListener('click', () => $reconnectBtn?.click())
$mobileReportBtn?.addEventListener('click', showFlagMenu)
$sendBtn.addEventListener('click', () => {
  const msg = $input.value.trim()
  if (!msg) return

  const msgE = document.createElement('div')
  msgE.className = 'message'
  msgE.innerHTML = `<span class="you">You:</span> ${esc(msg)}`

  $msgs.appendChild(msgE)
  scrollMessagesToLatest()
  $input.value = ''

  ws.emit('message', esc(msg))
})

// ── Socket event handlers (wired in initSocket → wireSocketHandlers) ──
function wireSocketHandlers() {

ws.register('begin', async () => {
  const offer = await pc.createOffer()
  await pc.setLocalDescription(offer)
})

ws.register('peopleOnline', async (data) => {
  if ($peopleOnline) {
    $peopleOnline.innerHTML = base + noise + +data
  }
})


ws.register('connected', async (data) => {
  pendingConnected = true
  if (!canShowConnectedUI()) {
    setSearchingUI(false)
    return
  }
  pendingConnected = false
  setConnectedUI()
  startCallTimer()
})

ws.register('message', async (msg) => {
  if (!msg) return

  const msgE = document.createElement('div')
  msgE.className = 'message'
  if (typeof msg === 'object' && msg.type === 'gif') {
    msgE.innerHTML = `<span class="strange">Stranger:</span> <img src="${esc(String(msg.content || ''))}" alt="gif" style="max-width:220px;border-radius:8px;" />`
  } else {
    msgE.innerHTML = `<span class="strange">Stranger:</span> ${esc(typeof msg === 'object' ? msg.content : msg)}`
  }

  $msgs.appendChild(msgE)
  scrollMessagesToLatest()
})

ws.register('peerReaction', (data) => {
  const emoji = data?.emoji
  if (!isLiveReactionEmoji(emoji) || !$reactionFloatLayer) return
  spawnFloatingReaction($reactionFloatLayer, emoji)
})

ws.register('iceCandidate', async (data) => {
  // TODO: add a queueing mechanism to ensure remoteDescription is
  // set before adding ice candidate
  await pc.addIceCandidate(data)
})

ws.register('description', async (data) => {
  await pc.setRemoteDescription(data)
  if (!pc.localDescription) {
    const answer = await pc.createAnswer()
    await pc.setLocalDescription(answer)
  }
})

ws.register('typing', async (isTyping) => {
  $typing.style.display = isTyping ? 'block' : 'none'
  scrollMessagesToLatest()
})

ws.register('disconnect', async () => {
  console.log('received disconnect request')
  resetBlurPreview()
  ModerationEngine.endSession()
  if (pc) {
    pc.close()
    pc = null
  }
  setDisconnectedUI(true)
})

ws.register('reconnectResult', (data) => {
  if (!data?.success) {
    const reasons = {
      no_previous_peer: 'No previous stranger found.',
      peer_unavailable: 'Last stranger is no longer online.',
      blocked: 'Cannot reconnect with this user.',
      not_authenticated: 'Please sign in to reconnect.'
    }
    renderStatus(reasons[data?.reason] || 'Reconnect failed.')
    if ($mobileSearchStatus) $mobileSearchStatus.textContent = ''
    setChatState('idle')
    return
  }
  // Success handled by peerMeta + connected events
})

ws.register('peerFaceHidden', (data) => {
  // Handler removed - moderation system removed
})

ws.register('peerMeta', (data) => {
  currentPeerId = data?.userId || null
  currentPeerProfile = data?.profile || null
  hasPeerMeta = !!currentPeerId
  if ($peerUserPill) {
    $peerUserPill.textContent = `Stranger #${currentPeerId || '----'} · 🌐 Online`
  }
  renderPeerMetaSummary(currentPeerId)

  // Add Friend buttons (mobile + desktop)
  const addBtns = [document.getElementById('video-add-friend-btn'), document.getElementById('desktop-add-friend-btn')]
  addBtns.forEach(btn => {
    if (!btn || !window.PCSocial) return
    if (currentPeerId) {
      btn.style.display = ''
      btn.disabled = false
      btn.classList.remove('sent', 'friends')
      if (isMobileAddFriendBtn(btn)) {
        btn.className = 'add-friend-btn mobile-premium-peer-bar__add'
        syncMobileAddFriendBtn(btn)
      } else {
        btn.textContent = '+ Add'
        btn.className = 'add-friend-btn'
      }
      btn.onclick = async () => {
        await PCSocial.addFriend(currentPeerId, btn)
        addBtns.forEach(b => {
          if (!b || b === btn) return
          b.classList.add('sent')
          b.disabled = true
          if (isMobileAddFriendBtn(b)) syncMobileAddFriendBtn(b)
          else b.textContent = '✓ Sent'
        })
        if (isMobileAddFriendBtn(btn)) syncMobileAddFriendBtn(btn)
      }
      PCSocial.checkFriendStatus(currentPeerId, btn).then(() => {
        if (isMobileAddFriendBtn(btn)) syncMobileAddFriendBtn(btn)
      })
    } else {
      btn.style.display = 'none'
    }
  })

  if (pendingConnected && canShowConnectedUI()) {
    pendingConnected = false
    setConnectedUI()
    startCallTimer()
  }
})
function showWarningToast(message) {
  const toast = document.createElement('div')
  toast.style.cssText = 'position:fixed;top:20px;left:50%;transform:translateX(-50%);z-index:99998;background:#f39c12;color:#000;padding:14px 28px;border-radius:12px;font-size:14px;font-weight:600;box-shadow:0 4px 20px rgba(0,0,0,0.3);animation:slideDown 0.3s ease;max-width:440px;text-align:center;'
  toast.textContent = '⚠️ ' + (message || 'You have received a warning from a moderator.')
  document.body.appendChild(toast)
  setTimeout(() => { toast.style.opacity = '0'; toast.style.transition = 'opacity 0.5s'; setTimeout(() => toast.remove(), 500) }, 6000)
}

// Real-time moderation enforcement
ws.register('moderation', (data) => {
  if (!data?.action) return
  handleModerationEvent(data, {
    onBanned: (banData) => {
      stopMatching()
    },
    onUnbanned: () => {
      // Ban has expired or been lifted
    },
    onWarning: (message) => {
      showWarningToast(message)
    }
  })
})

ws.register('peerBanned', (data) => {
  stopMatching()
  showWarningToast(data.message || 'Your partner has been disconnected.')
})

ws.register('forceDisconnect', (data) => {
  stopMatching()
  const msg = data?.message || 'You have been disconnected by a moderator.'
  showWarningToast(msg)
})

} // end wireSocketHandlers()

async function toggleLoveForPeer() {
  if (!currentPeerId) return
  const sessionId = localStorage.getItem('sessionId') || sessionStorage.getItem('sessionId')
  try {
    const res = await fetch(`/api/users/${encodeURIComponent(currentPeerId)}/love`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${sessionId}` }
    })
    const data = await res.json()
    if (!data?.success) return
    currentPeerProfile = {
      ...(currentPeerProfile || {}),
      loveCount: data.count,
      lovedByViewer: !!data.loved
    }
    if ($loveCount) $loveCount.textContent = data.count
    if ($desktopLoveCount) $desktopLoveCount.textContent = data.count
    $loveBtn?.classList.toggle('is-loved', !!data.loved)
    $desktopLoveBtn?.classList.toggle('is-loved', !!data.loved)
    $loveBtn?.classList.add('love-pop')
    $desktopLoveBtn?.classList.add('love-pop')
    setTimeout(() => {
      $loveBtn?.classList.remove('love-pop')
      $desktopLoveBtn?.classList.remove('love-pop')
    }, 220)
  } catch (error) {
    console.error('Love score update failed:', error)
  }
}

$loveBtn?.addEventListener('click', toggleLoveForPeer)
$desktopLoveBtn?.addEventListener('click', toggleLoveForPeer)

function setupPremiumUI() {
  const openMap = [
    ['settings-btn', 'settings-modal']
  ]
  openMap.forEach(([btnId, modalId]) => {
    const btn = document.getElementById(btnId)
    const modal = document.getElementById(modalId)
    if (!btn || !modal) return
    btn.addEventListener('click', () => modal.classList.add('active'))
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.classList.remove('active')
    })
  })

  $('#desk-reactions-btn')?.addEventListener('click', (ev) => {
    ev.stopPropagation()
    if (!canSendToPeer()) return
    const btn = $('#desk-reactions-btn')
    if (btn) openReactionTray(btn, { onSelect: emitLiveReaction })
  })
  $('#reactions-nav-btn')?.addEventListener('click', (ev) => {
    ev.stopPropagation()
    if (!canSendToPeer()) return
    const btn = $('#reactions-nav-btn')
    if (btn) openReactionTray(btn, { onSelect: emitLiveReaction })
  })
  $('#camera-nav-btn')?.addEventListener('click', () => $cameraBtn?.click())
  $('#mic-nav-btn')?.addEventListener('click', () => $muteBtn?.click())
  $('#desktop-settings-btn')?.addEventListener('click', () => $('#settings-modal')?.classList.add('active'))
  $('#desktop-effects-btn')?.addEventListener('click', () => {
    const container = document.getElementById('filter-controls-container')
    if (!container) return
    toggleFilterUI(!container.classList.contains('visible'))
  })
  $('#switch-camera-btn')?.addEventListener('click', () => alert('Switch camera in progress.'))
  $('#camera-toggle-btn')?.addEventListener('click', () => $cameraBtn?.click())
  $('#mic-toggle-btn')?.addEventListener('click', () => $muteBtn?.click())
  $('#audio-toggle-btn')?.addEventListener('click', () => alert('Audio output toggle coming soon.'))
  $('#chat-settings-btn')?.addEventListener('click', () => alert('Chat settings panel coming soon.'))
  $('#unlock-btn')?.addEventListener('click', () => alert('Premium unlock flow coming soon.'))

  // ═══════════════════════════════════════════════════════════════
  // Mobile panel manager — only ONE panel open at a time
  // Panels: 'chat' | 'mask' | null (none)
  let activePanel = null // 'chat' | 'mask' | null
  let isChatOpen = false
  let isFilterOpen = false

  function updateMobileOverlayControls() {
    document.body.classList.toggle('mobile-overlay-open', isChatOpen || isFilterOpen)
  }

  function setMobilePanel(panel) {
    if (!isMobileVideo()) return

    const opening = activePanel !== panel
    activePanel = opening ? panel : null
    isChatOpen = activePanel === 'chat'
    isFilterOpen = activePanel === 'mask'

    if (isChatOpen) {
      document.body.classList.remove('chat-panel-off')
      $input?.focus()
    } else {
      document.body.classList.add('chat-panel-off')
    }

    if (isFilterOpen) {
      document.body.classList.add('mask-panel-open')
      toggleFilterUI(true)
    } else {
      document.body.classList.remove('mask-panel-open')
      toggleFilterUI(false)
    }

    document.body.classList.toggle('panel-open', activePanel !== null)
    updateMobileOverlayControls()
  }

  $('#effects-btn')?.addEventListener('click', () => {
    if (isMobileVideo()) {
      setMobilePanel('mask')
    } else {
      // Desktop: just toggle filter UI
      const container = document.getElementById('filter-controls-container')
      if (container) {
        toggleFilterUI(!container.classList.contains('visible'))
      }
    }
  })

  $('#pause-nav-btn')?.addEventListener('click', async () => {
    switch (chatState) {
      case 'idle':
        await saveMatchingPreferencesFromForm()
        await startMatching()
        return
      case 'searching':
      case 'connected':
        setChatState('confirming')
        return
      case 'confirming':
        stopMatching()
        return
    }
  })

  $('#chat-nav-btn')?.addEventListener('click', () => {
    if (isMobileVideo()) {
      setMobilePanel('chat')
    } else {
      document.body.classList.toggle('chat-panel-off')
      if (!document.body.classList.contains('chat-panel-off')) {
        $input?.focus()
      }
    }
  })
}

// ── Phase 3: camera initialization (deferred to user action) ──
async function initCameraAndFilters() {
  if (_cameraInitialized) return ls
  _cameraInitialized = true
  console.log('[Startup] Phase 3: initializing camera...')

  try {
    ls = await navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: 640, max: 640 },
        height: { ideal: 480, max: 480 },
        frameRate: { ideal: 30, max: 30 }
      },
      audio: true,
    })

    const videoRawLocal = $('#video-raw-local')
    const filterCanvas = $('#filter-canvas')

    if (videoRawLocal && filterCanvas) {
      // Hide filter canvas to avoid double rendering
      filterCanvas.style.position = 'absolute'
      filterCanvas.style.width = '1px'
      filterCanvas.style.height = '1px'
      filterCanvas.style.opacity = '0'
      filterCanvas.style.pointerEvents = 'none'

      faceFilterInstance = await setupFaceFilter(ls, videoRawLocal, filterCanvas)

      setupFilterControls((type) => {
        if (!faceFilterInstance) return

        // Just set the filter type - the faceFilter handles stream internally
        faceFilterInstance.setFilterType(type)

        // Update local display so user sees the effect
        const videoSelf = $('#video-self')
        if (videoSelf) {
          // Always use the filtered stream (which handles both filtered and unfiltered)
          const stream = faceFilterInstance.getFilteredStream()
          if (stream && videoSelf.srcObject !== stream) {
            videoSelf.srcObject = stream
            videoSelf.play().catch(e => console.error('videoSelf play error:', e))
          }
        }

        // Replace track in WebRTC connection if already connected
        // Send FILTERED video to stranger (with mask)
        if (pc && pc.connectionState === 'connected') {
          const filteredTrack = faceFilterInstance?.getFilteredStream()?.getVideoTracks()[0]
          if (filteredTrack) {
            const senders = pc.getSenders()
            const videoSender = senders.find(s => s.track?.kind === 'video')
            if (videoSender) {
              videoSender.replaceTrack(filteredTrack).catch(e => console.error('Track replace error:', e))
              console.log('Replaced video track with filtered stream')
            }
          }
        }
      })
    } else {
      faceFilterInstance = null
    }

    // Set up self-view with RAW video (no mask - mask goes to stranger)
    const videoSelf = $('#video-self')
    if (videoSelf) {
      videoSelf.srcObject = ls
      videoSelf.play().catch(e => console.error('videoSelf play error:', e))
    }

    console.log('[Startup] Phase 3 complete: camera ready')
    return ls
  } catch (e) {
    _cameraInitialized = false // allow retry
    alert('This website needs video and audio permission to work correctly')
    return null
  }
}

// ── Phase 4: lazy AI resource loading (after first peer connection) ──
async function loadAIResourcesAfterConnection() {
  if (_aiInitialized) return
  _aiInitialized = true

  try {
    const aiLoaded = await loadAllAI()
    console.log('[Startup] Phase 4: AI resources loaded:', aiLoaded)

    // Initialize moderation engine now that AI is available
    await ModerationEngine.init()
    console.log('[Startup] Phase 4: Moderation engine initialized')

    // Start local NSFW monitor on the self-preview video
    const videoSelf = $('#video-self')
    if (videoSelf) {
      ModerationEngine.startLocalMonitor(videoSelf)
    }
  } catch (e) {
    _aiInitialized = false // allow retry
    console.warn('[Startup] Phase 4: AI init failed (non-critical):', e)
  }
}

// ── UI setup (synchronous — no network, no camera) ──
configureChat()
setupPremiumUI()
setupInterestChipInput()
renderSelfIdentity()
document.body.classList.add('chat-panel-off')
updateMobileArrowControls()
window.addEventListener('resize', updateMobileArrowControls)

// Wire moderation report/block buttons
const $warnReport = document.getElementById('warn-report-btn')
const $warnBlock = document.getElementById('warn-block-btn')

function openReportModal() {
  if (!currentPeerId) return alert('No active stranger to report.')
  window.ReportModal.open(currentPeerId, 'video')
}

async function handleBlock() {
  if (!currentPeerId) return
  const sid = localStorage.getItem('sessionId') || sessionStorage.getItem('sessionId')
  await fetch('/api/block-user', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sid}` },
    body: JSON.stringify({ userId: currentPeerId })
  })
  // Store blocked user locally
  const blockedUsers = JSON.parse(localStorage.getItem('blockedUsers') || '[]')
  if (!blockedUsers.includes(currentPeerId)) {
    blockedUsers.push(currentPeerId)
    localStorage.setItem('blockedUsers', JSON.stringify(blockedUsers))
  }
  // Disconnect and move to next stranger
  resetBlurPreview()
  ModerationEngine.endSession()
  ws.emit('disconnect')
  if (pc) { pc.close(); pc = null }
  await initializeConnection()
}

function closeFlagPopups() {
  document.querySelectorAll('.flag-modal-backdrop').forEach((node) => node.remove())
}

function createFlagPopup(title, body) {
  closeFlagPopups()
  const backdrop = document.createElement('div')
  backdrop.className = 'flag-modal-backdrop'
  const modal = document.createElement('div')
  modal.className = 'flag-modal'
  const heading = document.createElement('h2')
  heading.textContent = title
  modal.appendChild(heading)
  body(modal, backdrop)
  backdrop.appendChild(modal)
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) closeFlagPopups()
  })
  document.body.appendChild(backdrop)
}

function showFlagMenu() {
  if (!currentPeerId) return alert('No active stranger to report or block.')
  createFlagPopup('Report User', (modal) => {
    const report = document.createElement('button')
    report.type = 'button'
    report.className = 'flag-modal-option'
    report.textContent = '🚩 Report'
    report.addEventListener('click', () => {
      closeFlagPopups()
      openReportModal()
    })

    const block = document.createElement('button')
    block.type = 'button'
    block.className = 'flag-modal-option danger'
    block.textContent = '🚫 Block this user'
    block.addEventListener('click', async () => {
      closeFlagPopups()
      await handleBlock()
    })

    modal.append(report, block)
  })
}

$peerFlagBtn?.addEventListener('click', showFlagMenu)
$mobileReportBtn?.removeEventListener('click', showFlagMenu)
$mobileReportBtn?.addEventListener('click', showFlagMenu)

// Also update existing warning buttons to use the same handlers
$warnReport?.addEventListener('click', openReportModal)
$warnBlock?.addEventListener('click', handleBlock)



// ── Deferred startup orchestration ──────────────────────────
//
// Phase 2: connect socket + load preferences (after first paint)
// Phase 3+4: deferred to user click (startMatching)
//
// We use requestAnimationFrame to ensure the UI has painted before
// starting any async work. This prevents the "blank screen" feeling.
requestAnimationFrame(async () => {
  // Phase 2: socket + preferences
  await initSocket()
  await populateCountries()
  await loadMatchingPreferences()
  syncDesktopAndCardFilters('card')
  setDisconnectedUI(true)
  scrollMessagesToLatest(true)
  console.log('[Startup] Phase 2 complete: UI interactive')

  // Start camera immediately on page load
  initCameraAndFilters().catch(e => console.error('[Startup] Failed to auto-start camera:', e))

  // Pre-warm AI resources during idle time (non-blocking)
  warmUpWhenIdle()
})

// Expose debug access on window for development
window.__modDebug = () => ModerationEngine.getDebug()

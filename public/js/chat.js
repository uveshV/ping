import { createSocket } from './socket.js'
import { checkAndApplyBanState, handleModerationEvent, showBanBanner, hideBanBanner } from './ban-ui.js'
import { ensureOnboardingComplete } from './onboarding.js'
import {
  fillCountryIsoMapFromCountriesList,
  mountPeerFlag,
  peerCountryToIso2,
  peerPlaceSubtitle
} from './peer-display-utils.js'
import { toggleEmojiPicker, openGifSearchModal, closeAnyEmojiPicker } from './pingchat-media-widgets.js'

const $ = (x) => document.querySelector(x)
const esc = (x) => {
  const txt = document.createTextNode(x)
  const p = document.createElement('p')
  p.appendChild(txt)
  return p.innerHTML
}

await ensureOnboardingComplete()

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

const ws = await createSocket()
const debounceTime = 1000
let base = Math.floor(Math.random() * 50 + 30)
const noise = Math.floor(Math.random() * 10 - 5)

if (!sessionStorage.getItem('peopleOnline')) {
  sessionStorage.setItem('peopleOnline', base)
} else {
  base = +sessionStorage.getItem('peopleOnline')
}

let timeout

const $peopleOnline = $('#peopleOnline p span')
const $skipBtn = $('#skip-btn')
const $pauseBtn = $('#pause-btn')
const $resumeBtn = $('#resume-btn')
const $reconnectBtn = $('#reconnect-btn')
const $gifBtn = $('#gif-btn')
const $emojiBtn = $('#emoji-btn')
const $voiceBtn = $('#voice-btn')
const $sendBtn = $('#send-btn')
const $msgs = $('#messages')
const $msgArea = $('#message-area')
const $typing = $('#typing')
const $input = $('#message-input')
const $peerUserPill = $('#peer-user-pill')
const $startChatCard = $('#start-chat-card')
const $startChatCardBtn = $('#start-chat-card-btn')
const $topStartStopBtn = $('#top-start-stop-btn')
const $deskStartBtn = $('#desk-start-btn')
const $deskStopBtn = $('#desk-stop-btn')
const $deskNextBtn = $('#desk-next-btn')
const $deskBackBtn = $('#desk-back-btn')
const $topGirlsBtn = $('#top-girls-btn')
const $desktopGenderFilter = $('#desktop-gender-filter')
const $desktopCountryFilter = $('#desktop-country-filter')
const $matchingGender = $('#matching-gender')
const $matchingCountry = $('#matching-country')
const $matchingInterests = $('#matching-interests')
const $selectedInterestChips = $('#selected-interest-chips')
const $suggestedInterestChips = $('#suggested-interest-chips')
const $interestCount = $('#interest-count')
const $textPeerOverlay = $('#text-peer-overlay')
const $textPeerFlag = $('#text-peer-flag')
const $textPeerCountry = $('#text-peer-country')
const $textFlagBtn = $('#text-flag-btn')
const AUTO_SCROLL_BOTTOM_THRESHOLD = 48
let shouldStickToLatest = true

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

let currentPeerId = null
let currentPeerProfile = null
let recorder
let recordChunks = []
let isMatchingActive = true
const STATUS_SEARCHING = 'Searching for a partner...'
const STATUS_DISCONNECTED = 'Disconnected. Press "start" to rejoin chat.'
const STATUS_CONNECTED = 'You are now talking to a random stranger'
let matchingPreferences = {
  gender: 'everyone',
  country: 'any',
  interests: []
}
let selectedInterests = []
let hasPeerMeta = false
let pendingConnected = false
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
  const interests = $matchingInterests ? normalizeInterests($matchingInterests.value) : []
  return {
    gender: ($matchingGender?.value || 'everyone').toLowerCase(),
    country: ($matchingCountry?.value || 'any').toLowerCase(),
    interests: interests
  }
}

function setMatchingFormValues(preferences = {}) {
  const gender = String(preferences.gender || 'everyone').toLowerCase()
  const country = String(preferences.country || 'any').toLowerCase()
  const interests = normalizeInterests(preferences.interests || [])
  if ($matchingGender) $matchingGender.value = gender
  if ($matchingCountry) $matchingCountry.value = country
  if ($matchingInterests) $matchingInterests.value = interests.join(', ')
}

async function populateCountries() {
  if (!$matchingCountry) return
  const res = await fetch('/api/countries')
  const data = await res.json()
  if (!data?.success || !Array.isArray(data.countries)) return
  fillCountryIsoMapFromCountriesList(data.countries)
  $matchingCountry.innerHTML = '<option value="any">Any country</option>'
  data.countries.forEach((country) => {
    const option = document.createElement('option')
    option.value = String(country.code || '').toLowerCase()
    option.textContent = country.name
    $matchingCountry.appendChild(option)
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

function clearChatUI() {
  // clear messages
  $msgs.innerHTML = ''
  // hide typing indicator
  $typing.style.display = 'none'
  // clear input
  $input.value = ''
  // clear peer user pill
  if ($peerUserPill) $peerUserPill.textContent = 'Stranger · Offline'
  // reset current peer id
  currentPeerId = null
  currentPeerProfile = null
  renderTextPeerOverlay()
}

function renderTextPeerOverlay() {
  if (!$textPeerOverlay) return
  if (!currentPeerId || !currentPeerProfile) {
    $textPeerOverlay.classList.add('hidden')
    return
  }
  const iso = peerCountryToIso2(currentPeerProfile.country)
  const alt = String(currentPeerProfile.country || '').trim()
  mountPeerFlag($textPeerFlag, iso, alt)
  if ($textPeerCountry) $textPeerCountry.textContent = peerPlaceSubtitle(currentPeerProfile)
  $textPeerOverlay.classList.remove('hidden')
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
  document.body.classList.toggle('chat-closed', show)
}

function setMatchingControls(isMatching) {
  const label = isMatching ? 'Stop' : 'Start'
  if ($pauseBtn) {
    $pauseBtn.textContent = label
    $pauseBtn.style.display = 'inline-block'
  }
  if ($resumeBtn) {
    $resumeBtn.style.display = 'none'
  }
  const $pauseMatchBtn = $('#pause-match-btn')
  if ($pauseMatchBtn) {
    $pauseMatchBtn.textContent = label
  }
  if ($topStartStopBtn) {
    $topStartStopBtn.textContent = label
    $topStartStopBtn.classList.toggle('is-stop', isMatching)
  }
  if ($deskStartBtn) {
    $deskStartBtn.classList.toggle('hidden-control', isMatching)
  }
  if ($deskStopBtn) {
    $deskStopBtn.classList.remove('hidden-control')
    $deskStopBtn.disabled = false
  }
  if ($deskBackBtn) {
    $deskBackBtn.classList.toggle('hidden-control', !isMatching)
  }
  if ($deskNextBtn) {
    $deskNextBtn.classList.toggle('hidden-control', !isMatching)
  }
  const mobileBackBtn = document.getElementById('back-btn')
  if (mobileBackBtn) {
    mobileBackBtn.classList.toggle('hidden-control', !isMatching)
  }
  const mobileNextBtn = document.getElementById('next-btn')
  if (mobileNextBtn) {
    mobileNextBtn.classList.toggle('hidden-control', !isMatching)
  }
}

function setDesktopNavConnected(connected) {
  // Navigation buttons visibility handled by setMatchingControls now
}

function canSendToPeer() {
  return $sendBtn && !$sendBtn.disabled
}

function setMessageMediaControls(enabled) {
  if ($gifBtn) $gifBtn.disabled = !enabled
  if ($emojiBtn) $emojiBtn.disabled = !enabled
  if (!enabled) closeAnyEmojiPicker()
}

function setDisconnectedUI(showCard = true) {
  hasPeerMeta = false
  pendingConnected = false
  clearChatUI()
  renderStatus(STATUS_DISCONNECTED)
  setStartCardVisible(showCard)
  $sendBtn.disabled = true
  $input.readOnly = true
  setMessageMediaControls(false)
  isMatchingActive = false
  setMatchingControls(false)
  // Remove connected class for mobile button visibility
  document.body.classList.remove('connected')
  // Reset stop confirmation state
  resetStopConfirmation()
}

function setSearchingUI(showCard = false) {
  hasPeerMeta = false
  pendingConnected = false
  renderStatus(STATUS_SEARCHING)
  setStartCardVisible(showCard)
  $sendBtn.disabled = true
  $input.value = ''
  $input.readOnly = true
  setMessageMediaControls(false)
  // Remove connected class when searching
  document.body.classList.remove('connected')
  // Reset stop confirmation state
  resetStopConfirmation()
}

function setConnectedUI() {
  renderStatus(STATUS_CONNECTED)
  setStartCardVisible(false)
  $sendBtn.disabled = false
  $input.readOnly = false
  setMessageMediaControls(true)
  // Add connected class for mobile button visibility
  document.body.classList.add('connected')
}

function canShowConnectedUI() {
  return ws.readyState === WebSocket.OPEN && hasPeerMeta && !!currentPeerId
}

function stopMatching() {
  ws.emit('pauseMatching')
  ws.emit('disconnect')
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
  ws.emit('resumeMatching')
  setMatchingControls(true)
  initializeConnection()
}

function resetEscConfirmation() {
  if (escConfirmationTimeout) {
    clearTimeout(escConfirmationTimeout)
    escConfirmationTimeout = null
  }
  escConfirmationActive = false
}

function configureChat() {
  $input.focus()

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
      ws.emit('typing', false)
      $sendBtn.click()
      return e.preventDefault()
    }
    ws.emit('typing', true)
  })
  $input.addEventListener('keyup', function (e) {
    clearInterval(timeout)
    timeout = setTimeout(() => {
      ws.emit('typing', false)
    }, debounceTime)
  })
}

const initializeConnection = () => {
  hasPeerMeta = false
  pendingConnected = false
  ws.emit('setMatchingPreferences', matchingPreferences)
  setSearchingUI(false)

  ws.emit('peopleOnline')
  ws.emit('match', {
    data: 'text',
    interests: matchingPreferences.interests,
    filters: {
      gender: matchingPreferences.gender,
      country: matchingPreferences.country
    }
  })
}

$skipBtn.addEventListener('click', async () => {
  isMatchingActive = true
  setMatchingControls(true)
  setStartCardVisible(false)
  ws.emit('disconnect')
  initializeConnection()
})

// State for two-click stop confirmation
let stopConfirmationActive = false
let stopConfirmationTimeout = null

// State for ESC key confirmation
let escConfirmationActive = false
let escConfirmationTimeout = null

// Reset stop confirmation state and revert button to normal
function resetStopConfirmation() {
  if (stopConfirmationTimeout) {
    clearTimeout(stopConfirmationTimeout)
    stopConfirmationTimeout = null
  }
  
  if (stopConfirmationActive && $pauseBtn) {
    // Revert button to original state
    $pauseBtn.textContent = isMatchingActive ? 'Stop' : 'Start'
    $pauseBtn.style.background = 'linear-gradient(135deg, #0ea5e9 0%, #2563eb 100%)'
    $pauseBtn.disabled = false
  }
  
  stopConfirmationActive = false
}

$pauseBtn?.addEventListener('click', async () => {
  const isMobile = window.matchMedia('(max-width: 768px)').matches
  
  // Mobile two-click stop behavior
  if (isMobile && $pauseBtn && isMatchingActive) {
    if (!stopConfirmationActive) {
      // First click: change to "Confirm"
      stopConfirmationActive = true
      const originalText = $pauseBtn.textContent
      $pauseBtn.textContent = 'Confirm'
      $pauseBtn.style.background = 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)'
      
      // Auto-revert after 3 seconds
      stopConfirmationTimeout = setTimeout(() => {
        if ($pauseBtn && stopConfirmationActive) {
          $pauseBtn.textContent = originalText
          $pauseBtn.style.background = 'linear-gradient(135deg, #0ea5e9 0%, #2563eb 100%)'
          stopConfirmationActive = false
        }
      }, 3000)
      return
    } else {
      // Second click: actually stop
      clearTimeout(stopConfirmationTimeout)
      stopConfirmationActive = false
      
      // Show "Stopping..." feedback
      $pauseBtn.textContent = 'Stopping...'
      $pauseBtn.disabled = true
      $pauseBtn.style.background = 'linear-gradient(135deg, #0ea5e9 0%, #2563eb 100%)'
      
      // Stop matching
      stopMatching()
      
      // Restore button after stop completes
      setTimeout(() => {
        if ($pauseBtn) {
          $pauseBtn.textContent = isMatchingActive ? 'Stop' : 'Start'
          $pauseBtn.disabled = false
        }
      }, 1000)
      return
    }
  }
  
  // Desktop behavior or non-matching state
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
$topStartStopBtn?.addEventListener('click', async () => {
  if (isMatchingActive) {
    stopMatching()
    return
  }
  await saveMatchingPreferencesFromForm()
  await startMatching()
})
$startChatCardBtn?.addEventListener('click', async () => {
  await saveMatchingPreferencesFromForm()
  await startMatching()
})
$deskStartBtn?.addEventListener('click', async () => {
  await saveMatchingPreferencesFromForm()
  if (!isMatchingActive) await startMatching()
})
$deskStopBtn?.addEventListener('click', () => {
  if (isMatchingActive) stopMatching()
})
$deskNextBtn?.addEventListener('click', () => $skipBtn?.click())
$deskBackBtn?.addEventListener('click', () => window.history.back())

const syncDesktopAndCardFilters = (source) => {
  if (source === 'desktop') {
    if ($matchingGender && $desktopGenderFilter) $matchingGender.value = $desktopGenderFilter.value
    if ($matchingCountry && $desktopCountryFilter) $matchingCountry.value = $desktopCountryFilter.value
  } else {
    if ($desktopGenderFilter && $matchingGender) $desktopGenderFilter.value = $matchingGender.value
    if ($desktopCountryFilter && $matchingCountry) $desktopCountryFilter.value = $matchingCountry.value
  }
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
$topGirlsBtn?.addEventListener('click', async () => {
  if ($desktopGenderFilter) $desktopGenderFilter.value = 'female'
  if ($matchingGender) $matchingGender.value = 'female'
  syncDesktopAndCardFilters('desktop')
  await saveMatchingPreferencesFromForm()
  if (!isMatchingActive) startMatching()
})

$reconnectBtn?.addEventListener('click', () => {
  ws.emit('reconnectLast', { chatType: 'text' })
})

$('#skip-match-btn')?.addEventListener('click', () => $skipBtn?.click())
$('#next-btn')?.addEventListener('click', () => $skipBtn?.click())
$('#reconnect-match-btn')?.addEventListener('click', () => $reconnectBtn?.click())
$('#back-btn')?.addEventListener('click', () => window.history.back())
$('#side-report-btn')?.addEventListener('click', showFlagMenu)

$gifBtn?.addEventListener('click', () => {
  if (!canSendToPeer()) return
  openGifSearchModal({
    onPick: (gifUrl) => {
      if (!gifUrl || !canSendToPeer()) return
      ws.emit('message', { type: 'gif', content: gifUrl })
      renderOwnMessage({ type: 'gif', content: gifUrl })
    }
  })
})

$emojiBtn?.addEventListener('click', (e) => {
  e.preventDefault()
  if (!canSendToPeer()) return
  toggleEmojiPicker($emojiBtn, $input)
})

$voiceBtn?.addEventListener('click', async () => {
  if (!recorder || recorder.state === 'inactive') {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    recorder = new MediaRecorder(stream)
    recordChunks = []
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) recordChunks.push(e.data)
    }
    recorder.onstop = () => {
      const blob = new Blob(recordChunks, { type: 'audio/webm' })
      const reader = new FileReader()
      reader.onloadend = () => {
        const dataUrl = reader.result
        ws.emit('message', { type: 'voice', content: dataUrl })
        renderOwnMessage({ type: 'voice', content: dataUrl })
      }
      reader.readAsDataURL(blob)
    }
    recorder.start()
    $voiceBtn.textContent = 'Stop Voice'
  } else {
    recorder.stop()
    $voiceBtn.textContent = 'Voice'
  }
})

async function handleBlock() {
  if (!currentPeerId) return alert('No active stranger to block.')
  const sessionId = localStorage.getItem('sessionId') || sessionStorage.getItem('sessionId')
  await fetch('/api/block-user', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${sessionId}`
    },
    body: JSON.stringify({ userId: currentPeerId })
  })
  ws.emit('disconnect')
  initializeConnection()
}

function openReportModal() {
  if (!currentPeerId) return alert('No active stranger to report.')
  window.ReportModal.open(currentPeerId, 'text')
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
  body(modal)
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

$textFlagBtn?.addEventListener('click', showFlagMenu)
$('#side-report-btn')?.removeEventListener('click', showFlagMenu)
$('#side-report-btn')?.addEventListener('click', showFlagMenu)

$sendBtn.addEventListener('click', () => {
  const msg = $input.value.trim()
  if (!msg) return
  renderOwnMessage({ type: 'text', content: msg })
  $input.value = ''
  ws.emit('message', { type: 'text', content: esc(msg) })
})

function renderOwnMessage(payload) {
  const msgE = document.createElement('div')
  msgE.className = 'message'
  msgE.innerHTML = `<span class="you">You:</span> ${renderPayload(payload)}`
  $msgs.appendChild(msgE)
  scrollMessagesToLatest()
}

function renderPayload(payload) {
  const p = payload && typeof payload === 'object' ? payload : { type: 'text', content: payload }
  if (p.type === 'gif') {
    return `<img src="${esc(String(p.content || ''))}" alt="gif" style="max-width:220px;border-radius:8px;" />`
  }
  if (p.type === 'voice') {
    return `<audio controls src="${esc(String(p.content || ''))}"></audio>`
  }
  return esc(String(p.content || ''))
}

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
})

ws.register('message', async (msg) => {
  if (!msg) return

  const msgE = document.createElement('div')
  msgE.className = 'message'
  msgE.innerHTML = `<span class="strange">Stranger:</span> ${renderPayload(msg)}`

  $msgs.appendChild(msgE)
  scrollMessagesToLatest()
})

ws.register('peerMeta', (data) => {
  currentPeerId = data?.userId || null
  currentPeerProfile = data?.profile || null
  hasPeerMeta = !!currentPeerId
  if ($peerUserPill) {
    $peerUserPill.textContent = `Stranger #${currentPeerId || '----'} · 🌐 Online`
  }
  renderTextPeerOverlay()

  // Add Friend button
  const addBtn = document.getElementById('text-add-friend-btn')
  if (addBtn && currentPeerId && window.PCSocial) {
    addBtn.style.display = ''
    addBtn.disabled = false
    addBtn.textContent = '+ Add Friend'
    addBtn.className = 'add-friend-btn add-friend-btn--strip pc-premium-add'
    addBtn.onclick = () => PCSocial.addFriend(currentPeerId, addBtn)
    PCSocial.checkFriendStatus(currentPeerId, addBtn)
  } else if (addBtn) {
    addBtn.style.display = 'none'
  }

  if (pendingConnected && canShowConnectedUI()) {
    pendingConnected = false
    setConnectedUI()
  }
})

ws.register('reconnectResult', (data) => {
  if (!data?.success) {
    alert('Last stranger is not available right now.')
    return
  }
  setConnectedUI()
})

ws.register('typing', async (isTyping) => {
  $typing.style.display = isTyping ? 'block' : 'none'
  scrollMessagesToLatest()
})

ws.register('disconnect', async () => {
  console.log('received disconnect request')
  setDisconnectedUI(true)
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

function closeAllPremiumModals() {
  document.querySelectorAll('.rtc-modal.active').forEach((m) => m.classList.remove('active'))
}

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

  $('#effects-btn')?.addEventListener('click', () => $gifBtn?.click())
  $('#switch-camera-btn')?.addEventListener('click', () => alert('Switch camera works in video mode.'))
  $('#camera-toggle-btn')?.addEventListener('click', () => alert('Camera controls available in video mode.'))
  $('#mic-toggle-btn')?.addEventListener('click', () => $voiceBtn?.click())
  $('#audio-toggle-btn')?.addEventListener('click', () => alert('Audio output toggle coming soon.'))
  $('#chat-settings-btn')?.addEventListener('click', () => alert('Chat settings panel coming soon.'))
  $('#unlock-btn')?.addEventListener('click', () => alert('Premium unlock flow coming soon.'))

  $('#pause-nav-btn')?.addEventListener('click', () => {
    if ($pauseBtn?.style.display !== 'none') {
      $pauseBtn.click()
      $('#pause-nav-btn').textContent = '▶'
    } else {
      $resumeBtn?.click()
      $('#pause-nav-btn').textContent = '⏸'
    }
  })

  $('#chat-nav-btn')?.addEventListener('click', () => {
    document.body.classList.toggle('chat-panel-off')
    if (!document.body.classList.contains('chat-panel-off')) {
      $input?.focus()
    }
  })
}

configureChat()
setupPremiumUI()
await populateCountries()
setupInterestChipInput()
await loadMatchingPreferences()
if (typeof syncDesktopAndCardFilters === 'function') {
  syncDesktopAndCardFilters('card')
}

// Mobile chat UI enhancements: move Next button to input area
function setupMobileChatUI() {
  const isMobile = window.matchMedia('(max-width: 768px)').matches
  if (!isMobile) return
  
  const nextBtn = document.getElementById('next-btn')
  const inputArea = document.getElementById('input-area')
  
  if (nextBtn && inputArea) {
    // Move Next button to the start of the input area
    inputArea.insertBefore(nextBtn, inputArea.firstChild)
    
    // Update CSS classes for mobile styling
    nextBtn.classList.add('mobile-next-btn')
    // Note: Visibility is controlled by CSS via body.connected class
    // Do NOT remove hidden-control class as CSS handles display
  }
}

// Run mobile UI setup
setupMobileChatUI()

setDisconnectedUI(true)
scrollMessagesToLatest(true)

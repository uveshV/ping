/**
 * Moderation UI — Premium floating badges & overlays
 * 
 * Creates and manages visual moderation states on BOTH video panels:
 * - Remote badge → #peer container (stranger's stream warnings)
 * - Local badge  → #self container (own stream warnings)
 * 
 * UI states:
 * - Status badge (floating pill)
 * - Blur overlay (CSS filter on video)
 * - Toast notification (top-center slide-in)
 * 
 * CRITICAL: Local stream warnings ALWAYS go to #self.
 *           Remote stream warnings ALWAYS go to #peer.
 *           Never cross-attach.
 */

const LOG = '[ModUI]'

/* ── Configuration ─────────────────────────────────────── */

const BADGE_STATES = {
  ok:           { icon: '✓',  text: 'Face detected',          cls: 'mod-badge--ok' },
  no_face:      { icon: '👤', text: 'Show your face',          cls: 'mod-badge--warn' },
  frozen:       { icon: '❄️', text: 'Camera frozen',           cls: 'mod-badge--warn' },
  dark:         { icon: '🔅', text: 'Low light',               cls: 'mod-badge--info' },
  black:        { icon: '⬛', text: 'No video signal',         cls: 'mod-badge--error' },
  static:       { icon: '🖼️', text: 'Static image detected',  cls: 'mod-badge--warn' },
  nsfw:         { icon: '⚠️', text: 'Content blocked',         cls: 'mod-badge--error' },
  analyzing:    { icon: '◌',  text: 'Analyzing...',            cls: 'mod-badge--muted' },
}

const TOAST_DURATION = 3000

/* ── State ─────────────────────────────────────────────── */

// Remote badge (lives in #peer)
let _peerContainer = null
let _badge = null
let _badgeIcon = null
let _badgeText = null
let _currentBadgeState = null

// Local badge (lives in #self)
let _selfContainer = null
let _localBadge = null
let _localBadgeIcon = null
let _localBadgeText = null
let _currentLocalBadgeState = null

let _toastEl = null
let _toastTimeout = null
let _initialized = false

/* ── Public API ────────────────────────────────────────── */

/**
 * Initialize UI elements. Call once on page load.
 */
export function init() {
  _peerContainer = document.getElementById('peer')
  _selfContainer = document.getElementById('self')

  if (!_peerContainer) {
    console.warn(LOG, '#peer container not found')
  }
  if (!_selfContainer) {
    console.warn(LOG, '#self container not found')
  }

  if (_peerContainer) _createBadge()
  if (_selfContainer) _createLocalBadge()
  _createToast()
  _initialized = true
  console.log(LOG, 'initialized (remote + local)')
}

/* ── Remote Badge (on #peer) ──────────────────────────── */

/**
 * Show a moderation badge on the REMOTE/stranger video panel (#peer).
 * @param {string} stateKey — key from BADGE_STATES
 */
export function setBadge(stateKey) {
  if (!_initialized || !_badge) return
  if (_currentBadgeState === stateKey) return // no change

  const config = BADGE_STATES[stateKey]
  if (!config) {
    console.warn(LOG, 'unknown badge state:', stateKey)
    return
  }

  // Remove all state classes
  Object.values(BADGE_STATES).forEach((s) => _badge.classList.remove(s.cls))

  // Apply new state
  _badge.classList.add(config.cls)
  _badgeIcon.textContent = config.icon
  _badgeText.textContent = config.text
  _badge.classList.remove('mod-badge--hidden')
  _currentBadgeState = stateKey

  // Auto-hide "ok" badge after 3s
  if (stateKey === 'ok') {
    setTimeout(() => {
      if (_currentBadgeState === 'ok') {
        _badge.classList.add('mod-badge--hidden')
      }
    }, 3000)
  }

  console.log(LOG, 'remote badge →', stateKey)
}

/**
 * Hide the remote badge completely.
 */
export function hideBadge() {
  if (!_badge) return
  _badge.classList.add('mod-badge--hidden')
  _currentBadgeState = null
}

/* ── Local Badge (on #self) ───────────────────────────── */

/**
 * Show a moderation badge on the LOCAL/self video panel (#self).
 * Use this for warnings about the user's OWN camera stream.
 * @param {string} stateKey — key from BADGE_STATES
 */
export function setLocalBadge(stateKey) {
  if (!_initialized || !_localBadge) return
  if (_currentLocalBadgeState === stateKey) return

  const config = BADGE_STATES[stateKey]
  if (!config) {
    console.warn(LOG, 'unknown local badge state:', stateKey)
    return
  }

  // Remove all state classes
  Object.values(BADGE_STATES).forEach((s) => _localBadge.classList.remove(s.cls))

  // Apply new state
  _localBadge.classList.add(config.cls)
  _localBadgeIcon.textContent = config.icon
  _localBadgeText.textContent = config.text
  _localBadge.classList.remove('local-nsfw-badge--hidden')
  _currentLocalBadgeState = stateKey

  // Auto-hide "ok" badge after 3s
  if (stateKey === 'ok') {
    setTimeout(() => {
      if (_currentLocalBadgeState === 'ok') {
        _localBadge.classList.add('local-nsfw-badge--hidden')
      }
    }, 3000)
  }

  console.log(LOG, 'local badge →', stateKey)
}

/**
 * Hide the local badge completely.
 */
export function hideLocalBadge() {
  if (!_localBadge) return
  _localBadge.classList.add('local-nsfw-badge--hidden')
  _currentLocalBadgeState = null
}

/* ── Blur Controls ────────────────────────────────────── */

/**
 * Apply moderation blur to REMOTE video (#video-peer).
 * @param {boolean} enable
 */
export function setModerationBlur(enable) {
  const videoPeer = document.getElementById('video-peer')
  if (!videoPeer) return

  if (enable) {
    videoPeer.classList.add('mod-blur-active')
    console.log(LOG, 'remote blur ON')
  } else {
    videoPeer.classList.remove('mod-blur-active')
    console.log(LOG, 'remote blur OFF')
  }
}

/**
 * Apply moderation blur to LOCAL video (#video-self).
 * Use this when the user's OWN stream triggers NSFW.
 * @param {boolean} enable
 */
export function setLocalBlur(enable) {
  const videoSelf = document.getElementById('video-self')
  if (!videoSelf) return

  if (enable) {
    videoSelf.classList.add('local-nsfw-blur')
    console.log(LOG, 'local blur ON')
  } else {
    videoSelf.classList.remove('local-nsfw-blur')
    console.log(LOG, 'local blur OFF')
  }
}

/* ── Toast ────────────────────────────────────────────── */

/**
 * Show a toast notification.
 * @param {string} message
 * @param {number} [duration]
 */
export function showToast(message, duration = TOAST_DURATION) {
  if (!_toastEl) return

  if (_toastTimeout) {
    clearTimeout(_toastTimeout)
    _toastTimeout = null
  }

  _toastEl.textContent = message
  _toastEl.classList.add('mod-toast--visible')
  _toastEl.classList.remove('mod-toast--hidden')

  _toastTimeout = setTimeout(() => {
    _toastEl.classList.remove('mod-toast--visible')
    _toastEl.classList.add('mod-toast--hidden')
    _toastTimeout = null
  }, duration)
}

/* ── Cleanup ──────────────────────────────────────────── */

/**
 * Full cleanup — remote (peer disconnected).
 */
export function cleanup() {
  hideBadge()
  setModerationBlur(false)

  if (_toastTimeout) {
    clearTimeout(_toastTimeout)
    _toastTimeout = null
  }
  if (_toastEl) {
    _toastEl.classList.remove('mod-toast--visible')
    _toastEl.classList.add('mod-toast--hidden')
  }
  _currentBadgeState = null
  console.log(LOG, 'remote cleanup')
}

/**
 * Full cleanup — local (local stream stopped).
 */
export function cleanupLocal() {
  hideLocalBadge()
  setLocalBlur(false)
  _currentLocalBadgeState = null
  console.log(LOG, 'local cleanup')
}

/* ── DOM Creation ──────────────────────────────────────── */

function _createBadge() {
  if (_badge) return

  _badge = document.createElement('div')
  _badge.className = 'mod-badge mod-badge--hidden'
  _badge.id = 'mod-status-badge'

  _badgeIcon = document.createElement('span')
  _badgeIcon.className = 'mod-badge__icon'

  _badgeText = document.createElement('span')
  _badgeText.className = 'mod-badge__text'

  _badge.appendChild(_badgeIcon)
  _badge.appendChild(_badgeText)
  _peerContainer.appendChild(_badge)
}

/**
 * Create the LOCAL badge inside #self container.
 * Uses local-nsfw-badge CSS classes (separate from remote mod-badge).
 */
function _createLocalBadge() {
  if (_localBadge) return

  _localBadge = document.createElement('div')
  _localBadge.className = 'local-nsfw-badge local-nsfw-badge--hidden'
  _localBadge.id = 'local-nsfw-badge'

  _localBadgeIcon = document.createElement('span')
  _localBadgeIcon.className = 'local-nsfw-badge__icon'

  _localBadgeText = document.createElement('span')
  _localBadgeText.className = 'local-nsfw-badge__text'

  _localBadge.appendChild(_localBadgeIcon)
  _localBadge.appendChild(_localBadgeText)

  // CRITICAL: append to #self, NEVER to #peer
  _selfContainer.appendChild(_localBadge)
  console.log(LOG, 'local badge created in #self')
}

function _createToast() {
  // Toast goes on document.body (fixed position)
  _toastEl = document.createElement('div')
  _toastEl.className = 'mod-toast mod-toast--hidden'
  _toastEl.id = 'mod-toast'
  document.body.appendChild(_toastEl)
}

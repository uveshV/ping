/**
 * Moderation Engine — Central coordinator
 * 
 * Orchestrates all validation modules and makes moderation decisions.
 * 
 * TWO separate pipelines:
 *   REMOTE: StreamManager → FramePipeline → Health + Face + NSFW → badge on #peer
 *   LOCAL:  #video-self → canvas capture → NSFW classify → badge on #self
 * 
 * CRITICAL RULE:
 *   Local stream warnings → UI.setLocalBadge() / UI.setLocalBlur()  → #self
 *   Remote stream warnings → UI.setBadge() / UI.setModerationBlur() → #peer
 *   These NEVER cross over.
 * 
 * Remote state machine:
 *   IDLE → ANALYZING → OK | WARN_FACE | WARN_FROZEN | WARN_DARK | WARN_NSFW | BLOCKED
 * 
 * Local state machine:
 *   IDLE → MONITORING → OK | WARN_NSFW
 * 
 * Lifecycle:
 *   1. video.js calls startLocalMonitor() when local stream is ready
 *   2. video.js calls startSession() when remote stream arrives
 *   3. video.js calls endSession() on disconnect/skip
 *   4. Local monitor runs independently of remote sessions
 */

import * as StreamMgr from './streamManager.js'
import * as FramePipe from './framePipeline.js'
import * as Health from './streamHealth.js'
import * as FaceVal from './faceValidation.js'
import * as NSFW from './nsfwEngine.js'
import * as UI from './moderationUI.js'

const LOG = '[ModEngine]'

/* ── Configuration ─────────────────────────────────────── */

const CONFIG = {
  // Delays before escalating warnings (ms)
  FACE_WARN_DELAY: 6000,         // show face warning 6s after face absent
  FROZEN_WARN_DELAY: 5000,       // show frozen warning after 5s
  DARK_WARN_DELAY: 4000,         // show dark warning after 4s
  BLACK_SCREEN_DELAY: 3000,      // show black screen warning after 3s

  // NSFW actions (aligned with nsfwEngine tiers: 0.75 warn, 0.90 confirm + 2.5s sustain)
  NSFW_AUTO_SKIP_DELAY: 3000,    // extra hold after confirmed tier before auto-skip
  NSFW_BLUR_ON_WARN: true,       // blur at warn tier (0.75+ sustained), not on first frame

  // Cooldowns
  AUTO_SKIP_COOLDOWN: 8000,      // minimum 8s between auto-skips
  WARN_DISPLAY_MIN: 2000,        // minimum time a warning stays visible

  // Local monitor (mirrors remote thresholds)
  LOCAL_CLASSIFY_INTERVAL: 1500,
  LOCAL_CANVAS_SIZE: 224,
  LOCAL_WARN_PORN: 0.75,
  LOCAL_CONFIRM_PORN: 0.90,
  LOCAL_WARN_SEXY: 0.88,
  LOCAL_WARN_SEXY_PORN_MIN: 0.40,
  LOCAL_SUSTAIN_MS: 2500,
  LOCAL_NSFW_CONFIRM: 4,
  LOCAL_NSFW_CLEAR: 5,
}

/* ══════════════════════════════════════════════════════════
   REMOTE STREAM STATE (stranger → #peer)
   ══════════════════════════════════════════════════════════ */

/**
 * @typedef {'idle'|'analyzing'|'ok'|'warn_face'|'warn_frozen'|'warn_dark'|'warn_black'|'warn_static'|'warn_nsfw'|'blocked'} ModState
 */

/** @type {ModState} */
let _state = 'idle'
let _sessionActive = false
let _lastAutoSkipAt = 0
let _frameUnsubscribe = null
let _faceUnsubscribe = null
let _nsfwUnsubscribe = null

// Timers for delayed state transitions
let _faceWarnTimer = null
let _frozenWarnTimer = null
let _nsfwSkipTimer = null

// Latest analysis results
let _latestHealth = null
let _faceAbsentSince = 0
let _frozenSince = 0
let _nsfwConfirmedSince = 0

/** @type {function|null} auto-skip callback from video.js */
let _autoSkipCallback = null

/* ══════════════════════════════════════════════════════════
   LOCAL STREAM STATE (self → #self)
   ══════════════════════════════════════════════════════════ */

/** @type {'idle'|'monitoring'|'safe'|'nsfw'} */
let _localState = 'idle'
let _localRunning = false
let _localIntervalId = null
let _localConsecutiveNSFW = 0
let _localConsecutiveSafe = 0
let _localWarnTierSince = 0
let _localConfirmTierSince = 0

/** @type {HTMLVideoElement|null} */
let _localVideoEl = null

/** @type {HTMLCanvasElement|null} */
let _localCanvas = null

/** @type {CanvasRenderingContext2D|null} */
let _localCtx = null

/** @type {Object|null} - shared NSFWJS model */
let _localNsfwModel = null

/* ── Public API ────────────────────────────────────────── */

/**
 * Initialize all sub-modules. Call once on page load.
 */
export async function init() {
  UI.init()
  await FaceVal.init()
  // NSFW model loading is async and non-blocking
  NSFW.loadModel().catch((e) => console.warn(LOG, 'NSFW model not available:', e))
  console.log(LOG, 'initialized')
}

/* ══════════════════════════════════════════════════════════
   LOCAL STREAM MONITOR — warnings go to #self
   ══════════════════════════════════════════════════════════ */

/**
 * Start monitoring the LOCAL video stream for NSFW content.
 * Warnings are shown ONLY on #self container via UI.setLocalBadge().
 * 
 * @param {HTMLVideoElement} videoSelfEl — the local video element (#video-self)
 */
export function startLocalMonitor(videoSelfEl) {
  if (_localRunning) {
    console.log(LOG, 'local monitor already running')
    return
  }
  if (!videoSelfEl) {
    console.warn(LOG, 'startLocalMonitor: no video element')
    return
  }

  _localVideoEl = videoSelfEl
  _localState = 'monitoring'

  // Ensure capture canvas
  if (!_localCanvas) {
    _localCanvas = document.createElement('canvas')
    _localCanvas.width = CONFIG.LOCAL_CANVAS_SIZE
    _localCanvas.height = CONFIG.LOCAL_CANVAS_SIZE
    _localCtx = _localCanvas.getContext('2d', { willReadFrequently: true })
  }

  // Load NSFWJS model (may already be loaded by remote engine)
  _loadLocalModelAndStart()
}

/**
 * Stop the local monitor.
 */
export function stopLocalMonitor() {
  if (!_localRunning) return
  _localRunning = false

  if (_localIntervalId) {
    clearInterval(_localIntervalId)
    _localIntervalId = null
  }

  UI.cleanupLocal()
  _localConsecutiveNSFW = 0
  _localConsecutiveSafe = 0
  _localWarnTierSince = 0
  _localConfirmTierSince = 0
  _localState = 'idle'
  _localVideoEl = null
  console.log(LOG, 'local monitor stopped')
}

/**
 * Get local monitor state for debugging.
 */
export function getLocalState() {
  return {
    state: _localState,
    running: _localRunning,
    consecutiveNSFW: _localConsecutiveNSFW,
    consecutiveSafe: _localConsecutiveSafe,
  }
}

/* ── Local model loading ──────────────────────────────── */

async function _loadLocalModelAndStart() {
  if (typeof window.nsfwjs === 'undefined' || typeof window.tf === 'undefined') {
    console.warn(LOG, 'nsfwjs/tf not available, local monitor disabled')
    return
  }

  if (!_localNsfwModel) {
    try {
      console.log(LOG, 'loading local NSFWJS model...')
      _localNsfwModel = await window.nsfwjs.load('/models/nsfw/', { size: 224 })
      console.log(LOG, 'local NSFWJS model loaded')
    } catch (e) {
      console.error(LOG, 'local NSFWJS model load failed:', e)
      return
    }
  }

  _localRunning = true
  _localIntervalId = setInterval(_classifyLocalFrame, CONFIG.LOCAL_CLASSIFY_INTERVAL)
  console.log(LOG, 'local monitor started — warnings go to #self')
}

/* ── Local frame classification ───────────────────────── */

async function _classifyLocalFrame() {
  if (!_localRunning || !_localNsfwModel || !_localVideoEl) return

  // Check video readiness
  if (_localVideoEl.paused || _localVideoEl.readyState < 2 || _localVideoEl.videoWidth === 0) {
    return
  }

  // Draw frame to canvas
  try {
    _localCtx.drawImage(_localVideoEl, 0, 0, CONFIG.LOCAL_CANVAS_SIZE, CONFIG.LOCAL_CANVAS_SIZE)
  } catch (e) {
    return
  }

  // Classify
  let predictions
  try {
    predictions = await _localNsfwModel.classify(_localCanvas)
  } catch (e) {
    console.warn(LOG, 'local classify error:', e.message)
    return
  }

  if (!predictions) return

  const map = {}
  predictions.forEach((p) => { map[p.className.toLowerCase()] = p.probability })
  const pornH = (map['porn'] || 0) + (map['hentai'] || 0)
  const sexy = map['sexy'] || 0
  const now = Date.now()
  const tier = _localScoreTier(pornH, sexy)
  _updateLocalTierTimers(tier, now)

  if (tier === 'safe') {
    _localConsecutiveSafe++
    _localConsecutiveNSFW = 0
    if (_localState !== 'safe' && _localConsecutiveSafe >= CONFIG.LOCAL_NSFW_CLEAR) {
      _localState = 'safe'
      console.log(LOG, 'LOCAL safe confirmed → clear #self')
      UI.setLocalBadge('ok')
      UI.setLocalBlur(false)
    }
    return
  }

  _localConsecutiveNSFW++
  _localConsecutiveSafe = 0
  if (_localConsecutiveNSFW < CONFIG.LOCAL_NSFW_CONFIRM) return

  const sustainedWarn = _localWarnTierSince > 0 && (now - _localWarnTierSince) >= CONFIG.LOCAL_SUSTAIN_MS
  const sustainedConfirm = _localConfirmTierSince > 0 && (now - _localConfirmTierSince) >= CONFIG.LOCAL_SUSTAIN_MS

  if (tier === 'confirm' && sustainedConfirm && _localState !== 'nsfw') {
    _localState = 'nsfw'
    console.log(LOG, 'LOCAL nsfw confirmed → badge on #self', map)
    UI.setLocalBadge('nsfw')
    UI.setLocalBlur(true)
  } else if ((tier === 'warn' || tier === 'confirm') && sustainedWarn && _localState === 'monitoring') {
    _localState = 'warn'
    console.log(LOG, 'LOCAL nsfw warning → badge on #self', map)
    UI.setLocalBadge('nsfw')
    if (CONFIG.NSFW_BLUR_ON_WARN) UI.setLocalBlur(true)
  }
}

function _localScoreTier(pornH, sexy) {
  if (pornH >= CONFIG.LOCAL_CONFIRM_PORN ||
      (sexy >= 0.92 && pornH >= 0.55)) return 'confirm'
  if (pornH >= CONFIG.LOCAL_WARN_PORN ||
      (sexy >= CONFIG.LOCAL_WARN_SEXY && pornH >= CONFIG.LOCAL_WARN_SEXY_PORN_MIN)) return 'warn'
  return 'safe'
}

function _updateLocalTierTimers(tier, now) {
  if (tier === 'confirm') {
    if (!_localConfirmTierSince) _localConfirmTierSince = now
    if (!_localWarnTierSince) _localWarnTierSince = now
  } else if (tier === 'warn') {
    _localConfirmTierSince = 0
    if (!_localWarnTierSince) _localWarnTierSince = now
  } else {
    _localWarnTierSince = 0
    _localConfirmTierSince = 0
  }
}

/* ══════════════════════════════════════════════════════════
   REMOTE STREAM SESSION — warnings go to #peer
   ══════════════════════════════════════════════════════════ */

/**
 * Start a moderation session for a new stranger.
 * Called after remote stream is attached to #video-peer.
 * 
 * @param {HTMLVideoElement} videoPeerEl — the remote video element
 * @param {Object} [options]
 * @param {function} [options.onAutoSkip] — callback to trigger skip
 */
export function startSession(videoPeerEl, options = {}) {
  if (_sessionActive) {
    console.log(LOG, 'ending previous session before starting new one')
    endSession()
  }

  _autoSkipCallback = options.onAutoSkip || null
  _sessionActive = true
  _state = 'analyzing'

  // Bind stream manager
  StreamMgr.bindRemoteStream(videoPeerEl)

  // Reset sub-modules
  Health.reset()
  FaceVal.reset()
  NSFW.reset()

  // Reset timing state
  _faceAbsentSince = 0
  _frozenSince = 0
  _nsfwConfirmedSince = 0
  _clearTimers()

  // Start frame pipeline
  FramePipe.start()

  // Subscribe to frame data
  _frameUnsubscribe = FramePipe.onFrame(_onFrame)

  // Start face detection on remote video
  FaceVal.start(() => StreamMgr.getVideoElement())

  // Subscribe to face state changes
  _faceUnsubscribe = FaceVal.onStateChange(_onFaceStateChange)

  // Subscribe to NSFW state changes
  _nsfwUnsubscribe = NSFW.onStateChange(_onNSFWStateChange)

  // Show initial analyzing badge
  UI.setBadge('analyzing')

  console.log(LOG, 'remote session started')
}

/**
 * End the current moderation session.
 * Called on disconnect / skip / reconnect.
 */
export function endSession() {
  if (!_sessionActive) return

  _sessionActive = false
  _state = 'idle'

  // Unsubscribe
  if (_frameUnsubscribe) { _frameUnsubscribe(); _frameUnsubscribe = null }
  if (_faceUnsubscribe) { _faceUnsubscribe(); _faceUnsubscribe = null }
  if (_nsfwUnsubscribe) { _nsfwUnsubscribe(); _nsfwUnsubscribe = null }

  // Stop sub-modules
  FramePipe.stop()
  FaceVal.stop()

  // Unbind stream
  StreamMgr.unbind()

  // Clear timers
  _clearTimers()

  // Reset UI — ONLY remote/peer UI
  UI.cleanup()

  // Reset state
  _latestHealth = null
  _faceAbsentSince = 0
  _frozenSince = 0
  _nsfwConfirmedSince = 0
  _autoSkipCallback = null

  console.log(LOG, 'remote session ended')
}

/**
 * Full reset (alias for endSession).
 */
export function reset() {
  endSession()
}

/**
 * Get comprehensive debug snapshot.
 */
export function getDebug() {
  return {
    remoteState: _state,
    sessionActive: _sessionActive,
    stream: StreamMgr.getSnapshot(),
    framePipeline: FramePipe.getStats(),
    health: _latestHealth,
    face: FaceVal.getState(),
    nsfw: NSFW.getState(),
    healthDebug: Health.getDebugInfo(),
    timing: {
      faceAbsentSince: _faceAbsentSince,
      frozenSince: _frozenSince,
      nsfwConfirmedSince: _nsfwConfirmedSince,
    },
    local: getLocalState(),
  }
}

/* ── Frame Processing ──────────────────────────────────── */

function _onFrame(frameData) {
  if (!_sessionActive) return

  // Run health analysis
  _latestHealth = Health.analyze(frameData)

  NSFW.processFrame(frameData, { isDark: _latestHealth?.isDark })

  _evaluateState()
}

/* ── State Evaluation ──────────────────────────────────── */

function _evaluateState() {
  if (!_sessionActive) return
  const now = Date.now()
  const h = _latestHealth
  const face = FaceVal.getState()
  const nsfw = NSFW.getState()

  // Priority: Black > Frozen > Static > Dark > Face (before borderline NSFW) > NSFW > OK

  // ── Black screen ──
  if (h && h.isBlack) {
    if (_state !== 'warn_black') {
      _setState('warn_black')
      UI.setBadge('black')
    }
    return
  }

  // ── Frozen stream ──
  if (h && h.isFrozen) {
    if (_frozenSince === 0) _frozenSince = now
    if ((now - _frozenSince) > CONFIG.FROZEN_WARN_DELAY && _state !== 'warn_frozen') {
      _setState('warn_frozen')
      UI.setBadge('frozen')
    }
    return
  } else {
    _frozenSince = 0
  }

  // ── Static image ──
  if (h && h.isStaticImage) {
    if (_state !== 'warn_static') {
      _setState('warn_static')
      UI.setBadge('static')
    }
    return
  }

  // ── Dark screen ──
  if (h && h.isDark) {
    if (_state !== 'warn_dark') {
      _setState('warn_dark')
      UI.setBadge('dark')
    }
    return
  }

  // ── Face absent (before NSFW — avoids false positives when face is briefly hidden) ──
  if (face.state === 'absent') {
    if (_faceAbsentSince === 0) _faceAbsentSince = now
    const faceAbsentMs = now - _faceAbsentSince

    if (faceAbsentMs > CONFIG.FACE_WARN_DELAY && _state !== 'warn_face') {
      _setState('warn_face')
      UI.setBadge('no_face')
    }

    // Only allow high-confidence NSFW while face is missing
    if (nsfw.state === 'nsfw' && nsfw.level === 'confirmed') {
      _applyNSFWModeration(now, nsfw)
    } else if (_state === 'warn_nsfw') {
      UI.setModerationBlur(false)
      _nsfwConfirmedSince = 0
    }
    return
  }
  _faceAbsentSince = 0

  // ── NSFW (warn @ 0.75+ sustained, blur/skip @ 0.90+ sustained) ──
  if (nsfw.state === 'elevated' || nsfw.state === 'nsfw') {
    _applyNSFWModeration(now, nsfw)
    return
  }

  if (_state === 'warn_nsfw') {
    UI.setModerationBlur(false)
  }
  _nsfwConfirmedSince = 0

  // ── All clear ──
  if (_state !== 'ok' && _state !== 'analyzing') {
    _setState('ok')
    UI.setBadge('ok')
    UI.setModerationBlur(false)
  } else if (_state === 'analyzing' && face.state === 'present') {
    _setState('ok')
    UI.setBadge('ok')
  }
}

/* ── NSFW UI / auto-skip ───────────────────────────────── */

function _applyNSFWModeration(now, nsfw) {
  const isConfirmed = nsfw.state === 'nsfw' && nsfw.level === 'confirmed'
  const isWarn = nsfw.state === 'elevated' || isConfirmed

  if (!isWarn) return

  if (CONFIG.NSFW_BLUR_ON_WARN && (isConfirmed || nsfw.state === 'elevated')) {
    UI.setModerationBlur(true)
  }

  if (_state !== 'warn_nsfw') {
    _setState('warn_nsfw')
    UI.setBadge('nsfw')
    UI.showToast(isConfirmed
      ? '⚠️ Explicit content detected'
      : '⚠️ Possible explicit content — reviewing…')
  }

  if (isConfirmed) {
    if (_nsfwConfirmedSince === 0) _nsfwConfirmedSince = now
    if ((now - _nsfwConfirmedSince) > CONFIG.NSFW_AUTO_SKIP_DELAY) {
      _triggerAutoSkip('nsfw')
    }
  } else {
    _nsfwConfirmedSince = 0
  }
}

/* ── State Machine ─────────────────────────────────────── */

function _setState(newState) {
  if (_state === newState) return
  const prev = _state
  _state = newState
  console.log(LOG, `remote state: ${prev} → ${newState}`)
}

/* ── Auto-Skip ─────────────────────────────────────────── */

function _triggerAutoSkip(reason) {
  const now = Date.now()
  if ((now - _lastAutoSkipAt) < CONFIG.AUTO_SKIP_COOLDOWN) {
    console.log(LOG, 'auto-skip cooldown active, skipping trigger')
    return
  }

  _lastAutoSkipAt = now
  console.log(LOG, 'auto-skip triggered:', reason)
  UI.showToast('⏭ Auto-skipping — content policy violation')

  if (_autoSkipCallback) {
    // Give the toast a moment to show before skipping
    setTimeout(() => {
      if (_autoSkipCallback) _autoSkipCallback(reason)
    }, 800)
  }
}

/* ── Timer Management ──────────────────────────────────── */

function _clearTimers() {
  if (_faceWarnTimer) { clearTimeout(_faceWarnTimer); _faceWarnTimer = null }
  if (_frozenWarnTimer) { clearTimeout(_frozenWarnTimer); _frozenWarnTimer = null }
  if (_nsfwSkipTimer) { clearTimeout(_nsfwSkipTimer); _nsfwSkipTimer = null }
}

/* ── Sub-module Event Handlers ─────────────────────────── */

function _onFaceStateChange(newState, detail) {
  if (!_sessionActive) return
  console.log(LOG, 'face state →', newState, detail)
  // The main evaluation loop handles this via FaceVal.getState()
  // This handler is just for logging and potential future use
}

function _onNSFWStateChange(newState, detail) {
  if (!_sessionActive) return
  console.log(LOG, 'nsfw state →', newState, detail)
  // Immediate evaluation on NSFW state change
  _evaluateState()
}

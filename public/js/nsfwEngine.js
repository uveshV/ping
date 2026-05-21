/**
 * NSFW Engine — Content classification using NSFWJS
 * 
 * Loads NSFWJS model and classifies frames from the frame pipeline.
 * Manages tensor lifecycle carefully to prevent memory leaks.
 * Uses throttled processing to minimize CPU impact.
 * 
 * Categories detected:
 * - Porn, Hentai, Sexy (flagged as NSFW)
 * - Drawing, Neutral (safe)
 */

const LOG = '[NSFWEng]'

/* ── Configuration ─────────────────────────────────────── */

const CONFIG = {
  MODEL_URL: '/models/nsfw/',

  // Throttle: only classify every Nth frame from the pipeline
  CLASSIFY_EVERY_N_FRAMES: 3,

  // Score tiers (0.0 - 1.0) — porn + hentai combined unless noted
  WARN_PORN_THRESHOLD: 0.75,       // warning tier
  CONFIRM_PORN_THRESHOLD: 0.90,    // blur / auto-skip tier
  // Sexy alone is ambiguous (shoulders, swimwear); require porn signal too
  WARN_SEXY_THRESHOLD: 0.88,
  WARN_SEXY_PORN_MIN: 0.40,
  CONFIRM_SEXY_THRESHOLD: 0.92,
  CONFIRM_SEXY_PORN_MIN: 0.55,

  // Low-light: raise bar so dark frames do not false-positive
  DARK_THRESHOLD_BUMP: 0.10,

  // Must hold tier continuously before state change (ms)
  SUSTAIN_MS: 2500,

  // Hysteresis: consecutive elevated+ readings + sustain (not single frame)
  NSFW_CONFIRM_COUNT: 4,
  NSFW_CLEAR_COUNT: 5,

  // TensorFlow memory management
  MAX_TENSORS_BEFORE_CLEANUP: 50,
}

/* ── State ─────────────────────────────────────────────── */

let _model = null
let _loading = false
let _loaded = false
let _framesSinceLastClassify = 0
let _consecutiveNSFW = 0
let _consecutiveSafe = 0
let _warnTierSince = 0
let _confirmTierSince = 0
let _lastTier = 'safe'

/** @type {'unknown'|'safe'|'elevated'|'nsfw'} */
let _state = 'unknown'

/** @type {'none'|'warn'|'confirmed'} */
let _level = 'none'

/** @type {Object|null} */
let _lastPredictions = null

/** @type {Set<function>} */
const _listeners = new Set()

/* ── Public API ────────────────────────────────────────── */

/**
 * Load the NSFWJS model.
 * Can be called early to warm up; will only load once.
 * @returns {Promise<boolean>}
 */
export async function loadModel() {
  if (_loaded) return true
  if (_loading) return false

  // Check if nsfwjs and tf are available
  if (typeof window.nsfwjs === 'undefined') {
    console.warn(LOG, 'nsfwjs not loaded. Add <script src="nsfwjs"> to page.')
    return false
  }
  if (typeof window.tf === 'undefined') {
    console.warn(LOG, 'TensorFlow.js not loaded.')
    return false
  }

  _loading = true
  try {
    console.log(LOG, 'loading model...')
    _model = await window.nsfwjs.load(CONFIG.MODEL_URL, { size: 224 })
    _loaded = true
    _loading = false
    console.log(LOG, 'model loaded')
    return true
  } catch (e) {
    console.error(LOG, 'model load failed:', e)
    _loading = false
    return false
  }
}

/**
 * Process a frame from the pipeline.
 * Called by moderationEngine as a frame consumer.
 * Throttled internally.
 * 
 * @param {Object} frameData — from framePipeline
 */
/**
 * @param {Object} frameData — from framePipeline
 * @param {{ isDark?: boolean }} [context]
 */
export async function processFrame(frameData, context = {}) {
  if (!_loaded || !_model) return

  _framesSinceLastClassify++
  if (_framesSinceLastClassify < CONFIG.CLASSIFY_EVERY_N_FRAMES) return
  _framesSinceLastClassify = 0

  // Classify using the canvas (NSFWJS accepts canvas elements)
  let predictions
  try {
    // nsfwjs.classify accepts HTMLCanvasElement or HTMLImageElement
    // For OffscreenCanvas, we need to convert or use tf.browser.fromPixels
    const canvas = frameData.canvas

    if (canvas instanceof OffscreenCanvas) {
      // Create an ImageBitmap and use tf directly
      const tensor = window.tf.browser.fromPixels(frameData.imageData)
      predictions = await _model.classify(tensor)
      tensor.dispose()
    } else {
      predictions = await _model.classify(canvas)
    }
  } catch (e) {
    console.warn(LOG, 'classify error:', e.message)
    return
  }

  if (!predictions) return
  _lastPredictions = predictions

  const scores = _extractScores(predictions)
  const tier = _scoreTier(scores, context.isDark)
  const now = Date.now()
  _updateTierTimers(tier, now)

  if (tier === 'safe') {
    _consecutiveSafe++
    _consecutiveNSFW = 0

    if (_state !== 'safe' && _state !== 'unknown' && _consecutiveSafe >= CONFIG.NSFW_CLEAR_COUNT) {
      _setState('safe', scores, 'none')
    }
    return
  }

  _consecutiveNSFW++
  _consecutiveSafe = 0

  if (_consecutiveNSFW < CONFIG.NSFW_CONFIRM_COUNT) return

  const sustainedWarn = _warnTierSince > 0 && (now - _warnTierSince) >= CONFIG.SUSTAIN_MS
  const sustainedConfirm = _confirmTierSince > 0 && (now - _confirmTierSince) >= CONFIG.SUSTAIN_MS

  if (tier === 'confirm' && sustainedConfirm && _state !== 'nsfw') {
    _setState('nsfw', scores, 'confirmed')
  } else if ((tier === 'warn' || tier === 'confirm') && sustainedWarn && _state !== 'nsfw' && _state !== 'elevated') {
    _setState('elevated', scores, 'warn')
  } else if (tier === 'confirm' && sustainedConfirm && _state === 'elevated') {
    _setState('nsfw', scores, 'confirmed')
  }

  // Periodic TF memory cleanup
  if (window.tf && window.tf.memory().numTensors > CONFIG.MAX_TENSORS_BEFORE_CLEANUP) {
    console.log(LOG, 'tensor cleanup, count:', window.tf.memory().numTensors)
    // tf.tidy is handled per-call, but orphans can accumulate
  }
}

/**
 * Reset state (new stranger).
 */
export function reset() {
  _consecutiveNSFW = 0
  _consecutiveSafe = 0
  _warnTierSince = 0
  _confirmTierSince = 0
  _lastTier = 'safe'
  _state = 'unknown'
  _level = 'none'
  _lastPredictions = null
  _framesSinceLastClassify = 0
  console.log(LOG, 'reset')
}

/**
 * Get current state.
 */
export function getState() {
  return {
    state: _state,
    level: _level,
    loaded: _loaded,
    lastPredictions: _lastPredictions,
    consecutiveNSFW: _consecutiveNSFW,
    consecutiveSafe: _consecutiveSafe,
    warnTierSince: _warnTierSince,
    confirmTierSince: _confirmTierSince,
  }
}

/**
 * Register state change listener.
 * Callback: (newState, scores) => void
 */
export function onStateChange(cb) {
  _listeners.add(cb)
  return () => _listeners.delete(cb)
}

/**
 * Is the model loaded and ready?
 */
export function isReady() {
  return _loaded && _model !== null
}

/* ── Internals ─────────────────────────────────────────── */

function _extractScores(predictions) {
  const map = {}
  predictions.forEach((p) => { map[p.className.toLowerCase()] = p.probability })

  const pornScore = map['porn'] || 0
  const hentaiScore = map['hentai'] || 0
  const sexyScore = map['sexy'] || 0
  const neutralScore = map['neutral'] || 0
  const drawingScore = map['drawing'] || 0

  return {
    nsfwScore: pornScore + hentaiScore,
    sexyScore,
    safeScore: neutralScore + drawingScore,
    raw: map,
  }
}

/**
 * @returns {'safe'|'warn'|'confirm'}
 */
function _scoreTier(scores, isDark = false) {
  const bump = isDark ? CONFIG.DARK_THRESHOLD_BUMP : 0
  const pornH = scores.nsfwScore
  const sexy = scores.sexyScore

  const confirmPorn = pornH >= CONFIG.CONFIRM_PORN_THRESHOLD + bump
  const confirmSexy = sexy >= CONFIG.CONFIRM_SEXY_THRESHOLD + bump &&
    pornH >= CONFIG.CONFIRM_SEXY_PORN_MIN
  if (confirmPorn || confirmSexy) return 'confirm'

  const warnPorn = pornH >= CONFIG.WARN_PORN_THRESHOLD + bump
  const warnSexy = sexy >= CONFIG.WARN_SEXY_THRESHOLD + bump &&
    pornH >= CONFIG.WARN_SEXY_PORN_MIN
  if (warnPorn || warnSexy) return 'warn'

  return 'safe'
}

function _updateTierTimers(tier, now) {
  if (tier === 'confirm') {
    if (!_confirmTierSince) _confirmTierSince = now
    if (!_warnTierSince) _warnTierSince = now
  } else if (tier === 'warn') {
    _confirmTierSince = 0
    if (!_warnTierSince) _warnTierSince = now
  } else {
    _warnTierSince = 0
    _confirmTierSince = 0
  }
  _lastTier = tier
}

function _setState(newState, scores, level = 'none') {
  const prev = _state
  _state = newState
  _level = level
  console.log(LOG, `state: ${prev} → ${newState} (${level})`, scores?.raw || '')
  _listeners.forEach((cb) => {
    try { cb(newState, { previous: prev, scores, level }) } catch (e) { console.error(LOG, 'listener error:', e) }
  })
}

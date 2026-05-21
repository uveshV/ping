/**
 * Face Validation — Remote face detection with hysteresis
 * 
 * Uses MediaPipe FaceMesh on the REMOTE stranger's video.
 * Detects face presence, size, stability, and disappearance.
 * Implements debounce and hysteresis to prevent flickering states.
 * 
 * This is SEPARATE from:
 * - localFaceWarning.js (local user's face)
 * - faceFilter.js (AR masks on local video)
 */

const LOG = '[FaceVal]'

/* ── Configuration ─────────────────────────────────────── */

const CONFIG = {
  // FaceMesh options
  MAX_FACES: 1,
  MIN_DETECTION_CONFIDENCE: 0.5,
  MIN_TRACKING_CONFIDENCE: 0.4,

  // Hysteresis: how many consecutive readings before state changes
  FACE_PRESENT_THRESHOLD: 3,     // 3 consecutive "face found" → confirmed present
  FACE_ABSENT_THRESHOLD: 5,      // 5 consecutive "no face" → confirmed absent

  // Face size validation (fraction of frame)
  MIN_FACE_SIZE: 0.04,           // face must be at least 4% of frame
  MAX_FACE_SIZE: 0.85,           // face shouldn't fill 85%+ (likely too close / static image)

  // Processing interval (separate from frame pipeline)
  PROCESS_INTERVAL_MS: 800,
}

/* ── State ─────────────────────────────────────────────── */

/** @type {'unknown'|'present'|'absent'} */
let _state = 'unknown'
let _consecutivePresent = 0
let _consecutiveAbsent = 0
let _lastFaceSize = 0
let _lastConfidence = 0

/** @type {FaceMesh|null} */
let _faceMesh = null
let _initialized = false
let _processingLock = false
let _intervalId = null

/** @type {Set<function>} */
const _listeners = new Set()

/* ── Public API ────────────────────────────────────────── */

/**
 * Initialize FaceMesh for remote face detection.
 * @returns {Promise<boolean>}
 */
export async function init() {
  if (_initialized) return true

  if (typeof window.FaceMesh === 'undefined') {
    console.warn(LOG, 'MediaPipe FaceMesh not loaded, face validation disabled')
    return false
  }

  try {
    _faceMesh = new window.FaceMesh({
      locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`
    })

    _faceMesh.setOptions({
      maxNumFaces: CONFIG.MAX_FACES,
      refineLandmarks: false,
      minDetectionConfidence: CONFIG.MIN_DETECTION_CONFIDENCE,
      minTrackingConfidence: CONFIG.MIN_TRACKING_CONFIDENCE,
    })

    _faceMesh.onResults(_onResults)
    _initialized = true
    console.log(LOG, 'initialized')
    return true
  } catch (e) {
    console.error(LOG, 'init failed:', e)
    return false
  }
}

/**
 * Start periodic face detection using the remote video.
 * @param {function} getVideoElement — returns current remote video element
 */
export function start(getVideoElement) {
  if (!_initialized) {
    console.warn(LOG, 'not initialized, call init() first')
    return
  }
  stop()

  _intervalId = setInterval(async () => {
    if (_processingLock) return
    const videoEl = getVideoElement()
    if (!videoEl || videoEl.paused || videoEl.readyState < 2 || videoEl.videoWidth === 0) return

    _processingLock = true
    try {
      await _faceMesh.send({ image: videoEl })
    } catch (e) {
      console.warn(LOG, 'send failed:', e.message)
    }
    _processingLock = false
  }, CONFIG.PROCESS_INTERVAL_MS)

  console.log(LOG, 'started')
}

/**
 * Stop face detection.
 */
export function stop() {
  if (_intervalId) {
    clearInterval(_intervalId)
    _intervalId = null
  }
  _processingLock = false
  console.log(LOG, 'stopped')
}

/**
 * Full reset (new stranger).
 */
export function reset() {
  stop()
  _state = 'unknown'
  _consecutivePresent = 0
  _consecutiveAbsent = 0
  _lastFaceSize = 0
  _lastConfidence = 0
  console.log(LOG, 'reset')
}

/**
 * Get current face state.
 */
export function getState() {
  return {
    state: _state,
    faceSize: _lastFaceSize,
    confidence: _lastConfidence,
    consecutivePresent: _consecutivePresent,
    consecutiveAbsent: _consecutiveAbsent,
  }
}

/**
 * Register state change listener.
 * Callback: (newState, detail) => void
 */
export function onStateChange(cb) {
  _listeners.add(cb)
  return () => _listeners.delete(cb)
}

/* ── Internal: FaceMesh results ────────────────────────── */

function _onResults(results) {
  const landmarks = results.multiFaceLandmarks
  const hasFaces = landmarks && landmarks.length > 0

  if (hasFaces) {
    const face = landmarks[0]
    const { size, confidence } = _analyzeFace(face)
    _lastFaceSize = size
    _lastConfidence = confidence

    // Validate face size
    if (size < CONFIG.MIN_FACE_SIZE) {
      // Too small → treat as absent
      _incrementAbsent()
      return
    }

    _consecutivePresent++
    _consecutiveAbsent = 0

    if (_state !== 'present' && _consecutivePresent >= CONFIG.FACE_PRESENT_THRESHOLD) {
      _setState('present')
    }
  } else {
    _incrementAbsent()
  }
}

function _incrementAbsent() {
  _consecutiveAbsent++
  _consecutivePresent = 0
  _lastFaceSize = 0
  _lastConfidence = 0

  if (_state !== 'absent' && _consecutiveAbsent >= CONFIG.FACE_ABSENT_THRESHOLD) {
    _setState('absent')
  }
}

function _setState(newState) {
  const prev = _state
  _state = newState
  console.log(LOG, `state: ${prev} → ${newState}`)
  _listeners.forEach((cb) => {
    try {
      cb(newState, {
        previous: prev,
        faceSize: _lastFaceSize,
        confidence: _lastConfidence,
      })
    } catch (e) {
      console.error(LOG, 'listener error:', e)
    }
  })
}

/**
 * Analyze face landmarks for size and confidence.
 */
function _analyzeFace(landmarks) {
  if (!landmarks || landmarks.length === 0) {
    return { size: 0, confidence: 0 }
  }

  // Calculate face bounding box in normalized coordinates
  let minX = 1, maxX = 0, minY = 1, maxY = 0
  // Use key facial points for reliable bounding
  const keyPoints = [10, 152, 234, 454, 1, 33, 263, 61, 291] // forehead, chin, ears, nose, eyes
  for (const idx of keyPoints) {
    if (landmarks[idx]) {
      minX = Math.min(minX, landmarks[idx].x)
      maxX = Math.max(maxX, landmarks[idx].x)
      minY = Math.min(minY, landmarks[idx].y)
      maxY = Math.max(maxY, landmarks[idx].y)
    }
  }

  const width = maxX - minX
  const height = maxY - minY
  const size = width * height // fraction of frame area

  // Confidence approximation: based on face size and landmark spread
  const confidence = Math.min(1, size * 10) // simple heuristic

  return { size, confidence }
}

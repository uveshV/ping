/**
 * Frame Pipeline — Dedicated frame capture & analysis engine
 * 
 * Captures fresh frames from the remote video using an offscreen canvas.
 * Validates currentTime changes to prevent stale-frame processing.
 * Provides frame data and metrics to downstream consumers (health, nsfw, face).
 * 
 * Performance:
 * - Adaptive interval (faster on desktop, slower on mobile)
 * - Single offscreen canvas reused per cycle
 * - No DOM manipulation
 */

import * as StreamMgr from './streamManager.js'

const LOG = '[FramePipe]'

/* ── Configuration ────────────────────────────────────────── */

const CONFIG = {
  INTERVAL_DESKTOP: 600,      // ms between captures (desktop)
  INTERVAL_MOBILE: 1200,       // ms between captures (mobile)
  CANVAS_WIDTH: 224,           // downscaled for ML — matches NSFWJS input
  CANVAS_HEIGHT: 224,
  STALE_THRESHOLD_MS: 3000,    // if currentTime hasn't changed in 3s → frozen
  MIN_VIDEO_READY_STATE: 2,    // HAVE_CURRENT_DATA
}

/* ── State ────────────────────────────────────────────────── */

/** @type {OffscreenCanvas|HTMLCanvasElement|null} */
let _canvas = null
/** @type {CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D|null} */
let _ctx = null
let _intervalId = null
let _isRunning = false
let _lastCurrentTime = -1
let _lastCaptureTimestamp = 0
let _staleStartAt = 0           // when currentTime first stopped changing
let _frameCount = 0

/** @type {Set<function>} */
const _consumers = new Set()

/* ── Public API ───────────────────────────────────────────── */

/**
 * Start the frame capture loop.
 * Automatically adapts interval based on viewport width.
 */
export function start() {
  if (_isRunning) {
    console.log(LOG, 'already running')
    return
  }

  _ensureCanvas()
  _isRunning = true
  _lastCurrentTime = -1
  _staleStartAt = 0
  _frameCount = 0

  const isMobile = window.matchMedia('(max-width: 767px)').matches
  const interval = isMobile ? CONFIG.INTERVAL_MOBILE : CONFIG.INTERVAL_DESKTOP

  _intervalId = setInterval(_captureFrame, interval)
  console.log(LOG, `started (${interval}ms interval, ${isMobile ? 'mobile' : 'desktop'})`)
}

/**
 * Stop the frame capture loop and release resources.
 */
export function stop() {
  if (!_isRunning) return
  _isRunning = false

  if (_intervalId) {
    clearInterval(_intervalId)
    _intervalId = null
  }

  _lastCurrentTime = -1
  _staleStartAt = 0
  _frameCount = 0
  console.log(LOG, 'stopped')
}

/**
 * Register a frame consumer.
 * Callback: (frameData: FrameData) => void
 * @returns {function} unsubscribe
 */
export function onFrame(cb) {
  _consumers.add(cb)
  return () => _consumers.delete(cb)
}

/**
 * Is the pipeline currently running?
 */
export function isRunning() {
  return _isRunning
}

/**
 * Get debug stats.
 */
export function getStats() {
  return {
    isRunning: _isRunning,
    frameCount: _frameCount,
    lastCurrentTime: _lastCurrentTime,
    isFrozen: _isFrozen(),
    staleDuration: _staleStartAt > 0 ? Date.now() - _staleStartAt : 0,
  }
}

/* ── Frame Capture ────────────────────────────────────────── */

function _captureFrame() {
  if (!_isRunning) return

  const videoEl = StreamMgr.getVideoElement()
  if (!videoEl || !StreamMgr.isBound()) return

  // Check video readiness
  if (videoEl.readyState < CONFIG.MIN_VIDEO_READY_STATE || videoEl.paused || videoEl.videoWidth === 0) {
    return
  }

  const currentTime = videoEl.currentTime

  // Track stale/frozen detection
  if (_lastCurrentTime >= 0 && currentTime === _lastCurrentTime) {
    if (_staleStartAt === 0) _staleStartAt = Date.now()
  } else {
    _staleStartAt = 0
  }
  _lastCurrentTime = currentTime

  // Draw fresh frame to offscreen canvas
  try {
    _ctx.drawImage(videoEl, 0, 0, CONFIG.CANVAS_WIDTH, CONFIG.CANVAS_HEIGHT)
  } catch (e) {
    console.warn(LOG, 'drawImage failed:', e.message)
    return
  }

  _frameCount++
  _lastCaptureTimestamp = Date.now()

  /** @type {ImageData} */
  let imageData
  try {
    imageData = _ctx.getImageData(0, 0, CONFIG.CANVAS_WIDTH, CONFIG.CANVAS_HEIGHT)
  } catch (e) {
    console.warn(LOG, 'getImageData failed (tainted canvas?):', e.message)
    return
  }

  const frameData = {
    canvas: _canvas,
    ctx: _ctx,
    imageData,
    width: CONFIG.CANVAS_WIDTH,
    height: CONFIG.CANVAS_HEIGHT,
    currentTime,
    frameNumber: _frameCount,
    isFrozen: _isFrozen(),
    timestamp: _lastCaptureTimestamp,
  }

  // Dispatch to all consumers
  _consumers.forEach((cb) => {
    try { cb(frameData) } catch (e) { console.error(LOG, 'consumer error:', e) }
  })
}

function _isFrozen() {
  return _staleStartAt > 0 && (Date.now() - _staleStartAt) > CONFIG.STALE_THRESHOLD_MS
}

/* ── Canvas Management ────────────────────────────────────── */

function _ensureCanvas() {
  if (_canvas) return

  // Prefer OffscreenCanvas for performance; fall back to regular canvas
  if (typeof OffscreenCanvas !== 'undefined') {
    _canvas = new OffscreenCanvas(CONFIG.CANVAS_WIDTH, CONFIG.CANVAS_HEIGHT)
    _ctx = _canvas.getContext('2d', { willReadFrequently: true })
  } else {
    _canvas = document.createElement('canvas')
    _canvas.width = CONFIG.CANVAS_WIDTH
    _canvas.height = CONFIG.CANVAS_HEIGHT
    _ctx = _canvas.getContext('2d', { willReadFrequently: true })
  }

  console.log(LOG, 'canvas created', CONFIG.CANVAS_WIDTH, '×', CONFIG.CANVAS_HEIGHT)
}

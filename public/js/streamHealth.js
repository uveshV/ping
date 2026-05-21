/**
 * Stream Health — Video stream quality & validity analysis
 * 
 * Detects:
 * - Black screens (very low brightness)
 * - Dark / low-light conditions
 * - Frozen / static camera (no motion between frames)
 * - Static images being shared (identical frame hashes)
 * - Disconnected / dead streams
 * 
 * Uses lightweight pixel-level analysis on downscaled frames
 * from the frame pipeline. No ML models needed.
 */

const LOG = '[StreamHP]'

/* ── Configuration ─────────────────────────────────────── */

const CONFIG = {
  // Brightness thresholds (0-255 range)
  BLACK_SCREEN_THRESHOLD: 8,
  DARK_SCREEN_THRESHOLD: 25,

  // Motion detection: percentage of changed pixels required
  MOTION_CHANGE_THRESHOLD: 0.012,  // 1.2% of pixels must differ
  PIXEL_DIFF_THRESHOLD: 20,        // per-channel difference to count as changed

  // Frame hash — for detecting static image sharing
  HASH_IDENTICAL_STREAK: 8,        // N identical hashes in a row → static image

  // Sample step for performance (skip every N pixels)
  SAMPLE_STEP: 4,
}

/* ── State ─────────────────────────────────────────────── */

/** @type {Uint8ClampedArray|null} */
let _prevPixels = null
let _lastHash = ''
let _identicalHashStreak = 0

/**
 * @typedef {Object} HealthResult
 * @property {number}  brightness    — average 0-255
 * @property {boolean} isBlack       — effectively black screen
 * @property {boolean} isDark        — low-light warning
 * @property {number}  motionScore   — 0.0 to 1.0 (fraction of changed pixels)
 * @property {boolean} hasMotion     — enough pixels changed
 * @property {boolean} isFrozen      — passed from frame pipeline
 * @property {boolean} isStaticImage — identical frame hash streak
 * @property {string}  frameHash     — fast perceptual hash
 */

/* ── Public API ────────────────────────────────────────── */

/**
 * Analyze a frame from the pipeline.
 * @param {Object} frameData — from framePipeline.js onFrame callback
 * @returns {HealthResult}
 */
export function analyze(frameData) {
  const { imageData, isFrozen } = frameData
  const pixels = imageData.data // Uint8ClampedArray [R,G,B,A, R,G,B,A, ...]
  const total = imageData.width * imageData.height

  // ── Brightness ──
  const brightness = _calcBrightness(pixels, total)
  const isBlack = brightness < CONFIG.BLACK_SCREEN_THRESHOLD
  const isDark = brightness < CONFIG.DARK_SCREEN_THRESHOLD && !isBlack

  // ── Motion ──
  const { motionScore, hasMotion } = _calcMotion(pixels, total)

  // ── Frame hash ──
  const frameHash = _fastHash(pixels, imageData.width, imageData.height)
  if (frameHash === _lastHash) {
    _identicalHashStreak++
  } else {
    _identicalHashStreak = 0
    _lastHash = frameHash
  }
  const isStaticImage = _identicalHashStreak >= CONFIG.HASH_IDENTICAL_STREAK

  // Store current pixels for next motion comparison
  _prevPixels = new Uint8ClampedArray(pixels)

  return {
    brightness: Math.round(brightness * 100) / 100,
    isBlack,
    isDark,
    motionScore: Math.round(motionScore * 10000) / 10000,
    hasMotion,
    isFrozen,
    isStaticImage,
    frameHash,
  }
}

/**
 * Reset state (on new stranger / reconnect).
 */
export function reset() {
  _prevPixels = null
  _lastHash = ''
  _identicalHashStreak = 0
  console.log(LOG, 'reset')
}

/**
 * Get debug info.
 */
export function getDebugInfo() {
  return {
    identicalHashStreak: _identicalHashStreak,
    lastHash: _lastHash,
    hasPrevFrame: _prevPixels !== null,
  }
}

/* ── Internals ─────────────────────────────────────────── */

/**
 * Average brightness across sampled pixels.
 */
function _calcBrightness(pixels, total) {
  let sum = 0
  let count = 0
  const step = CONFIG.SAMPLE_STEP * 4 // step in RGBA stride

  for (let i = 0; i < pixels.length; i += step) {
    // Luminance approximation: 0.299R + 0.587G + 0.114B
    sum += pixels[i] * 0.299 + pixels[i + 1] * 0.587 + pixels[i + 2] * 0.114
    count++
  }

  return count > 0 ? sum / count : 0
}

/**
 * Motion score: fraction of pixels that changed significantly from previous frame.
 */
function _calcMotion(pixels, total) {
  if (!_prevPixels || _prevPixels.length !== pixels.length) {
    return { motionScore: 1, hasMotion: true } // first frame → assume motion
  }

  let changedPixels = 0
  let sampledPixels = 0
  const threshold = CONFIG.PIXEL_DIFF_THRESHOLD
  const step = CONFIG.SAMPLE_STEP * 4

  for (let i = 0; i < pixels.length; i += step) {
    const dr = Math.abs(pixels[i] - _prevPixels[i])
    const dg = Math.abs(pixels[i + 1] - _prevPixels[i + 1])
    const db = Math.abs(pixels[i + 2] - _prevPixels[i + 2])

    if (dr > threshold || dg > threshold || db > threshold) {
      changedPixels++
    }
    sampledPixels++
  }

  const motionScore = sampledPixels > 0 ? changedPixels / sampledPixels : 0
  return {
    motionScore,
    hasMotion: motionScore > CONFIG.MOTION_CHANGE_THRESHOLD,
  }
}

/**
 * Fast perceptual hash: 8×8 grid average luminance → hex string.
 * Not cryptographic. Just for detecting identical frames.
 */
function _fastHash(pixels, width, height) {
  const gridW = 8, gridH = 8
  const cellW = Math.floor(width / gridW)
  const cellH = Math.floor(height / gridH)
  const values = []

  for (let gy = 0; gy < gridH; gy++) {
    for (let gx = 0; gx < gridW; gx++) {
      let sum = 0, count = 0
      const startX = gx * cellW
      const startY = gy * cellH
      // Sample center of each cell
      for (let dy = 0; dy < cellH; dy += 2) {
        for (let dx = 0; dx < cellW; dx += 2) {
          const idx = ((startY + dy) * width + (startX + dx)) * 4
          sum += pixels[idx] * 0.299 + pixels[idx + 1] * 0.587 + pixels[idx + 2] * 0.114
          count++
        }
      }
      values.push(count > 0 ? sum / count : 0)
    }
  }

  // Compute average and build binary hash
  const avg = values.reduce((a, b) => a + b, 0) / values.length
  let bits = ''
  for (const v of values) {
    bits += v >= avg ? '1' : '0'
  }

  // Convert 64-bit binary string to hex
  let hex = ''
  for (let i = 0; i < 64; i += 4) {
    hex += parseInt(bits.substring(i, i + 4), 2).toString(16)
  }
  return hex
}

/**
 * Lazy AI Resource Loader
 * 
 * Centralized, deduplicated, on-demand loader for all heavy AI/ML scripts.
 * Nothing loads until explicitly requested — typically after a successful
 * video connection.
 * 
 * Features:
 * - Promise-based deduplication (each script loads at most once)
 * - Sequential dependency ordering (TF.js before NSFWJS)
 * - requestIdleCallback fallback for non-critical warm-up
 * - No DOM layout changes — only appends <script> tags
 * 
 * Usage:
 *   import { loadAIResources, loadMediaPipe, isAIReady } from './lazyAILoader.js'
 *   await loadAIResources()   // loads TF.js + NSFWJS
 *   await loadMediaPipe()     // loads MediaPipe face_mesh + utils
 */

const LOG = '[LazyAI]'

/* ── Script registry (deduplication) ─────────────────── */

/** @type {Map<string, Promise<void>>} */
const _loadingScripts = new Map()

/** @type {Set<string>} */
const _loadedScripts = new Set()

/* ── State flags ─────────────────────────────────────── */

let _tfReady = false
let _nsfwReady = false
let _mediaPipeReady = false
let _allAIReady = false

/* ── Core script loader ──────────────────────────────── */

/**
 * Load a single external script by URL.
 * Returns immediately if already loaded. Deduplicates in-flight loads.
 * 
 * @param {string} src - Script URL
 * @param {Object} [opts]
 * @param {boolean} [opts.crossorigin] - Set crossorigin="anonymous"
 * @returns {Promise<void>}
 */
function loadScript(src, opts = {}) {
  // Already loaded
  if (_loadedScripts.has(src)) {
    return Promise.resolve()
  }

  // Already in-flight
  if (_loadingScripts.has(src)) {
    return _loadingScripts.get(src)
  }

  const promise = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = src
    if (opts.crossorigin !== false) {
      script.crossOrigin = 'anonymous'
    }
    script.onload = () => {
      _loadedScripts.add(src)
      _loadingScripts.delete(src)
      console.log(LOG, 'loaded:', src)
      resolve()
    }
    script.onerror = () => {
      _loadingScripts.delete(src)
      console.error(LOG, 'failed to load:', src)
      reject(new Error(`Failed to load script: ${src}`))
    }
    document.head.appendChild(script)
  })

  _loadingScripts.set(src, promise)
  return promise
}

/* ── Public API ──────────────────────────────────────── */

/**
 * Load TensorFlow.js + NSFWJS (in correct dependency order).
 * Safe to call multiple times — only loads once.
 * 
 * @returns {Promise<boolean>} true if both loaded successfully
 */
export async function loadAIResources() {
  if (_tfReady && _nsfwReady) return true

  try {
    // TF.js must load before NSFWJS
    if (!_tfReady) {
      await loadScript('https://cdn.jsdelivr.net/npm/@tensorflow/tfjs/dist/tf.min.js')
      _tfReady = typeof window.tf !== 'undefined'
      if (_tfReady) {
        console.log(LOG, 'TensorFlow.js ready')
      }
    }

    if (!_nsfwReady && _tfReady) {
      await loadScript('https://unpkg.com/nsfwjs')
      _nsfwReady = typeof window.nsfwjs !== 'undefined'
      if (_nsfwReady) {
        console.log(LOG, 'NSFWJS ready')
      }
    }

    _allAIReady = _tfReady && _nsfwReady
    return _allAIReady
  } catch (e) {
    console.error(LOG, 'AI resource load failed:', e)
    return false
  }
}

/**
 * Load MediaPipe FaceMesh + utilities.
 * Safe to call multiple times — only loads once.
 * 
 * @returns {Promise<boolean>} true if all loaded successfully
 */
export async function loadMediaPipe() {
  if (_mediaPipeReady) return true

  try {
    await Promise.all([
      loadScript('https://cdn.jsdelivr.net/npm/@mediapipe/camera_utils/camera_utils.js'),
      loadScript('https://cdn.jsdelivr.net/npm/@mediapipe/drawing_utils/drawing_utils.js'),
      loadScript('https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/face_mesh.js'),
    ])

    _mediaPipeReady = typeof window.FaceMesh !== 'undefined'
    if (_mediaPipeReady) {
      console.log(LOG, 'MediaPipe ready')
    }
    return _mediaPipeReady
  } catch (e) {
    console.error(LOG, 'MediaPipe load failed:', e)
    return false
  }
}

/**
 * Load ALL AI resources (TF + NSFW + MediaPipe).
 * Typically called after first successful video connection.
 * 
 * @returns {Promise<boolean>}
 */
export async function loadAllAI() {
  const [aiOk, mpOk] = await Promise.all([
    loadAIResources(),
    loadMediaPipe(),
  ])
  _allAIReady = aiOk && mpOk
  return _allAIReady
}

/**
 * Pre-warm AI resources during idle time.
 * Non-blocking — uses requestIdleCallback if available.
 * Does NOT block the UI thread.
 */
export function warmUpWhenIdle() {
  if (_allAIReady) return

  const doWarmUp = () => {
    console.log(LOG, 'idle warm-up starting...')
    loadAllAI().then((ok) => {
      console.log(LOG, 'idle warm-up complete:', ok)
    }).catch((e) => {
      console.warn(LOG, 'idle warm-up failed (non-critical):', e)
    })
  }

  if (typeof requestIdleCallback !== 'undefined') {
    requestIdleCallback(doWarmUp, { timeout: 8000 })
  } else {
    setTimeout(doWarmUp, 3000)
  }
}

/* ── State queries ───────────────────────────────────── */

/** Are TF.js + NSFWJS loaded? */
export function isAIReady() { return _tfReady && _nsfwReady }

/** Is MediaPipe loaded? */
export function isMediaPipeReady() { return _mediaPipeReady }

/** Are ALL AI resources loaded? */
export function isAllAIReady() { return _allAIReady }

/** Is TensorFlow.js loaded? */
export function isTFReady() { return _tfReady }

/** Is NSFWJS loaded? */
export function isNSFWReady() { return _nsfwReady }

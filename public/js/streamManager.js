/**
 * Stream Manager — Centralized remote video stream tracker
 * 
 * Responsibilities:
 * - Track the active remote video element and stream
 * - Detect stream replacement / reconnects
 * - Provide safe accessors for downstream pipelines
 * - Emit lifecycle events for bind/unbind/replace
 * 
 * Does NOT touch:
 * - Local video / MediaPipe filters
 * - WebRTC signaling
 * - UI rendering
 */

const LOG = '[StreamMgr]'

/** @typedef {'idle'|'bound'|'stale'} StreamState */

/**
 * @typedef {Object} StreamSnapshot
 * @property {HTMLVideoElement|null} videoEl
 * @property {MediaStream|null}      stream
 * @property {string|null}           streamId
 * @property {number}                boundAt
 * @property {StreamState}           state
 */

/** @type {StreamSnapshot} */
let _snap = _emptySnap()

/** @type {Set<function>} */
const _listeners = new Set()

function _emptySnap() {
  return { videoEl: null, stream: null, streamId: null, boundAt: 0, state: 'idle' }
}

/* ── Public API ─────────────────────────────────────────── */

/**
 * Bind to a remote video element after a new WebRTC stream arrives.
 * Detects if the stream is new or a replacement.
 * @param {HTMLVideoElement} videoEl
 */
export function bindRemoteStream(videoEl) {
  if (!videoEl) {
    console.warn(LOG, 'bindRemoteStream called with null element')
    return
  }

  const stream = videoEl.srcObject
  const newId = stream?.id || null

  // Same stream? No-op
  if (_snap.state === 'bound' && _snap.streamId === newId && _snap.videoEl === videoEl) {
    console.log(LOG, 'same stream, skipping rebind')
    return
  }

  // Tear down previous binding if needed
  if (_snap.state === 'bound') {
    console.log(LOG, 'replacing previous stream', _snap.streamId, '→', newId)
    _notify('replace', { previous: _snap.streamId, next: newId })
  }

  _snap = {
    videoEl,
    stream: stream || null,
    streamId: newId,
    boundAt: Date.now(),
    state: 'bound',
  }

  console.log(LOG, 'bound remote stream', newId)
  _notify('bind', { streamId: newId })
}

/**
 * Unbind — called when the peer disconnects or user moves on.
 */
export function unbind() {
  if (_snap.state === 'idle') return
  console.log(LOG, 'unbinding stream', _snap.streamId)
  _notify('unbind', { streamId: _snap.streamId })
  _snap = _emptySnap()
}

/**
 * Get current snapshot (read-only copy).
 * @returns {Readonly<StreamSnapshot>}
 */
export function getSnapshot() {
  return { ..._snap }
}

/**
 * Is the stream currently live and bound?
 * @returns {boolean}
 */
export function isBound() {
  return _snap.state === 'bound' && _snap.videoEl !== null
}

/**
 * Get the active remote video element (or null).
 * @returns {HTMLVideoElement|null}
 */
export function getVideoElement() {
  return _snap.videoEl
}

/**
 * Register a lifecycle listener.
 * Callback signature: (event: string, data: object) => void
 * Events: 'bind', 'unbind', 'replace'
 */
export function onStreamEvent(cb) {
  _listeners.add(cb)
  return () => _listeners.delete(cb) // unsubscribe fn
}

/**
 * Check if the video element is producing frames.
 * @returns {boolean}
 */
export function isVideoActive() {
  const v = _snap.videoEl
  if (!v) return false
  return !v.paused && v.readyState >= v.HAVE_CURRENT_DATA && v.videoWidth > 0
}

/**
 * Get the current video currentTime (for stale frame detection).
 * @returns {number}
 */
export function getCurrentTime() {
  return _snap.videoEl?.currentTime || 0
}

/* ── Internals ──────────────────────────────────────────── */

function _notify(event, data) {
  _listeners.forEach((cb) => {
    try { cb(event, data) } catch (e) { console.error(LOG, 'listener error:', e) }
  })
}

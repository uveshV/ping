/**
 * PingChat — Emoji Mart picker, Klipy GIF modal (via /api/gifs/search), reaction tray.
 */

export const LIVE_REACTION_EMOJIS = ['❤️', '😂', '🔥', '👋', '👍']

export function isLiveReactionEmoji(ch) {
  return LIVE_REACTION_EMOJIS.includes(ch)
}

let emojiMartPromise = null

function loadEmojiMart() {
  if (!emojiMartPromise) {
    emojiMartPromise = Promise.all([
      import('https://cdn.jsdelivr.net/npm/@emoji-mart/data@1.2.1/+esm'),
      import('https://cdn.jsdelivr.net/npm/emoji-mart@5.6.0/+esm')
    ]).then(([dataMod, martMod]) => {
      const data = dataMod.default
      const Picker =
        martMod.Picker ||
        martMod.default?.Picker ||
        (typeof martMod.default === 'function' ? martMod.default : null)
      if (!data || !Picker) throw new Error('emoji-mart init failed')
      return { data, Picker }
    })
  }
  return emojiMartPromise
}

let activeEmojiPicker = null
let activeEmojiWrap = null

function closeEmojiPicker() {
  activeEmojiWrap?.remove()
  activeEmojiWrap = null
  activeEmojiPicker = null
}

function positionNearAnchor(anchor, el, preferAbove = true) {
  const r = anchor.getBoundingClientRect()
  const margin = 8
  el.style.position = 'fixed'
  el.style.zIndex = '10045'
  const w = el.offsetWidth
  const h = el.offsetHeight
  let left = r.left + r.width / 2 - w / 2
  left = Math.max(margin, Math.min(left, window.innerWidth - w - margin))
  let top = preferAbove ? r.top - h - margin : r.bottom + margin
  if (top < margin) top = r.bottom + margin
  if (top + h > window.innerHeight - margin) top = window.innerHeight - h - margin
  el.style.left = `${left}px`
  el.style.top = `${top}px`
}

/**
 * Toggle Emoji Mart anchored to a button; inserts native emoji into input at caret or end.
 */
export async function toggleEmojiPicker(anchor, inputEl, { theme } = {}) {
  if (activeEmojiWrap && activeEmojiWrap.dataset.anchorId === (anchor.id || anchor.dataset.pcAnchor)) {
    closeEmojiPicker()
    return
  }
  closeEmojiPicker()

  const anchorKey = anchor.id || `pc-emoji-${Date.now()}`
  if (!anchor.id) anchor.dataset.pcAnchor = anchorKey

  let data
  let Picker
  try {
    ;({ data, Picker } = await loadEmojiMart())
  } catch (e) {
    console.error(e)
    return
  }
  const wrap = document.createElement('div')
  wrap.className = 'pc-emoji-anchor-wrap'
  wrap.dataset.anchorId = anchorKey

  const resolvedTheme =
    theme || (document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light')

  const picker = new Picker({
    data,
    theme: resolvedTheme,
    previewPosition: 'none',
    skinTonePosition: 'none',
    onEmojiSelect: (emoji) => {
      const ch = emoji.native || emoji.shortcodes || ''
      if (!ch || !inputEl) return
      const start = inputEl.selectionStart ?? inputEl.value.length
      const end = inputEl.selectionEnd ?? inputEl.value.length
      const v = inputEl.value
      inputEl.value = v.slice(0, start) + ch + v.slice(end)
      const next = start + ch.length
      inputEl.focus()
      try {
        inputEl.setSelectionRange(next, next)
      } catch {
        /* ignore */
      }
      closeEmojiPicker()
    }
  })

  wrap.appendChild(picker)
  document.body.appendChild(wrap)
  requestAnimationFrame(() => {
    positionNearAnchor(anchor, wrap)
    requestAnimationFrame(() => positionNearAnchor(anchor, wrap))
  })

  activeEmojiWrap = wrap
  activeEmojiPicker = picker

  const onDoc = (e) => {
    if (!wrap.contains(e.target) && e.target !== anchor && !anchor.contains(e.target)) {
      closeEmojiPicker()
      document.removeEventListener('mousedown', onDoc, true)
    }
  }
  document.addEventListener('mousedown', onDoc, true)

  const onReposition = () => {
    if (activeEmojiWrap === wrap) positionNearAnchor(anchor, wrap)
  }
  window.addEventListener('resize', onReposition)
  const obs = new MutationObserver(() => {
    if (!document.body.contains(wrap)) {
      window.removeEventListener('resize', onReposition)
      obs.disconnect()
    }
  })
  obs.observe(document.body, { childList: true, subtree: true })
}

export function closeAnyEmojiPicker() {
  closeEmojiPicker()
}

function extractGifUrl(item) {
  const file = item?.file
  if (!file || typeof file !== 'object') return ''
  const prefer = ['sd', 'md', 'hd', 'uhd', 'source']
  for (const q of prefer) {
    const u = file[q]?.gif?.url
    if (u) return u
  }
  for (const k of Object.keys(file)) {
    const u = file[k]?.gif?.url
    if (u) return u
  }
  return ''
}

function extractPreviewUrl(item) {
  const file = item?.file
  if (!file || typeof file !== 'object') return ''
  for (const q of ['preview', 'sd', 'md', 'hd']) {
    const j = file[q]?.jpg?.url || file[q]?.webp?.url
    if (j) return j
  }
  return ''
}

async function fetchGifResults(query) {
  const params = new URLSearchParams({ per_page: '24' })
  const trimmed = String(query || '').trim()
  if (trimmed) params.set('q', trimmed)
  const sessionId = localStorage.getItem('sessionId') || sessionStorage.getItem('sessionId')
  const res = await fetch(`/api/gifs/search?${params}`, {
    headers: sessionId ? { Authorization: `Bearer ${sessionId}` } : {}
  })
  const data = await res.json().catch(() => ({}))
  if (!data?.success || !Array.isArray(data.items)) return []
  return data.items
}

/**
 * Lightweight GIF search modal; onPick(url) called when user selects a GIF.
 */
export function openGifSearchModal({ onPick, onClose } = {}) {
  const backdrop = document.createElement('div')
  backdrop.className = 'pc-gif-backdrop'
  backdrop.setAttribute('role', 'dialog')
  backdrop.setAttribute('aria-modal', 'true')
  backdrop.setAttribute('aria-label', 'Search GIFs')

  const modal = document.createElement('div')
  modal.className = 'pc-gif-modal'

  const head = document.createElement('div')
  head.className = 'pc-gif-head'

  const search = document.createElement('input')
  search.type = 'search'
  search.className = 'pc-gif-search'
  search.placeholder = 'Search GIFs…'
  search.autocomplete = 'off'

  const closeBtn = document.createElement('button')
  closeBtn.type = 'button'
  closeBtn.className = 'pc-gif-close'
  closeBtn.innerHTML = '×'
  closeBtn.setAttribute('aria-label', 'Close')

  const gridWrap = document.createElement('div')
  gridWrap.className = 'pc-gif-grid-wrap'

  const grid = document.createElement('div')
  grid.className = 'pc-gif-grid'

  let loadingEl = null
  let debounceTimer = null

  function setLoading(on) {
    if (on) {
      if (loadingEl) return
      loadingEl = document.createElement('div')
      loadingEl.className = 'pc-gif-loading'
      loadingEl.textContent = 'Loading…'
      gridWrap.innerHTML = ''
      gridWrap.appendChild(loadingEl)
    } else if (loadingEl) {
      loadingEl.remove()
      loadingEl = null
    }
  }

  function renderItems(items, queryLabel = '') {
    grid.innerHTML = ''
    if (!items.length) {
      const empty = document.createElement('div')
      empty.className = 'pc-gif-empty'
      empty.textContent = queryLabel ? 'No GIFs found.' : 'No results yet. Try a search above.'
      gridWrap.innerHTML = ''
      gridWrap.appendChild(empty)
      return
    }
    gridWrap.innerHTML = ''
    gridWrap.appendChild(grid)
    items.forEach((item) => {
      const url = item.url || extractGifUrl(item)
      const prev = item.preview || extractPreviewUrl(item) || url
      if (!url) return
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'pc-gif-tile'
      const img = document.createElement('img')
      img.src = prev
      img.alt = item.title || 'GIF'
      img.loading = 'lazy'
      btn.appendChild(img)
      btn.addEventListener('click', () => {
        onPick?.(url)
        cleanup()
      })
      grid.appendChild(btn)
    })
  }

  async function runSearch(q) {
    const query = String(q || '').trim()
    setLoading(true)
    try {
      const items = await fetchGifResults(query)
      setLoading(false)
      renderItems(items, query)
    } catch {
      setLoading(false)
      gridWrap.innerHTML = ''
      const empty = document.createElement('div')
      empty.className = 'pc-gif-empty'
      empty.textContent = 'Could not load GIFs. Try again.'
      gridWrap.appendChild(empty)
    }
  }

  search.addEventListener('input', () => {
    clearTimeout(debounceTimer)
    debounceTimer = setTimeout(() => runSearch(search.value), 320)
  })

  function cleanup() {
    clearTimeout(debounceTimer)
    backdrop.remove()
    document.removeEventListener('keydown', onKey)
    onClose?.()
  }

  function onKey(e) {
    if (e.key === 'Escape') cleanup()
  }

  closeBtn.addEventListener('click', cleanup)
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) cleanup()
  })
  document.addEventListener('keydown', onKey)

  head.append(search, closeBtn)
  modal.append(head, gridWrap)
  backdrop.appendChild(modal)
  document.body.appendChild(backdrop)

  search.focus()
  runSearch('')
}

let activeTray = null
/** @type {null | (() => void)} */
let reactionTrayTeardown = null

export function closeReactionTray() {
  reactionTrayTeardown?.()
  reactionTrayTeardown = null
  activeTray?.remove()
  activeTray = null
}

/**
 * Fixed reaction bar near anchor; calls onSelect(emoji) for each tap.
 * Tray stays open for rapid repeat sends; closes on outside click or Escape.
 */
export function openReactionTray(anchor, { onSelect, className = '' } = {}) {
  closeReactionTray()
  const tray = document.createElement('div')
  tray.className = `pc-reaction-tray ${className}`.trim()
  tray.setAttribute('role', 'toolbar')
  tray.setAttribute('aria-label', 'Reactions')

  LIVE_REACTION_EMOJIS.forEach((emoji) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'pc-reaction-tray-btn'
    b.textContent = emoji
    b.setAttribute('aria-label', `Send ${emoji}`)
    b.addEventListener('click', (ev) => {
      ev.stopPropagation()
      onSelect?.(emoji)
    })
    tray.appendChild(b)
  })

  document.body.appendChild(tray)
  activeTray = tray

  const position = () => {
    const r = anchor.getBoundingClientRect()
    const margin = 8
    const tw = tray.offsetWidth
    const th = tray.offsetHeight
    let left = r.left + r.width / 2 - tw / 2
    left = Math.max(margin, Math.min(left, window.innerWidth - tw - margin))
    let top = r.top - th - margin
    if (top < margin) top = r.bottom + margin
    tray.style.left = `${left}px`
    tray.style.top = `${top}px`
  }
  requestAnimationFrame(position)

  const teardown = () => {
    document.removeEventListener('mousedown', onDoc, true)
    document.removeEventListener('keydown', onKey, true)
    window.removeEventListener('resize', onResize)
    if (reactionTrayTeardown === teardown) reactionTrayTeardown = null
  }

  const onDoc = (e) => {
    if (!tray.contains(e.target) && e.target !== anchor && !anchor.contains(e.target)) {
      closeReactionTray()
    }
  }
  document.addEventListener('mousedown', onDoc, true)

  const onKey = (e) => {
    if (e.key === 'Escape') closeReactionTray()
  }
  document.addEventListener('keydown', onKey, true)

  const onResize = () => position()
  window.addEventListener('resize', onResize)

  reactionTrayTeardown = teardown
}

/**
 * Floating livestream-style reaction over a layer element.
 */
export function spawnFloatingReaction(layerEl, emoji) {
  if (!layerEl || !emoji) return
  const node = document.createElement('div')
  node.className = 'pc-float-reaction'
  node.setAttribute('aria-hidden', 'true')
  node.textContent = emoji
  const leftPct = 12 + Math.random() * 76
  const drift = `${(Math.random() - 0.5) * 36}px`
  node.style.setProperty('--pc-left', `${leftPct}%`)
  node.style.setProperty('--pc-rx', drift)
  layerEl.appendChild(node)

  let removed = false
  const dispose = () => {
    if (removed) return
    removed = true
    window.clearTimeout(failsafeTimer)
    node.removeEventListener('animationend', onAnimationEnd)
    node.remove()
  }

  const onAnimationEnd = () => dispose()
  const failsafeTimer = window.setTimeout(dispose, 2600)
  node.addEventListener('animationend', onAnimationEnd)
}

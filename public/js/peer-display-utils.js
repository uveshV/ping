/**
 * Shared peer flag + country helpers (Video + Text chat).
 */

export const countryNameToIso = new Map()

export function fillCountryIsoMapFromCountriesList(countries) {
  countryNameToIso.clear()
  if (!Array.isArray(countries)) return
  for (const c of countries) {
    const name = String(c.name || '').trim().toLowerCase()
    const code = String(c.code || '').trim().toLowerCase()
    if (name && code) countryNameToIso.set(name, code)
  }
}

export function peerCountryToIso2(countryRaw) {
  const s = String(countryRaw || '').trim()
  if (!s) return ''
  if (/^[a-z]{2}$/i.test(s)) return s.toLowerCase()
  return countryNameToIso.get(s.toLowerCase()) || ''
}

export function peerPlaceSubtitle(profile = {}) {
  return [profile.city, profile.country].filter(Boolean).join(' · ')
}

/** Country, City — used on mobile video stranger card (matches reference wording). */
export function peerPlaceCountryCityComma(profile = {}) {
  return [profile.country, profile.city].filter(Boolean).join(', ')
}

function createGlobeFlagFallback() {
  const holder = document.createElement('span')
  holder.className = 'pc-peer-flag-globe'
  holder.innerHTML =
    '<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">' +
    '<circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="1.5" fill="none" opacity="0.35"/>' +
    '<path d="M2 12h20M12 2c2.6 5.2 2.6 14.8 0 20M12 2c-2.6 5.2-2.6 14.8 0 20"' +
    ' stroke="currentColor" stroke-width="1.5" fill="none" stroke-linecap="round" opacity="0.55"/>' +
    '</svg>'
  return holder
}

export function mountPeerFlag(slotEl, iso2, altLabel = '') {
  if (!slotEl) return
  slotEl.replaceChildren()
  slotEl.classList.add('peer-strip-flag-slot')
  const ring = document.createElement('span')
  ring.className = 'pc-peer-flag-ring'
  const safeIso = iso2 && /^[a-z]{2}$/i.test(String(iso2)) ? String(iso2).toLowerCase() : ''
  if (safeIso) {
    const img = document.createElement('img')
    img.className = 'pc-peer-flag-img'
    img.src = `https://hatscripts.github.io/circle-flags/flags/${safeIso}.svg`
    img.alt = altLabel ? `Flag (${altLabel})` : 'Country flag'
    img.width = 28
    img.height = 28
    img.loading = 'lazy'
    img.decoding = 'async'
    img.referrerPolicy = 'no-referrer'
    img.addEventListener(
      'error',
      () => {
        img.remove()
        if (!ring.querySelector('.pc-peer-flag-globe')) ring.appendChild(createGlobeFlagFallback())
      },
      { once: true }
    )
    ring.appendChild(img)
  } else {
    ring.appendChild(createGlobeFlagFallback())
  }
  slotEl.appendChild(ring)
}

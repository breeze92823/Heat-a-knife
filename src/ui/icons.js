// Cartoon SVG icons for the HUD and windows: thick dark outline, flat fills with one highlight,
// drawn on a 64x64 box. Each returns an SVG string (sized by CSS: the svg fills its box).
const O = '#1b1410' // outline
const svg = (body, view = '0 0 64 64') => `<svg viewBox="${view}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${body}</svg>`

let gid = 0
const uid = (p) => `${p}${++gid}`

export function trophy() {
  const g = uid('tg')
  return svg(`<defs><linearGradient id="${g}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe77a"/><stop offset="1" stop-color="#f0a312"/></linearGradient></defs>
  <g stroke="${O}" stroke-width="3.5" stroke-linejoin="round">
    <path d="M14 14h-8c0 12 6 18 14 18" fill="none" stroke-width="5"/><path d="M14 14h-8c0 12 6 18 14 18" fill="none" stroke="#f3b51c" stroke-width="2"/>
    <path d="M50 14h8c0 12-6 18-14 18" fill="none" stroke-width="5"/><path d="M50 14h8c0 12-6 18-14 18" fill="none" stroke="#f3b51c" stroke-width="2"/>
    <path d="M13 8h38v10c0 12-8 20-19 20S13 30 13 18z" fill="url(#${g})"/>
    <path d="M27 37h10v9H27z" fill="#e89a12"/>
    <path d="M18 46h28l3 10H15z" fill="#d84a2a"/>
  </g>
  <path d="M19 12h6v9c0 6 2 9 4 11-6-1-10-6-10-12z" fill="#fff6c8" opacity=".75"/>`)
}

export function rebirth() {
  return svg(`<g stroke="${O}" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round">
    <path d="M10 30c0-13 10-22 22-22 7 0 13 3 17 8l5-5 2 19-19-2 6-6c-3-3-7-5-11-5-8 0-13 6-14 13z" fill="#ff4e4e"/>
    <path d="M54 34c0 13-10 22-22 22-7 0-13-3-17-8l-5 5-2-19 19 2-6 6c3 3 7 5 11 5 8 0 13-6 14-13z" fill="#5ac8ff"/>
  </g>
  <path d="M15 27c2-8 9-14 17-14" stroke="#ffb3b3" stroke-width="3" fill="none" stroke-linecap="round"/>
  <path d="M49 37c-2 8-9 14-17 14" stroke="#d8f3ff" stroke-width="3" fill="none" stroke-linecap="round"/>`)
}

export function boost() {
  return svg(`<g stroke="${O}" stroke-width="3" stroke-linejoin="round">
    <rect x="30" y="14" width="26" height="24" rx="5" fill="#ffd23a"/><rect x="33" y="38" width="20" height="14" rx="3" fill="#2a8cff"/>
    <rect x="6" y="18" width="28" height="26" rx="5" fill="#ffe14a"/><rect x="9" y="44" width="22" height="14" rx="3" fill="#ff8a2a"/>
  </g>
  <g fill="${O}"><circle cx="15" cy="30" r="2.6"/><circle cx="25" cy="30" r="2.6"/><circle cx="39" cy="25" r="2.2"/><circle cx="47" cy="25" r="2.2"/></g>
  <path d="M14 37q6 4 12 0M38 31q5 3 10 0" stroke="${O}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`)
}

export function flame(core = '#ffe25a', outer = '#ff6a1a') {
  return svg(`<path d="M32 4c4 10 18 16 18 32 0 12-8 22-18 22S14 48 14 36c0-8 4-12 6-16 1 5 3 8 6 9-2-10 2-18 6-25z" fill="${outer}" stroke="${O}" stroke-width="3.5" stroke-linejoin="round"/>
  <path d="M32 26c3 6 10 9 10 17 0 6-4 10-10 10s-10-4-10-10c0-5 3-7 5-10 1 3 2 4 3 5 0-5 0-8 2-12z" fill="${core}"/>`)
}

export function comet() {
  const g = uid('cg')
  return svg(`<defs><linearGradient id="${g}" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#ff2a6a"/><stop offset=".6" stop-color="#ff7a2a"/><stop offset="1" stop-color="#ffd23a"/></linearGradient></defs>
  <path d="M4 62C10 44 18 30 28 16l20 20C34 46 20 54 4 62z" fill="url(#${g})" stroke="${O}" stroke-width="3" stroke-linejoin="round"/>
  <path d="M12 56c6-10 12-18 20-28M8 50c4-8 9-15 15-22" stroke="#ffd6e4" stroke-width="2.4" stroke-linecap="round" fill="none" opacity=".8"/>
  <circle cx="42" cy="22" r="17" fill="#ffc21a" stroke="${O}" stroke-width="3.5"/>
  <circle cx="42" cy="22" r="11" fill="#ffe35a"/><circle cx="37" cy="16" r="5" fill="#fff8c8"/>`)
}

export function blueFlame() {
  return svg(`<path d="M32 3c5 11 20 17 20 34 0 13-9 23-20 23S12 50 12 37c0-9 5-13 7-17 1 5 3 8 6 9-2-11 2-19 7-26z" fill="#2a7cff" stroke="${O}" stroke-width="3.5" stroke-linejoin="round"/>
  <path d="M32 18c4 8 13 12 13 22 0 8-6 14-13 14s-13-6-13-14c0-6 3-9 5-12 1 3 3 5 5 6-1-7 1-11 3-16z" fill="#5ae8ff"/>
  <path d="M34 22l-6 20 4 3 7-21z" fill="#f2f6ff" stroke="${O}" stroke-width="2.4" stroke-linejoin="round"/>
  <path d="M27 42l-2 8 5 2 2-7z" fill="#3a2a22" stroke="${O}" stroke-width="2.4" stroke-linejoin="round"/>`)
}

export function calendar() {
  let cells = ''
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) cells += `<rect x="${12 + c * 10.5}" y="${28 + r * 9}" width="7.5" height="6" rx="1.5" fill="${r === 2 && c === 3 ? '#ff3a3a' : '#a9b8d0'}"/>`
  return svg(`<g stroke="${O}" stroke-width="3.5" stroke-linejoin="round">
    <rect x="6" y="10" width="52" height="48" rx="7" fill="#fff"/>
    <path d="M6 17a7 7 0 0 1 7-7h38a7 7 0 0 1 7 7v6H6z" fill="#ff4a4a"/>
    <rect x="16" y="4" width="6" height="12" rx="3" fill="#dfe6f0"/><rect x="42" y="4" width="6" height="12" rx="3" fill="#dfe6f0"/>
  </g>${cells}`)
}

export function gift() {
  return svg(`<g stroke="${O}" stroke-width="3.5" stroke-linejoin="round">
    <path d="M32 20c-4-10-16-14-17-6-1 6 9 7 17 6zM32 20c4-10 16-14 17-6 1 6-9 7-17 6z" fill="#ffd23a"/>
    <rect x="8" y="30" width="48" height="28" rx="4" fill="#e8262e"/>
    <rect x="5" y="20" width="54" height="12" rx="3" fill="#ff4048"/>
    <rect x="27" y="20" width="10" height="38" fill="#ffd23a"/>
  </g><rect x="10" y="22" width="15" height="4" rx="2" fill="#ff9a9e"/>`)
}

export function gear() {
  let teeth = ''
  for (let i = 0; i < 8; i++) teeth += `<rect x="27" y="2" width="10" height="14" rx="2.5" transform="rotate(${i * 45} 32 32)"/>`
  return svg(`<g fill="#2a8cff" stroke="${O}" stroke-width="3.5" stroke-linejoin="round">${teeth}<circle cx="32" cy="32" r="20"/></g>
  <g fill="#2a8cff">${teeth.replaceAll('rx="2.5"', 'rx="2"')}</g><circle cx="32" cy="32" r="17.5" fill="#2a8cff"/>
  <circle cx="32" cy="32" r="8" fill="#dff1ff" stroke="${O}" stroke-width="3.5"/><path d="M20 26a14 14 0 0 1 10-9" stroke="#9fd6ff" stroke-width="3" fill="none" stroke-linecap="round"/>`)
}

export function backpack() {
  return svg(`<g stroke="${O}" stroke-width="3.5" stroke-linejoin="round">
    <path d="M22 12c0-6 20-6 20 0v4H22z" fill="none"/>
    <rect x="10" y="14" width="44" height="46" rx="10" fill="#a8652e"/>
    <path d="M10 26c0-7 5-12 12-12h20c7 0 12 5 12 12v4H10z" fill="#c47c3a"/>
    <rect x="18" y="36" width="28" height="18" rx="5" fill="#8a4f22"/>
    <rect x="28" y="24" width="8" height="10" rx="2" fill="#ffd23a"/>
  </g>`)
}

export function paw() {
  return svg(`<g fill="#ff8a2a" stroke="${O}" stroke-width="3.5"><ellipse cx="14" cy="26" rx="7" ry="9"/><ellipse cx="25" cy="13" rx="7" ry="9"/><ellipse cx="39" cy="13" rx="7" ry="9"/><ellipse cx="50" cy="26" rx="7" ry="9"/>
  <path d="M32 30c10 0 20 12 20 20 0 6-5 9-10 8-4-1-6-3-10-3s-6 2-10 3c-5 1-10-2-10-8 0-8 10-20 20-20z"/></g>
  <ellipse cx="22" cy="10" rx="2.5" ry="3.5" fill="#ffd0a0"/><ellipse cx="36" cy="10" rx="2.5" ry="3.5" fill="#ffd0a0"/>`)
}

// A round flask; `kind` draws the symbol inside (heat flame, trophy cup, luck clover, speed bolt).
export function potion(liquid = '#ff7a2a', kind = 'heat') {
  const sym = {
    heat: `<path d="M32 30c2 5 7 7 7 13 0 4-3 7-7 7s-7-3-7-7c0-3 2-5 3-7 1 2 2 3 3 3-1-4 0-6 1-9z" fill="#ffe35a" stroke="${O}" stroke-width="2"/>`,
    trophy: `<path d="M25 34h14v4c0 5-3 8-7 8s-7-3-7-8z" fill="#ffe35a" stroke="${O}" stroke-width="2"/><path d="M29 46h6v3h-6z" fill="#ffe35a" stroke="${O}" stroke-width="2"/>`,
    luck: `<g fill="#2ad84a" stroke="${O}" stroke-width="2"><circle cx="28" cy="37" r="4.5"/><circle cx="36" cy="37" r="4.5"/><circle cx="28" cy="45" r="4.5"/><circle cx="36" cy="45" r="4.5"/></g><path d="M32 45l3 7" stroke="${O}" stroke-width="2"/>`,
    speed: `<path d="M34 30l-9 12h6l-3 10 10-13h-6z" fill="#fff" stroke="${O}" stroke-width="2" stroke-linejoin="round"/>`,
  }[kind] ?? ''
  return svg(`<g stroke="${O}" stroke-width="3.5" stroke-linejoin="round">
    <path d="M26 6h12v14c9 3 15 11 15 20 0 12-9 20-21 20S11 52 11 40c0-9 6-17 15-20z" fill="#e8f4ff" opacity=".9"/>
    <path d="M14 40c4-3 10-4 18-1s14 2 18-1c0 11-8 18-18 18S14 51 14 40z" fill="${liquid}"/>
    <rect x="24" y="2" width="16" height="9" rx="3" fill="#a8652e"/>
  </g>${sym}<path d="M18 30c2-4 5-6 8-7" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round"/>`)
}

export function lock() {
  return svg(`<g stroke="${O}" stroke-width="3.5" stroke-linejoin="round">
    <path d="M20 28v-8a12 12 0 0 1 24 0v8" fill="none" stroke-width="9"/><path d="M20 28v-8a12 12 0 0 1 24 0v8" fill="none" stroke="#c8ccd6" stroke-width="3"/>
    <rect x="10" y="27" width="44" height="32" rx="7" fill="#ffc21a"/>
  </g><rect x="13" y="30" width="38" height="6" rx="3" fill="#ffe07a"/><path d="M32 40a4 4 0 0 0-2 7.5V52h4v-4.5A4 4 0 0 0 32 40z" fill="${O}"/>`)
}

export function egg(shell = '#ff8a2a', spots = '#ffd23a', glow = '#ff5a00') {
  return svg(`<path d="M32 4C20 4 10 24 10 38c0 13 10 22 22 22s22-9 22-22C54 24 44 4 32 4z" fill="${shell}" stroke="${O}" stroke-width="3.5"/>
  <g fill="${spots}" stroke="${O}" stroke-width="2"><path d="M20 30l6 4-3 7-7-2z"/><path d="M36 20l7 3-2 6-6-2z"/><path d="M38 40l8 2-1 8-8-2z"/><path d="M26 48l5 2-2 5-5-2z"/></g>
  <path d="M20 22c2-6 6-10 9-11" stroke="#fff" stroke-width="3.2" fill="none" stroke-linecap="round" opacity=".7"/>
  <circle cx="32" cy="38" r="20" fill="${glow}" opacity=".12"/>`)
}

export function arrowRight() {
  return svg(`<path d="M6 24h28V10l24 22-24 22V40H6z" fill="#f2f6fb" stroke="${O}" stroke-width="4" stroke-linejoin="round"/><path d="M10 28h26V20" stroke="#fff" stroke-width="3" fill="none"/><path d="M10 36h28v8l14-12" stroke="#b9c4d4" stroke-width="3" fill="none"/>`)
}

export function shop() {
  return svg(`<g stroke="${O}" stroke-width="3.5" stroke-linejoin="round">
    <rect x="9" y="28" width="46" height="30" rx="3" fill="#ffe9c8"/>
    <rect x="26" y="40" width="12" height="18" fill="#3a8cff"/>
    <path d="M6 16 12 6h40l6 10v6a7 7 0 0 1-13 2 7 7 0 0 1-13 0 7 7 0 0 1-13 0A7 7 0 0 1 6 22z" fill="#ff4a4a"/>
  </g><path d="M19 7 15 23M32 7v16M45 7l4 16" stroke="#fff" stroke-width="4"/>`)
}

// Four tiles: the "More" button that holds the menu buttons that don't fit on screen.
export function tiles() {
  return svg(`<g stroke="${O}" stroke-width="3.5" stroke-linejoin="round">
    <rect x="8" y="8" width="21" height="21" rx="5" fill="#ffd23a"/><rect x="35" y="8" width="21" height="21" rx="5" fill="#5ac8ff"/>
    <rect x="8" y="35" width="21" height="21" rx="5" fill="#ff6a9a"/><rect x="35" y="35" width="21" height="21" rx="5" fill="#7ae05a"/>
  </g>`)
}

export function question() {
  return svg(`<path d="M22 22c0-7 5-12 11-12s11 4 11 10c0 9-10 9-10 18" fill="none" stroke="${O}" stroke-width="11" stroke-linecap="round"/><path d="M22 22c0-7 5-12 11-12s11 4 11 10c0 9-10 9-10 18" fill="none" stroke="#fff" stroke-width="5.5" stroke-linecap="round"/><circle cx="34" cy="52" r="6" fill="#fff" stroke="${O}" stroke-width="3.5"/>`)
}

export function check() {
  return svg(`<path d="M8 34l14 14L56 14" fill="none" stroke="${O}" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 34l14 14L56 14" fill="none" stroke="#5aff6a" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`)
}

// The flame a rolled aura draws in the Flames window, in its two colours.
export function auraFlame(core, outer) {
  return flame(core, outer)
}

// A small egg-pet spirit: a flame with eyes.
export function spirit(core, outer) {
  return svg(`<path d="M32 6c5 10 20 15 20 31 0 12-9 21-20 21S12 49 12 37c0-8 4-12 6-16 1 5 3 7 6 8-2-10 3-17 8-23z" fill="${outer}" stroke="${O}" stroke-width="3.5" stroke-linejoin="round"/>
  <path d="M32 24c4 7 12 10 12 18 0 7-5 12-12 12s-12-5-12-12c0-5 3-8 5-11 1 3 3 4 4 5 0-5 1-8 3-12z" fill="${core}"/>
  <g fill="${O}"><ellipse cx="27" cy="42" rx="2.6" ry="3.6"/><ellipse cx="37" cy="42" rx="2.6" ry="3.6"/></g>
  <g fill="#fff"><circle cx="27.8" cy="40.6" r="1"/><circle cx="37.8" cy="40.6" r="1"/></g>`)
}

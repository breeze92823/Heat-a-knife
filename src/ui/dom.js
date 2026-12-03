// Tiny DOM helpers shared by the HUD and the windows.
import * as icons from './icons.js'

export function h(tag, cls = '', html = '') {
  const el = document.createElement(tag)
  if (cls) el.className = cls
  if (html) el.innerHTML = html
  return el
}

// Outlined text (escaped).
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c])
export const o = (text, extra = '') => `<span class="kx-o ${extra}">${esc(text)}</span>`
export const ic = (svgString, extra = '') => `<span class="kx-ic ${extra}">${svgString}</span>`

// "🏆 1.5K" price tag; red when the player can't afford it.
export function price(amount, fmt, affordable = true) {
  return `<span class="kx-price ${affordable ? '' : 'kx-red-txt'}">${ic(icons.trophy())}${o(fmt(amount))}</span>`
}

// Sets textContent / innerHTML only when it changed (windows refresh several times a second).
export function setHtml(el, html) {
  if (el.__html !== html) {
    el.__html = html
    el.innerHTML = html
  }
}

// Pointer Events "tap": fires on click (mouse, touch and pen alike; keyboard Enter too).
export function onTap(el, fn) {
  el.addEventListener('click', (e) => {
    e.stopPropagation()
    fn(e)
  })
}

// HH:MM:SS / M:SS countdown.
export function clock(seconds) {
  const s = Math.max(0, Math.ceil(seconds))
  const hh = Math.floor(s / 3600)
  const mm = Math.floor((s % 3600) / 60)
  const ss = s % 60
  const p = (n) => String(n).padStart(2, '0')
  return hh > 0 ? `${hh}:${p(mm)}:${p(ss)}` : `${mm}:${p(ss)}`
}

// "1/10,000" odds label.
export const odds = (n) => `1/${Math.round(n).toLocaleString('en-US')}`

// Short toast in the middle of the screen (the gameplay HUD has its own; this one is for windows).
let toastRoot = null
export function toast(text, kind = '') {
  if (!toastRoot) {
    toastRoot = h('div', 'kx-root kx-toasts')
    document.body.appendChild(toastRoot)
  }
  const t = h('div', `kx-toast ${kind ? `kx-${kind}` : ''}`, o(text))
  toastRoot.appendChild(t)
  while (toastRoot.children.length > 3) toastRoot.firstChild.remove()
  setTimeout(() => t.remove(), 2500)
}

// Window shell: coloured dotted header with an overlapping icon, title and red X, a dark body.
// One window is open at a time. Esc closes it (before the portal menu gets the key), opening
// one releases the pointer lock so the cursor can click.
import { h, ic, o, onTap } from './dom.js'

const windows = new Map() // id -> window
let current = null
let layer = null
const openListeners = new Set()
let sounds = { open() {}, close() {} }

export function setWindowSounds(s) {
  sounds = s
}

function ensureLayer() {
  if (layer) return layer
  layer = h('div', 'kx-root kx-layer')
  document.body.appendChild(layer)
  // Capture phase on window: runs before input.js's Esc -> portal menu.
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.code !== 'Escape' || !current) return
      e.stopImmediatePropagation()
      e.preventDefault()
      closeWindow()
    },
    true,
  )
  return layer
}

// { id, title, icon (svg string), head: [color, color2], width: css length, side?: element }
export function createWindow({ id, title, icon, head, width = '78vmin' }) {
  ensureLayer()
  const el = h('div', 'kx-win')
  el.dataset.win = id
  el.style.setProperty('--kx-head', head[0])
  el.style.setProperty('--kx-head2', head[1])
  el.style.setProperty('--kx-w', width)
  el.setAttribute('role', 'dialog')
  el.setAttribute('aria-label', title)

  const headEl = h('div', 'kx-head')
  headEl.innerHTML = `${ic(icon, 'kx-head-ic')}<div class="kx-title">${o(title)}</div>`
  const close = h('button', 'kx-close', o('X'))
  close.setAttribute('aria-label', 'Close')
  onTap(close, () => closeWindow())
  headEl.appendChild(close)

  const body = h('div', 'kx-body')
  el.append(headEl, body)
  // Taps inside never reach the world (no camera grab, no orbit).
  el.addEventListener('pointerdown', (e) => e.stopPropagation())
  el.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true })
  layer.appendChild(el)

  const win = {
    id,
    el,
    body,
    onOpen: null, // called on every open
    onClose: null,
    update: null, // called ~5x a second while open
    get open() {
      return current === win
    },
  }
  windows.set(id, win)
  return win
}

export function openWindow(id) {
  const win = windows.get(id)
  if (!win) return
  if (current === win) return
  if (current) closeWindow(true)
  current = win
  document.exitPointerLock?.()
  win.el.classList.add('kx-open')
  win.onOpen?.()
  win.update?.()
  sounds.open()
  for (const fn of openListeners) fn(id)
}

export function closeWindow(silent = false) {
  if (!current) return
  const win = current
  current = null
  win.el.classList.remove('kx-open')
  win.onClose?.()
  if (!silent) sounds.close()
  for (const fn of openListeners) fn(null)
}

export function toggleWindow(id) {
  if (current?.id === id) closeWindow()
  else openWindow(id)
}

export const openId = () => current?.id ?? null
export function onWindowChange(fn) {
  openListeners.add(fn)
  return () => openListeners.delete(fn)
}

// Refresh loop for the open window (cheap: windows diff their own DOM).
let acc = 0
export function tickWindows(dt) {
  acc += dt
  if (acc < 0.2) return
  acc = 0
  current?.update?.()
}

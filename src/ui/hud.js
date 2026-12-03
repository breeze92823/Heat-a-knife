// Left HUD: the trophy / rebirth / boost counters and a grid of window buttons under them. It sits
// below Boxity's reserved toolbar + chat (bloxity.onReservedAreas) and wraps into more columns when
// the screen is short.
import { anyGiftReady, canRebirth, fmt, on, rebirthProgress, state } from '../state.js'
import { onReservedAreas } from '../bloxity.js'
import * as audio from '../audio.js'
import { anyDailyReady, boostPct, nextPlaytime, playtimeLeft } from '../meta.js'
import * as icons from './icons.js'
import { clock, h, ic, o, onTap, setHtml } from './dom.js'
import { openId, toggleWindow } from './window.js'

// The gameplay HUD's Shop (src/hud/hud.js, the other half of the HUD), when it exists.
const hudModules = import.meta.glob('../hud/hud.js')
const loadHud = hudModules['../hud/hud.js']

const BUTTONS = [
  { id: 'shop', label: 'Shop', icon: icons.shop, tint: 'shop', when: () => !!loadHud },
  { id: 'items', label: 'Items', icon: icons.backpack, tint: 'items' },
  { id: 'rebirth', label: 'Rebirth', icon: icons.rebirth, tint: 'rebirth' },
  { id: 'trails', label: 'Trails', icon: icons.comet, tint: 'trails' },
  { id: 'flames', label: 'Flames', icon: icons.blueFlame, tint: 'flames' },
  { id: 'playtime', label: 'Gifts', icon: icons.gift, tint: 'playtime' },
  { id: 'daily', label: 'Daily', icon: icons.calendar, tint: 'daily' },
  { id: 'settings', label: 'Settings', icon: icons.gear, tint: 'settings' },
]

export function createHud(closeWindows) {
  const root = h('div', 'kx-root kx-hud')
  const counters = h('div', 'kx-counters')
  counters.innerHTML = `
    <div class="kx-counter" data-hud-target="trophies">${ic(icons.trophy())}<span class="kx-val" data-k="trophies"></span></div>
    <div class="kx-counter">${ic(icons.rebirth())}<span class="kx-val" data-k="rebirths"></span></div>
    <div class="kx-counter kx-boost">${ic(icons.boost())}<span class="kx-val" data-k="boost"></span></div>`
  const grid = h('div', 'kx-buttons')
  root.append(counters, grid)
  document.body.appendChild(root)
  const cq = (k) => counters.querySelector(`[data-k="${k}"]`)
  // Hovering the boost explains it (desktop); tapping it says it on touch.
  const boostRow = counters.querySelector('.kx-boost')
  boostRow.title = 'Boost: more trophies for every other player in your server'

  const btns = {}
  for (const b of BUTTONS) {
    if (b.when && !b.when()) continue
    const el = h('button', 'kx-hbtn', `${ic(b.icon())}<span class="kx-lbl kx-o">${b.label}</span><span class="kx-badge kx-o">!</span><span class="kx-chip kx-o"></span>`)
    el.dataset.tint = b.tint
    el.setAttribute('aria-label', b.label)
    el.addEventListener('pointerdown', (e) => e.stopPropagation()) // never a camera grab
    onTap(el, () => {
      if (b.id === 'shop') {
        closeWindows()
        audio.click()
        loadHud?.().then((m) => m.openShop?.()).catch(() => {})
        return
      }
      toggleWindow(b.id)
    })
    grid.appendChild(el)
    btns[b.id] = { el, badge: el.querySelector('.kx-badge'), chip: el.querySelector('.kx-chip') }
  }

  // Placement. Normally a column under Boxity's toolbar + chat (bloxity.onReservedAreas), above the
  // gameplay HUD's bottom bar (src/hud .hk-bottom) where that bar reaches it. When the screen is too
  // short for two rows there (landscape phones), it moves right of the chat, under the toolbar, with
  // the counters in a row.
  const coarse = matchMedia('(pointer: coarse)')
  let areas = []
  let placed = ''
  let barTop = Infinity
  let barLeft = Infinity
  function layout() {
    const vw = window.innerWidth
    const vh = window.innerHeight
    let below = 0
    let right = 0
    let toolbar = 0
    for (const a of areas) {
      if (a.id === 'toolbar') toolbar = a.top + a.height
      if (a.left < 160) {
        below = Math.max(below, a.top + a.height)
        right = Math.max(right, a.left + a.width)
      }
    }
    const btn = grid.firstElementChild?.getBoundingClientRect().height || 50
    const gap = 6
    const n = grid.children.length
    const countersH = root.classList.contains('kx-beside') ? 3 * btn * 0.6 : counters.offsetHeight
    // The bottom bar grows in the Slice Zone: lay out against the biggest it has been since the
    // last resize, so the HUD doesn't flip between layouts as the player walks in and out.
    const r = document.querySelector('.hk-bottom')?.getBoundingClientRect()
    if (r && r.width > 0) {
      barTop = Math.min(barTop, r.top)
      barLeft = Math.min(barLeft, r.left)
    }
    const bar = barTop < Infinity ? { top: barTop, left: barLeft } : null
    const hasBar = !!bar
    const top = below + 10
    let bottom = coarse.matches ? Math.min(150, vh * 0.3) : vh * 0.14
    let rows = Math.floor((vh - top - bottom - countersH - gap + gap) / (btn + gap))
    // The columns this needs would run under the bar: stop above it instead.
    const cols = Math.ceil(n / Math.max(1, rows))
    const gridBottom = top + countersH + Math.ceil(n / cols) * (btn + gap)
    if (hasBar && 12 + cols * (btn + gap) > bar.left && gridBottom > bar.top - 8) {
      bottom = vh - bar.top + 10
      rows = Math.floor((vh - top - bottom - countersH) / (btn + gap))
    }
    let key
    if (rows >= 2 && Math.ceil(n / rows) <= 4) {
      key = `col|${top}|${Math.round(bottom)}`
      if (key === placed) return
      root.classList.remove('kx-beside')
      root.style.setProperty('--kx-hud-top', `${top}px`)
      root.style.setProperty('--kx-hud-bottom', `${Math.round(bottom)}px`)
      root.style.removeProperty('--kx-hud-left')
    } else {
      const left = Math.min(right + 10, vw - 4 * (btn + gap) - 10)
      key = `beside|${toolbar}|${left}`
      if (key === placed) return
      root.classList.add('kx-beside')
      root.style.setProperty('--kx-hud-top', `${toolbar + 8}px`)
      root.style.setProperty('--kx-hud-left', `${Math.round(left)}px`)
    }
    placed = key
    // The egg panel (hatch.js) stays clear of this column on wide enough screens.
    // (Measure the buttons: the root box itself is wider than what it draws.)
    let right2 = 0
    for (const el of grid.children) right2 = Math.max(right2, el.getBoundingClientRect().right)
    document.documentElement.style.setProperty('--kx-hud-clear', root.classList.contains('kx-beside') || vw < 600 ? '0px' : `${Math.round(right2 + 12)}px`)
  }
  onReservedAreas((a) => {
    areas = a
    layout()
  })
  coarse.addEventListener?.('change', layout)
  window.addEventListener('resize', () => {
    barTop = barLeft = Infinity
    layout()
  })
  const setBottom = layout // re-run from the tick: the bottom bar can appear or change size

  // Counters: number pops when it changes.
  const last = {}
  function setVal(k, text) {
    const el = cq(k)
    if (last[k] === text) return
    const grew = last[k] !== undefined
    last[k] = text
    setHtml(el, o(text))
    if (grew) {
      el.classList.remove('kx-pop')
      void el.offsetWidth
      el.classList.add('kx-pop')
    }
  }

  function update() {
    setVal('trophies', fmt(state.trophies))
    setVal('rebirths', fmt(state.rebirths))
    setVal('boost', `+${Math.round(boostPct() * 100)}% Boost`)
    const open = openId()
    for (const [id, b] of Object.entries(btns)) b.el.classList.toggle('kx-active', open === id)
    if (btns.daily) btns.daily.badge.classList.toggle('kx-show', anyDailyReady())
    if (btns.playtime) {
      const ready = anyGiftReady()
      btns.playtime.badge.classList.toggle('kx-show', ready)
      const n = nextPlaytime()
      btns.playtime.chip.classList.toggle('kx-show', !ready && n >= 0)
      if (!ready && n >= 0) setHtml(btns.playtime.chip, clock(playtimeLeft(n)))
    }
    if (btns.rebirth) {
      const ready = canRebirth()
      btns.rebirth.chip.classList.add('kx-show')
      btns.rebirth.chip.classList.toggle('kx-ready', ready)
      setHtml(btns.rebirth.chip, ready ? 'READY' : `${Math.floor(rebirthProgress() * 100)}%`)
    }
  }
  on('changed', update)
  on('trophies', update)
  on('boost', update)
  on('dailyChanged', update)
  update()

  let acc = 0
  return {
    root,
    tick(dt) {
      acc += dt
      if (acc < 0.5) return
      acc = 0
      update()
      setBottom() // the bottom bar can appear or change height after load
    },
  }
}

// Left HUD: the trophy / rebirth / boost counters and the window buttons. The buttons place
// themselves where they block the least (see layout() below): a column under Boxity's toolbar +
// chat, or a rail along the top on short landscape screens, with a "More" pop-up for any that
// don't fit.
import { anyGiftReady, canRebirth, fmt, on, rebirthProgress, state } from '../state.js'
import { onReservedAreas } from '../bloxity.js'
import * as audio from '../audio.js'
import { anyDailyReady, boostPct, nextPlaytime, playtimeLeft } from '../meta.js'
import * as icons from './icons.js'
import { clock, h, ic, o, onTap, setHtml } from './dom.js'
import { onWindowChange, openId, toggleWindow } from './window.js'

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
  const order = [] // the buttons in priority order: the last ones move into "More" first
  for (const b of BUTTONS) {
    if (b.when && !b.when()) continue
    const el = h('button', 'kx-hbtn', `${ic(b.icon())}<span class="kx-lbl kx-o">${b.label}</span><span class="kx-badge kx-o">!</span><span class="kx-chip kx-o"></span>`)
    el.dataset.tint = b.tint
    el.setAttribute('aria-label', b.label)
    el.addEventListener('pointerdown', (e) => e.stopPropagation()) // never a camera grab
    onTap(el, () => {
      setMoreOpen(false)
      if (b.id === 'shop') {
        closeWindows()
        audio.click()
        loadHud?.().then((m) => m.openShop?.()).catch(() => {})
        return
      }
      toggleWindow(b.id)
    })
    order.push(el)
    btns[b.id] = { el, badge: el.querySelector('.kx-badge'), chip: el.querySelector('.kx-chip') }
  }

  grid.append(...order) // until the first layout() deals them out

  // "More": holds the buttons that don't fit where the menu is placed, in a small pop-up grid.
  const more = h('button', 'kx-hbtn kx-more', `${ic(icons.tiles())}<span class="kx-lbl kx-o">More</span><span class="kx-badge kx-o">!</span>`)
  more.dataset.tint = 'more'
  more.setAttribute('aria-label', 'More')
  more.setAttribute('aria-expanded', 'false')
  const moreBadge = more.querySelector('.kx-badge')
  const pop = h('div', 'kx-root kx-morepop')
  document.body.appendChild(pop)
  more.addEventListener('pointerdown', (e) => e.stopPropagation())
  pop.addEventListener('pointerdown', (e) => e.stopPropagation())
  onTap(more, () => {
    audio.click()
    setMoreOpen(!pop.classList.contains('kx-on'))
  })
  function setMoreOpen(on) {
    if (on === pop.classList.contains('kx-on')) return
    pop.classList.toggle('kx-on', on)
    more.classList.toggle('kx-active', on)
    more.setAttribute('aria-expanded', String(on))
    if (on) placePop()
  }
  function placePop() {
    const n = pop.children.length
    pop.style.gridTemplateColumns = `repeat(${Math.min(n, root.classList.contains('kx-rail') ? 4 : 2)}, var(--kx-btn))`
    const r = more.getBoundingClientRect()
    const vw = window.innerWidth
    const vh = window.innerHeight
    const pw = pop.offsetWidth
    const ph = pop.offsetHeight
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
    // Rail: drops down under More. Column: opens to the right of it.
    const rail = root.classList.contains('kx-rail')
    const x = rail ? clamp(r.right - pw, 8, vw - pw - 8) : clamp(r.right + 10, 8, vw - pw - 8)
    const y = rail ? clamp(r.bottom + 12, 8, vh - ph - 8) : clamp(r.bottom - ph, 8, vh - ph - 8)
    pop.style.left = `${Math.round(x)}px`
    pop.style.top = `${Math.round(y)}px`
  }
  // A tap anywhere else, or a window opening, closes it.
  window.addEventListener(
    'pointerdown',
    (e) => {
      if (pop.classList.contains('kx-on') && !pop.contains(e.target) && !more.contains(e.target)) setMoreOpen(false)
    },
    true,
  )
  onWindowChange((id) => id && setMoreOpen(false))

  // Placement, re-chosen on every resize / orientation change, as the gameplay bar grows or the egg
  // panel opens (checked twice a second) and when the touch controls come and go. The menu stays out of Boxity's toolbar + chat
  // (bloxity.onReservedAreas), the middle of the screen where the player stands, the gameplay
  // bottom bar (src/hud .hk-bottom) and, on touch, the joystick's thumb corner. In order:
  //   column  under the chat on the left, in up to 2 columns on phones (4 on big screens);
  //   rail    one row right of the toolbar along the top edge (landscape phones), the objective
  //           banner moves under it (--kx-rail-bottom);
  // and when neither holds every button, whichever holds more, its last slot a "More" button.
  const coarse = matchMedia('(pointer: coarse)')
  let areas = []
  let placed = ''
  const docStyle = document.documentElement.style
  function layout() {
    const vw = window.innerWidth
    const vh = window.innerHeight
    const touch = document.body.classList.contains('touch-ui')
    let below = 0
    let toolbar = null
    for (const a of areas) {
      if (a.id === 'toolbar' || (!toolbar && a.top <= 8 && a.left < 160)) toolbar = a
      if (a.left < 160) below = Math.max(below, a.top + a.height)
    }
    // What is docked at the bottom right now: the gameplay block (it grows in the Slice Zone) and
    // the egg panel while the player stands at an egg. The menu folds into More over them.
    let barTop = Infinity
    let barLeft = Infinity
    for (const el of document.querySelectorAll('.hk-bottom, .kx-eggpanel.kx-on')) {
      if (el.checkVisibility && !el.checkVisibility({ visibilityProperty: true })) continue
      const r = el.getBoundingClientRect()
      if (r.width > 0 && r.height > 0) {
        barTop = Math.min(barTop, r.top)
        barLeft = Math.min(barLeft, r.left)
      }
    }
    const probe = order[0]
    const btn = probe?.offsetWidth || 50
    const gap = parseFloat(getComputedStyle(grid).rowGap) || 6
    const cell = btn + gap
    const n = order.length
    const left0 = parseFloat(getComputedStyle(root).left) || 10

    // Column: under the chat, above the bar / thumb corner, left of the player's middle third.
    const top = Math.round(below + 10)
    const countersH = counters.offsetHeight + (parseFloat(getComputedStyle(root).rowGap) || 6)
    let bottomLimit = vh - Math.max(12, vh * (coarse.matches ? 0.04 : 0.1))
    if (touch) bottomLimit = Math.min(bottomLimit, vh - Math.min(vh * 0.42, 230))
    if (barTop < Infinity && barLeft < left0 + 2 * cell + 8) bottomLimit = Math.min(bottomLimit, barTop - 10)
    const maxCols = Math.max(1, Math.min(4, Math.floor((vw * 0.3 - left0 + gap) / cell)))
    const rows = Math.max(0, Math.floor((bottomLimit - top - countersH + gap) / cell))
    const capCol = rows * maxCols

    // Rail: right of the toolbar, up to the top-right touch buttons (or the edge).
    let capRail = 0
    let railLeft = 0
    let railTop = 0
    if (toolbar && toolbar.left + toolbar.width < vw * 0.6) {
      railLeft = Math.round(toolbar.left + toolbar.width + 10)
      railTop = Math.round(toolbar.top + Math.max(4, (toolbar.height - btn) / 2))
      let railRight = vw - 10
      const tt = touch && document.querySelector('.touch-top')?.getBoundingClientRect()
      if (tt && tt.width > 0 && tt.top < railTop + btn) railRight = Math.min(railRight, tt.left - 10)
      capRail = Math.max(0, Math.floor((railRight - railLeft + gap) / cell))
    }

    let mode = 'col'
    if (capCol < n && capRail >= n) mode = 'rail'
    else if (capCol < n && capRail > capCol) mode = 'rail'
    const cap = Math.max(2, mode === 'rail' ? capRail : capCol)
    const shown = cap >= n ? n : cap - 1 // buttons on screen; the rest go in More
    const cols = mode === 'rail' ? shown + (shown < n ? 1 : 0) : Math.min(maxCols, Math.ceil((shown + (shown < n ? 1 : 0)) / Math.max(1, rows)))

    const key = `${mode}|${shown}|${cols}|${top}|${Math.round(bottomLimit)}|${railLeft}|${railTop}`
    if (key === placed) return
    placed = key
    setMoreOpen(false)

    // Deal the buttons out: the first `shown` on screen, the rest into More.
    grid.replaceChildren(...order.slice(0, shown), ...(shown < n ? [more] : []))
    pop.replaceChildren(...order.slice(shown))
    grid.style.gridTemplateColumns = `repeat(${cols}, var(--kx-btn))`

    root.classList.toggle('kx-rail', mode === 'rail')
    root.style.setProperty('--kx-hud-top', `${top}px`)
    root.style.setProperty('--kx-hud-bottom', `${Math.round(vh - bottomLimit)}px`)
    if (mode === 'rail') {
      root.style.setProperty('--kx-rail-left', `${railLeft}px`)
      root.style.setProperty('--kx-rail-top', `${railTop}px`)
      docStyle.setProperty('--kx-rail-bottom', `${railTop + btn + 8}px`)
    } else {
      docStyle.setProperty('--kx-rail-bottom', '0px')
    }
    // The egg panel (hatch.js) stays clear of the column on wide enough screens.
    let right2 = 0
    if (mode === 'col') for (const el of grid.children) right2 = Math.max(right2, el.getBoundingClientRect().right)
    docStyle.setProperty('--kx-hud-clear', mode === 'rail' || vw < 600 ? '0px' : `${Math.round(right2 + 12)}px`)
    updateMore()
  }
  // More shows a badge when anything inside it wants attention.
  function updateMore() {
    let alert = false
    for (const el of pop.children) {
      if (el.querySelector('.kx-badge.kx-show, .kx-chip.kx-ready')) alert = true
    }
    moreBadge.classList.toggle('kx-show', alert)
  }
  onReservedAreas((a) => {
    areas = a
    layout()
  })
  coarse.addEventListener?.('change', layout)
  const relayout = () => layout()
  window.addEventListener('resize', relayout)
  window.visualViewport?.addEventListener('resize', relayout)
  // The touch controls showing or hiding (touch.js toggles body.touch-ui) changes the thumb corner.
  let wasTouch = document.body.classList.contains('touch-ui')
  new MutationObserver(() => {
    const t = document.body.classList.contains('touch-ui')
    if (t !== wasTouch) {
      wasTouch = t
      relayout()
    }
  }).observe(document.body, { attributes: true, attributeFilter: ['class'] })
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
    updateMore()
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
      setBottom() // the bottom bar / egg panel can appear or change height
    },
  }
}

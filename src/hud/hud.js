// Gameplay HUD (DOM over the canvas):
//   bottom centre  heat readout, xN Mult., the level bar (turns into a LEVEL UP!
//                  button when full) with its Auto toggle; in the Slice Zone also
//                  the SLICE! button, the Auto Slice toggle and the heat-pack row
//   top centre     objective banner, rare-roll announcements, toasts
//   right          Auto Slice / 2x Trophies pass buttons (priced in Trophies), sound
//   contextual     knife pedestal prompt, Shop window (the egg panel + hatching: src/ui/hatch.js)
//   world          floating popups (+trophies, +heat) projected from 3D points
// The left counters, the menu button bar and the other windows live in src/ui/.
import './hud.css'
import { HEAT_PACKS, PASSES, POTIONS, POTION_PRICES } from '../config.js'
import {
  buyHeatPack, buyPass, buyPotion, canLevelUp, displayMult, emit, fmt, fmtTime, knifeById, knifeMult, knifePrice, levelReq, on, state,
} from '../state.js'
import * as audio from '../audio.js'
import * as bloxity from '../bloxity.js'
import { setSetting, settings } from '../meta.js'
import { ICON } from './icons.js'

let hudInstance = null
// For the menu bar in src/ui/: opens the Shop window.
export function openShop() {
  hudInstance?.openShop()
}

function el(tag, cls, html) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (html != null) e.innerHTML = html
  return e
}
function btn(cls, html, fn) {
  const b = el('button', `hk-btn ${cls}`, html)
  b.type = 'button'
  b.addEventListener('click', (e) => {
    e.stopPropagation()
    fn(e, b)
  })
  return b
}

export function createHud(actions) {
  const root = el('div', 'hk-root')
  document.body.appendChild(root)

  // --- Top centre --------------------------------------------------------------------
  const top = el('div', 'hk-top')
  const objective = el('div', 'hk-objective')
  const announce = el('div', 'hk-announce')
  const toasts = el('div', 'hk-toasts')
  top.append(announce, objective, toasts)
  root.appendChild(top)

  // --- Bottom centre ---------------------------------------------------------------------
  const bottom = el('div', 'hk-bottom')
  const sliceRow = el('div', 'hk-slice')
  const autoSlice = el('label', 'hk-toggle', '<span>AUTO SLICE</span><i></i>')
  autoSlice.addEventListener('click', (e) => {
    e.preventDefault()
    e.stopPropagation()
    actions.toggleAutoSlice()
  })
  const sliceBtn = btn('hk-slice-btn', 'SLICE!', () => actions.slice())
  sliceRow.append(autoSlice, sliceBtn)

  const prompt = el('div', 'hk-prompt')

  const stats = el('div', 'hk-stats')
  const heatEl = el('div', 'hk-heat', `${ICON.flame}<b>0°</b>`)
  const autoLevel = el('label', 'hk-toggle small', `${ICON.rebirth}<span>Auto</span><i></i>`)
  autoLevel.addEventListener('click', (e) => {
    e.preventDefault()
    e.stopPropagation()
    actions.toggleAutoLevel()
  })
  const multEl = el('div', 'hk-mult', 'x1 Mult.')
  stats.append(heatEl, autoLevel, multEl)

  const bar = el('button', 'hk-bar')
  bar.type = 'button'
  bar.innerHTML = '<div class="fill"></div><span class="lvl">Level 1</span><span class="up">LEVEL UP!</span><span class="num">0 / 32°</span>'
  bar.addEventListener('click', (e) => {
    e.stopPropagation()
    actions.levelUp()
  })
  const fill = bar.querySelector('.fill')
  const lvl = bar.querySelector('.lvl')
  const num = bar.querySelector('.num')

  const packs = el('div', 'hk-packs')
  HEAT_PACKS.forEach((p, i) => {
    const b = btn('hk-pack', `${ICON.flame}<b>+${fmt(p.heat)}</b><small>${ICON.trophy}${fmt(p.price)}</small>`, () => {
      if (buyHeatPack(i)) audio.buy()
    })
    b.style.setProperty('--c', p.color)
    packs.appendChild(b)
  })
  // While heating at a station: a LEAVE button over the stats (the reference look).
  const leaveRow = el('div', 'hk-leave-row')
  const leaveBtn = btn('hk-leave', 'LEAVE<kbd>E</kbd>', () => actions.leave())
  leaveRow.appendChild(leaveBtn)
  bottom.append(prompt, sliceRow, leaveRow, stats, bar, packs)
  root.appendChild(bottom)

  // --- Right column -------------------------------------------------------------------
  const right = el('div', 'hk-right')
  const passBtn = (id, label, iconHtml, cls) => {
    const b = btn(`hk-pass ${cls}`, `<div class="ico">${iconHtml}</div><span>${label}</span><small>${ICON.trophy}<b>${fmt(PASSES[id].price)}</b></small>`, () => {
      if (state.passes[id]) {
        if (id === 'autoSlice') actions.toggleAutoSlice()
        return
      }
      openShop()
    })
    right.appendChild(b)
    return b
  }
  const passAuto = passBtn('autoSlice', 'Auto Slice', ICON.knife, 'teal')
  const passDouble = passBtn('doubleTrophies', 'Trophies', `<em>2x</em>${ICON.trophy}`, 'gold')
  // The same switch as Settings > Sound Effects, so it is saved with the player's progress.
  const soundIcon = () => (settings().sfx ? ICON.sound : ICON.mute)
  const soundBtn = btn('hk-round', soundIcon(), () => setSetting('sfx', !settings().sfx))
  on('settings', () => (soundBtn.innerHTML = soundIcon()))
  right.appendChild(soundBtn)
  root.appendChild(right)

  // --- World popups --------------------------------------------------------------------
  const popLayer = el('div', 'hk-pops')
  root.appendChild(popLayer)
  const pops = []
  // opts: cls (extra class), life (s), rise (px it floats up), dx (px sideways drift).
  function popup(text, world, color = '#ffd23a', big = false, opts = {}) {
    const p = el('div', `hk-pop${big ? ' big' : ''}${opts.cls ? ` ${opts.cls}` : ''}`, text)
    p.style.color = color
    popLayer.appendChild(p)
    pops.push({ el: p, world: world.clone(), t: 0, life: opts.life ?? (big ? 1.4 : 1.1), rise: opts.rise ?? 70, dx: opts.dx ?? (Math.random() - 0.5) * 40 })
    if (pops.length > 28) pops.shift().el.remove()
  }
  // A "+N°" heat popup with the flame icon, and a bump on the heat readout.
  function heatPop(amount, world, color = '#ffb020') {
    popup(`${ICON.flame}<span>+${fmt(amount)}°</span>`, world, color, false, { cls: 'heat', life: 1.25, rise: 46, dx: (Math.random() - 0.5) * 26 })
    heatEl.classList.remove('hk-bump')
    void heatEl.offsetWidth
    heatEl.classList.add('hk-bump')
  }

  // Trophies flying into the trophy counter (the left HUD marks it with data-hud-target="trophies").
  function flyTrophies(fromX, fromY, n = 3) {
    const target = document.querySelector('[data-hud-target="trophies"]')
    const r = target?.getBoundingClientRect()
    const tx = r ? r.left + r.width * 0.25 : 60
    const ty = r ? r.top + r.height / 2 : window.innerHeight * 0.55
    for (let i = 0; i < Math.min(n, 6); i++) {
      const f = el('div', 'hk-fly', ICON.trophy)
      f.style.left = `${fromX + (Math.random() - 0.5) * 60}px`
      f.style.top = `${fromY + (Math.random() - 0.5) * 40}px`
      root.appendChild(f)
      setTimeout(() => {
        f.style.transform = `translate(${tx - parseFloat(f.style.left)}px, ${ty - parseFloat(f.style.top)}px) scale(0.6)`
        f.style.opacity = '0.2'
      }, 30 + i * 60)
      setTimeout(() => {
        f.remove()
        target?.classList.remove('hk-bump')
        void target?.offsetWidth
        target?.classList.add('hk-bump')
      }, 700 + i * 60)
    }
  }

  // --- Toasts / announce ----------------------------------------------------------------
  function toast(text, kind = 'info') {
    const t = el('div', `hk-toast ${kind}`, text)
    toasts.appendChild(t)
    setTimeout(() => t.classList.add('out'), 2200)
    setTimeout(() => t.remove(), 2700)
    while (toasts.children.length > 3) toasts.firstChild.remove()
  }
  let announceTimer = 0
  function announceText(text, color = '#ffd23a') {
    announce.textContent = text
    announce.style.setProperty('--c', color)
    announce.classList.add('on')
    clearTimeout(announceTimer)
    announceTimer = setTimeout(() => announce.classList.remove('on'), 4500)
  }

  // --- Modal windows ------------------------------------------------------------------
  const modal = el('div', 'hk-modal')
  root.appendChild(modal)
  let modalOpen = null
  function openWindow(title, color, body) {
    document.exitPointerLock?.() // the window needs the cursor
    modal.innerHTML = ''
    const win = el('div', 'hk-window')
    win.style.setProperty('--c', color)
    const head = el('div', 'hk-win-head', `<span>${title}</span>`)
    head.appendChild(btn('hk-close', '✕', closeWindow))
    win.append(head, body)
    modal.appendChild(win)
    modal.classList.add('on')
    modalOpen = title
    audio.open()
  }
  function closeWindow() {
    if (!modalOpen) return
    modal.classList.remove('on')
    modalOpen = null
    audio.close()
  }
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeWindow()
  })

  function shopBody() {
    const body = el('div', 'hk-win-body')
    const section = (title) => body.appendChild(el('h3', 'hk-sec', title))
    section('Passes')
    const grid = el('div', 'hk-grid')
    for (const [id, p] of Object.entries(PASSES)) {
      const owned = !!state.passes[id]
      const card = el('div', `hk-card${owned ? ' owned' : ''}`, `<b>${p.name}</b><p>${p.desc}</p>`)
      card.appendChild(
        btn(owned ? 'hk-buy done' : 'hk-buy', owned ? 'OWNED' : `${ICON.trophy}${fmt(p.price)}`, () => {
          if (!owned && buyPass(id)) {
            audio.buy()
            hudInstance.openShop()
          }
        }),
      )
      grid.appendChild(card)
    }
    body.appendChild(grid)
    section('Potions · 5 minutes')
    const pg = el('div', 'hk-grid')
    for (const [id, p] of Object.entries(POTIONS)) {
      const card = el('div', 'hk-card', `<div class="hk-potion" style="color:${p.color}">${ICON.potion}</div><b>${p.name}</b><p>${p.desc} · you have ${state.potions[id] ?? 0}</p>`)
      card.appendChild(
        btn('hk-buy', `${ICON.trophy}${fmt(POTION_PRICES[id])}`, () => {
          if (buyPotion(id)) {
            audio.buy()
            hudInstance.openShop()
          }
        }),
      )
      pg.appendChild(card)
    }
    body.appendChild(pg)
    section('Heat Packs')
    const hg = el('div', 'hk-grid')
    HEAT_PACKS.forEach((p, i) => {
      const card = el('div', 'hk-card', `<b style="color:${p.color}">+${fmt(p.heat)}°</b><p>Instant heat for your knife</p>`)
      card.appendChild(btn('hk-buy', `${ICON.trophy}${fmt(p.price)}`, () => buyHeatPack(i) && audio.buy()))
      hg.appendChild(card)
    })
    body.appendChild(hg)
    body.appendChild(el('p', 'hk-note', 'Everything here is bought with Trophies you earn by slicing.'))
    return body
  }

  // --- Knife prompt -------------------------------------------------------------------
  let promptId = null
  function showKnifePrompt(id) {
    if (id === promptId && id) return refreshPrompt()
    promptId = id
    refreshPrompt()
  }
  function refreshPrompt() {
    if (!promptId) {
      prompt.classList.remove('on')
      return
    }
    const k = knifeById(promptId)
    const owned = state.knives.includes(promptId)
    const equipped = state.knife === promptId
    const price = knifePrice(promptId)
    prompt.innerHTML = `<div class="name">${k.name}</div><div class="info">${ICON.flame}<b>x${fmt(knifeMult(promptId))}</b> heat${promptId === 'sun' ? ' · always 3x your best knife' : ''}</div>`
    const label = equipped ? 'EQUIPPED' : owned ? 'EQUIP' : `BUY ${ICON.trophy}${fmt(price)}`
    const b = btn(`hk-buy${equipped ? ' done' : !owned && state.trophies < price ? ' poor' : ''}`, `${label}<kbd>E</kbd>`, () => actions.buyKnife(promptId))
    prompt.appendChild(b)
    prompt.classList.add('on')
  }

  // --- Reserved areas (Bloxity toolbar + chat) --------------------------------------
  bloxity.onReservedAreas((areas) => {
    const w = window.innerWidth
    let topPad = 10
    for (const a of areas) {
      // Push the centred banner down only if a reserved box covers the middle of the screen.
      if (a.left < w * 0.5 && a.left + a.width > w * 0.5) topPad = Math.max(topPad, a.top + a.height + 6)
    }
    root.style.setProperty('--hk-top', `${topPad}px`)
  })

  // --- Per-frame -----------------------------------------------------------------------------
  let shownHeat = -1
  let shownLevel = -1
  let shownTroph = -1
  let zone = null
  function refreshBar() {
    const req = levelReq()
    const p = Math.min(1, state.heat / req)
    fill.style.transform = `scaleX(${p})`
    lvl.textContent = `Level ${state.level}`
    num.textContent = `${fmt(state.heat)} / ${fmt(req)}°`
    bar.classList.toggle('ready', canLevelUp())
    heatEl.querySelector('b').textContent = `${fmt(state.heat)}°`
    multEl.textContent = `x${fmt(displayMult())} Mult.`
  }

  const api = {
    toast,
    announce: announceText,
    popup,
    heatPop,
    flyTrophies,
    showKnifePrompt,
    get modalOpen() {
      return !!modalOpen
    },
    closeWindow,
    openShop() {
      openWindow('Shop', '#ff4a6a', shopBody())
    },
    setObjective(text) {
      objective.textContent = text ?? ''
      objective.classList.toggle('on', !!text)
    },
    // At a station: shows LEAVE and makes the heat readout and bar burn.
    setHeating(on) {
      root.classList.toggle('heating', !!on)
    },
    setZone(next) {
      zone = next
      root.classList.toggle('in-slice', zone === 'slice')
    },
    swing() {
      sliceBtn.classList.remove('hit')
      void sliceBtn.offsetWidth
      sliceBtn.classList.add('hit')
    },
    // camera: for projecting popups.
    update(dt, camera) {
      if (state.heat !== shownHeat || state.level !== shownLevel) {
        shownHeat = state.heat
        shownLevel = state.level
        refreshBar()
      }
      if (state.trophies !== shownTroph) {
        shownTroph = state.trophies
        if (promptId) refreshPrompt()
      }
      autoSlice.classList.toggle('on', !!state.autoSlice && !!state.passes.autoSlice)
      autoSlice.classList.toggle('locked', !state.passes.autoSlice)
      autoLevel.classList.toggle('on', !!state.autoLevel)
      passAuto.classList.toggle('owned', !!state.passes.autoSlice)
      passAuto.classList.toggle('active', !!state.autoSlice && !!state.passes.autoSlice)
      passDouble.classList.toggle('owned', !!state.passes.doubleTrophies)
      // Popups float up and fade.
      const w = window.innerWidth
      const h = window.innerHeight
      for (let i = pops.length - 1; i >= 0; i--) {
        const p = pops[i]
        p.t += dt
        const k = p.t / p.life
        if (k >= 1) {
          p.el.remove()
          pops.splice(i, 1)
          continue
        }
        const v = p.world.clone().project(camera)
        if (v.z > 1) {
          p.el.style.opacity = '0'
          continue
        }
        const x = (v.x * 0.5 + 0.5) * w + p.dx * k
        const y = (-v.y * 0.5 + 0.5) * h - k * p.rise
        p.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${k < 0.15 ? 0.6 + k * 2.7 : 1})`
        p.el.style.opacity = String(k > 0.7 ? (1 - k) / 0.3 : 1)
      }
    },
  }
  on('changed', () => {
    shownHeat = -1
    if (promptId) refreshPrompt()
  })
  on('poor', (price) => {
    toast(`You need ${fmt(price - state.trophies)} more trophies!`, 'bad')
    audio.error()
  })
  on('toast', (t) => toast(t.text, t.kind))
  on('bought', (name) => toast(`Bought ${name}!`, 'good'))
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && modalOpen) {
      e.stopImmediatePropagation()
      closeWindow()
    }
  }, true)
  hudInstance = api
  emit('hudReady')
  void fmtTime
  return api
}

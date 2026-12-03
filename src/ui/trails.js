// Trails window: each trail multiplies trophies. They unlock in order: the next one shows BUY,
// later ones a lock and their price; owned ones EQUIP / EQUIPPED.
import { TRAILS } from '../config.js'
import { buyTrail, fmt, state } from '../state.js'
import * as audio from '../audio.js'
import * as icons from './icons.js'
import { h, ic, o, onTap, price, setHtml } from './dom.js'
import { createWindow } from './window.js'
import { mult } from './format.js'

// The swatch: a bar painted in the trail's colours and style.
const SPARKS = '<svg viewBox="0 0 100 20" preserveAspectRatio="none"><g fill="rgba(255,255,255,.55)"><circle cx="8" cy="6" r="1.4"/><circle cx="23" cy="14" r="1"/><circle cx="37" cy="5" r="1.2"/><circle cx="52" cy="12" r="1.5"/><circle cx="66" cy="7" r="1"/><circle cx="81" cy="14" r="1.3"/><circle cx="93" cy="5" r="1"/></g></svg>'
const STARS = '<svg viewBox="0 0 100 20" preserveAspectRatio="none"><g fill="rgba(255,255,255,.45)">' + [8, 24, 41, 57, 73, 89].map((x, i) => `<path transform="translate(${x} ${i % 2 ? 12 : 8}) scale(.9 1.6)" d="M0-3 .9-.9 3 0 .9.9 0 3-.9.9-3 0-.9-.9z"/>`).join('') + '</g></svg>'
const ZAP = '<svg viewBox="0 0 100 20" preserveAspectRatio="none"><path d="M0 14 8 5 16 15 25 4 33 15 42 5 50 15 58 4 67 15 75 5 83 15 92 4 100 14" fill="none" stroke="rgba(190,255,255,.7)" stroke-width="1.6"/><path d="M0 9 10 15 19 6 28 15 38 6 47 15 56 6 66 15 75 6 84 15 94 6 100 10" fill="none" stroke="rgba(120,220,255,.45)" stroke-width="1.2"/></svg>'
function swatch(t) {
  const c = t.colors
  const bg = c.length > 2 ? `linear-gradient(90deg, ${c.join(', ')})` : `linear-gradient(${c[0]}, ${c[1] ?? c[0]})`
  const over = { electric: ZAP, galaxy: STARS, gold: SPARKS, rainbow: STARS }[t.style] ?? ''
  return `<div class="kx-swatch kx-dots" style="background-color:${c[0]};background-image:radial-gradient(rgba(255,255,255,.14) 26%, transparent 29%), ${bg}">${over}</div>`
}

export function createTrails() {
  const win = createWindow({ id: 'trails', title: 'Trails', icon: icons.comet(), head: ['#5ad8ff', '#1fb0f5'], width: 'min(92vmin, 1000px)' })
  const scroll = h('div', 'kx-scroll')
  const rows = h('div', 'kx-rows')
  scroll.appendChild(rows)
  win.body.appendChild(scroll)

  const els = TRAILS.map((t) => {
    const row = h('div', 'kx-row')
    row.innerHTML = `${swatch(t)}<div class="kx-row-main"><div class="kx-row-name">${o(t.name)}</div><div class="kx-row-stat">${ic(icons.trophy())}${o(`x${mult(t.trophies)} Trophies`)}</div></div><div class="kx-row-act"></div>`
    const act = row.querySelector('.kx-row-act')
    rows.appendChild(row)
    return { t, row, act }
  })

  function tap(t) {
    // buyTrail buys and equips; on an owned trail it toggles equipped.
    const owned = state.trails.includes(t.id)
    if (!buyTrail(t.id)) return audio.error()
    if (owned) audio.click()
    else audio.buy()
    win.update()
  }

  win.update = () => {
    const next = TRAILS.find((t) => !state.trails.includes(t.id))
    for (const { t, row, act } of els) {
      const owned = state.trails.includes(t.id)
      let key
      let html
      if (owned) {
        const on = state.trail === t.id
        key = on ? 'eq' : 'own'
        html = `<button class="kx-btn ${on ? 'kx-green' : ''}">${o(on ? 'EQUIPPED' : 'EQUIP')}</button>`
      } else if (t === next) {
        const ok = state.trophies >= t.price
        key = `buy${ok}`
        html = `<button class="kx-btn">${o('BUY')}${price(t.price, fmt, ok)}</button>`
      } else {
        key = 'lock'
        html = `<div class="kx-row-lock">${ic(icons.lock(), 'kx-lk')}${ic(icons.trophy())}${o(fmt(t.price))}</div>`
      }
      row.classList.toggle('kx-locked', key === 'lock')
      if (act.dataset.key !== key) {
        act.dataset.key = key
        setHtml(act, html)
        const b = act.querySelector('button')
        if (b) onTap(b, () => tap(t))
      }
    }
  }
  return win
}

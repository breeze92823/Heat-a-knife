// Flames window: roll for a knife flame (aura). Left: the equipped flame + luck, AUTO / STOP AT,
// ROLL and LUCKY ROLL (both priced in Trophies), the "?" help. Right: every flame with its odds,
// "???" until found; tap a found one to equip it.
import { FLAME_RARITIES, FLAME_ROLLS } from '../config.js'
import { fmt, on, state } from '../state.js'
import * as audio from '../audio.js'
import { cycleStopAt, equipAura, rarityRank, rolledFlame, roller, rollFlame, rollLuck, setAutoRoll, settings } from '../meta.js'
import * as icons from './icons.js'
import { esc, h, ic, o, odds, onTap, price, setHtml, toast } from './dom.js'
import { createWindow } from './window.js'
import { mult } from './format.js'

const flameIcon = (f) => icons.auraFlame(f.core, f.outer)
const rarityOf = (f) => FLAME_RARITIES[f.rarity]

export function createFlames() {
  const win = createWindow({ id: 'flames', title: 'Flames', icon: icons.blueFlame(), head: ['#d84bff', '#a514ea'], width: 'min(96vmin, 1100px)' })
  win.el.style.height = 'min(86dvh, 760px)'
  const wrap = h('div', 'kx-fl')
  wrap.innerHTML = `
    <div class="kx-fl-left">
      <div class="kx-fl-show"><div class="kx-ic" data-k="ic"></div><div><div class="kx-fl-name" data-k="name"></div><div class="kx-fl-heat" data-k="heat"></div><div class="kx-fl-luck" data-k="luck"></div></div></div>
      <div class="kx-fl-row"><button class="kx-btn" data-k="auto"></button><button class="kx-btn kx-purple" data-k="stop"></button></div>
      <button class="kx-btn kx-fl-roll" data-k="roll"></button>
      <div class="kx-fl-row"><button class="kx-btn kx-yellow kx-fl-lucky" data-k="lucky"></button><button class="kx-btn kx-blue kx-fl-q" data-k="q">${icons.question()}</button></div>
    </div>
    <div class="kx-fl-grid"></div>
    <div class="kx-fl-info"></div>`
  win.body.appendChild(wrap)
  const q = (k) => wrap.querySelector(`[data-k="${k}"]`)
  const grid = wrap.querySelector('.kx-fl-grid')
  const info = wrap.querySelector('.kx-fl-info')

  // Help: what luck, flames and the buttons do.
  info.innerHTML = `
    <div>${o('How Flames work', '')}</div>
    <div>Each <b>Roll</b> finds a flame for your knife. Rarer flames multiply your <b>Heat</b> more. A flame better than yours is equipped automatically; tap any flame you have found to equip it.</div>
    <div><b>Luck</b> makes rare flames more likely. A Luck potion doubles it, and a <b>Lucky Roll</b> rolls with x${FLAME_ROLLS.luckyLuck} luck.</div>
    <div><b>Auto</b> keeps rolling until it finds a flame of the <b>Stop at</b> rarity or better, or you run out of trophies.</div>
    <div style="text-align:center;margin-top:auto"><button class="kx-btn">${o('Got it')}</button></div>`
  onTap(info.querySelector('button'), () => info.classList.remove('kx-show'))
  onTap(q('q'), () => {
    audio.click()
    info.classList.toggle('kx-show')
  })

  const cards = FLAME_ROLLS.flames.map((f) => {
    const c = h('button', 'kx-fcard')
    c.style.setProperty('--r', rarityOf(f).card)
    c.style.setProperty('--rt', rarityOf(f).color)
    onTap(c, () => {
      if (!state.auras.includes(f.id)) return audio.error()
      audio.click()
      equipAura(f.id)
      shown = null
      win.update()
    })
    grid.appendChild(c)
    return { f, c }
  })
  const seen = new Set() // found this session: the NEW tag clears once the window shows them

  onTap(q('roll'), () => manualRoll(false))
  onTap(q('lucky'), () => manualRoll(true))
  onTap(q('auto'), () => {
    audio.click()
    setAutoRoll(!roller.auto)
    win.update()
  })
  onTap(q('stop'), () => {
    audio.click()
    cycleStopAt()
    win.update()
  })

  function manualRoll(lucky) {
    if (roller.busy) return
    if (!rollFlame(lucky)) {
      audio.error()
      toast('Not enough trophies!', 'bad')
    }
  }

  // The reveal: flicker through random flames, then land on the result.
  let anim = null
  let shown = null // flame on the left while not animating (null = the equipped one)
  on('flameRolled', ({ flame, isNew, equipped }) => {
    if (!win.open) return
    const reduced = settings().reducedMotion
    const total = reduced ? 0 : roller.auto ? FLAME_ROLLS.autoSpin : FLAME_ROLLS.spin
    roller.busy = true
    audio.whoosh?.(0.6)
    const started = performance.now()
    clearInterval(anim)
    const land = () => {
      clearInterval(anim)
      anim = null
      roller.busy = false
      shown = flame
      paintShow(flame)
      const rank = rarityRank(flame.rarity)
      audio.eggCrack?.(Math.min(4, rank))
      if (isNew) seen.add(flame.id)
      if (rank >= rarityRank(FLAME_ROLLS.announceFrom)) toast(`${flame.name} (${odds(flame.chance)})!`, 'good')
      else if (equipped) toast(`Equipped ${flame.name}!`, 'good')
      win.update()
    }
    if (!total) return land()
    anim = setInterval(() => {
      if (performance.now() - started >= total * 1000) return land()
      const list = FLAME_ROLLS.flames
      const r = list[Math.floor(Math.random() * Math.min(list.length, 9))]
      paintShow(r, true)
      audio.click?.()
    }, 75)
  })

  function paintShow(f, spinning = false) {
    setHtml(q('ic'), f ? flameIcon(f) : icons.question())
    q('ic').classList.toggle('kx-none', !f)
    const nameCls = f ? '' : 'kx-dim'
    q('name').className = `kx-fl-name ${nameCls}`
    setHtml(q('name'), f ? `<span class="kx-o" style="color:${rarityOf(f).color}">${esc(f.name)}</span>` : o('No Flame'))
    setHtml(q('heat'), f && !spinning ? o(`x${mult(f.heat)} Heat · ${odds(f.chance)}`) : '')
  }

  win.onOpen = () => {
    info.classList.remove('kx-show')
    shown = null
  }
  win.onClose = () => {
    if (anim) {
      clearInterval(anim)
      anim = null
      roller.busy = false
    }
  }

  win.update = () => {
    if (!anim) paintShow(shown ?? rolledFlame()) // the last roll, else the equipped flame
    setHtml(q('luck'), o(`x${mult(rollLuck())} Luck`))
    setHtml(q('auto'), o(roller.auto ? 'AUTO ON' : 'AUTO'))
    q('auto').classList.toggle('kx-on', roller.auto)
    setHtml(q('stop'), `<span class="kx-o kx-fl-stop">STOP AT</span><span class="kx-o">${esc(FLAME_RARITIES[roller.stopAt].name)}</span>`)
    setHtml(q('roll'), `${o('ROLL')}${price(FLAME_ROLLS.price, fmt, state.trophies >= FLAME_ROLLS.price)}`)
    setHtml(q('lucky'), `${o('LUCKY ROLL')}${price(FLAME_ROLLS.luckyPrice, fmt, state.trophies >= FLAME_ROLLS.luckyPrice)}`)
    for (const { f, c } of cards) {
      const found = state.auras.includes(f.id)
      const key = `${found}${state.aura === f.id}${seen.has(f.id)}`
      if (c.dataset.key === key) continue
      c.dataset.key = key
      c.classList.toggle('kx-eq', state.aura === f.id)
      c.classList.toggle('kx-new', seen.has(f.id))
      c.innerHTML = found
        ? `${ic(flameIcon(f))}<div class="kx-fn">${o(f.name)}</div><div class="kx-fc">${o(odds(f.chance))}</div>`
        : `<div class="kx-q">${o('?')}</div><div class="kx-fn">${o('???')}</div><div class="kx-fc">${o(odds(f.chance))}</div>`
      c.setAttribute('aria-label', found ? `${f.name}, ${odds(f.chance)}` : `Unknown flame, ${odds(f.chance)}`)
    }
  }
  return win
}

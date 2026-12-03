// Items window with two side tabs. Pets: the animals hatched from eggs (state.flames), tap to
// equip, Equip Best, Delete (select, then confirm). Potions: count, timer, tap to drink, + BUY
// (Trophies only).
import { AD_REWARDS, GAME, POTION_PRICES, POTIONS, RARITIES } from '../config.js'
import { adsReady, watchAd } from '../meta.js'
import { buyPotion, deleteFlame, equipBestFlames, flameBonus, flameInfo, flameSlots, fmt, fmtTime, on, state, toggleFlame, usePotion } from '../state.js'
import * as audio from '../audio.js'
import * as icons from './icons.js'
import { h, ic, o, onTap, price, setHtml, toast } from './dom.js'
import { closeWindow, createWindow } from './window.js'
import { mult } from './format.js'
import { potionIcon } from './rewards.js'
import { petImg } from './petThumbs.js'

export function createItems() {
  const win = createWindow({ id: 'items', title: 'Items', icon: icons.backpack(), head: ['#ffd23a', '#ffa21a'], width: 'min(86vmin, 1000px)' })
  win.el.style.height = 'min(84dvh, 760px)'
  let tab = 'pets'

  // Side tabs (left of the window; above it on narrow screens).
  const side = h('div', 'kx-side')
  const tabs = {}
  for (const [id, label, svg] of [
    ['pets', 'Pets', icons.paw()],
    ['potions', 'Potions', icons.potion('#ff7a2a', 'heat')],
  ]) {
    const b = h('button', 'kx-tab', `${ic(svg)}${o(label)}`)
    b.dataset.tab = id
    onTap(b, () => {
      audio.click()
      setTab(id)
    })
    side.appendChild(b)
    tabs[id] = b
  }
  win.el.insertBefore(side, win.body)

  // --- Pets ---------------------------------------------------------------------------------------
  const pets = h('div')
  pets.style.cssText = 'display:flex;flex-direction:column;flex:1;min-height:0'
  pets.innerHTML = `
    <div class="kx-it-bar">
      <div class="kx-it-stat">${ic(icons.flame())}<span data-k="heat"></span></div>
      <div class="kx-it-stat kx-it-small" data-k="eq"></div>
      <div class="kx-it-stat kx-it-small" data-k="count"></div>
      <div class="kx-grow"></div>
      <button class="kx-btn" data-k="best">${o('Equip Best')}</button>
      <button class="kx-btn kx-blue" data-k="ad">${o(`▶ ${AD_REWARDS.egg.label}`)}</button>
      <button class="kx-btn kx-red" data-k="del"></button>
    </div>
    <div class="kx-scroll" style="position:relative"><div class="kx-pets"></div><div class="kx-hint" data-k="hint"></div></div>
    <div class="kx-it-empty">${o('Hatch eggs to get pets!')}</div>`
  const pq = (k) => pets.querySelector(`[data-k="${k}"]`)
  const petGrid = pets.querySelector('.kx-pets')
  const empty = pets.querySelector('.kx-it-empty')
  let deleting = false
  const selected = new Set()

  onTap(pq('best'), () => {
    if (!state.flames.length) return audio.error()
    audio.click()
    equipBestFlames()
    win.update()
  })
  onTap(pq('del'), () => {
    audio.click()
    if (deleting && selected.size) {
      const n = selected.size
      for (const uid of selected) deleteFlame(uid)
      toast(`Deleted ${n} pet${n > 1 ? 's' : ''}`)
      selected.clear()
      deleting = false
    } else {
      deleting = !deleting
      selected.clear()
    }
    win.update()
  })

  onTap(pq('ad'), async () => {
    audio.click()
    closeWindow(true) // the egg hatches on screen
    await watchAd('egg')
  })

  const petEls = new Map() // uid -> button
  function petCard(f) {
    const info = flameInfo(f)
    const b = h('button', 'kx-pet')
    b.style.setProperty('--r', RARITIES[info?.rarity]?.color ?? '#b8c0cc')
    b.innerHTML = `<span class="kx-tick">${icons.check()}</span><span class="kx-ic">${petImg(info)}</span><div class="kx-pn">${o(info?.name ?? f.id)}</div><div class="kx-pb">${o(`x${mult(1 + (info?.bonus ?? 0))}`)}</div>`
    b.setAttribute('aria-label', `${info?.name ?? f.id}, ${RARITIES[info?.rarity]?.name ?? ''}, x${mult(1 + (info?.bonus ?? 0))} heat`)
    onTap(b, () => {
      if (deleting) {
        if (selected.has(f.uid)) selected.delete(f.uid)
        else selected.add(f.uid)
      } else toggleFlame(f.uid)
      audio.click()
      win.update()
    })
    return b
  }
  function updatePets() {
    const list = [...state.flames].sort((a, b) => b.equipped - a.equipped || (flameInfo(b)?.bonus ?? 0) - (flameInfo(a)?.bonus ?? 0) || a.uid - b.uid)
    // Rebuild only when the set or order changed; otherwise just restyle.
    const order = list.map((f) => f.uid).join(',')
    if (petGrid.dataset.order !== order) {
      petGrid.dataset.order = order
      const keep = new Set(list.map((f) => f.uid))
      for (const [uid, el] of petEls) if (!keep.has(uid)) petEls.delete(uid) && el.remove()
      for (const f of list) {
        if (!petEls.has(f.uid)) petEls.set(f.uid, petCard(f))
        petGrid.appendChild(petEls.get(f.uid)) // appends in sorted order
      }
    }
    for (const f of list) {
      const el = petEls.get(f.uid)
      el.classList.toggle('kx-eq', f.equipped)
      el.classList.toggle('kx-sel', selected.has(f.uid))
    }
    const eq = state.flames.filter((f) => f.equipped).length
    setHtml(pq('heat'), o(`x${mult(1 + flameBonus())} Heat`, 'kx-heat'))
    setHtml(pq('eq'), o(`${eq}/${flameSlots()} Equipped`))
    setHtml(pq('count'), o(`${state.flames.length}/${GAME.flameStorage} Pets`))
    setHtml(pq('del'), o(deleting ? (selected.size ? `Delete ${selected.size}` : 'Cancel') : 'Delete'))
    setHtml(pq('hint'), deleting ? 'Tap pets to select them, then press Delete.' : state.flames.length ? 'Tap a pet to equip or unequip it.' : '')
    empty.style.display = state.flames.length ? 'none' : ''
    pq('ad').style.display = adsReady() ? '' : 'none'
  }

  // --- Potions ---------------------------------------------------------------------------------------
  const pots = h('div', 'kx-scroll')
  const potGrid = h('div', 'kx-pots')
  const potionAd = h('button', 'kx-btn kx-blue', o(`▶ ${AD_REWARDS.potion.label}`))
  potionAd.style.cssText = 'align-self:center;margin:0 auto 0.6em;display:block'
  onTap(potionAd, async () => {
    audio.click()
    if (await watchAd('potion')) win.update()
  })
  pots.append(potionAd, potGrid, h('div', 'kx-hint', 'Tap a potion to drink it. Each lasts ' + GAME.potionMinutes + ' minutes; drinking more adds time.'))
  const potEls = Object.keys(POTIONS).map((id) => {
    const p = POTIONS[id]
    const card = h('div', 'kx-pot')
    card.innerHTML = `${ic(potionIcon(id))}<div class="kx-pt">${o(p.label ?? p.name)}</div><div class="kx-pc"></div><div class="kx-pa"></div><button class="kx-btn kx-yellow"></button>`
    card.setAttribute('role', 'button')
    const btn = card.querySelector('button')
    onTap(card, () => {
      if (!(state.potions[id] > 0)) {
        audio.error()
        return toast('Buy one first!', 'bad')
      }
      if (usePotion(id)) {
        audio.potion?.()
        toast(`${p.label ?? p.name} active!`, 'good')
        win.update()
      }
    })
    onTap(btn, () => {
      if (!buyPotion(id)) {
        audio.error()
        return toast('Not enough trophies!', 'bad')
      }
      audio.buy()
      win.update()
    })
    potGrid.appendChild(card)
    return { id, card, count: card.querySelector('.kx-pc'), act: card.querySelector('.kx-pa'), btn }
  })
  function updatePotions() {
    potionAd.style.display = adsReady() ? 'block' : 'none'
    for (const { id, count, act, btn } of potEls) {
      setHtml(count, o(`x${fmt(state.potions[id] ?? 0)}`))
      const left = state.active[id] ?? 0
      act.classList.toggle('kx-live', left > 0)
      setHtml(act, o(left > 0 ? `Active ${fmtTime(left)}` : 'Not active'))
      setHtml(btn, `${o('+ BUY')}${price(POTION_PRICES[id], fmt, state.trophies >= POTION_PRICES[id])}`)
    }
  }

  win.body.append(pets, pots)
  function setTab(id) {
    tab = id
    for (const [k, b] of Object.entries(tabs)) b.classList.toggle('kx-on', k === id)
    pets.style.display = id === 'pets' ? 'flex' : 'none'
    pots.style.display = id === 'potions' ? '' : 'none'
    if (id !== 'pets') {
      deleting = false
      selected.clear()
    }
    win.update()
  }
  win.openTab = (id) => setTab(id)
  win.onClose = () => {
    deleting = false
    selected.clear()
  }
  on('flames', () => win.open && win.update())
  win.update = () => (tab === 'pets' ? updatePets() : updatePotions())
  setTab('pets')
  return win
}

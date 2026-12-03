// Egg hatching. The egg panel (shown while you stand at an egg): the pets with their odds, Open,
// Open x3 and Auto (both passes, bought with Trophies). Opening plays the hatch overlay:
// "SLICE TO HATCH!" with a dotted swipe guide; swipe across the egg (or tap it) and it splits
// along your swipe, shards fly, rays turn the rarity's colour and the pet pops out with its
// rarity, name, heat multiplier and EQUIPPED!. Tap to continue. Every 'hatched' event plays it
// (reward eggs too); results are rolled before the animation (state.hatch), the slice is visual.
import { AmbientLight, Box3, ConeGeometry, DirectionalLight, HemisphereLight, Mesh, MeshStandardMaterial, PerspectiveCamera, Plane, Scene, SRGBColorSpace, Vector2, Vector3, WebGLRenderer } from 'three'
import { HATCH, PASSES, RARITIES } from '../config.js'
import { buyPass, flameInfo, fmt, hatch, hatchPrice, on, state } from '../state.js'
import * as audio from '../audio.js'
import { settings } from '../meta.js'
import { buildEgg, EGG_HALF_HEIGHT } from '../eggs.js'
import { animatePet, buildPet } from '../pets.js'
import * as icons from './icons.js'
import { esc, h, ic, o, onTap, setHtml, toast } from './dom.js'
import { mult } from './format.js'
import { petImg } from './petThumbs.js'
import { openId } from './window.js'

const RARITY_ORDER = ['common', 'uncommon', 'rare', 'epic', 'mythic']
const rank = (r) => RARITY_ORDER.indexOf(r)
const coarse = matchMedia('(pointer: coarse)')

// =================================================================================================
// Egg panel
// =================================================================================================
let panel = null
let panelEgg = null
let auto = false
let lastCount = 1
let confirmPass = '' // pass id whose button was tapped once ("tap again to buy")
let confirmTimer = 0

function buildPanel() {
  panel = h('div', 'kx-root kx-eggpanel')
  panel.addEventListener('pointerdown', (e) => e.stopPropagation())
  document.body.appendChild(panel)
}

function oddsOf(egg) {
  const total = egg.flames.reduce((a, f) => a + f.chance, 0)
  return egg.flames.map((f) => ({ f, p: f.chance / total }))
}
const pctLabel = (p) => (p >= 0.01 ? `${Math.round(p * 100)}%` : p >= 0.001 ? `${(p * 100).toFixed(1)}%` : `${(p * 100).toFixed(2).replace(/0+$/, '')}%`)

function renderPanel() {
  const egg = panelEgg
  if (!egg) return
  const cards = oddsOf(egg)
    .map(({ f, p }) => `<button class="kx-ep-card" data-r="${f.rarity}" data-id="${f.id}" aria-label="${esc(f.name)}, ${pctLabel(p)}">${petImg(f)}<span class="kx-ep-pct">${o(pctLabel(p))}</span></button>`)
    .join('')
  const triple = state.passes.tripleHatch
  const autoOwned = state.passes.autoHatch
  const kbd = (k) => (coarse.matches ? '' : `<kbd class="kx-kbd">${k}</kbd>`)
  const passPrice = (id) => `<span class="kx-price">${ic(icons.trophy())}${o(fmt(PASSES[id].price))}</span>`
  const one = hatchPrice(egg, 1)
  const three = hatchPrice(egg, 3)
  panel.innerHTML = `
    <div class="kx-ep-title">${o(egg.name)}</div>
    <div class="kx-ep-cards">${cards}</div>
    <div class="kx-ep-info"></div>
    <div class="kx-ep-btns">
      <button class="kx-btn kx-green kx-ep-btn" data-a="open">${kbd('E')}${o('Open')}<span class="kx-price ${state.trophies < one ? 'kx-red-txt' : ''}">${ic(icons.trophy())}${o(fmt(one))}</span></button>
      <button class="kx-btn kx-pink kx-ep-btn" data-a="triple">${kbd('R')}${o('Open x3')}${triple ? `<span class="kx-price ${state.trophies < three ? 'kx-red-txt' : ''}">${ic(icons.trophy())}${o(fmt(three))}</span>` : confirmPass === 'tripleHatch' ? o('Tap to buy', 'kx-ep-sub') : `${o('Pass', 'kx-ep-sub')}${passPrice('tripleHatch')}`}</button>
      <button class="kx-btn ${auto ? 'kx-green' : 'kx-pink'} kx-ep-btn" data-a="auto">${kbd('T')}${o(auto ? 'Auto ON' : 'Auto')}${autoOwned ? o(auto ? 'Tap to stop' : 'Opens for you', 'kx-ep-sub') : confirmPass === 'autoHatch' ? o('Tap to buy', 'kx-ep-sub') : `${o('Pass', 'kx-ep-sub')}${passPrice('autoHatch')}`}</button>
    </div>`
  const info = panel.querySelector('.kx-ep-info')
  for (const card of panel.querySelectorAll('.kx-ep-card')) {
    const f = egg.flames.find((x) => x.id === card.dataset.id)
    const show = () => setHtml(info, `<span class="kx-o" style="color:${RARITIES[f.rarity].color}">${esc(f.name)}</span> ${o(`· ${RARITIES[f.rarity].name} · x${mult(1 + f.bonus)} Heat`)}`)
    card.addEventListener('pointerenter', show)
    onTap(card, show)
  }
  onTap(panel.querySelector('[data-a="open"]'), () => openEgg(1))
  onTap(panel.querySelector('[data-a="triple"]'), () => openEgg(3))
  onTap(panel.querySelector('[data-a="auto"]'), () => toggleAuto())
  panel.__key = panelKey()
}
const panelKey = () =>
  panelEgg ? `${panelEgg.id}|${state.passes.tripleHatch}|${state.passes.autoHatch}|${auto}|${confirmPass}|${state.trophies >= hatchPrice(panelEgg, 1)}|${state.trophies >= hatchPrice(panelEgg, 3)}|${coarse.matches}` : ''

// Pass buttons: the first tap arms "Tap to buy", the second buys (no accidental purchases).
function needPass(id) {
  if (state.passes[id]) return true
  if (confirmPass !== id) {
    confirmPass = id
    clearTimeout(confirmTimer)
    confirmTimer = setTimeout(() => {
      confirmPass = ''
      renderPanel()
    }, 3000)
    audio.click()
    renderPanel()
    return false
  }
  confirmPass = ''
  const ok = buyPass(id)
  if (ok) {
    audio.buy()
    toast(`${PASSES[id].name} unlocked!`, 'good')
  } else {
    audio.error()
    toast('Not enough trophies!', 'bad')
  }
  renderPanel()
  return ok // bought: go on and do what the button says
}

export function openEgg(count) {
  const egg = panelEgg
  if (!egg || active) return false
  if (count === 3 && !needPass('tripleHatch')) return false
  lastCount = count
  const items = hatch(egg.id, count) // spends + rolls; emits 'hatched' -> play()
  if (!items) {
    audio.error()
    if (state.trophies < hatchPrice(egg, count)) toast('Not enough trophies!', 'bad')
    stopAuto()
    return false
  }
  audio.buy()
  return true
}
function toggleAuto() {
  if (!needPass('autoHatch')) return
  auto = !auto
  audio.click()
  renderPanel()
  if (auto && !active) openEgg(state.passes.tripleHatch ? 3 : 1)
}
function stopAuto() {
  if (!auto) return
  auto = false
  renderPanel()
}

// game.js: the egg the player stands at (null = none).
export function showEggPanel(egg) {
  if (!panel) return
  const hidden = !egg || active || !!openId()
  panel.classList.toggle('kx-on', !hidden)
  if (egg !== panelEgg) {
    panelEgg = egg
    confirmPass = ''
    if (!egg) stopAuto()
    if (egg) renderPanel()
  } else if (egg && panel.__key !== panelKey()) renderPanel()
}

// Keys at an egg: E open, R open x3, T auto. Returns true when handled.
export function eggKey(code) {
  if (!panelEgg || openId()) return false
  if (active) {
    if (code === 'KeyE') advance()
    return true
  }
  if (code === 'KeyE') openEgg(1)
  else if (code === 'KeyR') openEgg(3)
  else if (code === 'KeyT') toggleAuto()
  else return false
  return true
}
export const isHatching = () => active

// =================================================================================================
// Hatch overlay
// =================================================================================================
let layer = null
let gl = null // { renderer, scene, camera }
let active = false
let phase = '' // 'slice' | 'reveal' | 'out'
let eggs = [] // per egg: { egg, item, info, group, cut, halves, pet, pos, radiusPx, screen }
let shards = []
let queue = []
let clock = 0
let revealAt = 0
let tapReadyAt = 0
let raf = 0
let lastT = 0
let els = {}
let stroke = null
const trail = [] // { x, y, t } swipe points for the slash trail

function buildLayer() {
  layer = h('div', 'kx-root kx-hatch')
  layer.innerHTML = `
    <div class="kx-hx-back"></div>
    <div class="kx-hx-rays"></div>
    <canvas class="kx-hx-gl"></canvas>
    <canvas class="kx-hx-trail"></canvas>
    <svg class="kx-hx-guide" viewBox="0 0 100 100" preserveAspectRatio="none"><line class="kx-o2" /><line class="kx-i2" /></svg>
    <div class="kx-hx-hand">${handSvg}</div>
    <div class="kx-hx-flash"></div>
    <div class="kx-hx-stars"></div>
    <div class="kx-hx-rarity"></div>
    <div class="kx-hx-text"></div>
    <div class="kx-hx-labels"></div>
    <div class="kx-hx-title">${o('SLICE TO HATCH!')}</div>
    <div class="kx-hx-tap">${o('Tap to continue')}</div>`
  document.body.appendChild(layer)
  for (const k of ['rays', 'gl', 'trail', 'guide', 'hand', 'flash', 'stars', 'rarity', 'text', 'labels', 'title', 'tap']) els[k] = layer.querySelector(`.kx-hx-${k}`)
  layer.addEventListener('pointerdown', onDown)
  layer.addEventListener('pointermove', onMove)
  layer.addEventListener('pointerup', onUp)
  layer.addEventListener('pointercancel', onUp)
  window.addEventListener('resize', resize)
  // Keys while hatching: Space / Enter / E slice or continue (capture: before the game's keys).
  window.addEventListener(
    'keydown',
    (e) => {
      if (!active) return
      if (['Space', 'Enter', 'KeyE', 'Escape'].includes(e.code)) {
        e.preventDefault()
        e.stopImmediatePropagation()
        if (!e.repeat) advance()
      }
    },
    true,
  )
}

const handSvg = `<svg viewBox="0 0 64 64"><path d="M24 30V10a5 5 0 0 1 10 0v16l2-1a5 5 0 0 1 6 3 5 5 0 0 1 7 2 5 5 0 0 1 7 4v10c0 10-7 18-17 18h-4c-6 0-10-3-13-8L13 41a5 5 0 0 1 8-6z" fill="#ffe14a" stroke="#14100c" stroke-width="3.5" stroke-linejoin="round"/></svg>`

function setupGl() {
  const renderer = new WebGLRenderer({ canvas: els.gl, alpha: true, antialias: true })
  renderer.outputColorSpace = SRGBColorSpace
  renderer.localClippingEnabled = true
  const scene = new Scene()
  scene.add(new HemisphereLight('#ffffff', '#6a5a8a', 1.5), new AmbientLight('#ffffff', 0.35))
  const key = new DirectionalLight('#ffffff', 2.4)
  key.position.set(3, 5, 8)
  const rim = new DirectionalLight('#9fd0ff', 1.4)
  rim.position.set(-5, 3, -4)
  scene.add(key, rim)
  const camera = new PerspectiveCamera(30, 1, 0.1, 100)
  camera.position.set(0, 0.4, 13)
  camera.lookAt(0, 0.2, 0)
  gl = { renderer, scene, camera }
  resize()
}
function resize() {
  if (!gl) return
  const w = window.innerWidth
  const hgt = window.innerHeight
  gl.renderer.setPixelRatio(Math.min(window.devicePixelRatio, settings().lowFx ? 1 : 1.75))
  gl.renderer.setSize(w, hgt, false)
  gl.camera.aspect = w / hgt
  // Narrow screens: pull back so the row still fits (less for a single egg).
  const fit = Math.min(1, w / hgt / 0.8)
  gl.camera.position.z = 13 / Math.max(eggs.length > 1 ? 0.42 : 0.72, fit)
  gl.camera.updateProjectionMatrix()
  const t = els.trail
  t.width = w
  t.height = hgt
}

const v3 = new Vector3()
function toScreen(p) {
  v3.copy(p).project(gl.camera)
  return new Vector2((v3.x * 0.5 + 0.5) * window.innerWidth, (-v3.y * 0.5 + 0.5) * window.innerHeight)
}

// --- Start / finish --------------------------------------------------------------------------------------
on('hatched', ({ egg, items }) => {
  if (!layer) return
  queue.push({ egg, items })
  if (!active) playNext()
})

function playNext() {
  const next = queue.shift()
  if (!next) return
  if (!gl) setupGl()
  active = true
  panel?.classList.remove('kx-on')
  document.exitPointerLock?.()
  const { egg, items } = next
  const n = items.length
  eggs = items // count only, for resize() framing; replaced below
  resize()
  const spacing = 2.9
  const scale = n > 1 ? 0.78 : 1
  eggs = items.map((item, i) => {
    const group = buildEgg(egg)
    group.scale.setScalar(scale)
    const pos = new Vector3((i - (n - 1) / 2) * spacing, 0.1, 0)
    group.position.copy(pos)
    group.userData.pop = 0
    gl.scene.add(group)
    return { egg, item, info: flameInfo(item), group, scale, pos, cut: false, halves: null, pet: null, cutAt: 0 }
  })
  phase = 'slice'
  clock = 0
  revealAt = 0
  stroke = null
  trail.length = 0
  layer.classList.add('kx-on')
  layer.classList.toggle('kx-lowfx', !!settings().lowFx)
  layer.classList.remove('kx-revealed', 'kx-auto')
  layer.classList.toggle('kx-auto', auto)
  layer.style.setProperty('--ray', '#ffb24a')
  setHtml(els.rarity, '')
  setHtml(els.text, '')
  setHtml(els.labels, '')
  els.stars.innerHTML = ''
  placeGuide()
  audio.whoosh?.(0.5)
  lastT = performance.now()
  cancelAnimationFrame(raf)
  raf = requestAnimationFrame(frame)
}

function finish() {
  if (phase === 'out') return
  phase = 'out'
  layer.classList.remove('kx-on')
  setTimeout(() => {
    for (const e of eggs) {
      gl.scene.remove(e.group)
      if (e.pet) gl.scene.remove(e.pet)
      for (const hlf of e.halves ?? []) gl.scene.remove(hlf.group)
    }
    for (const s of shards) gl.scene.remove(s.mesh)
    shards = []
    eggs = []
    active = false
    cancelAnimationFrame(raf)
    if (queue.length) return playNext()
    // Auto: open the next egg while the player still stands at it.
    if (auto && panelEgg) setTimeout(() => auto && !active && openEgg(state.passes.tripleHatch ? lastCount : 1), 150)
    else if (panelEgg) showEggPanel(panelEgg)
  }, 220)
}

// Space / tap: slice everything left, or continue past the reveal.
function advance() {
  if (phase === 'slice') sliceAll()
  else if (phase === 'reveal' && clock >= tapReadyAt) finish()
}

// --- Guide (dotted line + hand) --------------------------------------------------------------------
function placeGuide() {
  // Across the egg row from upper-left to lower-right, in screen space.
  gl.camera.updateMatrixWorld()
  const first = eggs[0]
  const last = eggs[eggs.length - 1]
  const a = toScreen(v3.set(first.pos.x - 1.3, first.pos.y + 1.3, 0).clone())
  const b = toScreen(v3.set(last.pos.x + 1.3, last.pos.y - 1.1, 0).clone())
  const W = window.innerWidth
  const H = window.innerHeight
  for (const line of els.guide.querySelectorAll('line')) {
    line.setAttribute('x1', (a.x / W) * 100)
    line.setAttribute('y1', (a.y / H) * 100)
    line.setAttribute('x2', (b.x / W) * 100)
    line.setAttribute('y2', (b.y / H) * 100)
  }
  els.hand.style.setProperty('--x0', `${a.x}px`)
  els.hand.style.setProperty('--y0', `${a.y}px`)
  els.hand.style.setProperty('--x1', `${b.x}px`)
  els.hand.style.setProperty('--y1', `${b.y}px`)
}

// --- Swipe input -------------------------------------------------------------------------------------
function eggCircle(e) {
  const c = toScreen(e.group.position)
  const top = toScreen(v3.set(e.group.position.x, e.group.position.y + EGG_HALF_HEIGHT * e.scale, 0).clone())
  return { c, r: Math.max(30, c.distanceTo(top) * 0.95) }
}
function onDown(ev) {
  ev.preventDefault()
  if (phase === 'reveal') return advance()
  if (phase !== 'slice') return
  layer.setPointerCapture?.(ev.pointerId)
  stroke = { id: ev.pointerId, start: new Vector2(ev.clientX, ev.clientY), last: new Vector2(ev.clientX, ev.clientY), moved: 0, inside: new Map() }
  trail.push({ x: ev.clientX, y: ev.clientY, t: performance.now() })
}
const seg = new Vector2()
function onMove(ev) {
  if (!stroke || ev.pointerId !== stroke.id || phase !== 'slice') return
  const p = new Vector2(ev.clientX, ev.clientY)
  stroke.moved += p.distanceTo(stroke.last)
  trail.push({ x: p.x, y: p.y, t: performance.now() })
  // Length of this segment inside each uncut egg's circle (sampled).
  for (const e of eggs) {
    if (e.cut) continue
    const { c, r } = eggCircle(e)
    let inside = 0
    const steps = 8
    for (let k = 0; k < steps; k++) {
      seg.lerpVectors(stroke.last, p, (k + 0.5) / steps)
      if (seg.distanceTo(c) < r) inside += stroke.last.distanceTo(p) / steps
    }
    if (!inside) continue
    const got = (stroke.inside.get(e) ?? 0) + inside
    stroke.inside.set(e, got)
    if (got >= HATCH.minSwipe * 2 * r) slice(e, p.clone().sub(stroke.start))
  }
  stroke.last.copy(p)
}
function onUp(ev) {
  if (!stroke || ev.pointerId !== stroke.id) return
  // A tap (no real swipe) slices the egg under it diagonally.
  if (stroke.moved < 12 && phase === 'slice') {
    for (const e of eggs) {
      if (e.cut) continue
      const { c, r } = eggCircle(e)
      if (c.distanceTo(stroke.start) < r * 1.4) slice(e, new Vector2(1, 1))
    }
  }
  stroke = null
}
function sliceAll() {
  for (const e of eggs) if (!e.cut) slice(e, new Vector2(1, 1.1))
  // Draw the auto slash across the row.
  const line = els.guide.querySelector('line')
  const W = window.innerWidth
  const H = window.innerHeight
  const x1 = (+line.getAttribute('x1') / 100) * W
  const y1 = (+line.getAttribute('y1') / 100) * H
  const x2 = (+line.getAttribute('x2') / 100) * W
  const y2 = (+line.getAttribute('y2') / 100) * H
  const t = performance.now()
  for (let k = 0; k <= 10; k++) trail.push({ x: x1 + ((x2 - x1) * k) / 10, y: y1 + ((y2 - y1) * k) / 10, t: t - (10 - k) * 12 })
}

// --- The slice ----------------------------------------------------------------------------------------------
const shardGeo = new ConeGeometry(0.16, 0.22, 3)
function slice(e, dir2) {
  if (e.cut) return
  e.cut = true
  e.cutAt = clock
  if (dir2.lengthSq() < 1) dir2.set(1, 1)
  dir2.normalize()
  // Screen direction (y down) -> world direction in the egg's plane; the cut plane contains it
  // and the view axis, so its normal is perpendicular to the swipe.
  const along = new Vector3(dir2.x, -dir2.y, 0).normalize()
  const normal = new Vector3(-along.y, along.x, 0).normalize()
  if (normal.y < 0) normal.negate() // halves[0] is the upper one
  gl.scene.remove(e.group)
  e.halves = [1, -1].map((s) => {
    const local = new Plane(normal.clone().multiplyScalar(s), 0)
    const clip = local.clone()
    const group = buildEgg(e.egg, { clip, topper: s > 0 })
    group.position.copy(e.group.position)
    group.scale.setScalar(e.scale)
    gl.scene.add(group)
    return {
      group,
      local,
      clip,
      vel: normal.clone().multiplyScalar(s * 3.4).add(new Vector3(0, 2.2, 1.2)),
      spinAxis: along.clone(),
      spin: s * 4.5,
    }
  })
  // Shards: little three-sided chips in the shell colours, and a few glowing ones.
  const look = e.egg.look ?? {}
  const colors = [look.base ?? e.egg.shell, look.dark ?? e.egg.shell, look.crack ?? e.egg.glow]
  const count = settings().lowFx ? 8 : 16
  for (let k = 0; k < count; k++) {
    const c = colors[k % 3]
    const m = new Mesh(shardGeo, new MeshStandardMaterial({ color: c, roughness: 0.5, emissive: k % 3 === 2 ? c : '#000000', emissiveIntensity: 0.9 }))
    m.position.copy(e.group.position)
    m.scale.setScalar(e.scale * (0.6 + Math.random() * 0.8))
    gl.scene.add(m)
    const a = Math.random() * Math.PI * 2
    shards.push({ mesh: m, vel: new Vector3(Math.cos(a) * (2 + Math.random() * 4), 2 + Math.random() * 5, 1 + Math.random() * 3), spin: new Vector3(Math.random() * 9, Math.random() * 9, 0), life: 1.3 + Math.random() * 0.4 })
  }
  // The pet, popping out where the egg was.
  const pet = buildPet(e.info)
  const box = new Box3().setFromObject(pet)
  const height = box.max.y - box.min.y || 1
  const target = (eggs.length > 1 ? 1.7 : 2.6) / height
  pet.userData.target = target
  pet.scale.setScalar(0.01)
  pet.position.set(e.group.position.x, e.group.position.y - 1.1 * e.scale, 0.3)
  gl.scene.add(pet)
  e.pet = pet
  // Effects.
  audio.swing?.()
  audio.eggCrack?.(Math.min(4, rank(e.info?.rarity)))
  flashAt(toScreen(e.group.position))
  if (eggs.every((x) => x.cut)) {
    revealAt = clock + 0.32
    layer.classList.add('kx-sliced')
  }
}

function flashAt(p) {
  const f = els.flash
  f.style.left = `${p.x}px`
  f.style.top = `${p.y}px`
  f.classList.remove('kx-go')
  void f.offsetWidth
  f.classList.add('kx-go')
}

// --- Reveal ----------------------------------------------------------------------------------------------
function reveal() {
  phase = 'reveal'
  layer.classList.remove('kx-sliced')
  layer.classList.add('kx-revealed')
  tapReadyAt = clock + HATCH.tapAfter
  const best = eggs.reduce((a, e) => (rank(e.info?.rarity) > rank(a.info?.rarity) ? e : a), eggs[0])
  const r = RARITIES[best.info?.rarity] ?? RARITIES.common
  layer.style.setProperty('--ray', r.color)
  layer.dataset.r = best.info?.rarity ?? 'common'
  setHtml(els.rarity, `<span class="kx-o">${esc(r.name.toUpperCase())}!</span>`)
  if (eggs.length === 1) {
    const e = eggs[0]
    const isNew = state.flames.filter((f) => f.id === e.item.id).length === 1
    setHtml(
      els.text,
      `<div class="kx-hx-name"><span class="kx-o">${esc(e.info?.name ?? '')}</span></div>
       <div class="kx-hx-heat">${ic(icons.flame())}${o(`x${mult(1 + (e.info?.bonus ?? 0))} Heat`)}</div>
       ${e.item.equipped ? `<div class="kx-hx-eq">${o('EQUIPPED!')}</div>` : ''}${isNew ? `<div class="kx-hx-new">${o('NEW!')}</div>` : ''}`,
    )
  } else {
    // Three: a small label under each pet.
    els.labels.innerHTML = eggs
      .map((e) => {
        const p = toScreen(v3.set(e.pos.x, e.pos.y - 1.25, 0).clone())
        const rr = RARITIES[e.info?.rarity] ?? RARITIES.common
        return `<div class="kx-hx-lab" style="left:${p.x}px;top:${p.y}px"><span class="kx-o" style="color:${rr.color}">${esc(e.info?.name ?? '')}</span>${o(`x${mult(1 + (e.info?.bonus ?? 0))} Heat`)}${e.item.equipped ? o('EQUIPPED!', 'kx-hx-eqs') : ''}</div>`
      })
      .join('')
  }
  burstStars(r.color, 10 + rank(best.info?.rarity) * 6)
  audio.eggCrack?.(Math.min(4, rank(best.info?.rarity)))
}

function burstStars(color, n) {
  if (settings().reducedMotion) return
  const box = els.stars
  box.innerHTML = ''
  for (let i = 0; i < n; i++) {
    const s = h('span', 'kx-hx-star')
    const a = Math.random() * Math.PI * 2
    const d = 18 + Math.random() * 26
    s.style.setProperty('--dx', `${Math.cos(a) * d}vmin`)
    s.style.setProperty('--dy', `${Math.sin(a) * d}vmin`)
    s.style.setProperty('--c', Math.random() < 0.5 ? '#ffffff' : color)
    s.style.setProperty('--d', `${Math.random() * 0.25}s`)
    s.style.setProperty('--s', `${0.6 + Math.random() * 0.9}`)
    box.appendChild(s)
  }
}

// --- Frame ----------------------------------------------------------------------------------------------
function frame(now) {
  if (!active) return
  raf = requestAnimationFrame(frame)
  const dt = Math.min(0.05, (now - lastT) / 1000)
  lastT = now
  clock += dt
  const reduced = settings().reducedMotion

  if (phase === 'slice') {
    // Auto-open slices itself; anyone else gets a while before it does.
    if (clock >= (auto ? HATCH.autoModeSlice : HATCH.autoSliceAfter)) sliceAll()
  }
  if (revealAt && phase === 'slice' && clock >= revealAt) reveal()
  if (phase === 'reveal' && auto && clock >= revealAt + HATCH.revealHold) finish()

  for (const e of eggs) {
    if (!e.cut) {
      // Pop in, then a wobble that grows while you wait.
      e.group.userData.pop = Math.min(1, e.group.userData.pop + dt * 3.5)
      const p = e.group.userData.pop
      const pop = reduced ? 1 : 1 + Math.sin(p * Math.PI) * 0.18
      e.group.scale.setScalar(e.scale * p * pop)
      const shake = reduced ? 0 : Math.sin(clock * 22) * Math.max(0, Math.sin(clock * 2.2)) * (0.05 + Math.min(0.12, clock * 0.02))
      e.group.rotation.set(0, clock * 0.5, shake)
      e.group.position.y = e.pos.y + Math.sin(clock * 2) * 0.06
      const top = e.group.userData.top
      if (top?.userData.flicker) for (const m of top.userData.flicker) m.scale.y *= 1 + Math.sin(clock * 18 + m.id) * 0.01
      if (!reduced && Math.random() < dt * 1.2) audio.eggShake?.()
    }
    for (const half of e.halves ?? []) {
      half.vel.y -= 9 * dt
      half.group.position.addScaledVector(half.vel, dt)
      half.group.rotateOnWorldAxis(half.spinAxis, half.spin * dt)
      const age = clock - e.cutAt
      if (age > 0.9) half.group.scale.setScalar(e.scale * Math.max(0.001, 1 - (age - 0.9) * 2.5))
      half.group.updateMatrixWorld()
      half.clip.copy(half.local).applyMatrix4(half.group.matrixWorld)
    }
    if (e.pet) {
      const age = clock - e.cutAt
      const k = Math.min(1, age / 0.45)
      const ease = reduced ? 1 : 1 + 2.4 * Math.pow(k - 1, 3) + 1.4 * Math.pow(k - 1, 2) // overshoot
      e.pet.scale.setScalar(Math.max(0.01, e.pet.userData.target * ease))
      e.pet.position.y += ((e.pos.y - 1.15 * e.scale) - e.pet.position.y) * Math.min(1, dt * 6)
      e.pet.rotation.y = reduced ? 0 : Math.sin(clock * 0.9) * 0.35 + (1 - k) * Math.PI * 2
      animatePet(e.pet, clock * 1.4, e.pos.x, 0.08)
    }
  }
  for (let i = shards.length - 1; i >= 0; i--) {
    const s = shards[i]
    s.life -= dt
    s.vel.y -= 11 * dt
    s.mesh.position.addScaledVector(s.vel, dt)
    s.mesh.rotation.x += s.spin.x * dt
    s.mesh.rotation.y += s.spin.y * dt
    if (s.life < 0.3) s.mesh.scale.multiplyScalar(0.85)
    if (s.life <= 0) {
      gl.scene.remove(s.mesh)
      s.mesh.material.dispose()
      shards.splice(i, 1)
    }
  }
  drawTrail(now)
  gl.renderer.render(gl.scene, gl.camera)
}

// The slash: a tapering white streak along the recent swipe points.
function drawTrail(now) {
  const c = els.trail.getContext('2d')
  c.clearRect(0, 0, els.trail.width, els.trail.height)
  while (trail.length && now - trail[0].t > 260) trail.shift()
  if (trail.length < 2) return
  c.lineCap = 'round'
  c.lineJoin = 'round'
  for (const [w, col] of [[18, 'rgba(255,220,140,0.35)'], [7, 'rgba(255,255,255,0.95)']]) {
    for (let i = 1; i < trail.length; i++) {
      const a = trail[i - 1]
      const b = trail[i]
      const life = 1 - (now - b.t) / 260
      c.strokeStyle = col
      c.lineWidth = w * Math.max(0.1, life)
      c.beginPath()
      c.moveTo(a.x, a.y)
      c.lineTo(b.x, b.y)
      c.stroke()
    }
  }
}

export function installHatch() {
  buildPanel()
  buildLayer()
  on('changed', () => panelEgg && panel.classList.contains('kx-on') && panel.__key !== panelKey() && renderPanel())
}

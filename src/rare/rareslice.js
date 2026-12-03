// Rare Slices: every slice rolls for a rare one (RARE_SLICE in config.js). A hit is not an
// ordinary slice: it plays a short cutscene before the giant knife drops.
//   build-up  letterbox bars, the HUD hides, a "1/N" counter climbs in stages while the camera
//             cuts between dramatic shots of the player raising their growing, glowing knife
//   reveal    flash, the screen tints the tier's colour, "TITAN SLICE!" + its odds
//   plunge    looking down the shaft, the giant knife cuts `layers` deeper than the heat allows,
//             in slow motion, every layer paying x`trophies`
//   result    the bars leave, a card shows the payout and the new layers reached, the camera
//             eases back to the chase cam
// Pity: luck grows with every dry slice, `guaranteeAt` forces a rare and a new player's
// `firstAt`-th slice is a Great Slice. Counts live in state.stats (sinceRare, rare { tier: n }).
//
// game.js: const lucky = rare.roll() in trySlice; with a hit the slice goes deeper
// (lucky.depth), pays x lucky.mult and starts through lucky.play(go); onCut / onDone call
// lucky.cut / lucky.done. game.update calls rare.update(dt, t) after the knife glow and runs the
// slice zone at rare.timeScale. main.js: while rare.ownsCamera, rare.applyCamera(camera) instead
// of the chase cam, then rare.blend(camera) during the hand-off.
import { Color, MathUtils, Quaternion, Vector3 } from 'three'
import './rare.css'
import { LAYERS, RARE_SLICE as R } from '../config.js'
import { emit, fmt, save, state } from '../state.js'
import { player } from '../player.js'
import { inputState, setInputGate } from '../input.js'
import { getMode, setMode } from '../modes.js'
import { bus } from '../audio.js'
import * as bloxity from '../bloxity.js'

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)
const smooth = (t) => t * t * (3 - 2 * t)
const span = (t, a, b) => clamp01((t - a) / (b - a))
const easeOut = (t, a, b) => 1 - Math.pow(1 - span(t, a, b), 3)
const odds = (n) => `1/${Math.round(n).toLocaleString('en-US')}`
const INTRO = 0.35 // s of bars sliding in before the counter appears
const BLEND = 0.9 // s the camera eases back to the chase cam

// --- Odds ------------------------------------------------------------------------------------
function stats() {
  const s = state.stats
  if (!Number.isFinite(s.sinceRare)) s.sinceRare = 0
  if (!s.rare || typeof s.rare !== 'object') s.rare = {}
  return s
}
export const rareTotal = () => Object.values(stats().rare).reduce((a, n) => a + (n || 0), 0)
// Luck multiplier on every tier's odds: pity ramp x Luck Potion.
export function rareLuck() {
  const s = stats()
  return (1 + s.sinceRare / R.pityRamp) * (state.active.luck > 0 ? R.luckPotion : 1)
}
// Slices left until a rare is forced (the first-ever one comes sooner).
export function rareGuaranteeIn() {
  const s = stats()
  if (rareTotal() === 0) return Math.max(1, Math.min(R.firstAt - s.slices, R.guaranteeAt - s.sinceRare))
  return Math.max(1, R.guaranteeAt - s.sinceRare)
}
function pickTier() {
  const s = stats()
  const luck = rareLuck()
  for (const tier of R.tiers) if (Math.random() < luck / tier.chance) return tier
  const common = R.tiers[R.tiers.length - 1]
  if (rareTotal() === 0 && s.slices + 1 >= R.firstAt) return common
  if (s.sinceRare + 1 >= R.guaranteeAt) return common
  return null
}

// --- Sound (synthesized on the shared audio graph, so volume + the sound toggle apply) -------
function createSfx() {
  const b = bus()
  if (!b || b.ctx.state !== 'running') return null
  const { ctx, master, noise } = b
  const out = ctx.createGain()
  out.gain.value = 0.8
  out.connect(master)
  const at = (s = 0) => ctx.currentTime + s
  function env(g, t, peak, attack, dur) {
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(peak, t + attack)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  }
  function tone(freq, { type = 'sine', dur = 0.2, gain = 0.2, attack = 0.005, delay = 0, to = null } = {}) {
    const t = at(delay)
    const o = ctx.createOscillator()
    o.type = type
    o.frequency.setValueAtTime(freq, t)
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur)
    const g = ctx.createGain()
    env(g, t, gain, attack, dur)
    o.connect(g).connect(out)
    o.start(t)
    o.stop(t + dur + 0.05)
  }
  function hiss({ type = 'bandpass', freq = 1000, to = null, q = 1, dur = 0.3, gain = 0.3, attack = 0.01, delay = 0 } = {}) {
    const t = at(delay)
    const src = ctx.createBufferSource()
    src.buffer = noise
    const f = ctx.createBiquadFilter()
    f.type = type
    f.Q.value = q
    f.frequency.setValueAtTime(freq, t)
    if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur)
    const g = ctx.createGain()
    env(g, t, gain, attack, dur)
    src.connect(f).connect(g).connect(out)
    src.start(t, Math.random())
    src.stop(t + dur + 0.05)
  }
  let riser = null
  return {
    // A long noise sweep + a climbing drone under the whole build-up.
    riser(seconds) {
      const t = at()
      const src = ctx.createBufferSource()
      src.buffer = noise
      src.loop = true
      const f = ctx.createBiquadFilter()
      f.type = 'bandpass'
      f.Q.value = 2
      f.frequency.setValueAtTime(250, t)
      f.frequency.exponentialRampToValueAtTime(5000, t + seconds)
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(0.22, t + seconds)
      const o = ctx.createOscillator()
      o.type = 'sawtooth'
      o.frequency.setValueAtTime(55, t)
      o.frequency.exponentialRampToValueAtTime(220, t + seconds)
      const lp = ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = 600
      const og = ctx.createGain()
      og.gain.setValueAtTime(0.0001, t)
      og.gain.exponentialRampToValueAtTime(0.09, t + seconds)
      src.connect(f).connect(g).connect(out)
      o.connect(lp).connect(og).connect(out)
      src.start(t)
      o.start(t)
      riser = { src, o, g, og }
    },
    stopRiser(fade = 0.08) {
      if (!riser) return
      const t = at()
      for (const g of [riser.g, riser.og]) {
        g.gain.cancelScheduledValues(t)
        g.gain.setTargetAtTime(0.0001, t, fade)
      }
      riser.src.stop(t + fade * 6)
      riser.o.stop(t + fade * 6)
      riser = null
    },
    tick(k) {
      tone(900 + k * 900, { type: 'square', dur: 0.035, gain: 0.035 })
    },
    // Each counter stage lands: a drum hit and a rising bell.
    stage(i) {
      tone(110, { to: 45, dur: 0.35, gain: 0.55 })
      hiss({ type: 'lowpass', freq: 900, dur: 0.18, gain: 0.35 })
      tone(523 * Math.pow(1.26, i), { type: 'triangle', dur: 0.5, gain: 0.14 })
      tone(1046 * Math.pow(1.26, i), { dur: 0.4, gain: 0.05, delay: 0.02 })
    },
    // The reveal: sub drop, crash, a big chord in the tier's key.
    reveal(rank) {
      tone(90, { to: 28, dur: 1.4, gain: 0.8 })
      hiss({ type: 'highpass', freq: 2500, dur: 1.8, gain: 0.35 })
      hiss({ type: 'lowpass', freq: 1200, to: 200, dur: 0.9, gain: 0.5 })
      const root = [261.6, 293.7, 329.6][rank] ?? 261.6
      for (const r of [1, 1.26, 1.5, 2]) {
        tone(root * r, { type: 'sawtooth', dur: 1.6, gain: 0.05, attack: 0.02 })
        tone(root * r * 2, { type: 'triangle', dur: 1.2, gain: 0.05, attack: 0.02 })
      }
    },
    whoosh() {
      hiss({ type: 'bandpass', freq: 200, to: 3000, q: 1.4, dur: 0.6, gain: 0.5, attack: 0.25 })
    },
    // The result card: a bright fanfare.
    fanfare() {
      ;[523, 659, 784, 1047, 1319, 1568].forEach((f, i) => {
        tone(f, { type: 'triangle', dur: 0.35, gain: 0.13, delay: i * 0.06 })
        tone(f * 2, { dur: 0.25, gain: 0.035, delay: i * 0.06 })
      })
      hiss({ type: 'highpass', freq: 6000, dur: 1, gain: 0.1, delay: 0.3, attack: 0.15 })
    },
  }
}

// --- The cutscene -------------------------------------------------------------------------------
// deps: { particles, hud, slicer, arm, heldKnife(), swing(), setCinematic(on) }
export function createRareSlices({ particles, hud, slicer, arm, heldKnife, swing, setCinematic }) {
  const reduced = () => !!state.settings?.reducedMotion
  const coarse = matchMedia('(pointer: coarse)').matches

  // --- Overlay ---
  const ui = document.createElement('div')
  ui.className = 'hkr'
  ui.innerHTML = `
    <div class="hkr-tint"></div>
    <div class="hkr-vignette"></div>
    <div class="hkr-bar top"></div><div class="hkr-bar bottom"></div>
    <div class="hkr-count"><span class="hkr-o"></span></div>
    <div class="hkr-reveal"><h1><span class="hkr-o"></span></h1><p><span class="hkr-o"></span></p></div>
    <div class="hkr-result"><h2><span class="hkr-o"></span></h2><div class="sum"></div><div class="tags"></div></div>
    <div class="hkr-flash"></div>
    <button class="hkr-skip" type="button">${coarse ? 'Tap to skip' : 'Skip  ▸▸'}</button>`
  ui.style.display = 'none'
  document.body.appendChild(ui)
  const $ = (s) => ui.querySelector(s)
  const countEl = $('.hkr-count')
  const revealEl = $('.hkr-reveal')
  const resultEl = $('.hkr-result')
  const flashEl = $('.hkr-flash')
  const tintEl = $('.hkr-tint')
  const skipEl = $('.hkr-skip')
  const outlined = (el, text) => {
    if (el.dataset.t === text) return
    el.textContent = text
    el.dataset.t = text
  }

  // The luck meter under the SLICE button: odds boost and the pity countdown.
  const meter = document.createElement('div')
  meter.className = 'hkr-luck'
  meter.innerHTML = '<span class="txt"></span><i><b></b></i>'
  const meterTxt = meter.querySelector('.txt')
  const meterFill = meter.querySelector('b')
  let meterClock = 0
  function refreshMeter() {
    if (!meter.isConnected) document.querySelector('.hk-slice')?.appendChild(meter)
    const left = rareGuaranteeIn()
    const luck = rareLuck()
    meterTxt.textContent = `🍀 Rare Slice luck x${luck.toFixed(1)} · sure in ${left}`
    const total = rareTotal() === 0 ? R.firstAt : R.guaranteeAt
    meterFill.style.transform = `scaleX(${clamp01(1 - left / total)})`
  }

  // --- Run state ---
  let run = null // the rare slice playing
  let flash = 0
  let shake = 0
  let sfx = null
  const doFlash = (k) => (flash = Math.max(flash, reduced() ? k * 0.3 : k))
  const doShake = (k) => (shake = Math.max(shake, reduced() ? 0 : k))

  function roll() {
    if (run) return null
    const tier = pickTier()
    const s = stats()
    if (!tier) {
      s.sinceRare++
      return null
    }
    s.sinceRare = 0
    s.rare[tier.id] = (s.rare[tier.id] || 0) + 1
    emit('changed')
    return makeRun(tier)
  }

  // A rolled rare slice. game.js reads depth() / mult and calls play(go), cut(), done().
  function makeRun(tier) {
    const rank = R.tiers.length - 1 - R.tiers.indexOf(tier) // 0 = commonest
    const lower = R.tiers.filter((x) => x.chance < tier.chance).pop()
    const stops = [lower ? lower.chance : Math.round(tier.chance / 10), Math.round(tier.chance * 0.955), tier.chance - 1]
    const r = {
      tier,
      rank,
      stops,
      mult: tier.trophies,
      normal: 0,
      phase: 'build', // build | plunge | result | out
      t: 0,
      go: null,
      fired: new Set(),
      newLayers: [],
      deepestBefore: state.stats.deepest ?? 0,
      knife: null,
      knifeScale: 1,
      mode: getMode(),
      skipped: false,
      revealAt: INTRO + stops.length * R.stageTime + R.holdTime,
      depth(normal) {
        this.normal = normal
        const want = normal + tier.layers
        const over = Math.max(0, want - LAYERS.length)
        this.mult = tier.trophies * Math.pow(R.overflowMult, over)
        return Math.min(LAYERS.length, want)
      },
      play(go) {
        this.go = go
        start(this)
      },
      cut(i, pos) {
        if (i >= this.normal) {
          particles.emit('star', pos.x + 2, pos.y, pos.z + 3, 18, { exact: true, spread: 6, c0: '#ffffff', c1: tier.light })
          if (i >= this.deepestBefore) {
            this.newLayers.push(LAYERS[i].name)
            hud.popup(`NEW: ${LAYERS[i].name.toUpperCase()}!`, pos, tier.light, true, { life: 1.6, rise: 40 })
          }
        }
        doShake(0.12 + this.rank * 0.05)
      },
      done(total) {
        result(this, total)
      },
    }
    r.plungeAt = r.revealAt + R.revealTime
    return r
  }

  function start(r) {
    run = r
    r.t = 0
    ui.style.display = ''
    ui.style.setProperty('--c', r.tier.color)
    ui.style.setProperty('--l', r.tier.light)
    ui.style.setProperty('--tint', r.tier.tint)
    ui.className = `hkr ${r.tier.id}`
    void ui.offsetWidth
    ui.classList.add('bars')
    document.body.classList.add('hkr-cine')
    setInputGate(() => !!run && run.phase !== 'result' && run.phase !== 'out')
    if (r.mode !== 'character') setMode('character')
    setCinematic(true)
    inputState.jump = false
    // Face the pit.
    const p = player.renderPosition
    r.facing = Math.atan2(slicer.centre.x - p.x, slicer.centre.z - p.z)
    r.from = player.facing
    r.knife = heldKnife()
    r.knifeScale = r.knife ? r.knife.scale.x : 1
    sfx = createSfx()
    sfx?.riser(r.revealAt)
    setTimeout(() => run === r && r.phase === 'build' && skipEl.classList.add('on'), 600)
  }

  function skip() {
    const r = run
    if (!r || r.skipped) return
    r.skipped = true
    skipEl.classList.remove('on')
    if (r.phase === 'build') {
      r.t = Math.max(r.t, r.plungeAt) // straight to the plunge
      r.fired.add('reveal')
      sfx?.stopRiser()
    }
  }
  skipEl.addEventListener('pointerdown', (e) => {
    e.stopPropagation()
    e.preventDefault()
    skip()
  })
  window.addEventListener('keydown', (e) => {
    if (run && (run.phase === 'build' || run.phase === 'plunge') && (e.code === 'Space' || e.code === 'Enter') && run.t > 0.6) skip()
  })

  const once = (r, key, at) => r.t >= at && !r.fired.has(key) && r.fired.add(key)

  // --- Build-up + reveal + plunge, per frame ---
  const kpos = new Vector3()
  const tint = new Color()
  const growOf = (r) => R.knifeGrow + r.rank * 0.6 // a Titan's knife grows the most
  function restoreKnife(r) {
    if (r.knife) r.knife.scale.setScalar(r.knifeScale)
    if (r.bladeColor) r.bladeColor.mat.color.copy(r.bladeColor.color)
    r.bladeColor = null
  }
  function step(r, dt, time) {
    r.t += dt
    const t = r.t
    // The player: faces the pit, raises the knife, which grows and burns in the tier's colour.
    inputState.move.x = inputState.move.z = 0
    player.facing = r.from + Math.atan2(Math.sin(r.facing - r.from), Math.cos(r.facing - r.from)) * easeOut(t, 0, 0.4)
    const lift = r.phase === 'build' ? smooth(span(t, 0.1, INTRO + 0.5)) : 0
    arm.inspect = lift
    arm.headX = -0.25 * lift
    const knife = r.knife
    if (knife?.parent) {
      const grow = r.phase === 'build' ? 1 + (growOf(r) - 1) * smooth(span(t, INTRO, r.revealAt)) : 1
      const tremble = r.phase === 'build' && t > r.revealAt - R.holdTime - 0.2 ? Math.sin(time * 60) * 0.025 : 0
      knife.scale.setScalar(r.knifeScale * (grow + tremble))
      const mat = knife.userData.blade
      if (mat?.emissive && r.phase === 'build') {
        // The steel itself takes the tier's colour (restored by plunge / finish) and burns.
        if (!r.bladeColor && mat.color) r.bladeColor = { mat, color: mat.color.clone() }
        const k = span(t, INTRO, INTRO + R.stageTime)
        if (mat.color) mat.color.copy(r.bladeColor.color).lerp(tint.set(r.tier.color), k)
        mat.emissive.set(r.tier.color)
        mat.emissiveIntensity = 0.4 + 1.6 * span(t, INTRO, r.revealAt) + (t > r.revealAt ? 0.6 + Math.sin(time * 18) * 0.25 : 0)
      }
      if (r.phase === 'build' && Math.random() < 0.5 + r.rank * 0.2) {
        knife.getWorldPosition(kpos)
        kpos.y += 0.5 * (1 + (growOf(r) - 1) * span(t, INTRO, r.revealAt))
        particles.emit('ember', kpos.x, kpos.y, kpos.z, 1, { exact: true, spread: 2, c0: r.tier.light, c1: r.tier.color })
      }
    }

    if (r.phase === 'build') {
      // The counter: each stage climbs to its stop, lands with a pop.
      const stage = Math.floor((t - INTRO) / R.stageTime)
      if (t >= INTRO && stage < r.stops.length) {
        const from = stage === 0 ? 1 : r.stops[stage - 1]
        const to = r.stops[stage]
        const k = easeOut(t, INTRO + stage * R.stageTime, INTRO + stage * R.stageTime + R.stageTime * 0.6)
        const v = Math.max(1, Math.round(from + (to - from) * k))
        const text = odds(v)
        if (countEl.firstChild.dataset.t !== text && k < 1) sfx?.tick(stage + k)
        outlined(countEl.firstChild, text)
        countEl.classList.add('on')
        if (once(r, `stage${stage}`, INTRO + stage * R.stageTime + R.stageTime * 0.6)) {
          countEl.classList.remove('pop')
          void countEl.offsetWidth
          countEl.classList.add('pop')
          sfx?.stage(stage)
          doShake(0.05 + stage * 0.04)
          doFlash(0.12)
        }
      }
      if (t > r.revealAt - R.holdTime) countEl.classList.add('shake')
      if (once(r, 'reveal', r.revealAt)) {
        sfx?.stopRiser(0.02)
        sfx?.reveal(r.rank)
        countEl.classList.remove('on', 'pop', 'shake')
        outlined(revealEl.querySelector('h1 .hkr-o'), `${r.tier.name}!`)
        outlined(revealEl.querySelector('p .hkr-o'), odds(r.tier.chance))
        revealEl.classList.add('on')
        ui.classList.add('tinted')
        doFlash(0.55 + r.rank * 0.18)
        doShake(0.6 + r.rank * 0.2)
        const p = player.renderPosition
        particles.emit('star', p.x, p.y + 2, p.z, 60, { spread: 10, c0: '#ffffff', c1: r.tier.light })
        particles.emit('glow', p.x, p.y + 1.5, p.z, 1, { exact: true, scale: 4, c0: r.tier.light, c1: r.tier.color })
        particles.emit('spark', p.x, p.y + 1, p.z, 40, { spread: 8, c0: '#ffffff', c1: r.tier.color })
      }
      if (t >= r.plungeAt) plunge(r)
    } else if (r.phase === 'plunge') {
      // Embers raining down the shaft behind the knife.
      if (slicer.active && Math.random() < 0.7) {
        const c = slicer.centre
        const y = slicer.shot.look.y + 2.2
        particles.emit('ember', c.x + (Math.random() - 0.5) * 10, y + 1, c.z + (Math.random() - 0.5) * 10, 1, { exact: true, c0: r.tier.light, c1: r.tier.color })
      }
    }
  }

  function plunge(r) {
    r.phase = 'plunge'
    r.t = Math.max(r.t, r.plungeAt)
    revealEl.classList.remove('on')
    countEl.classList.remove('on', 'pop', 'shake')
    ui.classList.remove('tinted')
    ui.classList.add('dim')
    if (!r.skipped) setTimeout(() => run === r && r.phase === 'plunge' && !r.skipped && skipEl.classList.add('on'), 300)
    restoreKnife(r)
    arm.inspect = 0
    arm.headX = 0
    swing()
    sfx?.whoosh()
    doFlash(0.35)
    r.go?.()
  }

  function result(r, total) {
    r.phase = 'result'
    r.t = 0
    skipEl.classList.remove('on')
    ui.classList.remove('bars', 'dim', 'tinted')
    setCinematic(false)
    if (r.mode !== 'character') setMode(r.mode)
    outlined(resultEl.querySelector('h2 .hkr-o'), `${r.tier.name}!`)
    resultEl.querySelector('.sum').innerHTML = `<span class="hkr-o" data-t="🏆 +${fmt(total)}">🏆 +${fmt(total)}</span>`
    const tags = [`<em style="--k:${r.tier.light}">x${fmt(r.mult)} TROPHIES</em>`]
    const fresh = r.newLayers
    if (fresh.length) tags.push(`<em class="new" style="--k:#ff8ae8">NEW: ${fresh.slice(0, 3).join(' · ').toUpperCase()}${fresh.length > 3 ? ` +${fresh.length - 3}` : ''}!</em>`)
    resultEl.querySelector('.tags').innerHTML = tags.join('')
    resultEl.classList.add('on')
    sfx?.fanfare()
    doFlash(0.3)
    const p = player.renderPosition
    particles.emit('star', p.x, p.y + 2.5, p.z, 50, { spread: 9, c0: '#ffffff', c1: r.tier.light })
    particles.emit('magic', p.x, p.y + 1, p.z, 30, { area: 2, c0: '#ffffff', c1: r.tier.color })
    save()
    releasedAt = clock
  }

  function finish() {
    const r = run
    run = null
    if (r) restoreKnife(r)
    resultEl.classList.remove('on')
    revealEl.classList.remove('on')
    countEl.classList.remove('on', 'pop', 'shake')
    ui.className = 'hkr'
    document.body.classList.remove('hkr-cine')
    setInputGate(null)
    setTimeout(() => !run && (ui.style.display = 'none'), 600)
    if (!r) return
    hud.flyTrophies(window.innerWidth / 2, window.innerHeight * 0.4, 6)
    if (R.tiers.indexOf(r.tier) <= R.tiers.findIndex((x) => x.id === R.announceFrom)) {
      const who = bloxity.displayName?.() || 'You'
      hud.announce(`${who} got a ${r.tier.name}! (${odds(r.tier.chance)})`, r.tier.color)
    } else hud.toast(`${r.tier.name}! Keep slicing for a Titan (${odds(R.tiers[0].chance)})`, 'good')
  }

  // --- Camera -----------------------------------------------------------------------------------
  const cam = { pos: new Vector3(), look: new Vector3(), fov: 60 }
  const f = new Vector3()
  const side = new Vector3()
  const a = new Vector3()
  function shoot(r, time) {
    const P = player.renderPosition
    const h = player.dims.height
    const yaw = r.facing
    f.set(Math.sin(yaw), 0, Math.cos(yaw))
    side.set(Math.cos(yaw), 0, -Math.sin(yaw))
    const t = r.t
    const stage = Math.floor((t - INTRO) / R.stageTime)
    if (r.phase === 'build' && t < r.revealAt) {
      const shot = t < INTRO ? 0 : Math.min(stage, 2) + (t > r.revealAt - R.holdTime ? 1 : 0)
      const u = stage < 0 ? 0 : span(t, INTRO + stage * R.stageTime, INTRO + (stage + 1) * R.stageTime)
      if (shot === 0) {
        // Over the shoulder toward the pit, pushing in.
        cam.pos.copy(P).addScaledVector(f, -3.4 + u * 0.5).addScaledVector(side, -1.4).add(a.set(0, h * 1.35, 0))
        cam.look.copy(P).addScaledVector(f, 14).add(a.set(0, h * 0.9, 0))
        cam.fov = 55
      } else if (shot === 1) {
        // Low hero angle from the front, slowly circling.
        cam.pos.copy(P).addScaledVector(f, 3.1).addScaledVector(side, 1.5 - u * 1.2).add(a.set(0, 0.35, 0))
        cam.look.copy(P).add(a.set(0, h * 1.15, 0))
        cam.fov = 62
      } else {
        // Close on the burning knife, pushing in; the last beat holds and trembles.
        const k = r.knife
        if (k?.parent) k.getWorldPosition(a)
        else a.copy(P).add(f).setY(P.y + h)
        const grow = 1 + (growOf(r) - 1) * span(t, INTRO, r.revealAt)
        cam.look.copy(a).addScaledVector(f, 0.3).setY(a.y + 0.5 * grow)
        cam.pos.copy(cam.look).addScaledVector(side, -2.2 * grow + u * 0.4).addScaledVector(f, 1.2)
        cam.pos.y -= 0.7 * grow
        cam.fov = shot === 3 ? 44 : 48
      }
    } else if (r.phase === 'build') {
      // Reveal: very low and wide behind the player, the giant knife raised against the sky.
      const u = span(t, r.revealAt, r.plungeAt)
      cam.pos.copy(P).addScaledVector(f, -4.6 + u * 0.8).addScaledVector(side, -2.2).add(a.set(0, 0.3, 0))
      cam.look.copy(P).addScaledVector(f, 2.5).add(a.set(0, h * 2 + u * 0.3, 0))
      cam.fov = 70 - u * 4
    } else {
      // Plunge: riding down the gap the parted halves open, just above the blade; once the knife
      // turns to rise, lift clear of the shaft and look down on the stack closing up.
      const c = slicer.centre
      const edge = slicer.active ? slicer.shot.look.y + 2.2 : r.low ?? c.y + 7
      if (slicer.active) {
        if (r.low == null || edge < r.low) r.low = edge
        else if (!r.riseAt && edge > r.low + 0.6) r.riseAt = t
      }
      const dive = r.riseAt ? r.low : edge
      cam.pos.set(c.x - 3.5, dive + 9, c.z + 0.4)
      cam.look.set(c.x + 1.5, dive - 4, c.z)
      cam.fov = 66
      if (r.riseAt) {
        const u = smooth(span(t, r.riseAt, r.riseAt + 0.9))
        cam.pos.lerp(a.set(c.x - 11, c.y + 15, c.z + 0.5), u)
        cam.look.lerp(a.set(c.x + 1, c.y - 6, c.z), u)
      }
    }
    if (shake > 0.001) {
      const s = shake * 0.3
      cam.pos.x += (Math.sin(time * 71) + Math.sin(time * 37)) * s
      cam.pos.y += (Math.sin(time * 83) + Math.cos(time * 29)) * s
      cam.look.x += Math.sin(time * 61) * s
    }
  }

  // --- Frame ------------------------------------------------------------------------------------
  let clock = 0
  let releasedAt = -1e9
  function update(dt, time) {
    clock += dt
    flash = Math.max(0, flash - dt * 2.6)
    flashEl.style.opacity = flash.toFixed(3)
    shake *= Math.exp(-dt * 5)
    meterClock -= dt
    if (meterClock <= 0) {
      meterClock = 0.25
      refreshMeter()
    }
    const r = run
    if (!r) return
    if (r.phase === 'build' || r.phase === 'plunge') {
      step(r, dt, time)
      shoot(r, time)
    } else if (r.phase === 'result') {
      r.t += dt
      if (r.t > R.resultTime) finish()
    }
  }

  const lastQ = new Quaternion()
  const lastP = new Vector3()
  let lastFov = 60
  function applyCamera(target) {
    target.position.copy(cam.pos)
    target.lookAt(cam.look)
    if (Math.abs(target.fov - cam.fov) > 0.01) {
      target.fov = cam.fov
      target.updateProjectionMatrix()
    }
    lastQ.copy(target.quaternion)
    lastP.copy(target.position)
    lastFov = cam.fov
  }
  // Hand-off: the chase cam has placed `target`; ease from the last cutscene frame to it.
  function blend(target) {
    const k = (clock - releasedAt) / BLEND
    if (k >= 1) return
    const w = smooth(clamp01(k))
    target.position.lerpVectors(lastP, target.position, w)
    target.quaternion.copy(lastQ.clone().slerp(target.quaternion, w))
    const fov = MathUtils.lerp(lastFov, target.fov, w)
    if (Math.abs(target.fov - fov) > 0.01) {
      target.fov = fov
      target.updateProjectionMatrix()
    }
  }

  const api = {
    roll,
    update,
    applyCamera,
    blend,
    skip,
    get active() {
      return !!run && run.phase !== 'result'
    },
    get ownsCamera() {
      return !!run && (run.phase === 'build' || run.phase === 'plunge')
    },
    // The slice zone runs in slow motion during the plunge (fast once skipped).
    get timeScale() {
      if (run?.phase !== 'plunge') return 1
      return run.skipped ? 2.5 : run.riseAt ? 1.4 : R.slowMo
    },
  }
  // Dev: __rare.force('titan') makes the next slice that tier.
  if (import.meta.env.DEV) {
    window.__rare = {
      api,
      force(id = 'titan') {
        const tier = R.tiers.find((x) => x.id === id)
        const orig = api.roll
        api.roll = () => {
          api.roll = orig
          if (run || !tier) return null
          const s = stats()
          s.sinceRare = 0
          s.rare[tier.id] = (s.rare[tier.id] || 0) + 1
          return makeRun(tier)
        }
      },
    }
  }
  return api
}

// Every sound is synthesized with Web Audio (no files): noise bursts through
// filters for fire, sizzles, whooshes and cuts, inharmonic partials for metal,
// short sine/triangle arpeggios for rewards. The context starts on the first
// user gesture (browsers block audio until then).
let ctx = null
let master = null
let sfx = null
let ambience = null
let noiseBuf = null
let brownBuf = null
let enabled = true
let volume = 0.8
let portal = 1 // the portal's volume slider, 1 = default
let adPlaying = false
const level = () => (enabled && !adPlaying ? volume * portal : 0)
const applyLevel = () => master?.gain.setTargetAtTime(level(), ctx.currentTime, 0.05)

// Continuous loops: fire rumble, knife sizzle, portal hum, wind.
const loops = {}

function makeNoise(seconds, brown) {
  const len = Math.floor(ctx.sampleRate * seconds)
  const buf = ctx.createBuffer(1, len, ctx.sampleRate)
  const d = buf.getChannelData(0)
  let last = 0
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1
    if (brown) {
      last = (last + 0.02 * w) / 1.02
      d[i] = last * 3.5
    } else d[i] = w
  }
  return buf
}

function start() {
  if (ctx) return
  const AC = window.AudioContext || window.webkitAudioContext
  if (!AC) return
  ctx = new AC()
  master = ctx.createGain()
  master.gain.value = level()
  const comp = ctx.createDynamicsCompressor()
  comp.threshold.value = -14
  comp.ratio.value = 4
  master.connect(comp).connect(ctx.destination)
  sfx = ctx.createGain()
  sfx.gain.value = 0.9
  sfx.connect(master)
  ambience = ctx.createGain()
  ambience.gain.value = 0.55
  ambience.connect(master)
  noiseBuf = makeNoise(2, false)
  brownBuf = makeNoise(4, true)

  loops.fire = noiseLoop(brownBuf, 'lowpass', 420, 0.7, ambience)
  loops.sizzle = noiseLoop(noiseBuf, 'bandpass', 5200, 1.4, sfx)
  loops.hum = toneLoop(ambience)
  loops.wind = noiseLoop(brownBuf, 'bandpass', 600, 0.4, ambience)
  loops.wind.gain.gain.value = 0.05
}

export function unlock() {
  start()
  if (ctx?.state === 'suspended') ctx.resume()
}
for (const evt of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(evt, unlock, { passive: true })

// The intro score (src/intro/score.js) plays through this same graph (master volume and the
// sound toggle apply). Null until a user gesture has started the context.
export function bus() {
  start()
  if (!ctx) return null
  return { ctx, master, noise: noiseBuf, brown: brownBuf }
}
export const running = () => !!ctx && ctx.state === 'running'

export function setEnabled(on) {
  enabled = on
  applyLevel()
}
export function setVolume(v) {
  volume = v
  applyLevel()
}
export function setPortalVolume(k) {
  portal = k
  applyLevel()
}
export function setAdMute(on) {
  adPlaying = on
  applyLevel()
}

function noiseLoop(buf, type, freq, q, dest) {
  const src = ctx.createBufferSource()
  src.buffer = buf
  src.loop = true
  const f = ctx.createBiquadFilter()
  f.type = type
  f.frequency.value = freq
  f.Q.value = q
  const g = ctx.createGain()
  g.gain.value = 0
  src.connect(f).connect(g).connect(dest)
  src.start()
  return { src, filter: f, gain: g }
}
function toneLoop(dest) {
  const g = ctx.createGain()
  g.gain.value = 0
  const f = ctx.createBiquadFilter()
  f.type = 'lowpass'
  f.frequency.value = 500
  for (const [freq, type] of [[55, 'sawtooth'], [82.5, 'triangle'], [110.3, 'sine']]) {
    const o = ctx.createOscillator()
    o.type = type
    o.frequency.value = freq
    o.connect(f)
    o.start()
  }
  f.connect(g).connect(dest)
  return { gain: g, filter: f }
}

const ready = () => ctx && ctx.state === 'running' && enabled
const now = () => ctx.currentTime

// A one-shot of filtered noise with an attack/decay envelope.
function burst({ type = 'bandpass', freq = 1000, q = 1, freqEnd = null, dur = 0.2, gain = 0.5, attack = 0.005, delay = 0, dest = sfx }) {
  const t = now() + delay
  const src = ctx.createBufferSource()
  src.buffer = noiseBuf
  const f = ctx.createBiquadFilter()
  f.type = type
  f.Q.value = q
  f.frequency.setValueAtTime(freq, t)
  if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur)
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(gain, t + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  src.connect(f).connect(g).connect(dest)
  src.start(t, Math.random() * 1.5)
  src.stop(t + dur + 0.05)
}
function tone({ freq = 440, freqEnd = null, type = 'sine', dur = 0.2, gain = 0.3, attack = 0.005, delay = 0, dest = sfx }) {
  const t = now() + delay
  const o = ctx.createOscillator()
  o.type = type
  o.frequency.setValueAtTime(freq, t)
  if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, t + dur)
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(gain, t + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  o.connect(g).connect(dest)
  o.start(t)
  o.stop(t + dur + 0.05)
}

// --- One-shots -------------------------------------------------------------------
export function click() {
  if (!ready()) return
  tone({ freq: 900, freqEnd: 500, type: 'triangle', dur: 0.07, gain: 0.18 })
}
export function open() {
  if (!ready()) return
  tone({ freq: 420, freqEnd: 760, type: 'triangle', dur: 0.12, gain: 0.16 })
  burst({ type: 'highpass', freq: 3000, dur: 0.08, gain: 0.05 })
}
export function close() {
  if (!ready()) return
  tone({ freq: 700, freqEnd: 380, type: 'triangle', dur: 0.1, gain: 0.14 })
}
export function whoosh(power = 1) {
  if (!ready()) return
  burst({ type: 'bandpass', freq: 300, freqEnd: 2400, q: 1.6, dur: 0.32, gain: 0.35 * power, attack: 0.12 })
}
export function swing() {
  if (!ready()) return
  burst({ type: 'bandpass', freq: 1800, freqEnd: 500, q: 2.5, dur: 0.18, gain: 0.25, attack: 0.03 })
}

// Cutting one layer of the stack: the character of the material decides the sound.
export function cut(kind, depth = 0) {
  if (!ready()) return
  const pitch = 1 + Math.min(depth, 20) * 0.025
  switch (kind) {
    case 'soft': // butter, cake, wax: a damp squelchy slice
      burst({ type: 'lowpass', freq: 900 * pitch, freqEnd: 300, q: 2, dur: 0.16, gain: 0.55 })
      burst({ type: 'bandpass', freq: 2400 * pitch, q: 3, dur: 0.06, gain: 0.12 })
      break
    case 'crisp': // chocolate, wood: a snap with a woody knock
      burst({ type: 'bandpass', freq: 2600 * pitch, q: 1.5, dur: 0.05, gain: 0.5 })
      tone({ freq: 190 * pitch, freqEnd: 120, type: 'triangle', dur: 0.12, gain: 0.3 })
      break
    case 'hard': // brick, stone: crunch + gravel
      burst({ type: 'lowpass', freq: 1500, freqEnd: 400, dur: 0.22, gain: 0.6 })
      for (let i = 0; i < 4; i++) burst({ type: 'bandpass', freq: 1500 + Math.random() * 2500, q: 4, dur: 0.04, gain: 0.18, delay: 0.03 + i * 0.035 })
      break
    case 'glass': // ice, glass, gems: a bright shatter
      burst({ type: 'highpass', freq: 3500, dur: 0.3, gain: 0.35 })
      for (let i = 0; i < 5; i++) tone({ freq: 2200 + Math.random() * 3800, type: 'sine', dur: 0.25 + Math.random() * 0.3, gain: 0.06, delay: Math.random() * 0.08 })
      break
    case 'metal': // iron and up: a ringing scrape
      burst({ type: 'bandpass', freq: 4200, q: 6, dur: 0.18, gain: 0.3 })
      for (const r of [1, 2.76, 5.4]) tone({ freq: 380 * r * pitch, type: 'sine', dur: 0.6, gain: 0.07 })
      break
  }
}
// The knife stops on a layer it cannot cut.
export function clang() {
  if (!ready()) return
  for (const r of [1, 2.41, 3.9, 5.63]) tone({ freq: 520 * r, type: 'sine', dur: 0.9 / r + 0.3, gain: 0.09 })
  burst({ type: 'bandpass', freq: 3000, q: 2, dur: 0.08, gain: 0.4 })
}
export function thud() {
  if (!ready()) return
  tone({ freq: 120, freqEnd: 50, type: 'sine', dur: 0.25, gain: 0.5 })
  burst({ type: 'lowpass', freq: 500, dur: 0.15, gain: 0.3 })
}
export function coin(i = 0) {
  if (!ready()) return
  const f = 1320 * Math.pow(1.06, i % 12)
  tone({ freq: f, type: 'square', dur: 0.06, gain: 0.04 })
  tone({ freq: f * 1.5, type: 'triangle', dur: 0.22, gain: 0.08, delay: 0.05 })
}
export function levelUp() {
  if (!ready()) return
  ;[523, 659, 784, 1047, 1319].forEach((f, i) => {
    tone({ freq: f, type: 'triangle', dur: 0.3, gain: 0.16, delay: i * 0.07 })
    tone({ freq: f * 2, type: 'sine', dur: 0.2, gain: 0.04, delay: i * 0.07 })
  })
  burst({ type: 'highpass', freq: 6000, dur: 0.6, gain: 0.08, delay: 0.3, attack: 0.1 })
}
export function rebirth() {
  if (!ready()) return
  tone({ freq: 110, freqEnd: 880, type: 'sawtooth', dur: 1.2, gain: 0.08, attack: 0.4 })
  ;[392, 523, 659, 784, 1047].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 0.6, gain: 0.12, delay: 0.9 + i * 0.09 }))
  burst({ type: 'lowpass', freq: 3000, freqEnd: 200, dur: 1.5, gain: 0.3, attack: 0.6 })
}
export function buy() {
  if (!ready()) return
  burst({ type: 'highpass', freq: 5000, dur: 0.12, gain: 0.15 })
  tone({ freq: 1568, type: 'square', dur: 0.08, gain: 0.05 })
  tone({ freq: 2093, type: 'triangle', dur: 0.35, gain: 0.12, delay: 0.08 })
  tone({ freq: 2637, type: 'sine', dur: 0.4, gain: 0.06, delay: 0.12 })
}
export function error() {
  if (!ready()) return
  tone({ freq: 180, type: 'square', dur: 0.12, gain: 0.08 })
  tone({ freq: 140, type: 'square', dur: 0.16, gain: 0.08, delay: 0.12 })
}
export function eggShake() {
  if (!ready()) return
  burst({ type: 'bandpass', freq: 1200 + Math.random() * 600, q: 5, dur: 0.07, gain: 0.3 })
  tone({ freq: 260, freqEnd: 180, type: 'triangle', dur: 0.08, gain: 0.12 })
}
export function eggCrack(rarity = 0) {
  if (!ready()) return
  burst({ type: 'highpass', freq: 2500, dur: 0.2, gain: 0.5 })
  burst({ type: 'lowpass', freq: 800, dur: 0.3, gain: 0.3 })
  const base = [523, 587, 659, 784, 1047][rarity] ?? 523
  ;[1, 1.25, 1.5, 2].forEach((r, i) => tone({ freq: base * r, type: 'triangle', dur: 0.5 + rarity * 0.15, gain: 0.1, delay: 0.1 + i * 0.06 }))
  if (rarity >= 3) burst({ type: 'highpass', freq: 7000, dur: 1.2, gain: 0.1, delay: 0.3, attack: 0.2 })
}
export function potion() {
  if (!ready()) return
  for (let i = 0; i < 6; i++) tone({ freq: 500 + i * 120 + Math.random() * 80, type: 'sine', dur: 0.09, gain: 0.08, delay: i * 0.05 })
}
export function footstep(soft = false) {
  if (!ready()) return
  burst({ type: 'lowpass', freq: soft ? 500 : 1100, dur: 0.07, gain: soft ? 0.12 : 0.1, q: 0.7 })
}
export function jump() {
  if (!ready()) return
  burst({ type: 'bandpass', freq: 500, freqEnd: 1400, dur: 0.15, gain: 0.12, attack: 0.04 })
}
export function land() {
  if (!ready()) return
  burst({ type: 'lowpass', freq: 600, dur: 0.12, gain: 0.25 })
}
export function chirp() {
  if (!ready()) return
  const base = 2600 + Math.random() * 1400
  const n = 2 + Math.floor(Math.random() * 3)
  for (let i = 0; i < n; i++) tone({ freq: base, freqEnd: base * (1.3 + Math.random() * 0.3), type: 'sine', dur: 0.07, gain: 0.025, delay: i * 0.11, dest: ambience })
}

// --- Heating ---------------------------------------------------------------------------
// Stepping into a station: the fire flares up with a whoosh and a low thump.
export function ignite() {
  if (!ready()) return
  burst({ type: 'lowpass', freq: 400, freqEnd: 2600, q: 1.2, dur: 0.45, gain: 0.45, attack: 0.08 })
  burst({ type: 'bandpass', freq: 5000, freqEnd: 1800, q: 1.5, dur: 0.3, gain: 0.12, attack: 0.02, delay: 0.05 })
  tone({ freq: 90, freqEnd: 45, type: 'sine', dur: 0.35, gain: 0.35 })
}
// One "+N°" popup: a soft pop whose pitch climbs as the level bar fills (p 0..1).
let tickAlt = 0
export function heatTick(p = 0) {
  if (!ready()) return
  tickAlt = 1 - tickAlt
  const f = 520 * Math.pow(2, Math.min(1, p) * 1.25) * (tickAlt ? 1 : 1.122)
  tone({ freq: f, freqEnd: f * 1.5, type: 'sine', dur: 0.09, gain: 0.07 })
  tone({ freq: f * 2, type: 'triangle', dur: 0.05, gain: 0.025 })
  burst({ type: 'bandpass', freq: 2400 + p * 1800, q: 4, dur: 0.04, gain: 0.06 })
}
// The level bar just filled while heating.
export function heatReady() {
  if (!ready()) return
  ;[784, 988, 1319].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 0.35, gain: 0.12, delay: i * 0.06 }))
  burst({ type: 'highpass', freq: 7000, dur: 0.4, gain: 0.06, delay: 0.12, attack: 0.05 })
}
// Leaving the fire: the hot blade hisses as it starts to cool (heat 0..1 = how hot it is).
export function douse(heat = 1) {
  if (!ready() || heat < 0.05) return
  burst({ type: 'highpass', freq: 3500, freqEnd: 9000, dur: 0.6 + heat * 0.5, gain: 0.16 * heat, attack: 0.02 })
  burst({ type: 'bandpass', freq: 1400, freqEnd: 600, q: 0.8, dur: 0.35, gain: 0.1 * heat })
}

// --- Loops, driven every frame ------------------------------------------------------
// fire: 0..1 nearness of a fire, sizzle: 0..1 knife heating (up to ~1.5 when the blade
// is nearly full), heat: 0..1 level-bar progress (raises the sizzle), hum: 0..1 portal nearness.
let crackleClock = 0
let birdClock = 4
export function update(dt, { fire = 0, sizzle = 0, heat = 0, hum = 0 } = {}) {
  if (!ctx || ctx.state !== 'running') return
  const t = ctx.currentTime
  loops.fire.gain.gain.setTargetAtTime(Math.min(1.4, fire) * 0.35, t, 0.2)
  loops.fire.filter.frequency.setTargetAtTime(420 + Math.max(0, fire - 1) * 900, t, 0.3)
  loops.sizzle.gain.gain.setTargetAtTime(sizzle * 0.07 * (0.75 + Math.random() * 0.5), t, 0.05)
  loops.sizzle.filter.frequency.setTargetAtTime(4200 + heat * 2600, t, 0.2)
  loops.hum.gain.gain.setTargetAtTime(hum * 0.06, t, 0.3)
  loops.wind.filter.frequency.setTargetAtTime(450 + Math.sin(t * 0.2) * 200, t, 1)
  if (!enabled) return
  // Fire crackle: random pops whose rate rises near the fire.
  crackleClock -= dt
  if (fire > 0.05 && crackleClock <= 0) {
    crackleClock = 0.03 + Math.random() * (0.35 / fire)
    const big = Math.random() < 0.15
    burst({ type: 'bandpass', freq: big ? 900 + Math.random() * 600 : 2000 + Math.random() * 4000, q: big ? 2 : 6, dur: big ? 0.06 : 0.015 + Math.random() * 0.02, gain: (big ? 0.35 : 0.2) * fire, dest: ambience })
  }
  // Sizzle spits while the knife is heating.
  if (sizzle > 0.05 && Math.random() < dt * 9 * sizzle) burst({ type: 'highpass', freq: 6000, dur: 0.03, gain: 0.09 * sizzle })
  birdClock -= dt
  if (birdClock <= 0) {
    birdClock = 5 + Math.random() * 9
    chirp()
  }
}

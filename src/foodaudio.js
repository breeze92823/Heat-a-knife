// Food cutting sounds, on audio.js's graph (its master volume and sound toggle apply). Each cut is
// four beats, like a close-mic food video:
//   entry   the wrapper / crust / frosting giving way (crisp and short)
//   body    the blade dragging through, lasting as long as the knife is in the layer
//   release the blade dropping out of the bottom of the layer
//   after   the quiet tail: sizzle on the hot blade, crumbs pattering, drips
// plus the little events foodfx.js fires (strings snapping, drips, bubbles popping, crumbs landing).
//
// Real recordings: drop files in public/sfx/food/ and list them in its manifest.json as
// { "<key>": ["file.ogg", ...] } with key = "<food>_entry" | "<food>_body" | "<food>_after" |
// "snap" | "plip" | "pop" | "patter" | "boing" | "sizzle" | "flap" | "reveal". A listed key plays a
// random file of its list (pitch +-5%) instead of the synthesized one.
import { bus, running } from './audio.js'

const vary = () => 0.95 + Math.random() * 0.1
const lastAt = {}
// Event sounds fire from many particles at once: let one through per `gap` seconds.
function limit(key, gap) {
  const t = performance.now() / 1000
  if (t - (lastAt[key] ?? -1) < gap) return false
  lastAt[key] = t
  return true
}

function out() {
  if (!running()) return null
  const b = bus()
  if (b && !loaded) loadSamples(b.ctx)
  return b
}

// --- Optional samples ---------------------------------------------------------------------
let loaded = false
const samples = {} // key -> AudioBuffer[]
function loadSamples(ctx) {
  loaded = true
  const base = `${import.meta.env.BASE_URL}sfx/food/`
  fetch(`${base}manifest.json`)
    .then((r) => (r.ok ? r.json() : {}))
    .then((list) => {
      for (const [key, files] of Object.entries(list || {})) {
        if (!Array.isArray(files)) continue
        for (const f of files) {
          fetch(base + f)
            .then((r) => r.arrayBuffer())
            .then((a) => ctx.decodeAudioData(a))
            .then((buf) => (samples[key] ??= []).push(buf))
            .catch(() => {})
        }
      }
    })
    .catch(() => {})
}
function sample(b, key, { gain = 0.7, delay = 0 } = {}) {
  const list = samples[key]
  if (!list?.length) return false
  const { ctx, master } = b
  const src = ctx.createBufferSource()
  src.buffer = list[(Math.random() * list.length) | 0]
  src.playbackRate.value = vary()
  const g = ctx.createGain()
  g.gain.value = gain
  src.connect(g).connect(master)
  src.start(ctx.currentTime + delay)
  return true
}

// --- Synth voices --------------------------------------------------------------------------
function noise(b, { type = 'bandpass', freq = 1000, freqEnd = null, q = 1, dur = 0.2, gain = 0.3, attack = 0.005, delay = 0, hold = 0, brown = false }) {
  const { ctx, master } = b
  const t = ctx.currentTime + delay
  const src = ctx.createBufferSource()
  src.buffer = brown ? b.brown : b.noise
  const f = ctx.createBiquadFilter()
  f.type = type
  f.Q.value = q
  f.frequency.setValueAtTime(freq, t)
  if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur)
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(gain, t + attack)
  if (hold > 0) g.gain.setValueAtTime(gain, t + attack + hold)
  g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(dur, attack + hold + 0.02))
  src.connect(f).connect(g).connect(master)
  src.start(t, Math.random() * 1.2)
  src.stop(t + dur + hold + 0.08)
}
function tone(b, { freq = 440, freqEnd = null, type = 'sine', dur = 0.2, gain = 0.1, attack = 0.004, delay = 0, vibrato = 0 }) {
  const { ctx, master } = b
  const t = ctx.currentTime + delay
  const o = ctx.createOscillator()
  o.type = type
  o.frequency.setValueAtTime(freq, t)
  if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, t + dur)
  if (vibrato) {
    const lfo = ctx.createOscillator()
    const depth = ctx.createGain()
    lfo.frequency.value = 22
    depth.gain.value = freq * vibrato
    lfo.connect(depth).connect(o.frequency)
    lfo.start(t)
    lfo.stop(t + dur + 0.05)
  }
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(gain, t + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  o.connect(g).connect(master)
  o.start(t)
  o.stop(t + dur + 0.05)
}
// Many tiny clicks scattered over `dur`: crackle, crumble, crunch, patter.
function grains(b, { n = 10, dur = 0.2, lo = 2000, hi = 6000, q = 4, gain = 0.1, delay = 0, len = 0.02 }) {
  for (let i = 0; i < n; i++) {
    noise(b, { type: 'bandpass', freq: lo + Math.random() * (hi - lo), q, dur: len * (0.6 + Math.random() * 0.8), gain: gain * (0.5 + Math.random() * 0.6), delay: delay + Math.random() * dur })
  }
}

// --- The four beats per food ------------------------------------------------------------------
const ENTRY = {
  butter(b, v) {
    // The paper wrapper rips.
    grains(b, { n: 18, dur: 0.14, lo: 2500 * v, hi: 6500 * v, q: 3, gain: 0.13, len: 0.015 })
    noise(b, { type: 'highpass', freq: 3000, dur: 0.12, gain: 0.07 })
  },
  cheese(b, v) {
    tone(b, { freq: 260 * v, freqEnd: 170, dur: 0.07, gain: 0.12 })
    noise(b, { type: 'lowpass', freq: 1200, dur: 0.05, gain: 0.12 })
  },
  cake(b, v) {
    // Frosting crust crackles, then the soft give.
    grains(b, { n: 10, dur: 0.08, lo: 3000 * v, hi: 7000 * v, gain: 0.09 })
    tone(b, { freq: 200 * v, freqEnd: 120, dur: 0.08, gain: 0.1, delay: 0.03 })
  },
  wax(b, v) {
    // A brittle crack of the shell.
    noise(b, { type: 'bandpass', freq: 2200 * v, q: 1.2, dur: 0.05, gain: 0.4 })
    grains(b, { n: 8, dur: 0.1, lo: 1500, hi: 4500, gain: 0.1 })
    tone(b, { freq: 420 * v, freqEnd: 200, type: 'triangle', dur: 0.07, gain: 0.1 })
  },
  soap(b, v) {
    noise(b, { type: 'bandpass', freq: 5000 * v, q: 2, dur: 0.03, gain: 0.22 })
  },
  ice(b, v) {
    // Crack, thump, crunch.
    noise(b, { type: 'highpass', freq: 2500 * v, dur: 0.07, gain: 0.45 })
    tone(b, { freq: 90 * v, freqEnd: 40, dur: 0.25, gain: 0.3 })
    grains(b, { n: 12, dur: 0.2, lo: 1500, hi: 5000, gain: 0.12 })
  },
  choco(b, v) {
    // Foil crinkle, then the SNAP with a woody knock.
    grains(b, { n: 14, dur: 0.12, lo: 5000, hi: 9000, q: 2, gain: 0.06, len: 0.012 })
    noise(b, { type: 'bandpass', freq: 3800 * v, q: 1.5, dur: 0.035, gain: 0.55, delay: 0.04 })
    tone(b, { freq: 520 * v, freqEnd: 300, type: 'triangle', dur: 0.06, gain: 0.18, delay: 0.04 })
  },
}
const BODY = {
  butter(b, v, d) {
    // A smooth, creamy "shhhk".
    noise(b, { type: 'lowpass', freq: 1400 * v, freqEnd: 800, q: 1, dur: d, hold: d * 0.5, attack: 0.02, gain: 0.26 })
    tone(b, { freq: 160 * v, dur: d, gain: 0.05, attack: 0.02 })
  },
  cheese(b, v, d) {
    // Creamy drag with a little squeak.
    noise(b, { type: 'bandpass', freq: 900 * v, freqEnd: 600, q: 2, dur: d, hold: d * 0.5, attack: 0.02, gain: 0.22 })
    tone(b, { freq: 1100 * v, freqEnd: 1300 * v, type: 'triangle', dur: d * 1.2, gain: 0.03, attack: 0.03, vibrato: 0.02 })
  },
  cake(b, v, d) {
    // Soft crumbly squish.
    noise(b, { type: 'lowpass', freq: 900 * v, q: 0.7, dur: d, hold: d * 0.4, attack: 0.02, gain: 0.2, brown: true })
    grains(b, { n: 10, dur: d, lo: 800, hi: 2500, q: 3, gain: 0.08, len: 0.03 })
  },
  wax(b, v, d) {
    noise(b, { type: 'bandpass', freq: 1200 * v, q: 1.5, dur: d, hold: d * 0.5, attack: 0.02, gain: 0.2 })
  },
  soap(b, v, d) {
    // The classic crisp, dry "shhhck".
    noise(b, { type: 'bandpass', freq: 5200 * v, freqEnd: 4200 * v, q: 1.2, dur: d, hold: d * 0.6, attack: 0.008, gain: 0.26 })
    grains(b, { n: 16, dur: d, lo: 6000, hi: 9000, q: 3, gain: 0.05, len: 0.01 })
  },
  ice(b, v, d) {
    grains(b, { n: 14, dur: d, lo: 1200 * v, hi: 4000 * v, q: 3, gain: 0.17, len: 0.03 })
    noise(b, { type: 'highpass', freq: 4000, dur: d, attack: 0.02, gain: 0.07 })
  },
  choco(b, v, d) {
    grains(b, { n: 12, dur: d, lo: 2000 * v, hi: 5000 * v, gain: 0.13 })
    noise(b, { type: 'bandpass', freq: 1800 * v, q: 2, dur: d, attack: 0.02, gain: 0.08 })
  },
}
const AFTER = {
  butter: (b) => sizzle(b, 0.7, 0.06),
  cheese: (b) => sizzle(b, 0.5, 0.05),
  cake: (b) => grains(b, { n: 10, dur: 0.6, lo: 2000, hi: 5000, gain: 0.05, len: 0.012 }),
  wax: (b) => sizzle(b, 0.6, 0.06),
  soap: (b) => {
    for (let i = 0; i < 4; i++) tone(b, { freq: 1600 + Math.random() * 1400, freqEnd: 2600, dur: 0.025, gain: 0.03, delay: 0.1 + Math.random() * 0.5 })
  },
  ice: (b) => {
    noise(b, { type: 'highpass', freq: 5000, freqEnd: 7500, dur: 1.2, attack: 0.05, gain: 0.13 }) // steam hiss
    for (let i = 0; i < 5; i++) tone(b, { freq: 2600 + Math.random() * 3000, dur: 0.3, gain: 0.03, delay: Math.random() * 0.4 })
  },
  choco: (b) => {
    grains(b, { n: 8, dur: 0.5, lo: 2500, hi: 6000, gain: 0.05, len: 0.012 })
    sizzle(b, 0.4, 0.04)
  },
}
function sizzle(b, dur, gain, delay = 0) {
  noise(b, { type: 'highpass', freq: 4500, freqEnd: 7000, dur, attack: 0.04, gain, delay })
}

// The knife presses into the layer (the wrapper / crust goes first).
export function entry(id) {
  const b = out()
  if (!b || !ENTRY[id]) return
  if (!sample(b, `${id}_entry`)) ENTRY[id](b, vary())
}
// The blade goes through: body for `dur` s, the release, then the tail. withEntry: play the entry
// too (the giant knife has no press beat).
export function cut(id, dur = 0.15, withEntry = false) {
  const b = out()
  if (!b || !BODY[id]) return
  if (withEntry) entry(id)
  const d = Math.max(0.12, dur)
  if (!sample(b, `${id}_body`)) BODY[id](b, vary(), d)
  // Release: the blade drops out of the bottom.
  tone(b, { freq: 150 * vary(), freqEnd: 70, dur: 0.09, gain: 0.12, delay: d })
  noise(b, { type: 'lowpass', freq: 400, dur: 0.05, gain: 0.08, delay: d })
  if (!sample(b, `${id}_after`, { delay: d + 0.05 })) {
    const after = AFTER[id]
    if (after) setTimeout(() => out() && after(out()), (d + 0.05) * 1000)
  }
}

// --- Events from foodfx.js -----------------------------------------------------------------
// A cheese string snapping: a soft "thwip".
export function snap() {
  const b = out()
  if (!b || !limit('snap', 0.04)) return
  if (sample(b, 'snap', { gain: 0.4 })) return
  const v = vary()
  tone(b, { freq: 700 * v, freqEnd: 250, dur: 0.07, gain: 0.06 })
  noise(b, { type: 'bandpass', freq: 1800 * v, q: 3, dur: 0.04, gain: 0.05 })
}
// A drop falling off a face.
export function plip() {
  const b = out()
  if (!b || !limit('plip', 0.07)) return
  if (sample(b, 'plip', { gain: 0.35 })) return
  tone(b, { freq: 600 * vary(), freqEnd: 1500, dur: 0.05, gain: 0.045 })
}
// A soap bubble popping.
export function pop() {
  const b = out()
  if (!b || !limit('pop', 0.05)) return
  if (sample(b, 'pop', { gain: 0.35 })) return
  tone(b, { freq: 1400 * vary(), freqEnd: 2400, dur: 0.025, gain: 0.04 })
  noise(b, { type: 'highpass', freq: 5000, dur: 0.02, gain: 0.04 })
}
// Crumbs landing.
export function patter() {
  const b = out()
  if (!b || !limit('patter', 0.03)) return
  if (sample(b, 'patter', { gain: 0.25 })) return
  grains(b, { n: 2, dur: 0.03, lo: 3000, hi: 6500, gain: 0.035, len: 0.008 })
}
// The cherry bouncing.
export function boing(k = 1) {
  const b = out()
  if (!b || !limit('boing', 0.08)) return
  if (sample(b, 'boing', { gain: 0.4 * k })) return
  tone(b, { freq: 300 * vary(), freqEnd: 250, type: 'triangle', dur: 0.25, gain: 0.08 * k, vibrato: 0.08 })
}
// Paper / foil flaps peeling up.
export function flap() {
  const b = out()
  if (!b || !limit('flap', 0.1)) return
  if (sample(b, 'flap', { gain: 0.3 })) return
  noise(b, { type: 'bandpass', freq: 3000 * vary(), q: 1, dur: 0.12, gain: 0.05 })
}
// Food on the hot blade cooking off.
export function sizzleOff() {
  const b = out()
  if (!b || !limit('sizzleOff', 0.3)) return
  if (sample(b, 'sizzle', { gain: 0.35 })) return
  sizzle(b, 0.9, 0.1)
}
// The "FIRST CUT" close-up: a soft rising shimmer.
export function reveal() {
  const b = out()
  if (!b) return
  if (sample(b, 'reveal', { gain: 0.5 })) return
  noise(b, { type: 'bandpass', freq: 600, freqEnd: 4000, q: 1.2, dur: 0.5, attack: 0.35, gain: 0.08 })
  ;[1046, 1318, 1568, 2093].forEach((f, i) => tone(b, { freq: f, dur: 0.5, gain: 0.045, delay: 0.12 + i * 0.07 }))
}

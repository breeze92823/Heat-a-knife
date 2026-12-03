// Sounds of the slice dive (dive.js), synthesized on audio.js's graph (its master volume and
// sound toggle apply): the leap, the rising wind of the fall, the weight of each layer giving
// way, getting stuck (a squelchy thwock + boing in soft layers, a ringing clang in hard ones,
// the hot blade hissing in either), the reward sting and the pop back out.
import { bus, running } from './audio.js'

let wind = null // the falling-wind loop while it plays

function out() {
  if (!running()) return null
  return bus()
}

function noise(b, { type = 'bandpass', freq = 1000, freqEnd = null, q = 1, dur = 0.2, gain = 0.4, attack = 0.005, delay = 0, brown = false }) {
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
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  src.connect(f).connect(g).connect(master)
  src.start(t, Math.random() * 1.2)
  src.stop(t + dur + 0.05)
}

function tone(b, { freq = 440, freqEnd = null, type = 'sine', dur = 0.2, gain = 0.2, attack = 0.005, delay = 0, vibrato = 0 }) {
  const { ctx, master } = b
  const t = ctx.currentTime + delay
  const o = ctx.createOscillator()
  o.type = type
  o.frequency.setValueAtTime(freq, t)
  if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, t + dur)
  if (vibrato) {
    const lfo = ctx.createOscillator()
    const depth = ctx.createGain()
    lfo.frequency.value = 18
    depth.gain.setValueAtTime(freq * vibrato, t)
    depth.gain.exponentialRampToValueAtTime(1, t + dur)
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

// Crouch and spring off the walkway.
export function leap() {
  const b = out()
  if (!b) return
  noise(b, { type: 'lowpass', freq: 700, dur: 0.14, gain: 0.3 })
  tone(b, { freq: 180, freqEnd: 520, type: 'triangle', dur: 0.22, gain: 0.14 })
  noise(b, { type: 'bandpass', freq: 400, freqEnd: 2600, q: 1.4, dur: 0.55, gain: 0.32, attack: 0.2, delay: 0.05 })
}

// The flip at the top of the arc.
export function flip() {
  const b = out()
  if (!b) return
  noise(b, { type: 'bandpass', freq: 1600, freqEnd: 700, q: 2.2, dur: 0.22, gain: 0.22, attack: 0.05 })
}

// Wind rushing past, rising with the fall speed until windStop().
export function windStart() {
  const b = out()
  if (!b || wind) return
  const { ctx, master } = b
  const src = ctx.createBufferSource()
  src.buffer = b.noise
  src.loop = true
  const f = ctx.createBiquadFilter()
  f.type = 'bandpass'
  f.Q.value = 0.9
  f.frequency.value = 500
  const g = ctx.createGain()
  g.gain.value = 0.0001
  src.connect(f).connect(g).connect(master)
  src.start()
  g.gain.setTargetAtTime(0.18, ctx.currentTime, 0.12)
  wind = { src, f, g, ctx }
}
// k 0..1: how fast the fall is going.
export function windSpeed(k) {
  if (!wind) return
  const t = wind.ctx.currentTime
  wind.f.frequency.setTargetAtTime(500 + k * 2600, t, 0.08)
  wind.g.gain.setTargetAtTime(0.12 + k * 0.22, t, 0.08)
}
export function windStop() {
  if (!wind) return
  const { src, g, ctx } = wind
  g.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.06)
  src.stop(ctx.currentTime + 0.4)
  wind = null
}

// Smashing into the top of the stack, and the body of each layer giving way (on top of
// audio.cut's material sound). i = layers cut so far.
export function impact(i = 0, first = false) {
  const b = out()
  if (!b) return
  const p = 1 + Math.min(i, 20) * 0.03
  tone(b, { freq: (first ? 110 : 140) * p, freqEnd: 45, dur: first ? 0.4 : 0.2, gain: first ? 0.5 : 0.32 })
  noise(b, { type: 'lowpass', freq: first ? 900 : 1300, dur: first ? 0.25 : 0.12, gain: first ? 0.4 : 0.22, brown: true })
}

// Stuck in a layer the knife can't cut. kind: the layer's sound (config LAYERS[].sound).
export function stuck(kind = 'soft') {
  const b = out()
  if (!b) return
  if (kind === 'soft') {
    // A wet thwock and a cartoon boing of the knife quivering in it.
    noise(b, { type: 'lowpass', freq: 600, freqEnd: 160, q: 3, dur: 0.3, gain: 0.7 })
    tone(b, { freq: 90, freqEnd: 50, dur: 0.35, gain: 0.5 })
    tone(b, { freq: 330, freqEnd: 300, type: 'triangle', dur: 0.6, gain: 0.16, delay: 0.06, vibrato: 0.12 })
  } else {
    // Steel on something harder: a ringing clang and a crunch.
    for (const r of [1, 2.41, 3.9, 5.63]) tone(b, { freq: 470 * r, dur: 1 / r + 0.35, gain: 0.08 })
    noise(b, { type: 'bandpass', freq: 2800, q: 2, dur: 0.09, gain: 0.5 })
    noise(b, { type: 'lowpass', freq: 1200, freqEnd: 300, dur: 0.3, gain: 0.45, brown: true })
    tone(b, { freq: 120, freqEnd: 40, dur: 0.3, gain: 0.45 })
  }
  // The hot blade hisses in the material.
  noise(b, { type: 'highpass', freq: 4200, freqEnd: 8000, dur: 1.4, gain: 0.12, attack: 0.08, delay: 0.1 })
}

// The "STUCK IN …! +N" banner: a bright little ta-da that climbs with the depth reached.
export function sting(depth = 0) {
  const b = out()
  if (!b) return
  const base = 523 * Math.pow(2, Math.min(depth, 12) / 24)
  ;[1, 1.26, 1.5, 2].forEach((r, i) => {
    tone(b, { freq: base * r, type: 'triangle', dur: i === 3 ? 0.5 : 0.16, gain: 0.13, delay: i * 0.075 })
    tone(b, { freq: base * r * 2, type: 'sine', dur: 0.12, gain: 0.03, delay: i * 0.075 })
  })
  noise(b, { type: 'highpass', freq: 6500, dur: 0.5, gain: 0.07, delay: 0.25, attack: 0.08 })
}

// Yanked out of the layer and flung back up to the walkway.
export function pop() {
  const b = out()
  if (!b) return
  tone(b, { freq: 220, freqEnd: 900, type: 'sine', dur: 0.12, gain: 0.3 })
  noise(b, { type: 'bandpass', freq: 1800, q: 3, dur: 0.05, gain: 0.35 })
  noise(b, { type: 'bandpass', freq: 300, freqEnd: 2200, q: 1.3, dur: 0.5, gain: 0.3, attack: 0.15, delay: 0.05 })
}

// Back on the walkway.
export function land() {
  const b = out()
  if (!b) return
  tone(b, { freq: 130, freqEnd: 55, dur: 0.22, gain: 0.4 })
  noise(b, { type: 'lowpass', freq: 700, dur: 0.16, gain: 0.32 })
}

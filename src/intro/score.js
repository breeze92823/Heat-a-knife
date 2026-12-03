// The intro's soundtrack and sound effects, synthesized with Web Audio and
// scheduled up front against the audio clock so they stay locked to the
// timeline (cutscene.js reads its time from here while sound is on).
//   0.0  playful plucked motif + three "dink"s and a sad trombone
//   4.3  silence, a falling whistle and roar -> 5.25 IMPACT (sub drop, taiko, crash)
//   5.3  heroic brass + taiko ostinato (Cm Ab Eb Bb)
//   9.6  build: riser, drum roll, counter ticks -> 12.0 shimmer at 999,999,999°
//  13.25 slash hit
//  15.6  soft bed under the speech, deep gibberish voice for every word
//  21.45 launch: big hit, rising brass, cymbal swell
//  23.4  resolve to a bright major chord with bells
import { bus } from '../audio.js'
import { LINES } from './timeline.js'

const midi = (n) => 440 * Math.pow(2, (n - 69) / 12)

export function createScore() {
  const b = bus()
  if (!b) return null
  const { ctx, master, noise, brown } = b
  const out = ctx.createGain()
  out.gain.value = 0.9
  out.connect(master)
  // A touch of space: a short feedback delay as a cheap reverb send.
  const verb = ctx.createDelay(0.5)
  verb.delayTime.value = 0.13
  const fb = ctx.createGain()
  fb.gain.value = 0.32
  const verbLp = ctx.createBiquadFilter()
  verbLp.type = 'lowpass'
  verbLp.frequency.value = 2600
  const send = ctx.createGain()
  send.gain.value = 0.35
  send.connect(verb).connect(verbLp).connect(fb).connect(verb)
  verbLp.connect(out)

  let t0 = 0
  const T = (s) => t0 + s

  function env(g, at, peak, attack, dur, release = dur) {
    g.gain.setValueAtTime(0.0001, at)
    g.gain.exponentialRampToValueAtTime(peak, at + attack)
    g.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(attack + 0.01, release))
  }
  function tone(at, { freq, freqEnd, type = 'sine', dur = 0.3, gain = 0.2, attack = 0.005, detune = 0, wet = 0 }) {
    const o = ctx.createOscillator()
    o.type = type
    o.detune.value = detune
    o.frequency.setValueAtTime(freq, at)
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, at + dur)
    const g = ctx.createGain()
    env(g, at, gain, attack, dur)
    o.connect(g).connect(out)
    if (wet) g.connect(send)
    o.start(at)
    o.stop(at + dur + 0.05)
  }
  function hiss(at, { type = 'bandpass', freq = 1000, freqEnd, q = 1, dur = 0.3, gain = 0.3, attack = 0.005, buf = noise, wet = 0 }) {
    const s = ctx.createBufferSource()
    s.buffer = buf
    s.loop = true
    const f = ctx.createBiquadFilter()
    f.type = type
    f.Q.value = q
    f.frequency.setValueAtTime(freq, at)
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, at + dur)
    const g = ctx.createGain()
    env(g, at, gain, attack, dur)
    s.connect(f).connect(g).connect(out)
    if (wet) g.connect(send)
    s.start(at, Math.random())
    s.stop(at + dur + 0.05)
  }

  // --- Instruments ---------------------------------------------------------------------------
  const pluck = (at, n, gain = 0.12) => {
    tone(at, { freq: midi(n), type: 'triangle', dur: 0.28, gain, wet: 1 })
    tone(at, { freq: midi(n + 12), type: 'sine', dur: 0.12, gain: gain * 0.3 })
  }
  const kick = (at, gain = 0.6) => {
    tone(at, { freq: 140, freqEnd: 42, dur: 0.35, gain })
    hiss(at, { type: 'lowpass', freq: 2200, dur: 0.03, gain: gain * 0.3 })
  }
  const taiko = (at, gain = 0.55) => {
    tone(at, { freq: 105, freqEnd: 52, dur: 0.55, gain, attack: 0.004 })
    tone(at, { freq: 190, freqEnd: 120, type: 'triangle', dur: 0.18, gain: gain * 0.35 })
    hiss(at, { type: 'lowpass', freq: 600, dur: 0.22, gain: gain * 0.55, buf: brown })
  }
  const snare = (at, gain = 0.18) => {
    hiss(at, { type: 'highpass', freq: 1800, dur: 0.14, gain })
    tone(at, { freq: 210, freqEnd: 150, type: 'triangle', dur: 0.08, gain: gain * 0.6 })
  }
  const crash = (at, gain = 0.22, dur = 2.2) => hiss(at, { type: 'highpass', freq: 5200, dur, gain, attack: 0.004, wet: 1 })
  const swell = (at, dur, gain = 0.2) => hiss(at, { type: 'highpass', freq: 3000, freqEnd: 9000, dur, gain, attack: dur * 0.95 })
  const sub = (at, gain = 0.7) => tone(at, { freq: 70, freqEnd: 24, dur: 1.6, gain, attack: 0.01 })
  // Brass-ish pad: detuned saws through a lowpass that opens on the attack.
  function brass(at, notes, dur, gain = 0.07, bright = 2400) {
    const f = ctx.createBiquadFilter()
    f.type = 'lowpass'
    f.Q.value = 1.2
    f.frequency.setValueAtTime(300, at)
    f.frequency.exponentialRampToValueAtTime(bright, at + 0.18)
    f.frequency.exponentialRampToValueAtTime(bright * 0.45, at + dur)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, at)
    g.gain.exponentialRampToValueAtTime(gain, at + 0.06)
    g.gain.setTargetAtTime(gain * 0.7, at + 0.2, 0.3)
    g.gain.setTargetAtTime(0.0001, at + dur - 0.1, 0.12)
    f.connect(g).connect(out)
    g.connect(send)
    for (const n of notes)
      for (const d of [-9, 9]) {
        const o = ctx.createOscillator()
        o.type = 'sawtooth'
        o.frequency.value = midi(n)
        o.detune.value = d
        o.connect(f)
        o.start(at)
        o.stop(at + dur + 0.6)
      }
  }
  // Soft choir-like pad: sines and triangles with a slow attack.
  function pad(at, notes, dur, gain = 0.05) {
    for (const n of notes) {
      tone(at, { freq: midi(n), type: 'triangle', dur, gain, attack: dur * 0.35, wet: 1 })
      tone(at, { freq: midi(n), type: 'sine', dur, gain: gain * 0.8, attack: dur * 0.3, detune: 7 })
    }
  }
  const bell = (at, n, gain = 0.08) => {
    tone(at, { freq: midi(n), dur: 1.4, gain, wet: 1 })
    tone(at, { freq: midi(n) * 2.76, dur: 0.5, gain: gain * 0.35 })
    tone(at, { freq: midi(n) * 5.4, dur: 0.25, gain: gain * 0.15 })
  }
  const hit = (at, notes, gain = 0.1) => {
    brass(at, notes, 1.3, gain, 3600)
    sub(at, 0.55)
    taiko(at, 0.7)
    crash(at, 0.26, 2.6)
  }

  // --- Sound effects -----------------------------------------------------------------------------
  const dink = (at, k = 1) => {
    for (const [r, g] of [[1, 0.16], [1.59, 0.09], [2.39, 0.06], [3.7, 0.03]]) tone(at, { freq: 1760 * r * (0.97 + k * 0.03), dur: 0.35 / r + 0.12, gain: g * k })
    hiss(at, { type: 'highpass', freq: 4500, dur: 0.03, gain: 0.25 * k })
  }
  const wahWah = (at) => {
    ;[[311, 294], [294, 277], [277, 220]].forEach(([a, z], i) => tone(at + i * 0.28, { freq: a, freqEnd: z, type: 'sawtooth', dur: i === 2 ? 0.7 : 0.26, gain: 0.045, attack: 0.03 }))
  }
  const fall = (at, dur) => {
    tone(at, { freq: 2600, freqEnd: 420, dur, gain: 0.06, attack: 0.1 })
    hiss(at, { type: 'bandpass', freq: 300, freqEnd: 1600, q: 0.8, dur, gain: 0.32, attack: dur * 0.9, buf: brown })
  }
  const boom = (at) => {
    sub(at, 0.85)
    hiss(at, { type: 'lowpass', freq: 900, freqEnd: 120, dur: 1.4, gain: 0.7, buf: brown })
    for (let i = 0; i < 9; i++) hiss(at + 0.05 + Math.random() * 0.5, { type: 'bandpass', freq: 600 + Math.random() * 2600, q: 5, dur: 0.05, gain: 0.12 })
  }
  const ignite = (at, gain = 0.4) => {
    hiss(at, { type: 'bandpass', freq: 250, freqEnd: 1400, q: 0.9, dur: 0.7, gain, attack: 0.12, buf: brown })
    hiss(at + 0.05, { type: 'highpass', freq: 2500, dur: 0.5, gain: gain * 0.25, attack: 0.1 })
  }
  const slash = (at) => {
    hiss(at - 0.12, { type: 'bandpass', freq: 5000, freqEnd: 600, q: 2.2, dur: 0.3, gain: 0.45, attack: 0.08 })
    for (const r of [1, 1.47, 2.13, 3.3]) tone(at, { freq: 880 * r, dur: 1.2 / r + 0.3, gain: 0.05, wet: 1 })
    hiss(at, { type: 'highpass', freq: 6500, dur: 1.2, gain: 0.12 }) // molten hiss
    boom(at + 0.02)
  }
  const launch = (at) => {
    boom(at)
    hiss(at, { type: 'bandpass', freq: 200, freqEnd: 3200, q: 0.7, dur: 1.9, gain: 0.5, attack: 0.05, buf: brown })
    tone(at, { freq: 180, freqEnd: 1400, type: 'sawtooth', dur: 1.6, gain: 0.03, attack: 0.1 })
  }
  // Continuous roar of the burning sword, automated over the whole scene.
  function roar(points) {
    const s = ctx.createBufferSource()
    s.buffer = brown
    s.loop = true
    const f = ctx.createBiquadFilter()
    f.type = 'lowpass'
    f.frequency.value = 650
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, T(0))
    for (const [t, v] of points) g.gain.linearRampToValueAtTime(v, T(t))
    s.connect(f).connect(g).connect(out)
    s.start(T(points[0][0]))
    s.stop(T(points[points.length - 1][0]) + 0.1)
    // Crackle pops riding the roar.
    for (let i = 0; i < 70; i++) {
      const t = points[0][0] + Math.random() * (points[points.length - 1][0] - points[0][0])
      hiss(T(t), { type: 'bandpass', freq: 1500 + Math.random() * 4000, q: 6, dur: 0.02, gain: 0.05 })
    }
  }
  // Deep gibberish voice: a sawtooth at a low pitch through two vowel formants.
  const VOWELS = { a: [730, 1090], e: [530, 1840], i: [390, 1990], o: [570, 840], u: [440, 1020], y: [400, 1900] }
  function syllable(at, vowel, pitch, dur) {
    const [f1, f2] = VOWELS[vowel] ?? VOWELS.a
    const o = ctx.createOscillator()
    o.type = 'sawtooth'
    o.frequency.setValueAtTime(pitch * 1.06, at)
    o.frequency.exponentialRampToValueAtTime(pitch * 0.94, at + dur)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, at)
    g.gain.exponentialRampToValueAtTime(0.34, at + 0.025)
    g.gain.setTargetAtTime(0.0001, at + dur * 0.7, dur * 0.18)
    for (const [f, q, k] of [[f1, 7, 1], [f2, 9, 0.55]]) {
      const bp = ctx.createBiquadFilter()
      bp.type = 'bandpass'
      bp.frequency.value = f * 0.85
      bp.Q.value = q
      const kg = ctx.createGain()
      kg.gain.value = k
      o.connect(bp).connect(kg).connect(g)
    }
    g.connect(out)
    g.connect(send)
    o.start(at)
    o.stop(at + dur + 0.3)
  }
  function speak(line) {
    // One syllable per vowel group of each word, at the moment the typewriter shows it.
    const words = [...line.text.matchAll(/[A-Za-z']+/g)]
    words.forEach((m, wi) => {
      const groups = m[0].toLowerCase().match(/[aeiouy]+/g) ?? ['a']
      const start = line.at + m.index / line.rate
      const span = m[0].length / line.rate
      groups.forEach((v, gi) => {
        const last = wi === words.length - 1
        const pitch = (last ? 78 : 92) + Math.sin(wi * 1.7) * 6
        syllable(T(start + (gi * span) / groups.length), v[0], pitch, Math.max(0.12, span / groups.length + 0.05))
      })
    })
  }

  // --- The score -------------------------------------------------------------------------------
  function schedule() {
    const q = 0.3 // eighth at 100 bpm
    // Playful opening motif (C minor pentatonic plucks).
    const motif = [67, 72, 75, 74, 72, 67, 70, 72, 67, 72, 75, 77, 75, 72, 70, 0]
    motif.forEach((n, i) => n && pluck(T(0.2 + i * q * 0.85), n, 0.075))
    for (let i = 0; i < 12; i++) hiss(T(0.2 + i * q * 0.85), { type: 'highpass', freq: 7000, dur: 0.04, gain: 0.03 })
    dink(T(0.82), 0.8)
    dink(T(2.12), 1)
    dink(T(3.22), 1.1)
    wahWah(T(3.45))

    // The fall and the impact.
    fall(T(4.35), 0.9)
    tone(T(4.4), { freq: 55, dur: 0.85, gain: 0.12, attack: 0.8 })
    hit(T(5.25), [36, 48, 55, 60, 63], 0.11)
    boom(T(5.25))

    // Heroic ostinato with taiko and a brass progression.
    const chords = [[48, 55, 60, 63], [44, 51, 56, 60], [51, 55, 58, 63], [46, 53, 58, 62]]
    chords.forEach((c, i) => brass(T(5.9 + i * 0.93), c, 1.0, 0.055))
    for (let i = 0; i < 12; i++) {
      const at = T(5.9 + i * q)
      if (i % 2 === 0) taiko(at, i % 4 === 0 ? 0.5 : 0.32)
      else snare(at, 0.07)
    }
    for (let i = 0; i < 24; i++) tone(T(5.9 + i * q * 0.5), { freq: midi([36, 36, 43, 36][i % 4]), type: 'sawtooth', dur: 0.12, gain: 0.04 })
    ignite(T(6.0), 0.3)

    // The power-up build.
    brass(T(9.6), [44, 51, 56, 60, 63], 1.25, 0.05)
    brass(T(10.85), [46, 53, 58, 62, 65], 1.25, 0.06)
    brass(T(12.0), [48, 55, 60, 63, 67, 72], 1.2, 0.075, 3200)
    tone(T(9.6), { freq: 110, freqEnd: 880, type: 'sawtooth', dur: 2.45, gain: 0.035, attack: 2.3 })
    swell(T(9.7), 2.3, 0.16)
    ignite(T(9.85), 0.5)
    for (let i = 0; i < 26; i++) {
      const p = i / 26
      const at = T(9.7 + (1 - Math.pow(1 - p, 1.6)) * 2.25)
      ;(i % 3 === 0 ? taiko : snare)(at, i % 3 === 0 ? 0.25 + p * 0.3 : 0.05 + p * 0.1)
    }
    for (let i = 0; i < 40; i++) tone(T(10.0 + i * 0.05), { freq: 1800 + i * 40, type: 'square', dur: 0.02, gain: 0.012 }) // counter ticks
    for (const [i, n] of [84, 88, 91, 96].entries()) bell(T(12.0 + i * 0.05), n, 0.06)
    hiss(T(12.0), { type: 'highpass', freq: 7000, dur: 0.9, gain: 0.08, attack: 0.02 })

    // The slash.
    taiko(T(12.75), 0.35)
    taiko(T(12.95), 0.45)
    swell(T(12.6), 0.62, 0.12)
    slash(T(13.25))
    hit(T(13.25), [36, 43, 48, 55, 60, 63], 0.1)
    tone(T(13.3), { freq: 65, dur: 2.2, gain: 0.08, attack: 0.3 })

    // Speech bed.
    const bed = [[48, 55, 63], [44, 56, 63], [41, 56, 60], [43, 55, 62]]
    bed.forEach((c, i) => pad(T(15.6 + i * 1.35), c, 1.5, 0.035))
    for (let i = 0; i < 4; i++) {
      kick(T(15.8 + i * 1.35), 0.16)
      kick(T(16.05 + i * 1.35), 0.11)
    }
    for (const line of LINES) speak(line)

    // The launch.
    swell(T(20.9), 0.6, 0.18)
    tone(T(20.95), { freq: 60, freqEnd: 90, dur: 0.55, gain: 0.12, attack: 0.5 })
    launch(T(21.45))
    hit(T(21.45), [39, 51, 55, 58, 63], 0.1)
    brass(T(22.35), [41, 53, 57, 60, 65], 0.95, 0.06)
    for (let i = 0; i < 6; i++) taiko(T(21.45 + i * 0.3), 0.3)

    // Resolution: bright C major, bells climbing.
    brass(T(23.3), [36, 48, 52, 55, 60, 64], 2.6, 0.06, 2800)
    pad(T(23.3), [60, 64, 67, 72], 3.8, 0.04)
    ;[72, 76, 79, 84, 88, 91].forEach((n, i) => bell(T(23.4 + i * 0.16), n, 0.05))
    crash(T(23.3), 0.12, 2.8)
    kick(T(23.3), 0.4)

    // The sword's fire, under everything from the landing to the launch.
    roar([[4.6, 0.0001], [5.3, 0.16], [9.6, 0.14], [10.2, 0.32], [12.6, 0.3], [13.6, 0.2], [15.6, 0.08], [21.0, 0.08], [21.5, 0.3], [23.0, 0.0001]])
  }

  return {
    // Schedules everything with the timeline at `from` seconds now.
    start(from = 0) {
      t0 = ctx.currentTime + 0.05 - from
      schedule()
    },
    // Timeline seconds by the audio clock.
    time: () => ctx.currentTime - t0,
    running: () => ctx.state === 'running',
    // Fades the whole score out (skip / end) and lets it be collected.
    stop(fade = 0.4) {
      const now = ctx.currentTime
      out.gain.cancelScheduledValues(now)
      out.gain.setValueAtTime(out.gain.value, now)
      out.gain.linearRampToValueAtTime(0.0001, now + fade)
      setTimeout(() => {
        try {
          out.disconnect()
          verbLp.disconnect()
        } catch {
          // Already gone.
        }
      }, fade * 1000 + 200)
    },
  }
}

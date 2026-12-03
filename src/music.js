// Background music for the Settings "Music" toggle: a soft synthesized loop (no files). A pad
// chord per bar plus a plucked pentatonic melody, scheduled a little ahead with Web Audio. It
// starts on the first user gesture (browsers block audio until then) and only runs while enabled.
import { MUSIC } from './config.js'

let ctx = null
let out = null
let enabled = true
let portal = 1 // the portal's volume sliders, 1 = default
let adPlaying = false
const level = () => (enabled && !adPlaying ? MUSIC.volume * portal : 0)
let timer = 0
let nextTime = 0
let step = 0

const midi = (n) => 440 * Math.pow(2, (n - 69) / 12)

function start() {
  if (ctx) return
  const AC = window.AudioContext || window.webkitAudioContext
  if (!AC) return
  ctx = new AC()
  out = ctx.createGain()
  out.gain.value = level()
  const lp = ctx.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.value = 2600
  out.connect(lp).connect(ctx.destination)
}

function note(freq, at, dur, { type = 'triangle', gain = 0.2, attack = 0.01 } = {}) {
  const o = ctx.createOscillator()
  const g = ctx.createGain()
  o.type = type
  o.frequency.value = freq
  g.gain.setValueAtTime(0, at)
  g.gain.linearRampToValueAtTime(gain, at + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur)
  o.connect(g).connect(out)
  o.start(at)
  o.stop(at + dur + 0.05)
}

// One eighth note per step; a bar is 8 steps.
function schedule() {
  if (!ctx || !enabled) return
  const eighth = 60 / MUSIC.bpm / 2
  while (nextTime < ctx.currentTime + 0.3) {
    const bar = Math.floor(step / 8) % MUSIC.chords.length
    const chord = MUSIC.chords[bar]
    if (step % 8 === 0) for (const n of chord) note(midi(n), nextTime, eighth * 8.2, { type: 'sine', gain: 0.07, attack: 0.25 })
    if (step % 8 === 0) note(midi(chord[0] - 12), nextTime, eighth * 3, { type: 'triangle', gain: 0.16 })
    if (step % 8 === 4) note(midi(chord[0] - 12), nextTime, eighth * 3, { type: 'triangle', gain: 0.12 })
    const m = MUSIC.melody[step % MUSIC.melody.length]
    if (m) note(midi(m), nextTime, eighth * 1.8, { type: 'triangle', gain: 0.09 })
    nextTime += eighth
    step++
  }
}

function run() {
  if (timer || !ctx) return
  nextTime = ctx.currentTime + 0.1
  timer = setInterval(schedule, 100)
}
function stop() {
  clearInterval(timer)
  timer = 0
}

export function setPortalVolume(k) {
  portal = k
  out?.gain.setTargetAtTime(level(), ctx.currentTime, 0.1)
}
export function setAdMute(on) {
  adPlaying = on
  out?.gain.setTargetAtTime(level(), ctx.currentTime, 0.05)
}
export function setEnabled(on) {
  enabled = on
  if (!ctx) return
  out.gain.setTargetAtTime(level(), ctx.currentTime, 0.3)
  if (on) run()
  else setTimeout(() => !enabled && stop(), 600)
}

function unlock() {
  start()
  if (ctx?.state === 'suspended') ctx.resume()
  if (enabled) run()
}
for (const evt of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(evt, unlock, { passive: true })
// A hidden tab keeps its timers slow: stop scheduling and pick up again on return.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stop()
  else if (enabled && ctx) run()
})

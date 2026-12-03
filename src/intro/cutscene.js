// The first-time intro cutscene (~27 s, skippable). Story, shot by shot:
//   A/B  the new player chops a steel block with the Butter Knife: DINK, DINK, DINK. 0°.
//   C    a fireball drops out of the sky into the flower bed: a giant smith with a burning katana.
//   D    low hero angle: he flexes and looks down at the little guy.
//   E    he raises the sword; the heat counter rockets to 999,999,999°.
//   F    one flat cut: the steel block shears in half, molten at the seam.
//   G    "Heat your knife up... to be strong like me."
//   H    he crouches and blasts off into the sky on a beam of light.
//   I    the player looks at their knife, turns to the heat lane; the camera settles into the
//        chase cam and the HUD comes back.
// It plays once per player: state.introSeen is part of the backend save (net.js SAVED).
// main.js: intro.begin() after the first frame; each frame intro.update(dt) and, while
// intro.ownsCamera, intro.applyCamera(camera) instead of the chase cam (intro.blend(camera)
// after it during the hand-off).
import { MathUtils, PointLight, Quaternion, Vector3 } from 'three'
import './intro.css'
import { CAMERA } from '../config.js'
import { emit, on, save, state } from '../state.js'
import { player, resetPlayer } from '../player.js'
import { inputState, setInputGate } from '../input.js'
import { setMode } from '../modes.js'
import { unlock as unlockAudio, running as audioRunning } from '../audio.js'
import { setEnabled as setMusic } from '../music.js'
import { net } from '../net.js'
import { ICON } from '../hud/icons.js'
import { buildBrute, mixPose, POSES } from './brute.js'
import { BLOCK, buildStage } from './stage.js'
import { createScore } from './score.js'
import { BEATS as K, LINES } from './timeline.js'

// --- Staging (world metres; the plaza's north path, flower bed to the east) -------------------
const BLOCK_AT = new Vector3(0, 0, -15.2)
const PLAYER_AT = new Vector3(-0.3, 0.05, -13.5)
const LAND_AT = new Vector3(8.6, 0, -17.2)
const STAND_AT = new Vector3(4.1, 0, -14.6)
const SKY_FROM = new Vector3(34, 85, -52)
const WEST = -Math.PI / 2 // facing toward the heat lane (-X)
const NORTH = Math.PI
const yawTo = (from, to) => Math.atan2(to.x - from.x, to.z - from.z)
const DECIDE_WAIT = 3.5 // s at most to wait for the save before deciding

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)
const smooth = (t) => t * t * (3 - 2 * t)
const span = (t, a, b) => clamp01((t - a) / (b - a)) // 0..1 progress through [a, b]
const ease = (t, a, b) => smooth(span(t, a, b))
const easeOut = (t, a, b) => 1 - Math.pow(1 - span(t, a, b), 3)
const lerpAngle = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t

export function createIntro({ scene, camera, particles, game }) {
  let phase = 'off' // off | deciding | title | play | handoff | done
  let beganAt = 0
  let t = 0 // timeline seconds
  let score = null
  let stage = null
  let brute = null
  let light = null
  const fired = new Set()
  const once = (key, at) => t >= at && !fired.has(key) && fired.add(key)
  const reduced = () => !!state.settings?.reducedMotion
  const coarse = matchMedia('(pointer: coarse)').matches

  // --- Overlay ---------------------------------------------------------------------------------
  const ui = document.createElement('div')
  ui.className = 'hki'
  ui.innerHTML = `
    <div class="hki-vignette"></div>
    <div class="hki-bar top"></div><div class="hki-bar bottom"></div>
    <div class="hki-heat"><span class="hki-icon">${ICON.flame}</span><span class="hki-o hki-num" data-t="0°">0°</span></div>
    <svg class="hki-arrow" viewBox="0 0 64 64"><path d="M32 4L58 32H42V60H22V32H6z" fill="#ffd23a" stroke="#4a2a00" stroke-width="4" stroke-linejoin="round"/></svg>
    <div class="hki-sub"><div></div><div></div></div>
    <div class="hki-flash"></div>
    <div class="hki-curtain"></div>
    <div class="hki-title"><h1><span class="hki-o" data-t="HEAT A KNIFE">HEAT A KNIFE</span></h1><p><span class="hki-o" data-t="${coarse ? 'Tap' : 'Click'} to start">${coarse ? 'Tap' : 'Click'} to start</span></p></div>
    <button class="hki-skip" type="button">${coarse ? 'Tap to skip' : 'Skip  ▸▸'}</button>`
  document.body.appendChild(ui)
  const $ = (s) => ui.querySelector(s)
  const curtain = $('.hki-curtain')
  const flashEl = $('.hki-flash')
  const heatEl = $('.hki-heat')
  const numEl = $('.hki-num')
  const arrowEl = $('.hki-arrow')
  const subEls = [...ui.querySelectorAll('.hki-sub > div')]
  const titleEl = $('.hki-title')
  const skipEl = $('.hki-skip')
  ui.style.display = 'none'

  let curtainTo = 0
  let curtainNow = 0
  let curtainRate = 2
  const fadeCurtain = (to, seconds) => {
    curtainTo = to
    curtainRate = 1 / Math.max(0.01, seconds)
  }
  let flash = 0
  const doFlash = (k) => (flash = Math.max(flash, reduced() ? k * 0.35 : k))
  let shake = 0
  const doShake = (k) => (shake = Math.max(shake, reduced() ? 0 : k))

  function setNum(text) {
    if (numEl.textContent === text) return
    numEl.textContent = text
    numEl.dataset.t = text
  }
  function setSub(i, text) {
    const el = subEls[i]
    if (el.dataset.t === text) return
    el.dataset.t = text
    el.innerHTML = text ? `<span class="hki-o" data-t="${text}">${text}</span>` : ''
  }
  const tmpV = new Vector3()
  function popWord(word, world) {
    tmpV.copy(world).project(camera)
    if (tmpV.z > 1) return
    const el = document.createElement('div')
    el.className = 'hki-dink'
    el.innerHTML = `<span class="hki-o" data-t="${word}">${word}</span>`
    el.style.left = `${(tmpV.x * 0.5 + 0.5) * 100}%`
    el.style.top = `${(-tmpV.y * 0.5 + 0.5) * 100}%`
    ui.appendChild(el)
    setTimeout(() => el.remove(), 1000)
  }

  // --- Deciding + starting -----------------------------------------------------------------------
  // Called once the world has drawn. Holds a black curtain until the save says whether this
  // player has seen the intro (or DECIDE_WAIT passes), then plays it or fades into the game.
  function begin() {
    if (phase !== 'off') return
    phase = 'deciding'
    beganAt = performance.now()
    ui.style.display = ''
    curtainNow = curtainTo = 1
    curtain.style.opacity = '1'
  }
  on('loaded', () => {
    if (phase === 'deciding') decide()
    else if ((phase === 'title' || phase === 'play') && state.introSeen) skip() // the save says it's been seen
  })

  function decide() {
    if (state.introSeen) {
      phase = 'done'
      fadeCurtain(0, 0.6)
      setTimeout(teardownUi, 900)
      return
    }
    setup()
    if (audioRunning()) startPlay()
    else {
      phase = 'title'
      fadeCurtain(0.35, 0.6)
      titleEl.classList.add('on')
    }
  }
  // (No stopPropagation: audio.js and music.js unlock on this same gesture.)
  const onTitle = () => {
    if (phase !== 'title') return
    unlockAudio()
    titleEl.classList.remove('on')
    startPlay()
  }
  titleEl.addEventListener('pointerdown', onTitle)
  skipEl.addEventListener('pointerdown', (e) => {
    e.stopPropagation()
    skip()
  })
  const onKeyDown = (e) => {
    if (phase === 'title' && (e.code === 'Space' || e.code === 'Enter')) onTitle(e)
    else if (phase === 'play' && (e.code === 'Space' || e.code === 'Enter') && t > 1) skip()
  }
  window.addEventListener('keydown', onKeyDown)

  // Builds the set, places the player and takes over the screen (behind the curtain / title).
  function setup() {
    document.body.classList.add('hki-cine')
    setInputGate(() => phase !== 'done' && phase !== 'off')
    setMode('character')
    game.setCinematic(true)
    setMusic(false)
    stage = buildStage(scene)
    stage.block.position.copy(BLOCK_AT)
    stage.flowers.position.copy(LAND_AT)
    brute = buildBrute()
    brute.root.visible = false
    scene.add(brute.root)
    light = new PointLight('#ff9a3a', 0, 22, 1.6)
    scene.add(light)
    resetPlayer(PLAYER_AT, NORTH)
    ui.classList.add('bars')
    t = 0
    stage.shafts.visible = false
    updateScene(0, 0)
    shoot(0)
  }

  function startPlay() {
    phase = 'play'
    t = 0
    fired.clear()
    score = audioRunning() ? createScore() : null
    score?.start(0)
    fadeCurtain(0, 0.9)
    setTimeout(() => phase === 'play' && skipEl.classList.add('on'), 1200)
  }

  // Skip: a quick fade to black, then the same clean-up as the natural ending.
  let skipping = false
  function skip() {
    if (skipping || (phase !== 'play' && phase !== 'title')) return
    skipping = true
    skipEl.classList.remove('on')
    titleEl.classList.remove('on')
    score?.stop(0.35)
    fadeCurtain(1, 0.3)
    setTimeout(() => {
      // Land the player facing the heat lane, as the full intro would.
      resetPlayer(PLAYER_AT, WEST)
      finish()
      fadeCurtain(0, 0.7)
    }, 360)
  }

  function finish() {
    if (phase === 'done') return
    phase = 'done'
    state.introSeen = true
    emit('changed')
    save()
    score?.stop(0.8)
    score = null
    game.setCinematic(false)
    game.arm.inspect = 0
    game.arm.headX = game.arm.headY = 0
    setMusic(state.settings?.music !== false)
    document.body.classList.remove('hki-cine')
    ui.classList.remove('bars')
    skipEl.classList.remove('on')
    heatEl.classList.remove('on', 'cold', 'pop')
    arrowEl.classList.remove('on')
    setSub(0, '')
    setSub(1, '')
    if (brute) {
      scene.remove(brute.root)
      brute.root.traverse((o) => o.geometry?.dispose?.())
      brute = null
    }
    if (light) {
      scene.remove(light)
      light.dispose()
      light = null
    }
    stage?.dispose()
    stage = null
    setTimeout(teardownUi, 1500)
  }
  function teardownUi() {
    if (phase === 'done') ui.style.display = 'none'
  }

  // --- Actors ------------------------------------------------------------------------------------
  const pose = {}
  const brutePos = new Vector3()
  let bruteYaw = 0
  let slashAng = -2.3

  function posePlayer() {
    const a = game.arm
    // Facing: at the block, then toward the giant, then back to the knife, then the heat lane.
    let f = NORTH
    if (t > K.land) f = lerpAngle(NORTH, yawTo(PLAYER_AT, LAND_AT), easeOut(t, K.land, K.land + 0.45))
    if (t > K.hero) f = yawTo(PLAYER_AT, STAND_AT)
    if (t > K.turn) f = lerpAngle(yawTo(PLAYER_AT, STAND_AT), WEST, ease(t, K.turn, K.turn + 0.9))
    player.facing = f
    // Head: looks up at the giant, way up at the launch, down at the knife.
    let hx = 0
    if (t > K.land && t < K.resolve) hx = -0.35
    if (t > K.launch && t < K.resolve) hx = -0.35 - 0.5 * ease(t, K.launch, K.launch + 0.8)
    if (t > K.resolve && t < K.turn + 0.4) hx = 0.45 * ease(t, K.resolve, K.resolve + 0.6) * (1 - ease(t, K.turn, K.turn + 0.4))
    a.headX = hx
    a.headY = 0
    a.inspect = t > K.resolve ? ease(t, K.resolve + 0.1, K.resolve + 0.8) * (1 - ease(t, K.turn + 0.3, K.turn + 1.1)) : 0
    // Chop attempts (the swing hits ~0.22 s in).
    for (const at of K.dinks) if (once(`swing${at}`, at - 0.22)) game.swing()
  }

  function poseBrute(time) {
    const b = brute
    b.root.visible = t >= K.fallStart && t < K.resolve
    if (!b.root.visible) return
    let blaze = 1
    let p
    if (t < K.land) {
      // Falling out of the sky, accelerating.
      const u = span(t, K.fallStart, K.land)
      brutePos.lerpVectors(SKY_FROM, LAND_AT, u * u)
      bruteYaw = yawTo(LAND_AT, PLAYER_AT)
      p = mixPose(POSES.dive, POSES.dive, 0, pose)
      blaze = 1.4
    } else if (t < K.hero) {
      brutePos.copy(LAND_AT)
      bruteYaw = yawTo(LAND_AT, PLAYER_AT)
      const impact = Math.max(0, 1 - (t - K.land) / 0.18) // squash on touch-down
      p = mixPose(POSES.land, POSES.stand, ease(t, K.land + 0.75, K.land + 1.7), pose)
      p.drop += impact * 0.25
    } else if (t < K.power) {
      brutePos.copy(STAND_AT)
      bruteYaw = yawTo(STAND_AT, PLAYER_AT) + 0.15
      p = mixPose(POSES.stand, POSES.flex, ease(t, K.hero + 0.15, K.hero + 0.75), pose)
    } else if (t < K.slashShot) {
      brutePos.copy(STAND_AT)
      bruteYaw = yawTo(STAND_AT, PLAYER_AT) + 0.15
      p = mixPose(POSES.flex, POSES.raise, ease(t, K.power + 0.1, K.power + 0.65), pose)
      p.shR[0] += Math.sin(time * 40) * 0.012 * span(t, K.power + 0.6, K.counterMax) // straining
      blaze = 1 + 1.6 * ease(t, K.power + 0.25, K.power + 0.9)
    } else if (t < K.speech) {
      brutePos.copy(STAND_AT)
      const toBlock = yawTo(STAND_AT, BLOCK_AT)
      if (t < K.slash - 0.12) {
        p = mixPose(POSES.raise, POSES.windup, ease(t, K.slashShot, K.slash - 0.15), pose)
        bruteYaw = lerpAngle(yawTo(STAND_AT, PLAYER_AT) + 0.15, toBlock, ease(t, K.slashShot, K.slash - 0.2))
      } else if (t < K.slash + 1.2) {
        const k = easeOut(t, K.slash - 0.12, K.slash + 0.1)
        p = mixPose(POSES.windup, POSES.slash, k, pose)
        // The blade sweeps flat from behind his right to across his left.
        slashAng = -2.3 + 3.75 * k
        p.aim = p.aim ?? [0, 0, 0]
        p.aim[0] = Math.sin(slashAng)
        p.aim[1] = -0.2
        p.aim[2] = Math.cos(slashAng)
        bruteYaw = toBlock
      } else {
        p = mixPose(POSES.slash, POSES.stand, ease(t, K.slash + 1.2, K.speech - 0.2), pose)
        bruteYaw = lerpAngle(toBlock, yawTo(STAND_AT, PLAYER_AT), ease(t, K.slash + 1.3, K.speech - 0.2))
      }
      blaze = t < K.slash ? 2.2 : 1 + 1.2 * Math.exp(-(t - K.slash) * 3)
    } else if (t < K.crouch) {
      brutePos.copy(STAND_AT)
      bruteYaw = yawTo(STAND_AT, PLAYER_AT)
      const k = ease(t, K.speech + 0.25, K.speech + 0.8) * (1 - ease(t, K.crouch - 1.1, K.crouch - 0.5))
      p = mixPose(POSES.stand, POSES.point, k, pose)
      // Nods with the words.
      p.neck = p.neck ?? [0, 0, 0]
      if (t > LINES[0].at && t < LINES[1].at + 1.6) p.neck[0] += Math.abs(Math.sin((t - LINES[0].at) * 7)) * 0.08
    } else if (t < K.launch) {
      brutePos.copy(STAND_AT)
      bruteYaw = yawTo(STAND_AT, PLAYER_AT)
      p = mixPose(POSES.stand, POSES.crouch, easeOut(t, K.crouch, K.launch - 0.05), pose)
      blaze = 1.4
    } else {
      const tau = t - K.launch
      brutePos.set(STAND_AT.x, 22 * tau + 34 * tau * tau, STAND_AT.z)
      bruteYaw = yawTo(STAND_AT, PLAYER_AT) + tau * 2.5
      p = mixPose(POSES.crouch, POSES.launch, easeOut(t, K.launch, K.launch + 0.18), pose)
      blaze = 2.2
    }
    // Breathing.
    if (t > K.land + 1.5) {
      const br = Math.sin(time * 2.2) * 0.025
      p.chest = p.chest ?? [0, 0, 0]
      p.chest[0] -= br
    }
    b.root.position.copy(brutePos)
    b.root.rotation.y = bruteYaw
    b.apply(p)
    b.setBlaze(blaze, time)
    b.root.updateMatrixWorld(true)
    // Embers off the blade, a glow on everything near it.
    const mid = b.bladePoint(0.5)
    light.position.copy(mid)
    light.intensity = (5 + blaze * 6) * (0.9 + Math.sin(time * 23) * 0.1)
    const n = blaze > 1.5 ? 3 : 1
    for (let i = 0; i < n; i++) {
      const q = b.bladePoint(Math.random())
      particles.emit('ember', q.x, q.y, q.z, 1, { exact: true, scale: 1.4 })
      if (blaze > 1.5 && Math.random() < 0.6) particles.emit('fire', q.x, q.y, q.z, 1, { exact: true, scale: 0.7 })
    }
  }

  // --- Events + effects -------------------------------------------------------------------------
  function events(time) {
    const knife = game.heldKnife()
    K.dinks.forEach((at, i) => {
      if (once(`dink${i}`, at) && knife) {
        knife.getWorldPosition(tmpV)
        tmpV.lerp(BLOCK_AT, 0.35)
        tmpV.y = Math.max(tmpV.y, 0.8)
        particles.emit('spark', tmpV.x, tmpV.y, tmpV.z, 5 + i * 3, { exact: true, spread: 3, scale: 0.45, c0: '#ffffff', c1: '#8ac8ff' })
        popWord(i === 2 ? 'DINK!!' : 'DINK!', tmpV)
        doShake(0.04 + i * 0.02)
      }
    })
    // The cold readout under the close-up.
    if (once('cold', 2.6)) {
      setNum('0°')
      heatEl.classList.add('cold', 'on')
    }
    if (once('coldOff', K.fallStart - 0.1)) heatEl.classList.remove('on')

    // Falling: a comet of fire and smoke.
    if (t > K.fallStart && t < K.land) {
      particles.emit('fire', brutePos.x, brutePos.y + 2.5, brutePos.z, 4, { exact: true, scale: 2.4, spread: 1 })
      particles.emit('smoke', brutePos.x, brutePos.y + 3, brutePos.z, 1, { exact: true, scale: 2 })
    }
    if (once('land', K.land)) {
      const { x, z } = LAND_AT
      doShake(0.7)
      doFlash(0.45)
      particles.emit('glow', x, 0.6, z, 1, { exact: true, scale: 3 })
      particles.emit('spark', x, 0.4, z, 40, { spread: 9 })
      particles.emit('dust', x, 0.3, z, 40, { area: 4, spread: 7, scale: 2 })
      particles.emit('smoke', x, 0.4, z, 16, { area: 3, spread: 3, scale: 2.2 })
      for (const f of stage.flowerList) {
        const d = f.position.length()
        f.userData.squash = d < 4.2 ? 1 : 0
        f.userData.lean = d < 7.5 ? (7.5 - d) / 7.5 : 0
        particles.emit('crumb', f.position.x + x, 1.2, f.position.z + z, 3, { exact: true, c0: f.userData.color, c1: f.userData.color, spread: 7, scale: 0.8 })
      }
      for (let i = 0; i < 30; i++) {
        const a = Math.random() * Math.PI * 2
        particles.emit('crumb', x + Math.cos(a) * 2, 0.5, z + Math.sin(a) * 2, 1, { exact: true, c0: ['#ff7ab8', '#ffd23a', '#ffffff', '#ff5aa8'][i % 4], c1: '#ffffff', vx: Math.cos(a) * 6, vz: Math.sin(a) * 6, scale: 0.6 })
      }
      ringAt(LAND_AT, 0.05)
    }
    if (once('shafts', K.hero)) stage.shafts.visible = true

    // The power-up and the counter.
    if (once('heatOn', K.counterStart)) {
      heatEl.classList.remove('cold')
      heatEl.classList.add('on')
      arrowEl.classList.add('on')
    }
    if (t >= K.counterStart && t < K.slashShot + 0.3) {
      const u = span(t, K.counterStart, K.counterMax)
      const v = Math.round(999999999 * Math.pow(u, 3.2))
      setNum(`${v.toLocaleString('en-US')}°`)
    }
    if (once('heatMax', K.counterMax)) {
      heatEl.classList.remove('pop')
      void heatEl.offsetWidth
      heatEl.classList.add('pop')
      const tip = brute.bladePoint(1)
      particles.emit('star', tip.x, tip.y, tip.z, 30, { exact: true, spread: 8, c0: '#ffffff', c1: '#ffd23a' })
      particles.emit('glow', tip.x, tip.y, tip.z, 1, { exact: true, scale: 4 })
      doFlash(0.25)
      doShake(0.15)
    }
    if (once('heatOff', K.slashShot + 0.3)) {
      heatEl.classList.remove('on', 'pop')
      arrowEl.classList.remove('on')
    }

    // The slash.
    const B = BLOCK_AT
    if (t > K.slash - 0.2 && t < K.slash + 0.35) {
      stage.arc.visible = t > K.slash - 0.12
      stage.arc.position.set(STAND_AT.x, BLOCK.cutY + 0.12, STAND_AT.z)
      stage.arc.rotation.set(0, yawTo(STAND_AT, B), 0)
      stage.arcMat.uniforms.uSweep.value = stage.arcAlong(slashAng) + 0.04
      stage.arcMat.uniforms.uAlpha.value = 1 - span(t, K.slash + 0.08, K.slash + 0.35)
    } else stage.arc.visible = false
    if (once('slash', K.slash)) {
      doShake(0.9)
      doFlash(0.7)
      const y = BLOCK.cutY
      particles.emit('spark', B.x, y, B.z, 70, { exact: true, spread: 10, upScale: 1.4 })
      particles.emit('glow', B.x, y, B.z, 1, { exact: true, scale: 2, c0: '#fff2c0', c1: '#ff6a00' })
      particles.emit('crumb', B.x, y, B.z, 18, { exact: true, c0: '#dfe6ef', c1: '#8a96a8', spread: 7 })
      stage.upper.userData.face.visible = true
      stage.lower.userData.face.visible = true
      ringAt(new Vector3(B.x, y, B.z), 0, 6)
    }
    if (t > K.slash) {
      // Upper half jumps off the cut and settles askew; the seam cools.
      const k = t - K.slash
      const up = k < 0.25 ? easeOut(k, 0, 0.25) * 0.65 : 0.65 - 0.4 * ease(k, 0.25, 0.8)
      const slide = easeOut(k, 0, 0.8)
      stage.upper.position.set(-0.55 * slide, up, 0.25 * slide)
      stage.upper.rotation.set(0.05 * slide, 0.06 * slide, 0.09 * slide)
      stage.glowMat.emissiveIntensity = 0.4 + 3.2 * Math.exp(-k * 0.35)
      if (once('settle', K.slash + 0.7)) {
        particles.emit('spark', B.x, BLOCK.cutY + 0.1, B.z, 14, { exact: true, spread: 4 })
        doShake(0.15)
      }
      if (k < 6 && Math.random() < 0.6) {
        const edge = (Math.random() - 0.5) * BLOCK.w
        particles.emit('ember', B.x + edge, BLOCK.cutY + 0.05, B.z + (Math.random() < 0.5 ? -1 : 1) * BLOCK.d * 0.5, 1, { exact: true, upScale: 0.3 })
      }
      if (k < 4 && Math.random() < 0.15) particles.emit('smoke', B.x, BLOCK.cutY + 0.3, B.z, 1, { exact: true, scale: 0.8 })
    } else if (stage) {
      stage.upper.position.set(0, 0, 0)
      stage.upper.rotation.set(0, 0, 0)
    }

    // Subtitles: typewriter.
    LINES.forEach((line, i) => {
      if (t < K.speech || t > K.crouch - 0.2) return setSub(i, '')
      const n = Math.max(0, Math.min(line.text.length, Math.floor((t - line.at) * line.rate)))
      setSub(i, line.text.slice(0, n))
    })

    // Launch.
    if (t > K.crouch && t < K.launch) particles.emit('dust', STAND_AT.x, 0.2, STAND_AT.z, 1, { exact: true, area: 3, scale: 1.4 })
    if (once('launch', K.launch)) {
      doShake(0.8)
      doFlash(0.35)
      particles.emit('dust', STAND_AT.x, 0.3, STAND_AT.z, 40, { area: 3, spread: 8, scale: 2 })
      particles.emit('spark', STAND_AT.x, 0.3, STAND_AT.z, 30, { spread: 8 })
      ringAt(STAND_AT, 0.05)
    }
    if (t > K.launch && t < K.resolve + 1.2) {
      const tr = stage.trail
      tr.visible = true
      tr.position.set(STAND_AT.x, 0, STAND_AT.z)
      tr.scale.set(1, Math.max(0.1, brutePos.y + 2), 1)
      stage.trailMat.uniforms.uAlpha.value = 0.9 * (1 - span(t, K.launch + 1.0, K.resolve + 1.2))
      if (t < K.resolve) particles.emit('fire', brutePos.x, brutePos.y, brutePos.z, 3, { exact: true, scale: 2.2, vy: -8 })
    } else stage.trail.visible = false

    // Flower squash + shockwave ring.
    for (const f of stage.flowerList) {
      if (t < K.land) {
        f.scale.y = f.scale.x
        f.rotation.x = 0
        continue
      }
      const k = easeOut(t, K.land, K.land + 0.12)
      f.scale.y = f.scale.x * (1 - 0.8 * (f.userData.squash ?? 0) * k)
      f.rotation.x = -(f.userData.lean ?? 0) * 0.5 * k * (1 - 0.6 * ease(t, K.land + 0.3, K.land + 2))
    }
    if (ring.on) {
      const k = (time - ring.at) / 0.8
      if (k >= 1) {
        ring.on = false
        stage.ring.visible = false
      } else {
        const r = 1 + easeOut(k, 0, 1) * ring.size
        stage.ring.scale.set(r, r, r)
        stage.ringMat.uniforms.uAlpha.value = (1 - k) * 0.9
      }
    }
  }
  const ring = { on: false, at: 0, size: 14 }
  let clock = 0
  function ringAt(p, y, size = 14) {
    ring.on = true
    ring.at = clock
    ring.size = size
    stage.ring.visible = true
    stage.ring.position.set(p.x, (p.y ?? 0) + y + 0.1, p.z)
  }

  // --- Camera ------------------------------------------------------------------------------------
  const cam = { pos: new Vector3(), look: new Vector3(), fov: 60 }
  const a = new Vector3()
  const b = new Vector3()
  const c = new Vector3()
  const smoothLook = new Vector3()
  const fwd = (yaw, d) => tmpV.set(Math.sin(yaw) * d, 0, Math.cos(yaw) * d)
  const chase = new Vector3()

  function shoot(time) {
    const P = PLAYER_AT
    if (t < 2.6) {
      // A: over the shoulder onto the block.
      const u = ease(t, 0, 2.6)
      cam.pos.set(1.45 - u * 0.25, 2.35 - u * 0.15, -10.2 - u * 0.7)
      cam.look.set(-0.25, 1.4, -15.2)
      cam.fov = 52
    } else if (t < K.fallStart) {
      // B: close on the knife against the steel.
      const u = ease(t, 2.6, K.fallStart)
      cam.pos.set(1.95 - u * 0.2, 0.85, -12.45 - u * 0.25)
      cam.look.set(0.05, 1.05, -14.45)
      cam.fov = 50
    } else if (t < K.land) {
      // C: looking up from behind the player as the comet comes down.
      cam.pos.set(-2.2, 1.0, -9.4)
      a.copy(brutePos)
      a.y += 2
      if (t - K.fallStart < 0.05) smoothLook.copy(a)
      smoothLook.lerp(a, 0.35)
      cam.look.copy(smoothLook)
      cam.fov = 64
    } else if (t < K.hero) {
      // C2: low in the flowers behind him as he rises.
      const back = yawTo(LAND_AT, PLAYER_AT) + Math.PI
      const u = ease(t, K.land, K.hero)
      a.copy(LAND_AT).add(fwd(back + 0.55, 6.6 - u * 1.1))
      cam.pos.set(a.x, 0.55 + u * 0.25, a.z)
      cam.look.set(LAND_AT.x, 2.6 + u * 0.8, LAND_AT.z)
      cam.fov = 62
    } else if (t < K.power) {
      // D: hero angle from below, slowly circling.
      const y = yawTo(STAND_AT, P) + 0.15
      const u = ease(t, K.hero, K.power)
      a.copy(STAND_AT).add(fwd(y + 0.75 - u * 0.3, 3.7 - u * 0.4))
      cam.pos.set(a.x, 0.45, a.z)
      cam.look.set(STAND_AT.x, 4.4 + u * 0.3, STAND_AT.z)
      cam.fov = 66
    } else if (t < K.slashShot) {
      // E: from beside the block up at the burning blade.
      const u = ease(t, K.power, K.slashShot)
      cam.pos.set(-1.4 + u * 0.3, 0.9, -11.6 + u * 0.3)
      a.copy(brute.bladePoint(0.55))
      b.set(STAND_AT.x, 5, STAND_AT.z)
      cam.look.lerpVectors(b, a, ease(t, K.power, K.power + 0.8))
      cam.fov = 60 - u * 6
    } else if (t < K.speech) {
      // F: wide on the three of them for the cut.
      const u = ease(t, K.slashShot, K.speech)
      cam.pos.set(1.7, 2.6 - u * 0.2, -5.4 + u * 0.7)
      cam.look.set(1.8, 2.1, -14.8)
      cam.fov = 60
    } else if (t < K.crouch) {
      // G: on him for the speech, slow push in.
      const y = yawTo(STAND_AT, P)
      const u = ease(t, K.speech, K.crouch)
      a.copy(STAND_AT).add(fwd(y + 0.55, 5.8 - u * 1.2))
      cam.pos.set(a.x, 2.6 + u * 0.2, a.z)
      cam.look.set(STAND_AT.x, 4.5, STAND_AT.z)
      cam.fov = 56
    } else if (t < K.resolve) {
      // H: low, watching him rocket away.
      const y = yawTo(STAND_AT, P)
      a.copy(STAND_AT).add(fwd(y + 0.9, 6.6))
      cam.pos.set(a.x, 0.8, a.z)
      b.copy(brutePos)
      b.y += 3
      if (!fired.has('hcam')) {
        fired.add('hcam')
        smoothLook.copy(b)
      }
      smoothLook.lerp(b, 0.22)
      cam.look.copy(smoothLook)
      cam.fov = 60 + 10 * ease(t, K.launch, K.resolve)
    } else {
      // I: on the player and their knife, then craning round behind them toward the heat lane,
      // landing exactly where the chase camera will sit.
      const h = player.dims.height
      a.copy(P).add(fwd(yawTo(P, STAND_AT) - 0.4, 2.9)) // in front of them, a little low
      a.y = P.y + h * 0.8
      b.set(P.x, P.y + h * 0.78, P.z)
      const cp = Math.cos(CAMERA.startPitch)
      const yaw = WEST + Math.PI
      chase.set(P.x, P.y + h * CAMERA.targetHeight, P.z)
      c.set(chase.x + Math.sin(yaw) * cp * CAMERA.distance, chase.y + Math.sin(CAMERA.startPitch) * CAMERA.distance, chase.z + Math.cos(yaw) * cp * CAMERA.distance)
      const u = ease(t, K.turn, K.handoff)
      // Crane path: out to the side and up, then round behind.
      const side = Math.sin(u * Math.PI) * 3
      cam.pos.lerpVectors(a, c, u)
      cam.pos.x += side * 0.6
      cam.pos.y += side * 0.7
      cam.look.lerpVectors(b, chase, u)
      cam.fov = 50 + (CAMERA.fov - 50) * u
    }
    // Shake: decaying noise.
    if (shake > 0.001) {
      const s = shake * 0.35
      cam.pos.x += (Math.sin(time * 71) + Math.sin(time * 37)) * s
      cam.pos.y += (Math.sin(time * 83) + Math.cos(time * 29)) * s
      cam.look.x += Math.sin(time * 61) * s
    }
  }

  // --- Frame -------------------------------------------------------------------------------------
  function updateScene(dt, time) {
    if (!stage) return
    posePlayer()
    poseBrute(time)
    events(time)
  }

  const fromQ = new Quaternion()
  const fromP = new Vector3()
  const lastQ = new Quaternion()
  const lastP = new Vector3()
  let lastFov = 60
  let handoffAt = 0

  function update(dt) {
    clock += dt
    // Curtain + flash.
    curtainNow += Math.sign(curtainTo - curtainNow) * Math.min(Math.abs(curtainTo - curtainNow), curtainRate * dt)
    curtain.style.opacity = curtainNow.toFixed(3)
    flash = Math.max(0, flash - dt * 2.4)
    flashEl.style.opacity = flash.toFixed(3)
    shake *= Math.exp(-dt * 5)

    if (phase === 'deciding') {
      // Wall clock, not frame time: a slow first few frames must not stretch the black screen.
      if (state.introSeen || net.hydrated || performance.now() - beganAt > DECIDE_WAIT * 1000) decide()
      return
    }
    if (phase === 'off' || phase === 'done') return
    if (phase === 'title') {
      // Hold the opening frame behind the title card.
      inputState.move.x = inputState.move.z = 0
      updateScene(0, clock)
      shoot(clock)
      return
    }
    if (phase === 'play') {
      inputState.move.x = inputState.move.z = 0
      inputState.jump = false
      if (import.meta.env.DEV && window.__intro?.pause) {
        updateScene(0, clock)
        shoot(clock)
        return
      }
      const at = score?.running() ? score.time() : t + dt
      t = Math.max(t, Math.min(at, t + 0.5)) // follow the music, but never leap a whole shot
      updateScene(dt, clock)
      shoot(clock)
      if (t >= K.handoff && !skipping) {
        phase = 'handoff'
        handoffAt = clock
        skipEl.classList.remove('on')
        ui.classList.remove('bars')
        game.setCinematic(false)
        document.body.classList.remove('hki-cine')
      }
      return
    }
    if (phase === 'handoff') {
      t += dt
      updateScene(dt, clock)
      if (t >= K.end) finish()
    }
  }

  // While playing, the intro owns the camera.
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
  // Hand-off: the chase cam has already placed `target`; ease from the last intro frame to it.
  function blend(target) {
    if (phase !== 'handoff') return
    const w = smooth(clamp01((clock - handoffAt) / (K.end - K.handoff)))
    fromP.copy(lastP)
    fromQ.copy(lastQ)
    target.position.lerpVectors(fromP, target.position, w)
    target.quaternion.copy(fromQ.slerp(target.quaternion, w))
    const fov = MathUtils.lerp(lastFov, target.fov, w)
    if (Math.abs(target.fov - fov) > 0.01) {
      target.fov = fov
      target.updateProjectionMatrix()
    }
  }

  const api = {
    begin,
    update,
    applyCamera,
    blend,
    skip,
    get ownsCamera() {
      return phase === 'play' || phase === 'title'
    },
    get onTitle() {
      return phase === 'title'
    },
    get active() {
      return phase !== 'off' && phase !== 'done'
    },
  }
  // Dev: __intro.replay() / __intro.seek(seconds) for tuning shots.
  if (import.meta.env.DEV) {
    window.__intro = {
      api,
      seek(s) {
        t = s
        fired.clear()
        const at = { land: K.land, slash: K.slash, launch: K.launch, shafts: K.hero, heatMax: K.counterMax, settle: K.slash + 0.7 }
        for (const k in at) if (s > at[k]) fired.add(k)
        K.dinks.forEach((d, i) => s > d && fired.add(`dink${i}`) && fired.add(`swing${d}`))
        score?.stop(0.1)
        score = null
      },
      pause: false,
      // Freeze the intro at `s` seconds (starting it first if the title card is up).
      go(s) {
        if (phase === 'deciding') decide()
        if (phase === 'title') {
          titleEl.classList.remove('on')
          startPlay()
        }
        this.pause = true
        this.seek(s)
        curtainNow = curtainTo = 0
        return t
      },
      replay() {
        state.introSeen = false
        if (phase === 'done' || phase === 'off') {
          phase = 'off'
          skipping = false
          if (!ui.isConnected) document.body.appendChild(ui)
          begin()
        }
      },
      get t() {
        return t
      },
    }
  }
  return api
}

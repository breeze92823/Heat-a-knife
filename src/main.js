import { ACESFilmicToneMapping, Clock, Group, PCFSoftShadowMap, PerspectiveCamera, Quaternion, Scene, SRGBColorSpace, WebGLRenderer } from 'three'
import { CAMERA, graphicsPreset, RENDER } from './config.js'
import * as bloxity from './bloxity.js'
import { install as installInput, onKey } from './input.js'
import { installTouch } from './touch.js'
import { frameAboveHud } from './hudframe.js'
import { createPlayerBody, interpolate as interpolatePlayer, player, resetPlayer, respawn } from './player.js'
import { setCameraSensitivity, syncYawToPlayer, update as updateCamera } from './camera.js'
import { isFirstPerson, onModeChanged, toggleMode } from './modes.js'
import { bodyCount, initPhysics, stepPhysics } from './physics.js'
import { createLighting } from './lighting.js'
import { createWorld } from './world.js'
import { createPostFx } from './postfx.js'
import { setNeonBloom } from './propkit.js'
import { buildDefaultCharacter } from './avatar/character.js'
import { applyProportions } from './avatar/loader.js'
import { buildCharacter } from './avatar/look.js'
import { createEmotePlayer } from './avatar/emotes.js'
import { createRemotePlayers } from './remotePlayers.js'
import * as audio from './audio.js'
import * as music from './music.js'
import { openId } from './ui/window.js'
import { disposeAnimator, makeAnimator } from './avatar/animator.js'
import { createParticles, fxTime, setFxBloom } from './fx.js'
import { createGame } from './game.js'
import * as gameState from './state.js'
import { installUI, tickUI } from './ui/index.js'
import { eggKey } from './ui/hatch.js'
import { initNet } from './net.js'
import { createIntro } from './intro/cutscene.js'

// Boot order: Bloxity SDK -> renderer -> Rapier (async wasm) -> ground + sky + lighting,
// player body -> avatar (async, swaps in when ready) -> loop. The SDK is optional at every step.
let lighting = null
let renderer = null
let postfx = null
let particles = null

// The portal's "Show FPS".
const fps = document.createElement('div')
fps.style.cssText = 'position:fixed;right:max(8px,env(safe-area-inset-right));bottom:2px;z-index:50;font:600 12px monospace;color:#fff;text-shadow:0 0 3px #000;pointer-events:none;display:none'
document.body.appendChild(fps)
const volumes = { master_volume: 80, music_volume: 80 }

// Settings come from the portal's settings menu (or their defaults offline).
function applySetting(key, value) {
  if (key === 'camera_sensitivity') setCameraSensitivity(value)
  else if (key === 'show_fps') fps.style.display = value ? '' : 'none'
  else if (key in volumes) {
    volumes[key] = value
    audio.setPortalVolume(volumes.master_volume / 80)
    music.setPortalVolume((volumes.master_volume / 80) * (volumes.music_volume / 80))
  } else if (key === 'graphics_quality' && renderer) {
    const next = graphicsPreset(value)
    renderer.shadowMap.enabled = next.shadows
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, next.dpr))
    lighting?.setShadows(next)
    postfx?.configure(next)
    setNeonBloom(next.bloom)
    setFxBloom(next.bloom)
    particles?.setBloom(next.bloom)
    particles?.setQuality(next.particles)
    particles?.resize(window.innerHeight, renderer.getPixelRatio())
    postfx?.setSize(window.innerWidth, window.innerHeight)
  }
}
bloxity.onSetting(applySetting)
bloxity.init()

// --- Renderer ---------------------------------------------------------------
const preset = graphicsPreset(bloxity.settings.graphics_quality)
renderer = new WebGLRenderer({ antialias: preset.antialias, powerPreference: 'high-performance' })
renderer.outputColorSpace = SRGBColorSpace
renderer.localClippingEnabled = true // the slice stack's cut halves
renderer.toneMapping = ACESFilmicToneMapping
renderer.toneMappingExposure = RENDER.exposure
renderer.shadowMap.enabled = preset.shadows
renderer.shadowMap.type = PCFSoftShadowMap
renderer.setPixelRatio(Math.min(window.devicePixelRatio, preset.dpr))
document.body.appendChild(renderer.domElement)
installInput(() => bloxity.showMenu(), renderer.domElement) // Esc opens the portal menu

const scene = new Scene()
const camera = new PerspectiveCamera(CAMERA.fov, 1, CAMERA.near, CAMERA.far)
postfx = createPostFx(renderer, scene, camera)
postfx.configure(preset)

function resize() {
  renderer.setSize(window.innerWidth, window.innerHeight)
  postfx.setSize(window.innerWidth, window.innerHeight)
  camera.aspect = window.innerWidth / window.innerHeight
  camera.updateProjectionMatrix()
  particles?.resize(window.innerHeight, renderer.getPixelRatio())
}
window.addEventListener('resize', resize)
resize()

for (const key of Object.keys(bloxity.settings)) applySetting(key, bloxity.settings[key])

// --- Physics + ground + sky --------------------------------------------------
bloxity.loadingStep('Starting physics')
await initPhysics()

lighting = createLighting(scene, renderer, preset)
const world = createWorld(scene, { withSea: false }) // clouds only: hills surround the island
particles = createParticles(scene, preset.particles)
particles.setBloom(preset.bloom)
particles.resize(window.innerHeight, renderer.getPixelRatio())
setFxBloom(preset.bloom)
bloxity.loadingStep('Building the island')
const game = createGame({ scene, camera, particles }) // the island, stations, slice pit, HUD
// The first-time intro cutscene (src/intro/): starts after the first frame, once per player.
const intro = createIntro({ scene, camera, particles, game })
intro.begin() // black until the save says whether this player has seen it
installUI() // left HUD + menu windows (src/ui/)
initNet() // backend save + roster (net.js)
createPlayerBody()
syncYawToPlayer()

// --- Player avatar ----------------------------------------------------------
// The Bloxity base rig (player.glb; procedural fallback if it fails), dressed
// with the signed-in player's equipped cosmetics and body proportions. It
// rebuilds on customizer edits and sign-in/out.
const playerGroup = new Group()
scene.add(playerGroup)
let avatar = null
let animator = null
let generation = 0
let avatarReady = false
let character = null // { group, custom, dispose } (avatar/look.js)
let emote = null
const remote = createRemotePlayers(scene, particles, {
  slicer: game.slicer,
  stackBusy: () => game.dive.active || game.slicer.active || game.rare.active, // the local player's slice owns the layers
})

function setAvatar(next) {
  if (avatar) playerGroup.remove(avatar)
  disposeAnimator(animator)
  character?.dispose()
  character = next
  avatar = next.group
  playerGroup.add(avatar)
  emote = createEmotePlayer(avatar) // before anything poses the rig
  animator = makeAnimator(avatar)
  game.setAvatar(avatar, animator)
}

setAvatar({ group: buildDefaultCharacter(), custom: false, dispose() {} }) // visible immediately; replaced once the rig loads

async function loadAvatar() {
  // The SDK fires twice per change (optimistic + confirmed); only the newest load may land.
  const mine = ++generation
  try {
    const next = await buildCharacter(bloxity.localLook(), { skinTextureUrl: bloxity.getSkinTextureUrl() })
    if (mine !== generation) return next.dispose()
    setAvatar(next)
  } finally {
    if (mine === generation) avatarReady = true
  }
}

let signedIn = null
bloxity.subscribeAuth((s) => {
  const now = s.user ? String(s.user._id ?? s.user.username) : `guest:${s.guest?.username ?? ''}`
  if (now !== signedIn) {
    signedIn = now
    loadAvatar() // also runs once at start to swap in the real rig
  }
})
bloxity.onAvatarChanged(loadAvatar)
bloxity.onProportionsChanged(() => {
  if (!character.custom) applyProportions(avatar, bloxity.getProportions())
})
bloxity.onRespawnRequest(respawn)
bloxity.onEmote((id) => (id ? emote.play(id) : emote.stop()))
bloxity.onChat((message) => {
  const target = message.isLocalPlayer ? playerGroup : remote.groupFor(message.userId)
  if (target) bloxity.chatBubble(target, message)
})
bloxity.onPointerLock((locked) => !locked && document.exitPointerLock?.())

// Every ad break (rewarded or the platform's own) pauses the game and mutes it.
let adPlaying = false
bloxity.onAdBreak((playing) => {
  adPlaying = playing
  audio.setAdMute(playing)
  music.setAdMute(playing)
  if (playing) document.exitPointerLock?.()
})

// The screen Boxity puts its banners around: reported on every change.
let screen = null
function reportScreen() {
  const next = intro.onTitle ? 'menu' : intro.active ? '' : openId() || game.hud.modalOpen ? 'panel' : 'gameplay'
  if (next !== screen) bloxity.showScreen((screen = next))
}

// --- Modes + keys --------------------------------------------------------------
onModeChanged((mode) => {
  playerGroup.visible = mode !== 'player' // first person: you are the camera
})
onKey('KeyV', toggleMode)
onKey('KeyN', () => lighting.toggleDayNight())
onKey('KeyR', () => eggKey('KeyR') || respawn()) // at an egg: Open x3
installTouch({ mode: toggleMode, day: () => lighting.toggleDayNight(), respawn })

// --- Slice cinematic camera ----------------------------------------------------
// While the giant knife cuts, or the player dives into the stack (dive.js), the chase camera
// eases over to that cinematic's shot.
const shotCam = new PerspectiveCamera()
const shotQ = new Quaternion()
function blendSliceShot() {
  blendShot(game.slicer.shot)
  blendShot(game.dive.shot)
}
function blendShot(shot) {
  if (shot.weight <= 0) return
  const w = shot.weight * shot.weight * (3 - 2 * shot.weight)
  shotCam.position.copy(shot.pos)
  shotCam.lookAt(shot.look)
  shotQ.copy(camera.quaternion).slerp(shotCam.quaternion, w)
  camera.position.lerp(shot.pos, w)
  camera.quaternion.copy(shotQ)
}

// --- Loop -------------------------------------------------------------------
const clock = new Clock()
let divePosed = false
let shownLoading = true
let readySince = 0
let frames = 0
let fpsClock = 0

renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1) // clamp huge frames (tab switch, breakpoint)
  const elapsed = clock.elapsedTime
  frames++
  fpsClock += dt
  if (fpsClock >= 0.5) {
    fps.textContent = `${Math.round(frames / fpsClock)} FPS`
    frames = 0
    fpsClock = 0
  }
  if (adPlaying) return postfx.render() // frozen under the ad

  stepPhysics(dt) // runs the player controller + world at the fixed rate, interpolates bodies
  interpolatePlayer()

  const p = player.renderPosition
  playerGroup.position.set(p.x, p.y, p.z)
  playerGroup.rotation.y = player.facing
  animator?.update(dt, {
    grounded: player.grounded,
    speed: Math.hypot(player.velocity.x, player.velocity.z),
    verticalVelocity: player.velocity.y,
    turn: 0,
  })
  // An emote ends as soon as the player moves or something else takes over the character.
  if (emote.id && (!player.grounded || Math.hypot(player.velocity.x, player.velocity.z) > 0.5 || game.dive.pose.active || intro.active)) emote.stop()
  emote.update(dt)
  remote.setEmote(emote.id)
  remote.update(dt, elapsed)

  fxTime.value = elapsed
  game.update(dt, elapsed)
  // The slice dive flies the avatar out over the pit while the body waits on the walkway.
  if (game.dive.pose.active) {
    playerGroup.position.copy(game.dive.pose.position)
    playerGroup.quaternion.copy(game.dive.pose.quaternion)
    playerGroup.visible = true
    divePosed = true
  } else if (divePosed) {
    divePosed = false
    playerGroup.rotation.set(0, player.facing, 0)
    playerGroup.visible = !isFirstPerson()
  }
  tickUI(dt)
  intro.update(dt)
  if (intro.ownsCamera) intro.applyCamera(camera)
  else if (game.rare.ownsCamera) game.rare.applyCamera(camera) // rare-slice cutscene (src/rare/)
  else {
    updateCamera(camera, dt)
    blendSliceShot(dt)
    game.rare.blend(camera) // eases out of the rare-slice cutscene
    intro.blend(camera) // eases out of the intro's last shot
  }
  // Keeps the character drawn above the bottom HUD on short screens (hudframe.js).
  frameAboveHud(camera, dt, isFirstPerson() || game.dive.pose.active ? null : playerGroup.position, intro.ownsCamera || game.rare.ownsCamera)
  particles.update(dt * game.dive.timeScale, elapsed) // slow motion in the dive's FIRST CUT close-up
  world.update(dt, elapsed)
  lighting.update(dt, playerGroup.position)
  postfx.render()
  if (!shownLoading) reportScreen()

  // Loading ends once the scene has drawn and the avatar has had its chance (max ~5 s).
  if (shownLoading) {
    readySince += dt
    if (avatarReady || readySince > 5) {
      shownLoading = false
      bloxity.notifyFirstFrame()
    }
  }
})

window.addEventListener('beforeunload', bloxity.teardown)

// Dev-only console hook, e.g. __game.teleport(-24, 0, 6, Math.PI / 2)
if (import.meta.env.DEV) {
  const teleport = (x, y, z, facing = player.facing) => {
    resetPlayer({ x, y, z }, facing)
    syncYawToPlayer()
  }
  window.__game = { player, scene, renderer, camera, postfx, bodies: bodyCount, toggleMode, teleport, game, particles, S: gameState }
}

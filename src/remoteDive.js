// Another player's slice, as everyone else sees it: their character crouches, leaps out over the
// pit, flips and plunges head-first with their big glowing knife, cuts down through the layers
// their slice reached (`sliceDepth` in the roster, backend presence.ts), sticks in the next one
// with legs kicking, then flips back to where they stand. The same beats and timings as the local
// dive (dive.js, DIVE in config) without its camera, HUD, slow motion, beam or light, and without
// any reward: it is only drawn. remotePlayers.js makes one diver per drawn player.
//
// The stack is shared: a remote dive parts the layers only while nobody else is using them (the
// local player's own dive or giant-knife slice, or another remote dive), and its cut sounds only
// play when the local player is near the pit.
import { Quaternion, Vector3 } from 'three'
import { DIVE, LAYERS, PLAYER_DIMS } from './config.js'
import { buildKnife, heatGlow } from './knives.js'
import { divePose } from './dive.js'

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)
const smooth = (t) => t * t * (3 - 2 * t)
const span = (t, a, b) => clamp01((t - a) / (b - a))
const lerp = (a, b, t) => a + (b - a) * t
const HELD_SIZE = 1.45 // the held knife's size (remotePlayers.js attachKnife): the dive knife grows from it
const HEAR = 45 // m from the pit within which another player's cuts are heard
const X = new Vector3(1, 0, 0)
const Y = new Vector3(0, 1, 0)
const Z = new Vector3(0, 0, 1)

let stackOwner = null // the remote diver whose cut has the layers parted right now

function bezier(out, a, c, b, u) {
  const k = 1 - u
  return out.set(k * k * a.x + 2 * k * u * c.x + u * u * b.x, k * k * a.y + 2 * k * u * c.y + u * u * b.y, k * k * a.z + 2 * k * u * c.z + u * u * b.z)
}

// scene, particles, slicer (slicezone.js); stackBusy() -> the local player is slicing (the layers
// are theirs); listener() -> where the local player is (Vector3), for the cut sounds.
export function createRemoteDiver({ scene, particles, slicer, stackBusy, listener }) {
  const S = slicer.stack
  const H = S.layerHeight
  const BODY = PLAYER_DIMS.height
  const HANDS = BODY * 0.72
  const layerTop = (i) => S.top - i * H

  const position = new Vector3() // feet, where remotePlayers.js puts the character group
  const quaternion = new Quaternion()
  const center = new Vector3()
  const from = new Vector3()
  const apex = new Vector3()
  const ctrl = new Vector3()
  const tip = new Vector3()
  const up = new Vector3()
  const goal = new Vector3()
  const qPitch = new Quaternion()
  const qRoll = new Quaternion()

  let knife = null
  let knifeId = ''
  let knifeScale = 1
  let run = null
  let poseW = 0
  let poseKind = 'crouch'

  function ensureKnife(id) {
    if (knife && knifeId === id) return
    disposeKnife()
    knife = buildKnife(id, { shadows: false })
    knifeId = id
    knifeScale = DIVE.knifeLength / (knife.userData.length + 0.3)
    knife.visible = false
    scene.add(knife)
  }
  function disposeKnife() {
    if (!knife) return
    scene.remove(knife)
    // Geometries are shared (knives.js caches them); the materials are this knife's own.
    knife.traverse((o) => {
      if (o.isMesh) for (const m of [o.material].flat()) m?.dispose()
    })
    knife = null
    knifeId = ''
  }

  function orient() {
    quaternion.setFromAxisAngle(Y, run.yaw).multiply(qPitch.setFromAxisAngle(X, run.pitch))
    if (run.wobble) quaternion.multiply(qRoll.setFromAxisAngle(Z, run.wobble))
    up.set(0, 1, 0).applyQuaternion(quaternion)
    position.copy(center).addScaledVector(up, -BODY / 2)
    tip.copy(center).addScaledVector(up, HANDS + 0.16 * run.scale + knife.userData.length * run.scale)
    knife.quaternion.copy(quaternion)
    knife.position.copy(center).addScaledVector(up, HANDS + 0.16 * run.scale)
    knife.scale.setScalar(run.scale)
  }

  function setPhase(p) {
    run.phase = p
    run.t = 0
  }

  const near = () => {
    const l = listener()
    return !!l && Math.hypot(l.x - S.cx, l.z - S.cz) < HEAR
  }

  // Takes the stack for this dive's cut, if nobody is using it.
  function claimStack() {
    if (stackOwner || stackBusy()) return false
    for (let i = 0; i < LAYERS.length; i++) if (slicer.isOpen(i)) return false
    stackOwner = run
    slicer.beginCut(run.depth)
    return true
  }
  function releaseStack() {
    if (!run || stackOwner !== run) return
    stackOwner = null
    if (!stackBusy()) slicer.closeLayers()
  }

  // A layer the blade reaches: it parts (if this dive owns the stack), crumbs fly either way.
  function hitLayer(i, first) {
    const L = LAYERS[i]
    if (run.owns && !stackBusy() && !slicer.isOpen(i)) slicer.openLayer(i, { quiet: !near(), dur: 0.12 })
    const y = layerTop(i)
    particles.emit('crumb', S.cx, y, S.cz, first ? 16 : 6, { c0: L.color, c1: L.color, spread: first ? 8 : 5 })
    particles.emit('glow', S.cx, y + 0.2, S.cz, 1, { exact: true, scale: first ? 1.2 : 0.8 })
  }

  function enterStuck() {
    const d = run.depth
    run.surface = layerTop(Math.min(d, LAYERS.length))
    run.sinkFrom = center.y
    setPhase('stuck')
    const L = LAYERS[d]
    const col = L?.color ?? '#3a3040'
    const hard = L ? L.sound !== 'soft' : true
    particles.emit('crumb', S.cx, run.surface + 0.2, S.cz, 20, { c0: col, c1: col, spread: 7 })
    particles.emit(hard ? 'spark' : 'dust', S.cx, run.surface + 0.2, S.cz, hard ? 20 : 6, hard ? { spread: 8 } : { area: 2.5, scale: 1.4 })
    particles.emit('glow', S.cx, run.surface + 0.3, S.cz, 1, { exact: true, scale: 1.6, c0: '#fff0c0', c1: '#ff6a1a' })
  }

  function trail(dt, colour) {
    particles.emit('fire', tip.x, tip.y, tip.z, Math.max(1, Math.round(dt * 30)), { scale: 0.6 })
    if (colour && Math.random() < dt * 20) particles.emit('crumb', tip.x, tip.y + 0.3, tip.z, 1, { c0: colour, c1: colour, spread: 4 })
  }

  // depth: layers the slice cut; knifeId: their equipped knife; feet: where they stand (Vector3-like).
  function start(depth, id, feet) {
    if (run) finish()
    ensureKnife(id)
    from.set(feet.x, feet.y + BODY / 2, feet.z)
    apex.set(S.cx, S.top + DIVE.apex, S.cz)
    run = {
      depth: Math.min(depth, LAYERS.length), phase: 'windup', t: 0, cut: 0, scale: HELD_SIZE, speed: 0,
      yaw: Math.atan2(S.cx - from.x, S.cz - from.z), pitch: 0, wobble: 0, owns: false, smoke: 0,
      glow: Math.min(1, 0.35 + depth / 8),
    }
    center.copy(from)
    poseKind = 'crouch'
    knife.visible = true
    heatGlow(knife.userData.blade, run.glow)
    orient()
    return true
  }

  function finish() {
    releaseStack()
    run = null
    if (knife) knife.visible = false
  }

  // feet: where the player stands now (they land back there). Returns whether a dive is playing.
  function update(dt, t, feet) {
    if (!run) {
      poseW = Math.max(0, poseW - dt * 5)
      return false
    }
    const r = run
    r.t += dt
    switch (r.phase) {
      case 'windup': {
        const u = span(r.t, 0, DIVE.windup)
        poseW = Math.min(1, poseW + dt * 8)
        poseKind = 'crouch'
        r.scale = lerp(HELD_SIZE, knifeScale, smooth(u))
        center.copy(from).y -= 0.25 * smooth(u)
        if (u >= 1) {
          setPhase('leap')
          particles.emit('dust', from.x, from.y - BODY / 2 + 0.1, from.z, 6, { area: 1.5, scale: 1.3 })
          ctrl.lerpVectors(from, apex, 0.42)
          ctrl.y = apex.y + 7
        }
        break
      }
      case 'leap': {
        const u = span(r.t, 0, DIVE.leap)
        bezier(center, from, ctrl, apex, 1 - Math.pow(1 - u, 1.6))
        r.pitch = smooth(span(u, 0.3, 1)) * Math.PI
        poseKind = u < 0.7 ? 'tuck' : 'dive'
        trail(dt)
        if (u >= 1) {
          setPhase('fall')
          r.speed = DIVE.fallSpeed
          r.pitch = Math.PI
        }
        break
      }
      case 'fall': {
        poseKind = 'dive'
        r.speed += DIVE.fallAccel * dt
        center.y -= r.speed * dt
        trail(dt)
        orient()
        if (tip.y <= S.top) {
          center.y += S.top - tip.y
          r.owns = claimStack()
          if (r.depth > 0) {
            setPhase('cut')
            hitLayer(0, true)
          } else enterStuck()
        }
        break
      }
      case 'cut': {
        poseKind = 'dive'
        const lt = Math.max(DIVE.layerTime[1], DIVE.layerTime[0] - r.cut * DIVE.layerSpeedUp)
        center.y -= (H / lt) * dt
        orient()
        const reached = Math.floor((S.top - tip.y) / H)
        while (r.cut < reached && r.cut < r.depth) {
          r.cut++
          if (r.cut < r.depth) hitLayer(r.cut, false)
        }
        trail(dt, LAYERS[Math.min(r.cut, LAYERS.length - 1)].color)
        if (r.cut >= r.depth) {
          center.y += layerTop(r.depth) - tip.y
          enterStuck()
        }
        break
      }
      case 'stuck': {
        poseKind = 'stuck'
        const k = span(r.t, 0, 0.32)
        center.y = lerp(r.sinkFrom, r.surface + 0.05, 1 - Math.exp(-7 * k) * Math.cos(k * 11))
        r.wobble = Math.sin(r.t * 30) * 0.12 * Math.exp(-r.t * 3) + Math.sin(r.t * 5.3) * 0.035
        r.smoke -= dt
        if (r.smoke <= 0) {
          r.smoke = 0.12
          const a = Math.random() * Math.PI * 2
          particles.emit('smoke', S.cx + Math.cos(a) * 0.7, r.surface + 0.4, S.cz + Math.sin(a) * 0.7, 1, { exact: true, scale: 1.2 })
        }
        if (r.t > DIVE.stuckHold) {
          setPhase('back')
          particles.emit('star', S.cx, r.surface + 0.6, S.cz, 8, { spread: 6 })
          r.wobble = 0
          r.backFrom = center.clone()
          r.backPitch = r.pitch
        }
        break
      }
      case 'back': {
        const u = span(r.t, 0, DIVE.back)
        goal.set(feet.x, feet.y + BODY / 2, feet.z)
        ctrl.set(lerp(S.cx, goal.x, 0.35), S.top + DIVE.apex + 4, lerp(S.cz, goal.z, 0.35))
        bezier(center, r.backFrom, ctrl, goal, smooth(u))
        r.pitch = r.backPitch + Math.PI * smooth(span(u, 0.05, 0.75))
        r.yaw = Math.atan2(goal.x - S.cx, goal.z - S.cz) + Math.PI
        poseKind = u < 0.8 ? 'tuck' : 'land'
        r.scale = lerp(knifeScale, HELD_SIZE, smooth(span(u, 0.6, 1)))
        if (center.y > S.top + 1) releaseStack()
        trail(dt * 0.4)
        if (u >= 1) {
          particles.emit('dust', feet.x, feet.y + 0.1, feet.z, 6, { area: 1.2, scale: 1.4 })
          finish()
          return false
        }
        break
      }
    }
    orient()
    heatGlow(knife.userData.blade, r.glow * (0.9 + Math.sin(t * 22) * 0.06))
    return true
  }

  return {
    start,
    update,
    position,
    quaternion,
    get active() {
      return !!run
    },
    // Wraps the character's own overlay (the knife hold): the dive pose blends over it.
    overlay: (base) => divePose(base, () => (poseW > 0 ? { w: poseW, kind: poseKind } : null)),
    dispose() {
      finish()
      disposeKnife()
    },
  }
}

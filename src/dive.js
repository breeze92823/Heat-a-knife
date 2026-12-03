// The ordinary slice: the player dives into the stack themself. Beats:
//   windup  a quick crouch on the walkway; the held knife swells into a big glowing dive knife
//   leap    a high arc out over the pit, tucking and flipping head-first above the stack
//   fall    a straight plunge, a beam of light from the knife down onto the stack, wind rising
//   cut     the knife smashes in and keeps going: every layer whose toughness the heat beats
//           parts in two (slicezone.openLayer: crumbs, the material's cut sound) and pays out,
//           and the depth readout counts up ("92 m")
//   stuck   it buries itself in the first layer it can't cut, up to the waist: steam and smoke,
//           legs kicking, "STUCK IN CHEESE!" + the trophies the dive paid
//   back    yanked out, a flip back up and over to the walkway, a landing thump
// The physics body never leaves the walkway: dive.pose is where main.js draws the player's
// avatar while it is active, dive.shot the camera framing it blends to (like slicezone's).
import {
  AdditiveBlending, BoxGeometry, CanvasTexture, CircleGeometry, Color, CylinderGeometry, DoubleSide, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, PointLight, Quaternion, ShaderMaterial, SRGBColorSpace, Vector3,
} from 'three'
import { DIVE, FOOD_FX_COMMON, LAYERS, PLAYER_DIMS } from './config.js'
import * as foodAudio from './foodaudio.js'
import { buildKnife, heatGlow } from './knives.js'
import { BONE_INDEX } from './avatar/rig.js'
import { fmt, state } from './state.js'
import * as audio from './audio.js'
import * as sfx from './diveaudio.js'
import { createDiveHud } from './hud/divehud.js'

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)
const smooth = (t) => t * t * (3 - 2 * t)
const span = (t, a, b) => clamp01((t - a) / (b - a))
const lerp = (a, b, t) => a + (b - a) * t
const HELD_SIZE = 1.45 // game.js attachKnife size: the dive knife grows from this
const rnd = (a, b) => a + Math.random() * (b - a)
const smearGeo = new BoxGeometry(0.1, 0.06, 0.05) // a streak of food across both faces of the blade

function radial(stops, size = 128) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  for (const [at, col] of stops) g.addColorStop(at, col)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

// The beam: an open cone, narrow at the knife, wide at the stack, bright at the top and
// fading downward, soft at its silhouette edges.
function makeBeam(color) {
  const geo = new CylinderGeometry(0.35, 2.8, 1, 32, 1, true).translate(0, -0.5, 0) // top at the origin
  const mat = new ShaderMaterial({
    uniforms: { uColor: { value: new Color(color) }, uOpacity: { value: 0 } },
    vertexShader: /* glsl */ `
      varying float vY;
      varying float vEdge;
      void main() {
        vY = uv.y;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vec3 n = normalize(mat3(modelMatrix) * normal);
        vEdge = abs(dot(n, normalize(cameraPosition - wp.xyz + vec3(0.0, 1e-4, 0.0))));
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vY;
      varying float vEdge;
      void main() {
        // pow() of a value interpolation nudged below zero is NaN, and bloom smears NaN over the screen.
        float a = pow(clamp(vY, 0.0, 1.0), 0.7) * pow(clamp(vEdge, 0.0, 1.0), 1.6) * clamp(uOpacity, 0.0, 1.0);
        gl_FragColor = vec4(uColor * 1.4, a * 0.6);
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
  })
  const m = new Mesh(geo, mat)
  m.frustumCulled = false
  m.renderOrder = 7
  m.visible = false
  return m
}

function flatDisc(radius, tex, additive) {
  const mat = new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0, toneMapped: !additive })
  if (additive) mat.blending = AdditiveBlending
  const m = new Mesh(new CircleGeometry(radius, 40).rotateX(-Math.PI / 2), mat)
  m.renderOrder = 4
  m.visible = false
  return m
}

// scene, particles, slicer: the slice zone (slicezone.js), its stack and layers.
export function createDive({ scene, particles, slicer }) {
  const S = slicer.stack
  const H = S.layerHeight
  const BODY = PLAYER_DIMS.height
  const HANDS = BODY * 0.72 // raised hands, above the body's centre
  const hud = createDiveHud()

  const pose = { active: false, position: new Vector3(), quaternion: new Quaternion() }
  const shot = { pos: new Vector3(), look: new Vector3(), weight: 0 }

  // --- Props -----------------------------------------------------------------------------
  const beam = makeBeam(DIVE.beamColor)
  const target = flatDisc(3, radial([[0, 'rgba(255,250,220,1)'], [0.35, 'rgba(255,220,140,0.7)'], [0.7, 'rgba(255,170,60,0.25)'], [1, 'rgba(255,140,40,0)']]), true)
  const scorch = flatDisc(1.9, radial([[0, 'rgba(10,4,4,0.95)'], [0.55, 'rgba(30,12,8,0.75)'], [1, 'rgba(40,16,8,0)']]), false)
  const ember = flatDisc(2.4, radial([[0, 'rgba(255,200,90,0)'], [0.45, 'rgba(255,120,30,0.9)'], [0.7, 'rgba(255,60,10,0.5)'], [1, 'rgba(255,40,0,0)']]), true)
  scene.add(beam, target, scorch, ember)
  // Always in the scene (intensity 0 when idle) so the light count, and every shader, stays put.
  const light = new PointLight('#ff8a3a', 0, 16, 2)
  scene.add(light)

  let knife = null
  let knifeId = ''
  let knifeScale = 1 // full dive scale for this knife
  function ensureKnife(id) {
    if (knife && knifeId === id) return
    if (knife) scene.remove(knife)
    knife = buildKnife(id, { shadows: false })
    knifeId = id
    knifeScale = DIVE.knifeLength / (knife.userData.length + 0.3)
    knife.visible = false
    scene.add(knife)
  }

  // --- Run state ---------------------------------------------------------------------------
  let run = null
  let poseW = 0 // the dive pose's blend over the avatar's own animation
  let poseKind = 'crouch'
  let shake = 0
  let timeScale = 1 // < 1 during the "FIRST CUT" close-up (game.js / main.js slow the slicer + particles too)
  const center = new Vector3() // the body's middle (hips)
  const from = new Vector3() // centre on the walkway, start of the leap
  const apex = new Vector3()
  const ctrl = new Vector3()
  const tip = new Vector3()
  const tmp = new Vector3()
  const up = new Vector3()
  const qYaw = new Quaternion()
  const qPitch = new Quaternion()
  const X = new Vector3(1, 0, 0)
  const Y = new Vector3(0, 1, 0)
  const camGoal = new Vector3()
  const lookGoal = new Vector3()

  const layerTop = (i) => S.top - i * H
  const reduced = () => !!state.settings?.reducedMotion
  const tipOffset = () => HANDS + 0.16 * run.scale + knife.userData.length * run.scale // centre -> blade tip

  // depth: layers the heat cuts. opts: { knifeId, glow (0..1), from (feet {x,y,z}), back (() => feet
  // to land on), onCut(i, pos) -> trophies paid, onBlocked(depth), onDone(), setHeld(visible) }.
  function start(depth, opts) {
    if (run) return false
    ensureKnife(opts.knifeId)
    from.set(opts.from.x, opts.from.y + BODY / 2, opts.from.z)
    apex.set(S.cx, S.top + DIVE.apex, S.cz)
    run = {
      depth, opts, phase: 'windup', t: 0, cut: 0, total: 0, scale: HELD_SIZE, speed: 0,
      yaw: Math.atan2(S.cx - from.x, S.cz - from.z), pitch: 0, wobble: 0, surface: 0, smoke: 0, bannered: false, closed: false,
      press: null, // a food layer squashing under the knife before it gives
      smears: [], // food streaked on the blade
      // The first layer this player has never cut before gets a slow-motion close-up.
      revealAt: !reduced() && depth > (state.stats?.deepest ?? 0) ? state.stats?.deepest ?? 0 : -1,
      slow: null,
    }
    slicer.beginCut(depth)
    center.copy(from)
    poseKind = 'crouch'
    pose.active = true
    knife.visible = true
    heatGlow(knife.userData.blade, opts.glow)
    opts.setHeld?.(false)
    hud.begin()
    shot.weight = Math.max(shot.weight, 0.001)
    camGoal.set(from.x - 8, from.y + 3, from.z + 6)
    shot.pos.copy(camGoal)
    shot.look.copy(from)
    orient()
    audio.swing()
    return true
  }

  function setPhase(p) {
    run.phase = p
    run.t = 0
  }

  // Body orientation: turn to face the stack, then pitch forward (pitch PI = head down).
  function orient() {
    qYaw.setFromAxisAngle(Y, run.yaw)
    qPitch.setFromAxisAngle(X, run.pitch)
    pose.quaternion.copy(qYaw).multiply(qPitch)
    if (run.wobble) pose.quaternion.multiply(qPitch.setFromAxisAngle(new Vector3(0, 0, 1), run.wobble))
    up.set(0, 1, 0).applyQuaternion(pose.quaternion)
    // The group's origin is the feet: hips minus half a body along the body's up.
    pose.position.copy(center).addScaledVector(up, -BODY / 2)
    tip.copy(center).addScaledVector(up, tipOffset())
    // The big knife sits in the raised hands, blade along the body's up axis.
    knife.quaternion.copy(pose.quaternion)
    knife.position.copy(center).addScaledVector(up, HANDS + 0.16 * run.scale)
    knife.scale.setScalar(run.scale)
  }

  function bezier(out, a, c, b, u) {
    const k = 1 - u
    return out.set(k * k * a.x + 2 * k * u * c.x + u * u * b.x, k * k * a.y + 2 * k * u * c.y + u * u * b.y, k * k * a.z + 2 * k * u * c.z + u * u * b.z)
  }

  function emitTrail(dt, colour) {
    const n = dt * 60
    particles.emit('fire', tip.x, tip.y, tip.z, Math.max(1, Math.round(n)), { scale: 0.7 })
    if (Math.random() < dt * 30) particles.emit('ember', tip.x, tip.y, tip.z, 1, { exact: true })
    if (colour && Math.random() < dt * 40) particles.emit('crumb', tip.x, tip.y + 0.3, tip.z, 2, { c0: colour, c1: colour, spread: 4 })
  }

  function hitLayer(i, first) {
    const L = LAYERS[i]
    const food = slicer.food(i)
    if (food) {
      // Food resists for a beat: it squashes under the blade, then gives (cut phase, run.press).
      run.press = { i, t: 0, dur: food.resist, squash: food.squash, cy: center.y }
      foodAudio.entry(L.id)
    } else {
      slicer.openLayer(i)
      opened(i)
    }
    sfx.impact(i, first)
    const y = layerTop(i)
    particles.emit('crumb', S.cx, y, S.cz, first ? 26 : 12, { c0: L.color, c1: L.color, spread: first ? 9 : 6 })
    if (!food) particles.emit('spark', S.cx, y, S.cz, first ? 14 : 6, { spread: 6 })
    particles.emit('glow', S.cx, y + 0.2, S.cz, 1, { exact: true, scale: (first ? 1.6 : 1) * (food ? 0.6 : 1) })
    if (first) particles.emit('dust', S.cx, y + 0.2, S.cz, 8, { area: 3, scale: 1.6 })
    shake = Math.max(shake, first ? 1 : 0.45)
    hud.bump()
  }

  // Layer i has parted: the blade picks up a streak of it, and a first-ever cut gets its close-up.
  function opened(i) {
    const food = slicer.food(i)
    if (food?.smear) {
      const m = new Mesh(smearGeo, new MeshStandardMaterial({ color: food.smear, roughness: 0.4 }))
      const len = knife.userData.length
      m.position.set(rnd(-0.02, 0.04), len * rnd(0.1, 0.55), 0)
      m.scale.set(rnd(0.6, 1.2), rnd(0.6, 1.4), 1)
      m.rotation.z = rnd(-0.35, 0.35)
      knife.add(m)
      run.smears.push(m)
    }
    if (i === run.revealAt) {
      run.slow = { t: 0, i }
      hud.callout(`FIRST CUT: ${LAYERS[i].name.toUpperCase()}!`)
      foodAudio.reveal()
    }
  }

  function clearSmears() {
    for (const m of run.smears) {
      knife.remove(m)
      m.material.dispose()
    }
    run.smears.length = 0
  }

  function enterStuck() {
    const d = run.depth
    run.surface = d < LAYERS.length ? layerTop(d) : layerTop(LAYERS.length) // bedrock when everything is cut
    run.sinkFrom = center.y
    setPhase('stuck')
    sfx.windStop()
    const L = LAYERS[d]
    const col = L?.color ?? '#3a3040'
    const hard = L ? L.sound !== 'soft' : true
    sfx.stuck(hard ? 'hard' : 'soft')
    particles.emit('crumb', S.cx, run.surface + 0.2, S.cz, 34, { c0: col, c1: col, spread: 8 })
    particles.emit(hard ? 'spark' : 'dust', S.cx, run.surface + 0.2, S.cz, hard ? 40 : 10, hard ? { spread: 9 } : { area: 2.5, scale: 1.4 })
    particles.emit('glow', S.cx, run.surface + 0.3, S.cz, 1, { exact: true, scale: 2.2, c0: '#fff0c0', c1: '#ff6a1a' })
    particles.emit('star', S.cx, run.surface + 0.6, S.cz, 10, { spread: 5 })
    shake = 1.3
    hud.bump()
    scorch.position.set(S.cx, run.surface + 0.03, S.cz)
    ember.position.set(S.cx, run.surface + 0.05, S.cz)
    scorch.visible = ember.visible = true
    run.opts.onBlocked?.(d)
  }

  function finish() {
    const done = run.opts.onDone
    clearSmears()
    timeScale = 1
    run.opts.setHeld?.(true)
    knife.visible = false
    beam.visible = target.visible = scorch.visible = ember.visible = false
    light.intensity = 0
    pose.active = false
    hud.end()
    sfx.windStop()
    run = null
    done?.()
  }

  // --- Per frame -------------------------------------------------------------------------------
  function update(dt, t) {
    // The blend of the dive pose and the camera ease out after the landing.
    if (!run) {
      timeScale = 1
      poseW = Math.max(0, poseW - dt * 5)
      shot.weight = Math.max(0, shot.weight - dt * 2.5)
      return
    }
    const r = run
    // The "FIRST CUT" close-up: everything drops to slow motion, then eases back.
    const realDt = dt
    timeScale = 1
    if (r.slow) {
      const { slow, time } = FOOD_FX_COMMON.reveal
      const u = (r.slow.t += realDt)
      timeScale = u < 0.08 ? lerp(1, slow, u / 0.08) : u < time - 0.25 ? slow : lerp(slow, 1, clamp01((u - (time - 0.25)) / 0.25))
      if (u >= time) r.slow = null
    }
    dt *= timeScale
    run.t += dt
    let beamOn = 0
    switch (r.phase) {
      case 'windup': {
        const u = span(r.t, 0, DIVE.windup)
        poseW = Math.min(1, poseW + dt * 8)
        poseKind = 'crouch'
        r.scale = lerp(HELD_SIZE, knifeScale, smooth(u))
        center.copy(from).y -= 0.25 * smooth(u)
        if (u >= 1) {
          setPhase('leap')
          sfx.leap()
          particles.emit('dust', from.x, from.y - BODY / 2 + 0.1, from.z, 10, { area: 1.5, scale: 1.3 })
          ctrl.lerpVectors(from, apex, 0.42)
          ctrl.y = apex.y + 7
        }
        break
      }
      case 'leap': {
        const u = span(r.t, 0, DIVE.leap)
        const e = 1 - Math.pow(1 - u, 1.6) // fast off the walkway, floating into the apex
        bezier(center, from, ctrl, apex, e)
        const flip = smooth(span(u, 0.3, 1))
        r.pitch = flip * Math.PI
        poseKind = u < 0.7 ? 'tuck' : 'dive'
        if (!r.flipped && u > 0.35) {
          r.flipped = true
          sfx.flip()
        }
        emitTrail(dt)
        beamOn = smooth(span(u, 0.6, 1)) * 0.6
        if (u >= 1) {
          setPhase('fall')
          r.speed = DIVE.fallSpeed
          r.pitch = Math.PI
          sfx.windStart()
        }
        break
      }
      case 'fall': {
        poseKind = 'dive'
        r.speed += DIVE.fallAccel * dt
        center.y -= r.speed * dt
        sfx.windSpeed(clamp01(r.speed / 45))
        emitTrail(dt)
        beamOn = 1
        orient()
        if (tip.y <= S.top) {
          center.y += S.top - tip.y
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
        if (r.press) {
          // Resistance, then release: the layer squashes and the knife sinks with its top.
          const p = r.press
          p.t += dt
          const k = p.squash * smooth(clamp01(p.t / p.dur))
          slicer.press(p.i, k)
          center.y = p.cy - k * H
          if (p.t >= p.dur) {
            r.press = null
            slicer.openLayer(p.i, { squash: k, dur: lt, entered: true })
            opened(p.i)
            shake = Math.max(shake, 0.35)
          }
          break
        }
        center.y -= (H / lt) * dt
        orient()
        const into = S.top - tip.y
        hud.setDepth((into / H) * DIVE.metresPerLayer)
        const reached = Math.floor(into / H)
        while (r.cut < reached && r.cut < r.depth) {
          const pos = new Vector3(S.cx - 1.2, layerTop(r.cut) - H / 2, S.cz + 1.4)
          r.total += r.opts.onCut?.(r.cut, pos) || 0
          r.cut++
          if (r.cut < r.depth) hitLayer(r.cut, false)
        }
        emitTrail(dt, LAYERS[Math.min(r.cut, LAYERS.length - 1)].color)
        sfx.windSpeed(0.6)
        if (r.cut >= r.depth) {
          center.y += layerTop(r.depth) - tip.y
          enterStuck()
        }
        break
      }
      case 'stuck': {
        poseKind = 'stuck'
        // Sinks in to the waist with a springy overshoot, then quivers.
        const goal = r.surface + 0.05
        const k = span(r.t, 0, 0.32)
        const spring = 1 - Math.exp(-7 * k) * Math.cos(k * 11)
        center.y = lerp(r.sinkFrom, goal, spring)
        r.wobble = Math.sin(r.t * 30) * 0.12 * Math.exp(-r.t * 3) + Math.sin(r.t * 5.3) * 0.035
        hud.setDepth(((S.top - tip.y) / H) * DIVE.metresPerLayer)
        if (!r.bannered && r.t > 0.12) {
          r.bannered = true
          const text = r.depth < LAYERS.length ? `STUCK IN ${LAYERS[r.depth].name.toUpperCase()}!` : 'SLICED IT ALL!'
          hud.result(text, r.total, fmt)
          sfx.sting(r.depth)
        }
        // Steam and smoke curling out of the hole; sparks spit while the blade is hottest.
        r.smoke -= dt
        if (r.smoke <= 0) {
          r.smoke = 0.06
          const a = Math.random() * Math.PI * 2
          particles.emit('smoke', S.cx + Math.cos(a) * 0.7, r.surface + 0.4, S.cz + Math.sin(a) * 0.7, 1, { exact: true, scale: 1.2 })
        }
        if (Math.random() < dt * 14 * Math.exp(-r.t)) particles.emit('ember', S.cx, r.surface + 0.3, S.cz, 1, { exact: true })
        // The food streaked on the hot blade cooks off in a sizzle and wisps of steam.
        if (r.smears.length && r.t > 0.45) {
          if (!r.sizzled) {
            r.sizzled = true
            foodAudio.sizzleOff()
          }
          for (const m of r.smears) {
            m.scale.multiplyScalar(Math.exp(-2.2 * dt))
            if (Math.random() < dt * 6) {
              m.getWorldPosition(tmp)
              particles.emit('smoke', tmp.x, tmp.y, tmp.z, 1, { exact: true, c0: '#ffffff', c1: '#dde6ee', scale: 0.5 })
            }
          }
        }
        const heat = Math.exp(-r.t * 1.2)
        ember.material.opacity = 0.9 * heat
        scorch.material.opacity = Math.min(1, r.t * 6)
        if (r.t > DIVE.stuckHold) {
          setPhase('back')
          sfx.pop()
          particles.emit('crumb', S.cx, r.surface + 0.4, S.cz, 18, { c0: LAYERS[r.depth]?.color ?? '#3a3040', c1: '#ffffff', spread: 6 })
          particles.emit('star', S.cx, r.surface + 0.6, S.cz, 12, { spread: 6 })
          r.wobble = 0
          r.backFrom = center.clone()
          r.backPitch = r.pitch
        }
        break
      }
      case 'back': {
        const u = span(r.t, 0, DIVE.back)
        // Back up out of the stack, over the rim and down onto wherever the player now stands.
        const feet = r.opts.back()
        tmp.set(feet.x, feet.y + BODY / 2, feet.z)
        ctrl.set(lerp(S.cx, tmp.x, 0.35), S.top + DIVE.apex + 4, lerp(S.cz, tmp.z, 0.35))
        // The climb out of a deep hole is quick: up the shaft first, then the arc.
        const e = smooth(u)
        bezier(center, r.backFrom, ctrl, tmp, e)
        r.pitch = r.backPitch + Math.PI * smooth(span(u, 0.05, 0.75)) // the rest of the somersault, ending upright
        r.yaw = Math.atan2(tmp.x - S.cx, tmp.z - S.cz) + Math.PI // land facing the pit
        poseKind = u < 0.8 ? 'tuck' : 'land'
        r.scale = lerp(knifeScale, HELD_SIZE, smooth(span(u, 0.6, 1)))
        scorch.material.opacity = 1 - span(u, 0, 0.5)
        ember.material.opacity = 0
        if (!r.closed && center.y > S.top + 1) {
          r.closed = true
          slicer.closeLayers()
        }
        shot.weight = Math.max(0, 1 - smooth(span(u, 0.45, 1)))
        emitTrail(dt * 0.4)
        if (u >= 1) {
          sfx.land()
          audio.land()
          particles.emit('dust', feet.x, feet.y + 0.1, feet.z, 10, { area: 1.2, scale: 1.4 })
          particles.emit('star', feet.x, feet.y + 1, feet.z, 8, { spread: 3 })
          if (!r.closed) slicer.closeLayers()
          finish()
          return
        }
        break
      }
    }
    orient()

    // Beam + landing target light the way down while it falls.
    beam.visible = target.visible = beamOn > 0.01 || target.material.opacity > 0.01
    const fade = 1 - Math.exp(-10 * dt)
    beam.material.uniforms.uOpacity.value += (beamOn - beam.material.uniforms.uOpacity.value) * fade
    target.material.opacity += (beamOn * (0.75 + Math.sin(t * 18) * 0.25) - target.material.opacity) * fade
    if (beam.visible) {
      const len = Math.max(0.1, tip.y - S.top)
      beam.position.copy(tip)
      beam.scale.set(0.6 + len * 0.08, len, 0.6 + len * 0.08)
      target.position.set(S.cx, S.top + 0.04, S.cz)
      const s = 0.6 + beamOn * 0.4 + Math.sin(t * 9) * 0.05
      target.scale.set(s, 1, s)
    }

    // The hot knife lights the shaft around it.
    const glow = r.opts.glow
    heatGlow(knife.userData.blade, glow * (0.9 + Math.sin(t * 22) * 0.06))
    light.position.copy(tip)
    light.intensity = r.phase === 'windup' ? 0 : (14 + Math.sin(t * 17) * 3) * (0.5 + glow) * (r.phase === 'back' ? 0.4 : 1)

    // --- Camera -------------------------------------------------------------------------------
    shot.weight = r.phase === 'back' ? shot.weight : Math.min(1, shot.weight + realDt * 3.5)
    let rate = 7
    switch (r.phase) {
      case 'windup':
      case 'leap':
        // Behind the player and to the south, following the arc out over the pit. (South, because
        // the stack's layer labels stand on its north-west corner.)
        camGoal.set(center.x - 8, Math.max(center.y + 3, 4), center.z + 6)
        lookGoal.set(center.x + 3, center.y - 1, center.z)
        break
      case 'fall':
      case 'cut':
        // From the walkway side, along the slot the layers part into, close above the diver.
        camGoal.set(S.cx - 7.5, Math.min(center.y + 3.5, S.top + 12), S.cz + 2.2)
        lookGoal.set(S.cx, tip.y + 0.8, S.cz)
        rate = r.phase === 'cut' ? 14 : 9
        break
      case 'stuck':
        // In close on the hole, down in the parted slot.
        camGoal.set(S.cx - 4.2, r.surface + 2.5, S.cz + 1.5)
        lookGoal.set(S.cx, r.surface + 0.5, S.cz)
        rate = 5
        break
      case 'back':
        camGoal.set(center.x - 8, center.y + 3.5, center.z + 6)
        lookGoal.copy(center)
        rate = 6
        break
    }
    if (r.slow) {
      // Down in the slot, beside the diver, looking across at one cut face as the halves part
      // (it starts close on the face and pulls back with the gap): the inside, the strings.
      const yl = layerTop(r.slow.i) - H * 0.5
      const g = Math.max(0.25, slicer.gap(r.slow.i) / 2)
      camGoal.set(S.cx - 3.6, yl + 1.5, S.cz + g * 0.85)
      lookGoal.set(S.cx - 2.4, yl - 0.1, S.cz - g)
      rate = 12
    }
    const k = 1 - Math.exp(-rate * realDt)
    shot.pos.lerp(camGoal, k)
    shot.look.lerp(lookGoal, k)
    shake *= Math.exp(-7 * realDt)
    if (shake > 0.01 && !reduced()) {
      const a = DIVE.shake * shake
      shot.pos.x += (Math.random() - 0.5) * a
      shot.pos.y += (Math.random() - 0.5) * a
      shot.pos.z += (Math.random() - 0.5) * a
    }
  }

  // Wraps the game's own overlay (knife hold, swings): the dive pose blends over it.
  const overlay = (base) => divePose(base, () => (poseW > 0 ? { w: poseW, kind: poseKind } : null))

  return {
    start,
    update,
    overlay,
    pose,
    shot,
    get active() {
      return !!run
    },
    get timeScale() {
      return timeScale
    },
  }
}

// --- Body pose (an animator.overlay layer over the avatar's own animation) ---------------------------
// Bone goals per pose kind; 'stuck' is the dive pose with kicking legs.
const POSES = {
  crouch: { ArmR1: [0.9, 0, -0.25], ArmL1: [0.9, 0, 0.25], ArmR2: [0.5], ArmL2: [0.5], LegL1: [-0.9], LegR1: [-0.9], LegL2: [1.5], LegR2: [1.5], Spine1: [0.4], Neck1: [-0.3] },
  tuck: { ArmR1: [-2.9, 0, -0.15], ArmL1: [-2.9, 0, 0.15], ArmR2: [0.2], ArmL2: [0.2], LegL1: [-1.7], LegR1: [-1.7], LegL2: [2.1], LegR2: [2.1], Spine1: [0.55], Neck1: [0.2] },
  dive: { ArmR1: [-3.0, 0, -0.32], ArmL1: [-3.0, 0, 0.32], ArmR2: [0], ArmL2: [0], LegL1: [0.05], LegR1: [0.05], LegL2: [0.1], LegR2: [0.1], Spine1: [-0.05], Neck1: [-0.35] },
  land: { ArmR1: [-0.6, 0, -0.5], ArmL1: [-0.6, 0, 0.5], ArmR2: [0.4], ArmL2: [0.4], LegL1: [-0.5], LegR1: [-0.5], LegL2: [0.9], LegR2: [0.9], Spine1: [0.25], Neck1: [0] },
}
// An animator.overlay that blends the dive pose over `base`. read() -> { w (0..1), kind } or null
// (no dive). Used by the local dive and by other players' dives (remoteDive.js).
export function divePose(base, read) {
  const shown = new Float32Array(Object.keys(BONE_INDEX).length * 3)
  let kick = 0
  return (out, dt) => {
    base?.(out, dt)
    const s = read()
    if (!s || s.w <= 0) return
    kick += dt
    const kind = s.kind
    const goal = POSES[kind === 'stuck' ? 'dive' : kind]
    const ease = 1 - Math.exp(-16 * dt)
    const w = smooth(s.w)
    for (const bone in goal) {
      const at = BONE_INDEX[bone] * 3
      const [x, y = 0, z = 0] = goal[bone]
      let gx = x
      // Stuck: the legs kick and flail in the air.
      if (kind === 'stuck' && bone.startsWith('Leg')) {
        const side = bone[3] === 'L' ? 1 : -1
        gx = bone.endsWith('1') ? Math.sin(kick * 15) * 0.65 * side - 0.15 : 0.5 + Math.sin(kick * 15 + side) * 0.45
      }
      shown[at] += (gx - shown[at]) * ease
      shown[at + 1] += (y - shown[at + 1]) * ease
      shown[at + 2] += (z - shown[at + 2]) * ease
      const v = out.rotations
      v[at] += (shown[at] - v[at]) * w
      v[at + 1] += (shown[at + 1] - v[at + 1]) * w
      v[at + 2] += (shown[at + 2] - v[at + 2]) * w
    }
    if (kind === 'crouch') out.bobY = lerp(out.bobY, -0.28, w)
  }
}

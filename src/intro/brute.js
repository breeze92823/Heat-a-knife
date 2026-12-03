// The intro's giant smith: a ~5.4 m muscle-bound blacksmith built from rounded
// primitives (no model file), holding a flaming katana. Every limb hangs off a
// joint Group so the cutscene can pose him: poses are { joint: [x, y, z] }
// radians in the joint's parent space (character faces +Z; a hanging limb
// swings FORWARD with negative x, the right arm lifts sideways with negative z,
// the left with positive z; knees bend with positive x) plus `drop` (metres the
// hips sink) and `lean` (whole-body pitch). mixPose() blends two of them.
import {
  BoxGeometry,
  CanvasTexture,
  CapsuleGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Quaternion,
  Vector3,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { flame } from '../fx.js'

const SKIN = '#f0843a'
const mat = (color, r = 0.6, m = 0, extra = {}) => new MeshStandardMaterial({ color, roughness: r, metalness: m, ...extra })

function rbox(w, h, d, r = 0.12, material) {
  const m = new Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2) * 0.999), material)
  m.castShadow = true
  return m
}
function at(parent, mesh, x = 0, y = 0, z = 0) {
  mesh.position.set(x, y, z)
  parent.add(mesh)
  return mesh
}
function ball(r, material, sx = 1, sy = 1, sz = 1) {
  const m = new Mesh(new SphereGeometry(r, 20, 14), material)
  m.scale.set(sx, sy, sz)
  m.castShadow = true
  return m
}
function joint(parent, name, x, y, z) {
  const g = new Group()
  g.name = name
  g.position.set(x, y, z)
  parent.add(g)
  return g
}

// Stern face: painted on a transparent plane in front of the head.
function paintFace() {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#1a0e0a'
  for (const x of [84, 172]) {
    ctx.beginPath()
    ctx.ellipse(x, 118, 13, 22, 0, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.fillStyle = '#ffffff'
  for (const x of [80, 168]) {
    ctx.beginPath()
    ctx.arc(x, 110, 4.5, 0, Math.PI * 2)
    ctx.fill()
  }
  // Heavy brows angled down toward the nose.
  ctx.strokeStyle = '#5a1e0a'
  ctx.lineCap = 'round'
  ctx.lineWidth = 15
  ctx.beginPath()
  ctx.moveTo(56, 78)
  ctx.lineTo(108, 92)
  ctx.moveTo(200, 78)
  ctx.lineTo(148, 92)
  ctx.stroke()
  // Flat, unimpressed mouth with a slight frown.
  ctx.strokeStyle = '#1a0e0a'
  ctx.lineWidth = 9
  ctx.beginPath()
  ctx.moveTo(98, 186)
  ctx.quadraticCurveTo(128, 178, 160, 190)
  ctx.stroke()
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

// The flaming katana. Built along +Z from the grip at the origin (the hand
// holds it there), edge facing -Y. Returns { group, tip (Object3D at the
// point), bladeMat, flames[] }.
function buildSword() {
  const g = new Group()
  const red = mat('#d81f2a', 0.55)
  const white = mat('#fff4e8', 0.5)
  const gold = mat('#ffc23a', 0.3, 0.9)
  // Handle with wrap diamonds.
  const handle = at(g, new Mesh(new CylinderGeometry(0.11, 0.12, 0.95, 12).rotateX(Math.PI / 2), red), 0, 0, -0.2)
  handle.castShadow = true
  for (let i = 0; i < 5; i++) {
    const d = at(g, new Mesh(new BoxGeometry(0.09, 0.09, 0.09), white), 0, 0.105, -0.6 + i * 0.19)
    d.rotation.z = Math.PI / 4
    const d2 = at(g, new Mesh(new BoxGeometry(0.09, 0.09, 0.09), white), 0, -0.105, -0.6 + i * 0.19)
    d2.rotation.z = Math.PI / 4
  }
  at(g, new Mesh(new CylinderGeometry(0.13, 0.11, 0.1, 12).rotateX(Math.PI / 2), gold), 0, 0, -0.7)
  // Tsuba (guard).
  at(g, new Mesh(new CylinderGeometry(0.3, 0.3, 0.07, 20).rotateX(Math.PI / 2), gold), 0, 0, 0.3)
  at(g, new Mesh(new TorusGeometry(0.3, 0.035, 6, 20), mat('#8a1a10', 0.5)), 0, 0, 0.3)
  // Blade: a gently curved profile, spine on +y, edge on -y, extruded thin.
  const L = 3.5
  const s = new Shape()
  s.moveTo(0, 0.1)
  s.quadraticCurveTo(L * 0.5, 0.17, L * 0.97, 0.2)
  s.lineTo(L, 0.08)
  s.quadraticCurveTo(L * 0.92, -0.08, L * 0.8, -0.1)
  s.quadraticCurveTo(L * 0.4, -0.12, 0, -0.1)
  s.closePath()
  const geo = new ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.02, bevelSegments: 2, curveSegments: 16 })
  geo.translate(0, 0, -0.02)
  geo.rotateY(-Math.PI / 2) // profile x -> +Z
  const bladeMat = mat('#fff1a0', 0.25, 0.3, { emissive: '#ffb21a', emissiveIntensity: 1.2 })
  const blade = at(g, new Mesh(geo, bladeMat), 0, 0, 0.34)
  blade.castShadow = true
  // White-hot core strip down the middle.
  const core = at(g, new Mesh(new BoxGeometry(0.03, 0.06, L * 0.9), mat('#ffffff', 0.2, 0, { emissive: '#fff6d0', emissiveIntensity: 2.4 })), 0, 0.02, 0.34 + L * 0.47)
  core.castShadow = false
  const tip = new Group()
  tip.position.set(0, 0.1, 0.34 + L)
  g.add(tip)
  // Flames ride the blade (upright billboards: they always burn upward).
  const flames = []
  for (let i = 0; i < 7; i++) {
    const f = flame({ w: 0.7, h: 1.2, core: '#fff6c0', outer: '#ffa21a', tip: '#ff3a00', speed: 1.6, seed: i * 1.7 })
    f.position.set(0, 0.05, 0.6 + (i / 6) * (L - 0.3))
    f.userData.base = [0.55 + (i % 2) * 0.2, 1.0 + (i % 3) * 0.25]
    g.add(f)
    flames.push(f)
  }
  return { group: g, tip, bladeMat, flames, length: L + 0.34 }
}

export function buildBrute() {
  const root = new Group()
  root.name = 'brute'
  const skin = mat(SKIN, 0.55)
  const skinDark = mat('#d96a28', 0.6)
  const pants = mat('#1f2f86', 0.7)
  const belt = mat('#d42a2a', 0.6)
  const boot = mat('#2a2030', 0.6)
  const hairA = mat('#c4441a', 0.7)
  const hairB = mat('#8e2a10', 0.75)

  // --- Hips and legs ---
  const hips = joint(root, 'hips', 0, 2.3, 0)
  at(hips, rbox(1.55, 0.75, 0.95, 0.25, pants), 0, -0.05, 0)
  at(hips, rbox(1.62, 0.2, 1.0, 0.08, belt), 0, 0.36, 0)
  // A red sash hanging from the belt (left hip).
  const sash = at(hips, rbox(0.42, 0.95, 0.08, 0.04, belt), 0.48, -0.25, 0.48)
  sash.rotation.z = 0.12
  at(hips, rbox(0.3, 0.26, 0.12, 0.05, mat('#ffc23a', 0.3, 0.9)), 0, 0.36, 0.5) // buckle
  const legs = {}
  for (const [side, sx] of [['L', 1], ['R', -1]]) {
    const hip = joint(hips, `hip${side}`, sx * 0.42, -0.2, 0)
    at(hip, new Mesh(new CapsuleGeometry(0.4, 0.55, 6, 14), pants), 0, -0.5, 0).castShadow = true
    const knee = joint(hip, `knee${side}`, 0, -1.0, 0)
    at(knee, new Mesh(new CapsuleGeometry(0.36, 0.5, 6, 14), pants), 0, -0.45, 0).castShadow = true
    at(knee, rbox(0.66, 0.36, 0.98, 0.14, boot), 0, -0.98, 0.12)
    legs[side] = { hip, knee }
  }

  // --- Torso (V taper: narrow waist, huge chest) ---
  const spine = joint(hips, 'spine', 0, 0.4, 0)
  at(spine, rbox(1.3, 0.8, 0.82, 0.3, skin), 0, 0.4, 0)
  const chest = joint(spine, 'chest', 0, 0.8, 0)
  at(chest, rbox(2.15, 1.1, 1.08, 0.42, skin), 0, 0.42, -0.04)
  // Lats flaring out under the arms.
  for (const sx of [1, -1]) {
    const lat = at(chest, rbox(0.5, 1.0, 0.8, 0.22, skin), sx * 0.78, 0.05, -0.08)
    lat.rotation.z = sx * 0.28
  }
  // Pecs.
  for (const sx of [1, -1]) {
    const pec = at(chest, rbox(0.98, 0.62, 0.42, 0.2, skin), sx * 0.5, 0.52, 0.42)
    pec.rotation.set(-0.12, 0, sx * -0.08)
  }
  // Six-pack.
  for (let row = 0; row < 3; row++)
    for (const sx of [1, -1]) at(spine, rbox(0.42, 0.27, 0.2, 0.09, skin), sx * 0.22, 0.18 + row * 0.27, 0.38)
  at(spine, new Mesh(new BoxGeometry(0.04, 0.8, 0.06), skinDark), 0, 0.45, 0.47)
  // Traps sloping into a thick neck.
  for (const sx of [1, -1]) {
    const trap = at(chest, rbox(0.75, 0.38, 0.7, 0.16, skin), sx * 0.48, 1.02, -0.12)
    trap.rotation.z = sx * -0.32
  }
  const neck = joint(chest, 'neck', 0, 1.05, 0)
  at(neck, new Mesh(new CylinderGeometry(0.34, 0.4, 0.5, 14), skin), 0, 0.12, 0).castShadow = true

  // --- Head ---
  const head = joint(neck, 'head', 0, 0.32, 0)
  at(head, rbox(0.86, 0.9, 0.84, 0.3, skin), 0, 0.42, 0)
  const face = at(head, new Mesh(new PlaneGeometry(0.8, 0.8), new MeshStandardMaterial({ map: paintFace(), transparent: true, roughness: 0.6, depthWrite: false })), 0, 0.42, 0.43)
  face.renderOrder = 2
  // Swept-back flame hair: layered slabs tipped up at the back.
  const hair = new Group()
  hair.position.set(0, 0.82, -0.05)
  head.add(hair)
  at(hair, rbox(0.96, 0.3, 0.98, 0.14, hairA), 0, 0, 0)
  const spikes = [
    [0, 0.12, 0.3, 0.6, -0.5, hairA], [0.28, 0.1, 0.18, 0.5, -0.65, hairB], [-0.28, 0.1, 0.18, 0.5, -0.65, hairB],
    [0.14, 0.18, -0.12, 0.55, -0.85, hairA], [-0.14, 0.18, -0.12, 0.55, -0.85, hairA], [0, 0.05, -0.4, 0.5, -1.2, hairB],
    [0.4, -0.2, -0.1, 0.42, -0.2, hairB], [-0.4, -0.2, -0.1, 0.42, -0.2, hairB],
  ]
  for (const [x, y, z, len, tilt, m] of spikes) {
    const s = at(hair, rbox(0.3, len, 0.26, 0.1, m), x, y + len * 0.3, z)
    s.rotation.x = tilt
  }
  for (const sx of [1, -1]) at(hair, rbox(0.14, 0.5, 0.5, 0.06, hairB), sx * 0.46, -0.32, -0.05) // sideburns

  // --- Arms: boulder shoulders, huge biceps, thick forearms ---
  const arms = {}
  for (const [side, sx] of [['L', 1], ['R', -1]]) {
    const sh = joint(chest, `shoulder${side}`, sx * 1.2, 0.72, 0)
    at(sh, ball(0.56, skin, 1, 0.95, 1), 0, -0.05, 0)
    at(sh, new Mesh(new CapsuleGeometry(0.36, 0.55, 6, 14), skin), 0, -0.55, 0).castShadow = true
    at(sh, ball(0.42, skin, 1, 1.15, 1), 0, -0.6, 0.12) // biceps
    at(sh, ball(0.34, skinDark, 1, 1.2, 0.9), 0, -0.55, -0.16) // triceps
    const el = joint(sh, `elbow${side}`, 0, -1.08, 0)
    at(el, ball(0.34, skin), 0, 0, 0)
    at(el, new Mesh(new CylinderGeometry(0.33, 0.25, 0.9, 14), skin), 0, -0.48, 0).castShadow = true
    at(el, ball(0.36, skin, 1, 1.3, 1), 0, -0.3, 0.04)
    const hand = joint(el, `hand${side}`, 0, -0.95, 0)
    at(hand, rbox(0.46, 0.5, 0.44, 0.15, skin), 0, -0.18, 0.02)
    at(hand, rbox(0.16, 0.26, 0.2, 0.07, skin), -sx * 0.22, -0.1, 0.12) // thumb
    arms[side] = { sh, el, hand }
  }

  // --- The sword in the right fist ---
  const sword = buildSword()
  const grip = joint(arms.R.hand, 'grip', 0, -0.2, 0.02)
  grip.add(sword.group)

  root.traverse((o) => {
    if (o.isMesh && o.material !== sword.bladeMat && !o.material.transparent) o.receiveShadow = false
  })

  const J = {
    hips, spine, chest, neck, head,
    shL: arms.L.sh, elL: arms.L.el, haL: arms.L.hand,
    shR: arms.R.sh, elR: arms.R.el, haR: arms.R.hand,
    hipL: legs.L.hip, knL: legs.L.knee, hipR: legs.R.hip, knR: legs.R.knee,
    grip,
  }
  const HIP_Y = hips.position.y

  // Applies a pose (missing joints stay at zero). p.aim, a direction in the giant's own space
  // (+Z forward, +Y up, +X his left), points the blade there whatever the arm is doing.
  const aimV = new Vector3()
  const upV = new Vector3()
  const xV = new Vector3()
  const yV = new Vector3()
  const basis = new Matrix4()
  const qAim = new Quaternion()
  const qRoot = new Quaternion()
  const qParent = new Quaternion()
  function apply(p) {
    for (const k in J) {
      const r = p[k]
      if (r && k !== 'grip') J[k].rotation.set(r[0], r[1], r[2])
      else J[k].rotation.set(0, 0, 0)
    }
    hips.position.y = HIP_Y - (p.drop ?? 0)
    hips.rotation.x += p.lean ?? 0
    if (!p.aim) return
    aimV.fromArray(p.aim).normalize()
    upV.set(0, 1, 0)
    if (Math.abs(aimV.y) > 0.95) upV.set(0, 0, 1)
    xV.crossVectors(upV, aimV).normalize()
    yV.crossVectors(aimV, xV)
    qAim.setFromRotationMatrix(basis.makeBasis(xV, yV, aimV))
    root.updateMatrixWorld(true)
    root.getWorldQuaternion(qRoot)
    grip.parent.getWorldQuaternion(qParent)
    // grip local = (parent in root space)^-1 * aim
    grip.quaternion.copy(qRoot.invert().multiply(qParent).invert().multiply(qAim))
  }

  const tipWorld = new Vector3()
  return {
    root,
    joints: J,
    sword,
    apply,
    // World position of the sword tip / a point along the blade (0 grip .. 1 tip).
    bladePoint(t, out = tipWorld) {
      out.set(0, 0.05, 0.34 + t * (sword.length - 0.34))
      return sword.group.localToWorld(out)
    },
    // Flame size on the blade, 0 = embers only, 1 = normal, 2+ = roaring.
    setBlaze(k, time) {
      sword.bladeMat.emissiveIntensity = 0.8 + k * 0.6
      sword.flames.forEach((f, i) => {
        const [w, h] = f.userData.base
        const flick = 1 + Math.sin(time * (9 + i) + i) * 0.08
        const kk = Math.min(k, 1.8)
        f.scale.set(w * (0.45 + kk * 0.5) * flick, h * (0.35 + kk * 0.6) * flick, 1)
        f.visible = k > 0.02
      })
    },
  }
}

// --- Poses -----------------------------------------------------------------------------------------
// Authored by eye against the reference frames; tuned in the browser with __intro.seek(t).
export const POSES = {
  // Standing tall, sword resting back over the right shoulder.
  stand: {
    shL: [0.05, 0, 0.32], elL: [-0.35, 0, 0],
    shR: [-0.75, 0, -0.55], elR: [-2.25, 0, 0], haR: [0.2, 0.3, 0],
    hipL: [0, 0, 0.08], hipR: [0, 0, -0.08],
    aim: [-0.8, 0.62, -0.22],
  },
  // Plummeting: arms swept back, knees tucked a little, sword trailing up behind.
  dive: {
    lean: 0.35, neck: [-0.4, 0, 0],
    shL: [0.9, 0, 0.5], elL: [-0.4, 0, 0],
    shR: [0.7, 0, -0.6], elR: [-0.6, 0, 0],
    hipL: [-0.5, 0, 0.1], knL: [0.9, 0, 0], hipR: [-0.2, 0, -0.1], knR: [0.5, 0, 0],
    aim: [-0.2, 0.75, -0.65],
  },
  // Three-point superhero landing: left fist on the ground, sword out to the side.
  land: {
    drop: 1.15, lean: 0.55, neck: [-0.55, 0, 0],
    shL: [-0.85, 0, 0.25], elL: [-0.1, 0, 0],
    shR: [-0.3, 0, -1.2], elR: [-0.4, 0, 0],
    hipL: [-1.45, 0, 0.18], knL: [1.9, 0, 0], hipR: [-0.35, 0, -0.25], knR: [2.0, 0, 0],
    aim: [-0.95, -0.15, 0.3],
  },
  // Hero flex: left biceps up, chest out, head tipped down at the little guy.
  flex: {
    spine: [-0.08, 0, 0], neck: [0.32, 0, 0], head: [0.1, 0, 0],
    shL: [0, 0, 1.55], elL: [-2.1, 0, 0], haL: [0, 0, 0],
    shR: [-0.75, 0, -0.55], elR: [-2.25, 0, 0], haR: [0.2, 0.3, 0],
    hipL: [0, 0, 0.12], hipR: [0, 0, -0.12],
    aim: [-0.8, 0.62, -0.22],
  },
  // Sword thrust to the sky.
  raise: {
    spine: [-0.15, 0, 0], neck: [-0.45, 0, 0],
    shL: [0.1, 0, 0.45], elL: [-0.4, 0, 0],
    shR: [-2.95, 0, -0.15], elR: [-0.15, 0, 0],
    hipL: [0, 0, 0.14], hipR: [0, 0, -0.14],
    aim: [-0.6, 1, 0.3],
  },
  // Wound up for a flat right-to-left cut: twisted right, blade drawn back.
  windup: {
    drop: 0.85, spine: [0.1, -0.75, 0], neck: [0, 0.6, 0],
    shL: [-1.1, 0, 0.6], elL: [-0.9, 0, 0],
    shR: [-0.2, -0.4, -1.35], elR: [-0.3, 0, 0],
    hipL: [-0.55, 0, 0.2], knL: [0.75, 0, 0], hipR: [0.15, 0, -0.25], knR: [0.4, 0, 0],
    aim: [-0.75, 0.08, -0.65],
  },
  // The follow-through: blade swept across to the left, body unwound.
  slash: {
    drop: 0.9, spine: [0.18, 0.85, 0], neck: [0, -0.7, 0],
    shL: [0.4, 0, 0.5], elL: [-0.7, 0, 0],
    shR: [-1.45, 0.6, -0.15], elR: [-0.15, 0, 0],
    hipL: [-0.6, 0, 0.2], knL: [0.8, 0, 0], hipR: [0.2, 0, -0.25], knR: [0.45, 0, 0],
    aim: [0.99, -0.02, 0.12],
  },
  // Lecturing: left finger pointed at the player, sword back on the shoulder.
  point: {
    neck: [0.28, 0, 0],
    shL: [-1.35, -0.25, 0.25], elL: [-0.15, 0, 0], haL: [0, 0, 0],
    shR: [-0.75, 0, -0.55], elR: [-2.25, 0, 0], haR: [0.2, 0.3, 0],
    hipL: [0, 0, 0.1], hipR: [0, 0, -0.1],
    aim: [-0.8, 0.62, -0.22],
  },
  // Coiled to jump.
  crouch: {
    drop: 1.0, lean: 0.35, neck: [-0.35, 0, 0],
    shL: [0.9, 0, 0.35], elL: [-0.3, 0, 0],
    shR: [0.7, 0, -0.45], elR: [-0.4, 0, 0],
    hipL: [-1.3, 0, 0.2], knL: [1.8, 0, 0], hipR: [-1.3, 0, -0.2], knR: [1.8, 0, 0],
    aim: [-0.4, -0.3, -0.85],
  },
  // Rocketing up: sword leads to the sky, body straight.
  launch: {
    neck: [-0.3, 0, 0],
    shL: [0.15, 0, 0.18], elL: [-0.2, 0, 0],
    shR: [-3.05, 0, -0.08], elR: [-0.05, 0, 0],
    hipL: [0.05, 0, 0.04], knL: [0.25, 0, 0], hipR: [0.15, 0, -0.04], knR: [0.4, 0, 0],
    aim: [-0.05, 1, 0.05],
  },
}

const KEYS = ['hips', 'spine', 'chest', 'neck', 'head', 'shL', 'elL', 'haL', 'shR', 'elR', 'haR', 'hipL', 'knL', 'hipR', 'knR', 'aim']
// out = lerp(a, b, t) (smoothstepped by the caller if wanted). Reuses `out`.
export function mixPose(a, b, t, out = {}) {
  for (const k of KEYS) {
    const ra = a[k]
    const rb = b[k]
    if (!ra && !rb) {
      out[k] = null
      continue
    }
    const o = out[k] ?? (out[k] = [0, 0, 0])
    for (let i = 0; i < 3; i++) o[i] = (ra?.[i] ?? 0) + ((rb?.[i] ?? 0) - (ra?.[i] ?? 0)) * t
  }
  out.drop = (a.drop ?? 0) + ((b.drop ?? 0) - (a.drop ?? 0)) * t
  out.lean = (a.lean ?? 0) + ((b.lean ?? 0) - (a.lean ?? 0)) * t
  return out
}

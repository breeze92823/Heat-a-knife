// Egg pets: small cartoon animals built from spheres, cones and capsules (no model files).
// buildPet(info) -> Group about 1 unit tall, feet on y = 0, facing +Z. `info.model` (config EGGS)
// picks the animal and its colours: { type, body, belly?, accent, glow? }. Geometry and
// materials are shared between pets, so a dozen followers stay cheap.
import { buildFlame } from './eggs.js'
import { CapsuleGeometry, Color, ConeGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, SphereGeometry } from 'three'

const SPHERE = new SphereGeometry(1, 22, 16)
const SPHERE_LO = new SphereGeometry(1, 12, 9)
const CONE = new ConeGeometry(1, 1, 16)
const CONE3 = new ConeGeometry(1, 1, 3)
const CAPSULE = new CapsuleGeometry(1, 1, 6, 14)
const CYL = new CylinderGeometry(1, 1, 1, 18)

const mats = new Map()
function mat(color, { gloss = false, glow = 0, opacity = 1 } = {}) {
  const key = `${color}|${gloss}|${glow}|${opacity}`
  let m = mats.get(key)
  if (!m) {
    m = new MeshStandardMaterial({ color, roughness: gloss ? 0.18 : 0.55, metalness: 0, transparent: opacity < 1, opacity })
    if (glow) {
      m.emissive = new Color(color)
      m.emissiveIntensity = glow
    }
    mats.set(key, m)
  }
  return m
}
const EYE = new MeshStandardMaterial({ color: '#141018', roughness: 0.12 })
const SHINE = new MeshBasicMaterial({ color: '#ffffff' })
const BLUSH = new MeshBasicMaterial({ color: '#ff8aa8', transparent: true, opacity: 0.55 })

// Adds a mesh: geometry scaled by (sx, sy, sz), placed and rotated.
function add(g, geo, material, x, y, z, sx, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) {
  const m = new Mesh(geo, material)
  m.position.set(x, y, z)
  m.scale.set(sx, sy, sz)
  m.rotation.set(rx, ry, rz)
  m.castShadow = true
  g.add(m)
  return m
}
const ball = (g, c, x, y, z, sx, sy, sz, o) => add(g, SPHERE, typeof c === 'string' ? mat(c, o) : c, x, y, z, sx, sy, sz)

// Two glossy eyes with a highlight, and pink cheeks.
function face(g, y, z, spread = 0.15, size = 0.075, cheeks = true) {
  for (const s of [-1, 1]) {
    add(g, SPHERE_LO, EYE, s * spread, y, z, size, size * 1.25, size * 0.7)
    add(g, SPHERE_LO, SHINE, s * spread + size * 0.35, y + size * 0.45, z + size * 0.5, size * 0.32)
    if (cheeks) add(g, SPHERE_LO, BLUSH, s * (spread + size * 1.4), y - size * 1.4, z - size * 0.3, size * 0.8, size * 0.45, size * 0.3)
  }
}
// A little flame tuft (eggs.js buildFlame).
function flameTuft(g, x, y, z, s, outer, core) {
  const f = buildFlame(outer, core, s)
  f.position.set(x, y - s * 0.12, z)
  g.add(f)
}
function feet(g, c, spread = 0.17, z = 0.15, s = 0.12) {
  for (const sgn of [-1, 1]) ball(g, c, sgn * spread, s * 0.45, z, s, s * 0.6, s * 1.25)
}

const BUILDERS = {
  chick(g, m) {
    ball(g, m.body, 0, 0.48, 0, 0.47, 0.46, 0.45)
    ball(g, '#fff6c8', 0, 0.4, 0.2, 0.3, 0.28, 0.24) // belly
    for (const s of [-1, 1]) ball(g, m.body, s * 0.44, 0.45, -0.02, 0.1, 0.22, 0.18) // wings
    add(g, CONE, mat('#ff9a1a'), 0, 0.5, 0.5, 0.08, 0.16, 0.08, Math.PI / 2)
    feet(g, '#ff9a1a', 0.16, 0.12, 0.1)
    face(g, 0.62, 0.4, 0.16, 0.07)
    flameTuft(g, 0, 0.86, 0, 0.36, m.accent, '#ffe35a')
  },
  marshmallow(g, m) {
    add(g, CAPSULE, mat(m.body), 0, 0.5, 0, 0.36, 0.3, 0.36)
    ball(g, '#e8c89a', 0, 0.92, 0, 0.3, 0.1, 0.3) // toasted top
    add(g, CYL, mat(m.accent), 0.06, 1.12, -0.02, 0.03, 0.38, 0.03, 0.2, 0, -0.3) // twig
    add(g, CYL, mat(m.accent), 0.14, 1.22, -0.02, 0.018, 0.14, 0.018, 0, 0, -1.1)
    for (const s of [-1, 1]) ball(g, m.body, s * 0.38, 0.45, 0.05, 0.08, 0.12, 0.08)
    feet(g, '#f0e6da', 0.14, 0.1, 0.09)
    face(g, 0.6, 0.34, 0.13, 0.065)
  },
  bunny(g, m) {
    ball(g, m.body, 0, 0.36, 0, 0.36, 0.38, 0.34)
    ball(g, m.belly, 0, 0.32, 0.18, 0.22, 0.24, 0.18)
    ball(g, m.body, 0, 0.8, 0.02, 0.33, 0.3, 0.3)
    for (const s of [-1, 1]) {
      add(g, CAPSULE, mat(m.body), s * 0.14, 1.18, -0.02, 0.075, 0.28, 0.06, 0, 0, s * -0.2)
      add(g, CAPSULE, mat(m.accent, { glow: m.glow ? 0.5 : 0.25 }), s * 0.185, 1.4, -0.02, 0.082, 0.14, 0.066, 0, 0, s * -0.2)
    }
    ball(g, '#ffffff', 0, 0.3, -0.33, 0.1)
    feet(g, m.body, 0.16, 0.2, 0.11)
    ball(g, m.belly, 0, 0.72, 0.28, 0.06, 0.04, 0.03)
    face(g, 0.84, 0.27, 0.13, 0.065)
  },
  fox(g, m) {
    ball(g, m.body, 0, 0.36, 0, 0.36, 0.38, 0.34)
    ball(g, m.belly, 0, 0.36, 0.18, 0.22, 0.26, 0.17)
    ball(g, m.body, 0, 0.82, 0.03, 0.34, 0.3, 0.3)
    ball(g, m.belly, 0, 0.74, 0.22, 0.17, 0.12, 0.12) // muzzle
    ball(g, '#1a1418', 0, 0.78, 0.34, 0.04)
    for (const s of [-1, 1]) {
      add(g, CONE, mat(m.body), s * 0.2, 1.13, 0, 0.11, 0.26, 0.07, 0, 0, s * -0.25)
      add(g, CONE, mat('#2a1c18'), s * 0.225, 1.22, 0.005, 0.05, 0.1, 0.04, 0, 0, s * -0.25)
    }
    ball(g, m.body, 0.18, 0.4, -0.36, 0.17, 0.17, 0.34).rotation.x = 0.6 // bushy tail
    ball(g, m.accent === '#ffffff' ? '#ffffff' : m.belly, 0.24, 0.62, -0.55, 0.1)
    feet(g, '#2a1c18', 0.15, 0.2, 0.1)
    face(g, 0.88, 0.27, 0.13, 0.062)
  },
  cat(g, m) {
    ball(g, m.body, 0, 0.36, 0, 0.35, 0.37, 0.33)
    ball(g, m.belly, 0, 0.33, 0.17, 0.2, 0.23, 0.17)
    ball(g, m.body, 0, 0.8, 0.02, 0.34, 0.29, 0.3)
    for (const s of [-1, 1]) {
      add(g, CONE, mat(m.body), s * 0.2, 1.07, 0, 0.11, 0.18, 0.08, 0, 0, s * -0.3)
      add(g, CONE, mat(m.belly), s * 0.2, 1.06, 0.03, 0.06, 0.11, 0.04, 0, 0, s * -0.3)
    }
    ball(g, '#ff8aa8', 0, 0.76, 0.3, 0.035, 0.025, 0.025)
    add(g, CAPSULE, mat(m.body), 0.22, 0.5, -0.32, 0.05, 0.34, 0.05, -0.5, 0, -0.4) // tail
    ball(g, m.accent, 0.33, 0.72, -0.42, 0.06)
    feet(g, m.body, 0.15, 0.2, 0.1)
    face(g, 0.84, 0.27, 0.13, 0.065)
  },
  dog(g, m) {
    ball(g, m.body, 0, 0.36, 0, 0.36, 0.37, 0.34)
    ball(g, m.belly, 0, 0.33, 0.18, 0.21, 0.24, 0.17)
    ball(g, m.body, 0, 0.82, 0.02, 0.34, 0.3, 0.31)
    ball(g, m.belly, 0, 0.73, 0.24, 0.16, 0.12, 0.12)
    ball(g, '#1a1418', 0, 0.78, 0.35, 0.05, 0.04, 0.04)
    for (const s of [-1, 1]) ball(g, m.accent, s * 0.33, 0.8, -0.02, 0.08, 0.2, 0.12).rotation.z = s * 0.35
    ball(g, m.body, 0, 0.42, -0.36, 0.07, 0.07, 0.14).rotation.x = -0.8
    feet(g, m.belly, 0.15, 0.2, 0.11)
    face(g, 0.88, 0.27, 0.14, 0.065)
  },
  bear(g, m) {
    ball(g, m.body, 0, 0.38, 0, 0.4, 0.4, 0.37)
    ball(g, m.belly, 0, 0.36, 0.2, 0.25, 0.26, 0.18, { glow: 0.25 })
    ball(g, m.body, 0, 0.86, 0.02, 0.33, 0.3, 0.3)
    ball(g, m.belly, 0, 0.78, 0.25, 0.14, 0.1, 0.1)
    ball(g, '#1a1418', 0, 0.82, 0.34, 0.05, 0.035, 0.035)
    for (const s of [-1, 1]) {
      ball(g, m.body, s * 0.25, 1.1, -0.02, 0.1, 0.1, 0.06)
      ball(g, m.accent, s * 0.25, 1.1, 0.02, 0.055, 0.055, 0.03, { glow: 0.4 })
    }
    feet(g, m.body, 0.18, 0.2, 0.12)
    face(g, 0.92, 0.27, 0.13, 0.06)
  },
  slime(g, m) {
    ball(g, m.body, 0, 0.4, 0, 0.5, 0.42, 0.46, { gloss: true, opacity: 0.92 })
    ball(g, m.accent, 0, 0.42, 0, 0.3, 0.24, 0.28, { glow: m.glow ? 0.7 : 0.3 }) // glowing core
    ball(g, m.body, 0, 0.86, -0.02, 0.14, 0.12, 0.14, { gloss: true })
    ball(g, '#ffffff', -0.2, 0.62, 0.3, 0.07, 0.05, 0.03, { opacity: 0.7 })
    for (const s of [-1, 1]) ball(g, m.body, s * 0.36, 0.08, 0.18, 0.12, 0.06, 0.12, { gloss: true })
    face(g, 0.52, 0.42, 0.15, 0.07)
  },
  ghost(g, m) {
    const o = { opacity: 0.9, glow: m.glow ? 0.35 : 0.15 }
    ball(g, m.body, 0, 0.72, 0, 0.42, 0.42, 0.4, o)
    add(g, CYL, mat(m.body, o), 0, 0.46, 0, 0.42, 0.52, 0.4)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2
      ball(g, m.body, Math.sin(a) * 0.32, 0.2, Math.cos(a) * 0.3, 0.13, 0.13, 0.13, o)
    }
    for (const s of [-1, 1]) ball(g, m.body, s * 0.46, 0.55, 0.05, 0.12, 0.08, 0.08, o)
    ball(g, m.accent, 0, 1.18, 0, 0.07, 0.07, 0.07, { glow: 0.9 })
    face(g, 0.76, 0.37, 0.14, 0.075)
  },
  dragon(g, m) {
    const glow = m.glow ? 0.45 : 0.15
    ball(g, m.body, 0, 0.4, 0, 0.38, 0.4, 0.36)
    ball(g, m.belly, 0, 0.37, 0.19, 0.23, 0.27, 0.18, { glow })
    ball(g, m.body, 0, 0.86, 0.04, 0.32, 0.29, 0.3)
    ball(g, m.body, 0, 0.78, 0.28, 0.15, 0.11, 0.12)
    for (const s of [-1, 1]) {
      add(g, CONE, mat(m.accent, { glow }), s * 0.14, 1.15, -0.04, 0.05, 0.2, 0.05, -0.3, 0, s * -0.2)
      ball(g, '#1a1418', s * 0.06, 0.8, 0.39, 0.02)
      // Wings: flat three-sided cones.
      add(g, CONE3, mat(m.accent, { glow }), s * 0.42, 0.68, -0.14, 0.3, 0.42, 0.04, 0.2, 0, s * -1.1)
    }
    for (let i = 0; i < 3; i++) add(g, CONE, mat(m.accent, { glow }), 0, 0.72 - i * 0.18, -0.36 + i * 0.02, 0.05, 0.12, 0.05, -1.2)
    add(g, CONE, mat(m.body), 0, 0.22, -0.48, 0.12, 0.42, 0.12, -1.7) // tail
    feet(g, m.body, 0.17, 0.2, 0.12)
    face(g, 0.9, 0.29, 0.13, 0.062)
  },
  bird(g, m) {
    const glow = m.glow ? 0.55 : 0.2
    ball(g, m.body, 0, 0.42, 0, 0.36, 0.38, 0.36, { glow: glow * 0.4 })
    ball(g, m.belly, 0, 0.38, 0.18, 0.22, 0.26, 0.18, { glow })
    ball(g, m.body, 0, 0.84, 0.04, 0.28, 0.27, 0.27, { glow: glow * 0.4 })
    add(g, CONE, mat('#ffb21a'), 0, 0.8, 0.34, 0.07, 0.16, 0.07, Math.PI / 2)
    for (let i = -1; i <= 1; i++) add(g, CONE, mat(m.accent, { glow }), i * 0.08, 1.15 - Math.abs(i) * 0.04, -0.02, 0.05, 0.28, 0.05, -0.3, 0, -i * 0.4)
    for (const s of [-1, 1]) ball(g, m.accent, s * 0.42, 0.5, -0.06, 0.08, 0.3, 0.2, { glow }).rotation.z = s * 0.5
    for (let i = -1; i <= 1; i++) add(g, CONE, mat(m.accent, { glow }), i * 0.12, 0.3, -0.48, 0.07, 0.46, 0.03, -2.1, 0, i * 0.3)
    feet(g, '#ffb21a', 0.14, 0.12, 0.09)
    face(g, 0.88, 0.25, 0.12, 0.06)
  },
}

export function buildPet(info) {
  const g = new Group()
  const body = new Group() // the meshes; animatePet moves this, callers move `g`
  g.add(body)
  const m = { body: '#ffd83a', belly: '#ffffff', accent: '#ff7a1a', ...(info?.model ?? {}) }
  ;(BUILDERS[m.type] ?? BUILDERS.chick)(body, m)
  g.userData.body = body
  g.userData.petId = info?.id
  return g
}

// Gentle idle motion: a hop-bob, a squash and a little sway, on the pet's inner group.
export function animatePet(g, t, phase = 0, hop = 0.06) {
  const b = g.userData.body
  if (!b) return
  const s = Math.sin(t * 3 + phase)
  b.position.y = Math.abs(s) * hop
  b.scale.set(1 + s * 0.025, 1 - s * 0.035, 1 + s * 0.025)
  b.rotation.z = Math.sin(t * 1.5 + phase) * 0.06
}

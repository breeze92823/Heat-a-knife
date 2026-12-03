// Procedural knife models. Each blade is a 2D profile (x across the blade,
// y along it, the edge on +x) extruded thin with a bevel so it catches the
// environment light like steel; handles are lathed/boxed with rivets and a
// bolster. Knives point along +Y from the grip at the origin; total length
// is in metres before any scale. Blade materials carry an emissive glow that
// heatGlow() drives from cold steel through dull red to white-hot.
import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Path,
  Shape,
  TorusGeometry,
} from 'three'
import { KNIVES, SUN_SPLITTER } from './config.js'

const geoCache = new Map()
const DEPTH = 0.022

function extrude(key, makeShape, depth = DEPTH, bevel = 0.012) {
  if (geoCache.has(key)) return geoCache.get(key)
  const g = new ExtrudeGeometry(makeShape(), { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 2, curveSegments: 10 })
  g.translate(0, 0, -depth / 2)
  g.computeVertexNormals()
  geoCache.set(key, g)
  return g
}

// Blade profiles, spine on -x, edge on +x, guard at y = 0.
const PROFILES = {
  butter: () => {
    const s = new Shape()
    s.moveTo(-0.05, 0)
    s.lineTo(-0.055, 0.42)
    s.quadraticCurveTo(-0.05, 0.53, 0.01, 0.54)
    s.quadraticCurveTo(0.065, 0.52, 0.065, 0.42)
    s.lineTo(0.06, 0)
    return s
  },
  paring: () => {
    const s = new Shape()
    s.moveTo(-0.045, 0)
    s.lineTo(-0.045, 0.3)
    s.quadraticCurveTo(-0.04, 0.4, -0.015, 0.46)
    s.quadraticCurveTo(0.05, 0.32, 0.06, 0.12)
    s.lineTo(0.06, 0)
    return s
  },
  steak: () => {
    const s = new Shape()
    s.moveTo(-0.05, 0)
    s.lineTo(-0.05, 0.38)
    s.quadraticCurveTo(-0.045, 0.5, -0.02, 0.56)
    // Serrated edge on the way back down.
    let y = 0.5
    s.lineTo(0.02, y)
    for (let i = 0; i < 12; i++) {
      y -= 0.04
      s.lineTo(0.075, y + 0.02)
      s.lineTo(0.062, y)
    }
    s.lineTo(0.065, 0)
    return s
  },
  bread: () => {
    const s = new Shape()
    s.moveTo(-0.055, 0)
    s.lineTo(-0.055, 0.74)
    s.quadraticCurveTo(-0.05, 0.8, 0.02, 0.8)
    s.quadraticCurveTo(0.075, 0.78, 0.075, 0.72)
    for (let y = 0.72; y > 0.02; y -= 0.06) s.quadraticCurveTo(0.09, y - 0.03, 0.075, y - 0.06)
    s.lineTo(0.07, 0)
    return s
  },
  chef: () => {
    const s = new Shape()
    s.moveTo(-0.07, 0)
    s.lineTo(-0.07, 0.55)
    s.quadraticCurveTo(-0.06, 0.74, -0.03, 0.82)
    s.bezierCurveTo(0.06, 0.62, 0.13, 0.35, 0.13, 0.12)
    s.quadraticCurveTo(0.13, 0.02, 0.1, 0)
    return s
  },
  santoku: () => {
    const s = new Shape()
    s.moveTo(-0.08, 0)
    s.lineTo(-0.08, 0.5)
    s.bezierCurveTo(-0.075, 0.62, -0.02, 0.7, 0.05, 0.72)
    s.quadraticCurveTo(0.12, 0.5, 0.12, 0.1)
    s.lineTo(0.11, 0)
    // Granton dimples.
    for (let i = 0; i < 6; i++) {
      const h = new Path()
      h.absellipse(0.06, 0.1 + i * 0.085, 0.012, 0.025, 0, Math.PI * 2, false)
      s.holes.push(h)
    }
    return s
  },
  carving: () => {
    const s = new Shape()
    s.moveTo(-0.05, 0)
    s.lineTo(-0.05, 0.8)
    s.quadraticCurveTo(-0.045, 0.92, -0.02, 0.98)
    s.quadraticCurveTo(0.06, 0.75, 0.07, 0.2)
    s.lineTo(0.07, 0)
    return s
  },
  cleaver: () => {
    const s = new Shape()
    s.moveTo(-0.07, 0)
    s.lineTo(-0.1, 0.06)
    s.lineTo(-0.1, 0.66)
    s.lineTo(0.2, 0.7)
    s.quadraticCurveTo(0.24, 0.4, 0.21, 0.04)
    s.lineTo(0.08, 0)
    const h = new Path()
    h.absarc(-0.045, 0.6, 0.03, 0, Math.PI * 2, false)
    s.holes.push(h)
    return s
  },
  machete: () => {
    const s = new Shape()
    s.moveTo(-0.055, 0)
    s.lineTo(-0.065, 0.78)
    s.quadraticCurveTo(-0.06, 0.98, 0.04, 1.05)
    s.quadraticCurveTo(0.12, 0.95, 0.12, 0.7)
    s.quadraticCurveTo(0.1, 0.3, 0.07, 0)
    return s
  },
  katana: () => {
    const s = new Shape()
    // Gentle curve (sori): spine and edge both bend toward -x.
    s.moveTo(-0.035, 0)
    s.quadraticCurveTo(-0.07, 0.7, -0.15, 1.28)
    s.quadraticCurveTo(-0.12, 1.36, -0.09, 1.32)
    s.quadraticCurveTo(0.02, 0.7, 0.04, 0)
    return s
  },
  scimitar: () => {
    const s = new Shape()
    s.moveTo(-0.04, 0)
    s.quadraticCurveTo(-0.06, 0.6, -0.25, 1.05)
    s.quadraticCurveTo(-0.1, 1.08, 0.06, 0.85)
    s.quadraticCurveTo(0.16, 0.55, 0.06, 0)
    return s
  },
  plasma: () => {
    const s = new Shape()
    s.moveTo(-0.05, 0)
    s.lineTo(-0.05, 1.05)
    s.quadraticCurveTo(0, 1.22, 0.05, 1.05)
    s.lineTo(0.05, 0)
    return s
  },
  sun: () => {
    const s = new Shape()
    s.moveTo(-0.08, 0)
    s.lineTo(-0.08, 0.62)
    s.quadraticCurveTo(-0.06, 0.86, 0.0, 0.95)
    // Sun-ray teeth down the edge.
    let y = 0.82
    s.lineTo(0.08, y)
    for (let i = 0; i < 7; i++) {
      s.lineTo(0.17, y - 0.04)
      s.lineTo(0.1, y - 0.1)
      y -= 0.11
    }
    s.lineTo(0.1, 0)
    const h = new Path()
    h.absarc(0.01, 0.2, 0.035, 0, Math.PI * 2, false)
    s.holes.push(h)
    return s
  },
}

const HANDLE_LEN = { katana: 0.42, scimitar: 0.3, plasma: 0.34, machete: 0.3, cleaver: 0.26, butter: 0.24 }

const steel = (color = '#d6dde4', extra = {}) =>
  new MeshStandardMaterial({ color, metalness: 0.9, roughness: 0.22, emissive: '#000000', emissiveIntensity: 1, ...extra })

// Builds a knife. Returns a Group with userData.blade = the blade material (for heat glow).
export function buildKnife(id, { shadows = true } = {}) {
  const def = id === SUN_SPLITTER.id ? SUN_SPLITTER : KNIVES.find((k) => k.id === id) ?? KNIVES[0]
  const shape = def.shape
  const g = new Group()
  g.name = `knife-${id}`

  let bladeMat
  if (shape === 'plasma') bladeMat = new MeshStandardMaterial({ color: '#7ffbff', emissive: '#22e8ff', emissiveIntensity: 1.6, metalness: 0.2, roughness: 0.2 })
  else if (shape === 'sun') bladeMat = steel('#ffcf4a', { metalness: 1, roughness: 0.18, emissive: '#ff8a00', emissiveIntensity: 0.25 })
  else if (shape === 'cleaver') bladeMat = steel('#b8c0c8', { roughness: 0.32 })
  else if (shape === 'machete') bladeMat = steel('#a7aca0', { roughness: 0.38 })
  else bladeMat = steel()
  bladeMat.userData.baseEmissive = bladeMat.emissive.clone()
  bladeMat.userData.baseIntensity = bladeMat.emissiveIntensity

  const blade = new Mesh(extrude(shape, PROFILES[shape], shape === 'cleaver' ? 0.03 : DEPTH), bladeMat)
  blade.castShadow = shadows
  g.add(blade)

  // Spine ridge for the bigger blades (a darker strip along the back).
  const accent = new MeshStandardMaterial({ color: def.accent, metalness: 0.8, roughness: 0.3 })
  const handleMat = new MeshStandardMaterial({ color: def.handle, metalness: 0.05, roughness: 0.55 })
  const hl = HANDLE_LEN[shape] ?? 0.24

  // Bolster / guard.
  if (shape === 'katana') {
    const tsuba = new Mesh(new CylinderGeometry(0.1, 0.1, 0.025, 20), accent)
    tsuba.position.y = -0.012
    g.add(tsuba)
  } else if (shape === 'scimitar' || shape === 'sun') {
    const guard = new Mesh(new BoxGeometry(0.34, 0.045, 0.06), accent)
    guard.position.y = -0.02
    g.add(guard)
    const gem = new Mesh(new CylinderGeometry(0.03, 0.03, 0.07, 12).rotateX(Math.PI / 2), new MeshStandardMaterial({ color: '#ff2a3a', emissive: '#ff0020', emissiveIntensity: 0.6, roughness: 0.1 }))
    gem.position.y = -0.02
    g.add(gem)
  } else if (shape === 'plasma') {
    const emitter = new Mesh(new CylinderGeometry(0.06, 0.05, 0.08, 16), accent)
    emitter.position.y = -0.04
    g.add(emitter)
    const ring = new Mesh(new TorusGeometry(0.06, 0.012, 8, 20).rotateX(Math.PI / 2), new MeshStandardMaterial({ color: '#38f6ff', emissive: '#38f6ff', emissiveIntensity: 2 }))
    ring.position.y = -0.01
    g.add(ring)
  } else {
    const bolster = new Mesh(new BoxGeometry(0.15, 0.04, 0.05), accent)
    bolster.position.set(0.005, -0.02, 0)
    g.add(bolster)
  }

  // Handle: rounded slab (or wrapped cylinder for the swords).
  if (shape === 'katana' || shape === 'plasma') {
    const h = new Mesh(new CylinderGeometry(0.04, 0.045, hl, 12), handleMat)
    h.position.y = -0.04 - hl / 2
    g.add(h)
    // Wrap diamonds.
    for (let i = 0; i < 6; i++) {
      const band = new Mesh(new TorusGeometry(0.044, 0.008, 6, 14).rotateX(Math.PI / 2), accent)
      band.position.y = -0.08 - i * (hl / 6.5)
      g.add(band)
    }
    const pommel = new Mesh(new CylinderGeometry(0.048, 0.04, 0.04, 12), accent)
    pommel.position.y = -0.06 - hl
    g.add(pommel)
  } else {
    const h = new Mesh(new BoxGeometry(0.1, hl, 0.07), handleMat)
    h.position.y = -0.04 - hl / 2
    h.castShadow = shadows
    g.add(h)
    const cap = new Mesh(new CylinderGeometry(0.05, 0.05, 0.07, 12).rotateX(Math.PI / 2), handleMat)
    cap.scale.set(1, 1, 1)
    cap.position.y = -0.04 - hl
    g.add(cap)
    if (shape !== 'butter') {
      const rivet = new CylinderGeometry(0.014, 0.014, 0.075, 8).rotateX(Math.PI / 2)
      for (let i = 0; i < 3; i++) {
        const r = new Mesh(rivet, accent)
        r.position.set(0, -0.09 - i * (hl - 0.1) / 2, 0)
        g.add(r)
      }
    }
  }
  g.userData.blade = bladeMat
  g.userData.length = { butter: 0.54, paring: 0.46, steak: 0.56, bread: 0.8, chef: 0.82, santoku: 0.72, carving: 0.98, cleaver: 0.7, machete: 1.05, katana: 1.32, scimitar: 1.05, plasma: 1.2, sun: 0.95 }[shape]
  return g
}

// Heat glow: t 0 = cold steel, 1 = white-hot. Writes the blade's emissive.
const RAMP = ['#000000', '#5a0600', '#c41a00', '#ff5a00', '#ffb020', '#fff1c0'].map((c) => new Color(c))
const tmp = new Color()
export function heatGlow(mat, t) {
  if (!mat) return
  t = Math.max(0, Math.min(1, t))
  const f = t * (RAMP.length - 1)
  const i = Math.min(RAMP.length - 2, Math.floor(f))
  tmp.copy(RAMP[i]).lerp(RAMP[i + 1], f - i)
  if (t < 0.02) {
    mat.emissive.copy(mat.userData.baseEmissive)
    mat.emissiveIntensity = mat.userData.baseIntensity
  } else {
    mat.emissive.copy(tmp).add(mat.userData.baseEmissive)
    mat.emissiveIntensity = 0.5 + t * 1.6
  }
}

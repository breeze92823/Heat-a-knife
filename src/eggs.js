// Hatch eggs (hatch.js): a lathe egg painted from config `look` (shell colour, hex cracks or
// spots, glowing crack colour), a topper on its crown, and a glowing inside that shows once it is
// sliced. buildEgg(egg, clip) takes an optional clipping Plane so the slice can draw two halves of
// the same egg; the topper is skipped with { topper: false }.
import { BackSide, CanvasTexture, Color, ConeGeometry, CylinderGeometry, FrontSide, Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, SphereGeometry, SRGBColorSpace, Vector2 } from 'three'

const points = []
for (let i = 0; i <= 24; i++) {
  const t = i / 24
  const a = t * Math.PI
  const r = Math.sin(a) * (1 - 0.16 * Math.cos(a)) * 0.92
  points.push(new Vector2(Math.max(0.001, r), -Math.cos(a) * 1.18))
}
const EGG = new LatheGeometry(points, 40)
const EGG_IN = EGG // same shape, scaled down for the inner shell
const CONE = new ConeGeometry(1, 1, 16)
const CYL = new CylinderGeometry(1, 1, 1, 10)
const LEAF = new SphereGeometry(1, 10, 8)

const textures = new Map() // egg id -> { map, emissive }
function paint(look) {
  const W = 512
  const H = 256
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const e = document.createElement('canvas')
  e.width = W
  e.height = H
  const g = c.getContext('2d')
  const ge = e.getContext('2d')
  g.fillStyle = look.base
  g.fillRect(0, 0, W, H)
  ge.fillStyle = '#000'
  ge.fillRect(0, 0, W, H)
  if (look.pattern === 'spots') {
    let seed = 7
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    for (let i = 0; i < 34; i++) {
      const x = rnd() * W
      const y = 30 + rnd() * (H - 60)
      const r = 8 + rnd() * 18
      for (const dx of [-W, 0, W]) {
        g.fillStyle = look.spots
        g.beginPath()
        g.ellipse(x + dx, y, r * 1.3, r, rnd() * 3, 0, Math.PI * 2)
        g.fill()
        g.fillStyle = 'rgba(255,255,255,0.25)'
        g.beginPath()
        g.ellipse(x + dx - r * 0.3, y - r * 0.3, r * 0.35, r * 0.25, 0, 0, Math.PI * 2)
        g.fill()
      }
    }
    // A few glowing speckles.
    for (let i = 0; i < 40; i++) {
      const x = rnd() * W
      const y = rnd() * H
      ge.fillStyle = look.crack
      ge.globalAlpha = 0.5
      ge.fillRect(x, y, 3, 3)
    }
  } else {
    // Hex plates with glowing seams.
    const R = 30
    const hw = Math.sqrt(3) * R
    const hex = (ctx, cx, cy, r) => {
      ctx.beginPath()
      for (let k = 0; k < 6; k++) {
        const a = (Math.PI / 3) * k + Math.PI / 6
        ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r)
      }
      ctx.closePath()
    }
    for (let row = -1; row * R * 1.5 < H + R; row++) {
      for (let col = -1; col * hw < W + hw; col++) {
        const cx = col * hw + (row % 2 ? hw / 2 : 0)
        const cy = row * R * 1.5
        // Rounded stone plates: lit centre, darker rim.
        const grad = g.createRadialGradient(cx - 7, cy - 9, 2, cx, cy, R)
        grad.addColorStop(0, '#ffffff')
        grad.addColorStop(0.08, look.base)
        grad.addColorStop(0.75, look.base)
        grad.addColorStop(1, look.dark)
        g.fillStyle = grad
        hex(g, cx, cy, R - 4)
        g.fill()
        // The seam: dark groove on the colour map, glowing line on the emissive map.
        g.strokeStyle = look.dark
        g.lineWidth = 7
        hex(g, cx, cy, R)
        g.stroke()
        g.strokeStyle = look.crack
        g.lineWidth = 3.5
        g.stroke()
        ge.strokeStyle = look.crack
        ge.lineWidth = 5
        ge.shadowColor = look.crack
        ge.shadowBlur = 8
        hex(ge, cx, cy, R)
        ge.stroke()
      }
    }
  }
  const map = new CanvasTexture(c)
  map.colorSpace = SRGBColorSpace
  map.anisotropy = 4
  const emissive = new CanvasTexture(e)
  emissive.colorSpace = SRGBColorSpace
  return { map, emissive }
}

function texturesFor(egg) {
  let t = textures.get(egg.id)
  if (!t) textures.set(egg.id, (t = paint(egg.look ?? { base: egg.shell, dark: egg.shell, crack: egg.glow, pattern: 'spots', spots: egg.spots })))
  return t
}

const glowMats = new Map()
function glowMat(color) {
  let m = glowMats.get(color)
  if (!m) glowMats.set(color, (m = new MeshStandardMaterial({ color, emissive: new Color(color), emissiveIntensity: 0.9, roughness: 0.4 })))
  return m
}

// A cartoon flame: a round base and three tongues (tallest in the middle), with a pale core.
const BALL = new SphereGeometry(1, 16, 12)
export function buildFlame(outer, core, size = 1) {
  const g = new Group()
  const mo = glowMat(outer)
  const mc = glowMat(core)
  const part = (geo, m, x, y, z, sx, sy, sz, rz = 0) => {
    const mesh = new Mesh(geo, m)
    mesh.position.set(x * size, y * size, z * size)
    mesh.scale.set(sx * size, sy * size, sz * size)
    mesh.rotation.z = rz
    g.add(mesh)
  }
  part(BALL, mo, 0, 0.2, 0, 0.32, 0.26, 0.3)
  part(CONE, mo, 0, 0.55, 0, 0.26, 0.7, 0.26)
  part(CONE, mo, -0.17, 0.42, 0, 0.15, 0.42, 0.15, 0.45)
  part(CONE, mo, 0.17, 0.42, 0, 0.15, 0.42, 0.15, -0.45)
  part(BALL, mc, 0, 0.2, 0.12, 0.18, 0.15, 0.17)
  part(CONE, mc, 0, 0.42, 0.13, 0.13, 0.36, 0.12)
  return g
}

export function buildEgg(egg, { clip = null, topper = true } = {}) {
  const look = egg.look ?? {}
  const g = new Group()
  const { map, emissive } = texturesFor(egg)
  const planes = clip ? [clip] : []
  const shell = new Mesh(
    EGG,
    new MeshStandardMaterial({ map, emissiveMap: emissive, emissive: new Color('#ffffff'), emissiveIntensity: 1.4, roughness: 0.45, side: FrontSide, clippingPlanes: planes }),
  )
  // The inside: a slightly smaller, back-facing glowing shell (only visible through a cut).
  const inner = new Mesh(EGG_IN, new MeshBasicMaterial({ color: new Color(look.crack ?? egg.glow).lerp(new Color(look.dark ?? '#000000'), 0.35), side: BackSide, clippingPlanes: planes }))
  inner.scale.setScalar(0.97)
  g.add(shell, inner)
  if (topper) {
    const top = new Group()
    top.position.y = 1.12
    if (look.topper === 'stem') {
      const m = glowMat(look.topColor ?? '#3fae3a')
      const stem = new Mesh(CYL, m)
      stem.scale.set(0.08, 0.3, 0.08)
      stem.position.y = 0.12
      stem.rotation.z = 0.25
      top.add(stem)
      for (const s of [-1, 1]) {
        const leaf = new Mesh(LEAF, m)
        leaf.scale.set(0.2, 0.05, 0.1)
        leaf.position.set(s * 0.16, 0.04, 0)
        leaf.rotation.z = s * 0.4
        top.add(leaf)
      }
    } else if (look.topper === 'flame') {
      const flame = buildFlame(look.topColor ?? '#ffb21a', '#fff2a0', 0.85)
      flame.position.y = -0.04
      top.add(flame)
      top.userData.flicker = flame.children
    }
    g.add(top)
    g.userData.top = top
  }
  g.userData.shell = shell
  return g
}

// The egg's height (centre to crown) for framing.
export const EGG_HALF_HEIGHT = 1.18

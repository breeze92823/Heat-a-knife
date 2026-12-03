// Hand-built props: the seven heat stations, knife pedestals, egg podiums,
// braziers, lamps, trees, the free-potion gift, the sealed worlds portal and
// the leaderboard boards. Each builder returns { group, update(dt, t) } plus
// whatever the game needs to drive it. Fires are flame-shader quads (fx.js)
// with ember/smoke particles; materials are shared through `mats`.
import {
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  Object3D,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TorusGeometry,
  Vector2,
  Vector3,
  DoubleSide,
  AdditiveBlending,
} from 'three'
import { HEAT_FX } from './config.js'
import { fire, flame, fxTime } from './fx.js'
import { STATION_BUILDERS, STATION_PAD, solidStation } from './stations.js'
import { fontReady, neon, put, solidBox } from './propkit.js'
import { mulberry32 } from './textures.js'

const FONT = 'Fredoka, "Arial Black", sans-serif'
const std = (color, r = 0.75, m = 0, extra = {}) => new MeshStandardMaterial({ color, roughness: r, metalness: m, ...extra })

export const mats = {
  stone: std('#8d8a86', 0.95),
  darkStone: std('#4a4644', 0.95),
  log: std('#7a4a26', 0.9),
  logEnd: std('#d8a86a', 0.85),
  coal: std('#1c1614', 1, 0, { emissive: '#ff4a00', emissiveIntensity: 0.6 }),
  iron: std('#3a3c40', 0.45, 0.8),
  gold: std('#ffc23a', 0.3, 0.9),
  white: std('#f4f4f2', 0.4),
  black: std('#222226', 0.5),
  wood: std('#9a6638', 0.85),
}

function tex(canvas, repeat = 1) {
  const t = new CanvasTexture(canvas)
  t.colorSpace = SRGBColorSpace
  t.wrapS = t.wrapT = RepeatWrapping
  t.repeat.set(repeat, repeat)
  t.anisotropy = 4
  return t
}

// --- Signs: canvas sprites that can be redrawn (prices change, locks open) ----------
// lines: [{ text, color, size (px), icon }]
export function sign(lines, worldHeight = 1.6, width = 512) {
  const c = document.createElement('canvas')
  c.width = width
  c.height = 256
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  const sprite = new Sprite(new SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false }))
  sprite.renderOrder = 8
  let current = lines
  const draw = (next = current) => {
    current = next
    const ctx = c.getContext('2d')
    const total = next.reduce((a, l) => a + (l.size ?? 64) * 1.18, 0)
    c.height = Math.ceil(total + 24)
    ctx.clearRect(0, 0, c.width, c.height)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    let y = 12
    for (const l of next) {
      const size = l.size ?? 64
      y += size * 0.59
      ctx.font = `700 ${size}px ${FONT}`
      ctx.lineWidth = size * 0.2
      ctx.strokeStyle = l.outline ?? '#1a1020'
      ctx.strokeText(l.text, c.width / 2, y)
      ctx.fillStyle = l.color ?? '#ffffff'
      ctx.fillText(l.text, c.width / 2, y)
      y += size * 0.59
    }
    t.dispose()
    t.needsUpdate = true
    sprite.scale.set((worldHeight * c.width) / c.height, worldHeight, 1)
  }
  draw()
  fontReady.then(() => draw())
  sprite.userData.draw = draw
  return sprite
}

// --- Fire light pool: one flickering point light parked at the nearest fire -------
export const fireSpots = [] // { pos: Vector3, color, strength, intensity }

// --- Stations: models live in stations.js; this builds the runtime handle -----------------
// Builds a station at (x, z), facing +X. Returns its runtime handle.
export function buildStation(scene, particles, def, x, z, locked) {
  const g = new Group()
  g.position.set(x, 0, z)
  scene.add(g)
  const info = STATION_BUILDERS[def.id](g, particles) || {}
  // Signs float over the front edge of the pad, where the player walks in.
  const top = sign([{ text: `🔥 ${def.mult.toLocaleString('en-US')}x`, color: '#ffd23a', size: 84 }, { text: def.name, size: 54 }], 2.4)
  top.position.set(STATION_PAD / 2 - 1.2, 8.4, 0)
  g.add(top)
  const lockSign = sign([{ text: `🔒 ${def.rebirths} Rebirth${def.rebirths === 1 ? '' : 's'}`, color: '#ff5a5a', size: 64 }], 1.2)
  lockSign.position.set(STATION_PAD / 2 - 1.2, 6.6, 0)
  g.add(lockSign)
  // Locked: a translucent force field over the pad.
  const fieldMat = new MeshBasicMaterial({ color: '#ff3a3a', transparent: true, opacity: 0.16, depthWrite: false, side: DoubleSide })
  const field = new Mesh(new BoxGeometry(STATION_PAD + 0.3, 5.6, STATION_PAD + 0.3), fieldMat)
  field.position.y = 2.8
  g.add(field)

  const spot = { pos: new Vector3(x + (info.fireX ?? 0), info.fireY + 0.6, z + (info.fireZ ?? 0)), color: new Color(info.light ?? '#ff7a2a'), strength: 1 }
  fireSpots.push(spot)

  // The station's flame quads (fx.js flame shader), so heating can make them flare.
  const flames = []
  g.traverse((o) => o.material?.uniforms?.uCore && flames.push({ mesh: o, sx: o.scale.x, sy: o.scale.y }))
  let flare = 0
  let flareTarget = 0
  let kick = 0

  let emberClock = 0
  let smokeClock = 0
  const handle = {
    def,
    group: g,
    center: new Vector3(x, 0, z),
    // World position of the fire's heart and its colours, for the heating effects in game.js.
    firePos: new Vector3(x + (info.fireX ?? 0), info.fireY, z + (info.fireZ ?? 0)),
    color: new Color(info.light ?? '#ff7a2a'),
    fxColor: info.fxColor ?? ['#ffe08a', info.light ?? '#ff4a00'],
    // k 0..1: how hard someone is heating here (flames grow); burst() = a one-off flare-up.
    setHeat(k) {
      flareTarget = k
    },
    burst() {
      kick = 1
    },
    setLocked(on) {
      field.visible = on
      lockSign.visible = on
    },
    update(dt, t, near) {
      info.update?.(dt, t)
      field.material.opacity = 0.12 + Math.sin(t * 2) * 0.04
      flare += (flareTarget - flare) * (1 - Math.exp(-3 * dt))
      kick = Math.max(0, kick - dt * 1.6)
      if (flare > 0.001 || kick > 0) {
        const k = 1 + flare * HEAT_FX.flare + kick * kick * 0.7
        for (const f of flames) f.mesh.scale.set(f.sx * (1 + (k - 1) * 0.6), f.sy * (k + Math.sin(t * 11 + f.sx * 7) * 0.05 * flare), 1)
      }
      if (!near) return
      const fx = x + (info.fireX ?? 0)
      emberClock -= dt
      if (emberClock <= 0) {
        emberClock = 1 / (info.emberRate ?? 10)
        if (info.fx === 'magic') particles.emit('magic', fx, info.fireY, z, 1, { c0: info.fxColor[0], c1: info.fxColor[1], area: 1.5 })
        else particles.emit('ember', fx, info.fireY, z, 1, { area: 1 })
        if (info.fx === 'spark' && Math.random() < 0.3) particles.emit('spark', fx, info.fireY, z, 2, { upScale: 0.6, spread: 2 })
      }
      smokeClock -= dt
      if (smokeClock <= 0) {
        smokeClock = 0.35
        if (info.smoke) particles.emit('smoke', fx, info.fireY + 1.6, z, 1, { area: 0.6, scale: info.smoke })
        if (info.chimney) particles.emit('smoke', x + info.chimney[0], info.chimney[1], z + info.chimney[2], 1, { scale: 1.3 })
        if (info.steam) particles.emit('smoke', x + info.steam[0], info.steam[1], z + info.steam[2], 1, { c0: '#ffffff', c1: '#ffffff', scale: 0.5, alpha: 0.7 })
      }
    },
  }
  handle.setLocked(locked)
  solidStation(def.id, x, z)
  return handle
}

// --- Canvas painters for props --------------------------------------------------------
function paintEgg(shell, spots, seed) {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 256
  const ctx = c.getContext('2d')
  const rand = mulberry32(seed)
  const grd = ctx.createLinearGradient(0, 0, 0, 256)
  grd.addColorStop(0, new Color(shell).offsetHSL(0, 0, 0.12).getStyle())
  grd.addColorStop(1, new Color(shell).offsetHSL(0, 0, -0.1).getStyle())
  ctx.fillStyle = grd
  ctx.fillRect(0, 0, 256, 256)
  ctx.fillStyle = spots
  for (let i = 0; i < 26; i++) {
    const x = rand() * 256
    const y = 30 + rand() * 200
    const r = 6 + rand() * 18
    ctx.beginPath()
    ctx.ellipse(x, y, r, r * 0.8, rand() * 3, 0, Math.PI * 2)
    ctx.fill()
    ctx.beginPath()
    ctx.ellipse(x + 256, y, r, r * 0.8, 0, 0, Math.PI * 2)
    ctx.fill()
  }
  // Zig-zag crack band.
  ctx.strokeStyle = spots
  ctx.lineWidth = 7
  ctx.beginPath()
  for (let x = 0; x <= 256; x += 16) ctx.lineTo(x, 128 + (x / 16) % 2 * 14 - 7)
  ctx.stroke()
  return c
}

// --- Knife pedestal ---------------------------------------------------------------------
export function buildPedestal(scene, x, y, z, knifeModel, special = false) {
  const g = new Group()
  g.position.set(x, y, z)
  scene.add(g)
  put(g, new BoxGeometry(3.2, 0.5, 3.2), std(special ? '#3a2a10' : '#2a2a3a', 0.7), 0, 0.25, 0)
  const padMat = std('#e23a3a', 0.5, 0, { emissive: '#e23a3a', emissiveIntensity: 0.25 })
  const pad = put(g, new BoxGeometry(2.6, 0.14, 2.6), padMat, 0, 0.56, 0, false)
  pad.receiveShadow = true
  const holder = new Group()
  holder.position.y = 2.2
  g.add(holder)
  knifeModel.scale.setScalar(special ? 2.2 : 2)
  knifeModel.rotation.z = Math.PI / 5
  holder.add(knifeModel)
  const label = sign([{ text: '...' }], 1.5)
  label.position.y = 4.9
  g.add(label)
  let glowClock = 0
  return {
    group: g,
    pad,
    label,
    center: new Vector3(x, y, z),
    setState(kind) {
      const col = kind === 'equipped' ? '#ffd02a' : kind === 'owned' ? '#3ad84a' : '#e23a3a'
      padMat.color.set(col)
      padMat.emissive.set(col)
    },
    update(dt, t, particles) {
      holder.rotation.y = t * 0.8 + x
      holder.position.y = 2.2 + Math.sin(t * 1.6 + x) * 0.15
      if (special) {
        glowClock -= dt
        if (glowClock <= 0 && particles) {
          glowClock = 0.12
          particles.emit('star', x, y + 2.4, z, 1, { c0: '#ffffff', c1: '#ffb020', scale: 0.6, upScale: 0.3, spread: 1.2 })
        }
      }
    },
  }
}

// --- Egg podium ---------------------------------------------------------------------------
const eggPoints = []
for (let i = 0; i <= 16; i++) {
  const t = i / 16
  const a = t * Math.PI
  const r = Math.sin(a) * (1 - 0.18 * Math.cos(a)) * 0.95
  eggPoints.push(new Vector2(Math.max(0.001, r), -Math.cos(a) * 1.25))
}
const eggGeo = new LatheGeometry(eggPoints, 28)
export function buildEggModel(egg, scale = 1) {
  const t = tex(paintEgg(egg.shell, egg.spots, egg.price), 1)
  const m = new Mesh(eggGeo, new MeshStandardMaterial({ map: t, roughness: 0.35, metalness: 0.05, emissive: egg.glow, emissiveIntensity: 0.12 }))
  m.scale.setScalar(scale)
  m.castShadow = true
  return m
}
export function buildEggPodium(scene, egg, x, z) {
  const g = new Group()
  g.position.set(x, 0, z)
  scene.add(g)
  put(g, new CylinderGeometry(2.3, 2.6, 0.6, 8), std('#e8e4f0', 0.6), 0, 0.3, 0)
  put(g, new CylinderGeometry(1.9, 1.9, 0.1, 32), neon(egg.glow, 1.8), 0, 0.62, 0, false)
  put(g, new CylinderGeometry(1.7, 1.7, 0.14, 32), std('#2a2440', 0.4), 0, 0.66, 0, false)
  const eggM = buildEggModel(egg, 1)
  eggM.position.y = 2.2
  g.add(eggM)
  const label = sign([{ text: egg.name, size: 62, color: '#ffffff' }, { text: `🏆 ${egg.price.toLocaleString('en-US')}`, size: 58, color: '#ffd23a' }], 1.6)
  label.position.y = 4.6
  g.add(label)
  solidBox(2.3, 0.3, 2.3, x, 0.3, z)
  let clock = 0
  return {
    egg,
    group: g,
    center: new Vector3(x, 0, z),
    update(dt, t, particles) {
      eggM.position.y = 2.2 + Math.sin(t * 2 + x) * 0.2
      eggM.rotation.y = t * 0.6
      clock -= dt
      if (clock <= 0 && particles) {
        clock = 0.25
        particles.emit('magic', x, 1.2, z, 1, { c0: '#ffffff', c1: egg.glow, area: 2.5, scale: 0.7 })
      }
    },
  }
}

// --- Brazier torch (stone column + iron bowl + fire) ---------------------------------------
export function buildBrazier(scene, x, z, h = 3.2, colors) {
  const g = new Group()
  g.position.set(x, 0, z)
  scene.add(g)
  put(g, new BoxGeometry(1.3, 0.4, 1.3), mats.darkStone, 0, 0.2, 0)
  put(g, new CylinderGeometry(0.42, 0.5, h, 8), mats.stone, 0, h / 2 + 0.3, 0)
  put(g, new TorusGeometry(0.47, 0.06, 6, 16), mats.gold, 0, h * 0.75, 0, false).rotation.x = Math.PI / 2
  put(g, new CylinderGeometry(0.95, 0.45, 0.6, 10, 1, true), std('#2a2a2e', 0.4, 0.8, { side: DoubleSide }), 0, h + 0.55, 0)
  put(g, new CylinderGeometry(0.85, 0.85, 0.1, 10), mats.coal, 0, h + 0.62, 0, false)
  fire(g, 0, h + 0.6, 0, 1.1, colors)
  solidBox(0.6, h / 2 + 0.3, 0.6, x, h / 2 + 0.3, z)
  fireSpots.push({ pos: new Vector3(x, h + 1.4, z), color: new Color('#ff8a3a'), strength: 0.6 })
  let clock = Math.random()
  return {
    update(dt, t, particles, near) {
      if (!near) return
      clock -= dt
      if (clock <= 0) {
        clock = 0.15
        particles.emit('ember', x, h + 1.2, z, 1, { area: 0.6 })
      }
    },
  }
}

// --- Instanced decor: trees, lamps, flowers -----------------------------------------------------
const dummy = new Object3D()
export function buildTrees(scene, spots) {
  const trunkGeo = new CylinderGeometry(0.28, 0.4, 2.6, 7).translate(0, 1.3, 0)
  const leafGeo = new IcosahedronGeometry(1.6, 1)
  const pineGeo = new ConeGeometry(1.8, 3.2, 8).translate(0, 1.6, 0)
  const trunks = new InstancedMesh(trunkGeo, std('#6b4226', 0.9), spots.length)
  const round = spots.filter((s) => !s.pine)
  const pines = spots.filter((s) => s.pine)
  const leaves = new InstancedMesh(leafGeo, std('#4fae3a', 0.85, 0, { flatShading: true }), round.length * 3)
  const needles = new InstancedMesh(pineGeo, std('#2e8a4a', 0.85, 0, { flatShading: true }), pines.length * 3)
  const rand = mulberry32(77)
  const leafCol = new Color()
  let li = 0
  let ni = 0
  spots.forEach((s, i) => {
    const sc = s.scale ?? 1
    dummy.position.set(s.x, 0, s.z)
    dummy.rotation.set(0, rand() * 6, 0)
    dummy.scale.setScalar(sc)
    dummy.updateMatrix()
    trunks.setMatrixAt(i, dummy.matrix)
    if (s.pine) {
      for (let k = 0; k < 3; k++) {
        dummy.position.set(s.x, (2 + k * 1.3) * sc, s.z)
        dummy.scale.setScalar(sc * (1 - k * 0.22))
        dummy.updateMatrix()
        needles.setMatrixAt(ni++, dummy.matrix)
      }
    } else {
      for (let k = 0; k < 3; k++) {
        dummy.position.set(s.x + (rand() - 0.5) * 1.4 * sc, (3 + rand() * 1.4) * sc, s.z + (rand() - 0.5) * 1.4 * sc)
        dummy.scale.setScalar(sc * (0.8 + rand() * 0.5))
        dummy.updateMatrix()
        leaves.setMatrixAt(li, dummy.matrix)
        leaves.setColorAt(li++, leafCol.setHSL(0.27 + rand() * 0.06, 0.55, 0.38 + rand() * 0.12))
      }
    }
  })
  for (const m of [trunks, leaves, needles]) {
    m.castShadow = true
    m.receiveShadow = true
    m.instanceMatrix.needsUpdate = true
    scene.add(m)
  }
  for (const s of spots) solidBox(0.4 * (s.scale ?? 1), 1.5, 0.4 * (s.scale ?? 1), s.x, 1.5, s.z)
}

export function buildLamps(scene, spots) {
  const post = new InstancedMesh(new CylinderGeometry(0.1, 0.14, 3.2, 8).translate(0, 1.6, 0), std('#2a2a34', 0.5, 0.6), spots.length)
  const base = new InstancedMesh(new BoxGeometry(0.5, 0.35, 0.5).translate(0, 0.17, 0), std('#2a2a34', 0.5, 0.6), spots.length)
  const head = new InstancedMesh(new BoxGeometry(0.55, 0.6, 0.55).translate(0, 3.45, 0), std('#2a2a34', 0.5, 0.6), spots.length)
  const bulb = new InstancedMesh(new BoxGeometry(0.42, 0.45, 0.62).translate(0, 3.45, 0), std('#fff2b0', 0.4, 0, { emissive: '#ffcf5a', emissiveIntensity: 1.6 }), spots.length)
  const bulb2 = new InstancedMesh(new BoxGeometry(0.62, 0.45, 0.42).translate(0, 3.45, 0), bulb.material, spots.length)
  spots.forEach((s, i) => {
    dummy.position.set(s.x, 0, s.z)
    dummy.rotation.set(0, 0, 0)
    dummy.scale.setScalar(1)
    dummy.updateMatrix()
    for (const m of [post, base, head, bulb, bulb2]) m.setMatrixAt(i, dummy.matrix)
    solidBox(0.15, 1.6, 0.15, s.x, 1.6, s.z)
  })
  for (const m of [post, base, head]) {
    m.castShadow = true
    scene.add(m)
  }
  scene.add(bulb, bulb2)
}

export function buildFlowers(scene, patches) {
  const rand = mulberry32(99)
  const count = patches.reduce((a, p) => a + p.n, 0)
  const stem = new InstancedMesh(new BoxGeometry(0.06, 0.4, 0.06).translate(0, 0.2, 0), std('#3a9a2a', 0.9), count)
  const petals = new InstancedMesh(new BoxGeometry(0.26, 0.12, 0.26).translate(0, 0.44, 0), std('#ffffff', 0.7), count)
  const centre = new InstancedMesh(new BoxGeometry(0.12, 0.14, 0.12).translate(0, 0.48, 0), std('#ffd23a', 0.6), count)
  const palette = ['#ffffff', '#ff8ac8', '#ffe45a', '#ff6a5a', '#b88aff', '#7ad0ff'].map((c) => new Color(c))
  let i = 0
  for (const p of patches) {
    for (let k = 0; k < p.n; k++) {
      dummy.position.set(p.x + (rand() - 0.5) * p.w, 0, p.z + (rand() - 0.5) * p.d)
      dummy.rotation.set(0, rand() * 6, 0)
      dummy.scale.setScalar(0.8 + rand() * 0.6)
      dummy.updateMatrix()
      stem.setMatrixAt(i, dummy.matrix)
      petals.setMatrixAt(i, dummy.matrix)
      centre.setMatrixAt(i, dummy.matrix)
      petals.setColorAt(i, palette[Math.floor(rand() * palette.length)])
      i++
    }
  }
  scene.add(stem, petals, centre)
}

// --- Free potion gift ---------------------------------------------------------------------------------
export function buildGift(scene, x, z) {
  const g = new Group()
  g.position.set(x, 0, z)
  scene.add(g)
  const box = new Group()
  g.add(box)
  put(box, new BoxGeometry(1.6, 1.3, 1.6), std('#e8262e', 0.5), 0, 0.65, 0)
  put(box, new BoxGeometry(1.75, 0.35, 1.75), std('#e8262e', 0.5), 0, 1.4, 0)
  const ribbon = std('#ffd23a', 0.35, 0.3)
  put(box, new BoxGeometry(0.3, 1.62, 1.78), ribbon, 0, 0.82, 0)
  put(box, new BoxGeometry(1.78, 1.62, 0.3), ribbon, 0, 0.82, 0)
  for (const s of [-1, 1]) {
    const bow = put(box, new TorusGeometry(0.28, 0.1, 8, 16), ribbon, s * 0.3, 1.78, 0)
    bow.rotation.y = Math.PI / 2
    bow.rotation.x = s * 0.5
  }
  const ring = put(g, new TorusGeometry(1.7, 0.09, 8, 48), neon('#ffe23a', 2.2), 0, 0.12, 0, false)
  ring.rotation.x = Math.PI / 2
  // Three potion bottles hovering above.
  const bottles = []
  ;['#ff5a2a', '#ffc72a', '#3adb5a'].forEach((c, i) => {
    const b = new Group()
    put(b, new SphereGeometry(0.22, 12, 10), std(c, 0.15, 0, { emissive: c, emissiveIntensity: 0.4, transparent: true, opacity: 0.9 }), 0, 0, 0, false)
    put(b, new CylinderGeometry(0.07, 0.09, 0.22, 8), std('#e8f0ff', 0.1, 0, { transparent: true, opacity: 0.7 }), 0, 0.24, 0, false)
    put(b, new CylinderGeometry(0.08, 0.08, 0.08, 8), mats.wood, 0, 0.38, 0, false)
    b.position.set((i - 1) * 0.65, 2.6, 0)
    g.add(b)
    bottles.push(b)
  })
  const label = sign([{ text: 'FREE POTIONS', color: '#ff4a3a', size: 64 }], 0.9)
  label.position.y = 3.6
  g.add(label)
  solidBox(0.8, 0.8, 0.8, x, 0.8, z)
  return {
    center: new Vector3(x, 0, z),
    label,
    setReady(on, text) {
      ring.visible = on
      bottles.forEach((b) => (b.visible = on))
      label.userData.draw([{ text: on ? 'FREE POTIONS' : text, color: on ? '#ff4a3a' : '#c8c8d0', size: 64 }])
    },
    update(dt, t) {
      box.rotation.y = Math.sin(t * 0.8) * 0.15
      bottles.forEach((b, i) => {
        b.position.y = 2.6 + Math.sin(t * 2 + i) * 0.15
        b.rotation.y = t + i
      })
      ring.scale.setScalar(1 + Math.sin(t * 3) * 0.04)
    },
  }
}

// --- Sealed worlds portal ----------------------------------------------------------------------------
export function buildPortal(scene, x, z, rebirths) {
  const g = new Group()
  g.position.set(x, 0, z)
  g.rotation.y = -Math.PI / 2
  scene.add(g)
  const frameMat = std('#1a1430', 0.6, 0.3)
  const glowMat = neon('#d04aff', 2.4)
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2
    const b = put(g, new BoxGeometry(1.1, 1.1, 1.2), frameMat, Math.cos(a) * 3.3, 3.6 + Math.sin(a) * 3.3, 0)
    b.rotation.z = a
    if (i % 2) put(g, new BoxGeometry(0.4, 0.4, 1.3), glowMat, Math.cos(a) * 3.3, 3.6 + Math.sin(a) * 3.3, 0, false).rotation.z = a
  }
  const discMat = new ShaderMaterial({
    uniforms: { uTime: fxTime },
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float uTime; varying vec2 vUv;
      void main(){ vec2 p = vUv * 2.0 - 1.0; float r = length(p); float a = atan(p.y, p.x);
        float s = sin(a * 3.0 + r * 14.0 - uTime * 3.0) * 0.5 + 0.5;
        vec3 c = mix(vec3(0.35, 0.1, 0.9), vec3(1.0, 0.4, 1.0), s) * (1.4 - r);
        c += vec3(1.0, 0.9, 1.0) * smoothstep(0.25, 0.0, r);
        gl_FragColor = vec4(c, smoothstep(1.0, 0.85, r)); }`,
  })
  put(g, new CircleGeometry(2.9, 40), discMat, 0, 3.6, 0, false)
  put(g, new BoxGeometry(8, 0.4, 3), frameMat, 0, 0.2, 0)
  const label = sign([{ text: 'Worlds', color: '#e0b0ff', size: 70 }, { text: `🔒 ${rebirths} Rebirths`, color: '#ff6a6a', size: 52 }], 1.8)
  label.position.y = 8.2
  g.add(label)
  solidBox(4, 3.8, 1.5, x, 3.8, z, -Math.PI / 2)
  return { center: new Vector3(x, 0, z), update() {} }
}

// --- Leaderboard board ------------------------------------------------------------------------------
export function buildBoard(scene, x, z, title, color) {
  const g = new Group()
  g.position.set(x, 0, z)
  scene.add(g)
  for (const s of [-1, 1]) put(g, new BoxGeometry(0.4, 7.5, 0.4), mats.black, s * 3, 3.75, 0)
  put(g, new BoxGeometry(6.6, 6.2, 0.3), mats.black, 0, 4.6, -0.05)
  const c = document.createElement('canvas')
  c.width = 384
  c.height = 448
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  const face = put(g, new PlaneGeometry(6.2, 5.8), new MeshBasicMaterial({ map: t, toneMapped: false }), 0, 4.6, 0.12, false)
  face.rotation.y = Math.PI
  face.position.z = -0.21
  solidBox(3.3, 3.75, 0.3, x, 3.75, z)
  // Rows: [{ name, value, me, rank }], rank null = unranked.
  const draw = (rows) => {
    const ctx = c.getContext('2d')
    ctx.fillStyle = '#12142a'
    ctx.fillRect(0, 0, c.width, c.height)
    ctx.fillStyle = color
    ctx.fillRect(0, 0, c.width, 70)
    ctx.font = `700 42px ${FONT}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineWidth = 8
    ctx.strokeStyle = '#1a1020'
    ctx.strokeText(title, c.width / 2, 37)
    ctx.fillStyle = '#fff'
    ctx.fillText(title, c.width / 2, 37)
    ctx.font = `600 28px ${FONT}`
    rows.slice(0, 8).forEach((r, i) => {
      const y = 104 + i * 43
      ctx.fillStyle = r.me ? 'rgba(255,210,58,0.25)' : i % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.1)'
      ctx.fillRect(10, y - 19, c.width - 20, 38)
      ctx.textAlign = 'left'
      const place = r.rank ? `#${r.rank > 999 ? '999+' : r.rank}` : '-'
      ctx.fillStyle = ['#ffd23a', '#dfe6ee', '#e0a060'][r.rank - 1] ?? '#ffffff'
      ctx.fillText(place, 18, y)
      ctx.fillStyle = '#ffffff'
      ctx.fillText(r.name.slice(0, 13), Math.max(76, 28 + ctx.measureText(place).width), y)
      ctx.textAlign = 'right'
      ctx.fillStyle = '#9ff0ff'
      ctx.fillText(r.value, c.width - 18, y)
    })
    t.needsUpdate = true
  }
  draw([])
  fontReady.then(() => draw([]))
  return { draw }
}

export { Quaternion, Matrix4 }

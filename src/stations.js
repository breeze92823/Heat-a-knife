// The seven heat-station models, each on a big square pad facing +X (the lane
// walkway). Every builder fills a Group centred on the pad and returns the fire
// info buildStation (props.js) uses: fireX/fireZ/fireY (the heart of the fire,
// pad space), emberRate, smoke/chimney/steam emitters, light colour, fx kind and
// an optional per-frame update. solidStation() adds the colliders for the solid
// furniture; the area in front of each fire stays walkable so the player can
// stand in the heat.
//   pit      Ember Pit      stone slab ring, coal bed, charred logs
//   campfire Campfire       dirt circle, log teepee, cooking tripod, tent, log fence
//   stove    Kitchen Stove  checker floor, full kitchen run, fridge, hood, pans
//   oven     Brick Oven     brick fireplace room, chimney, mantel, rug, armchair
//   arcane   Arcane Brazier rune floor, crystal pillars, swirling portal arch
//   lava     Lava Pool      stepped basalt volcano, lava falls, crater lake
//   reactor  Plasma Reactor server racks, code wall, desk, plasma core
import {
  AdditiveBlending, BoxGeometry, CanvasTexture, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DodecahedronGeometry, DoubleSide,
  ExtrudeGeometry, Group, IcosahedronGeometry, Mesh, MeshStandardMaterial, OctahedronGeometry, PlaneGeometry, RepeatWrapping, ShaderMaterial,
  Shape, SphereGeometry, SRGBColorSpace, TorusGeometry,
} from 'three'
import { fire, flame, fxTime } from './fx.js'
import { neon, put, solidBox } from './propkit.js'
import { mulberry32, paintChecker, paintTiles } from './textures.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

export const STATION_PAD = 13.5 // m, square pad of every station
const P = STATION_PAD
const HP = P / 2

const std = (color, r = 0.75, m = 0, extra = {}) => new MeshStandardMaterial({ color, roughness: r, metalness: m, ...extra })
const M = {
  stone: std('#9c9894', 0.95),
  darkStone: std('#4a4644', 0.95),
  slab: std('#c8c2ba', 0.9),
  log: std('#7a4a26', 0.9),
  logEnd: std('#e0b070', 0.85),
  charred: std('#2a1c14', 0.95),
  coal: std('#1c1614', 1, 0, { emissive: '#ff4a00', emissiveIntensity: 0.7 }),
  iron: std('#34363c', 0.45, 0.8),
  steel: std('#c0c6ce', 0.3, 0.85),
  gold: std('#ffc23a', 0.3, 0.9),
  white: std('#f4f4f2', 0.4),
  black: std('#222226', 0.5),
  wood: std('#9a6638', 0.85),
  darkWood: std('#5a3820', 0.85),
}

function canvasTex(w, h, draw, repeat = [1, 1]) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d'), w, h)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.wrapS = t.wrapT = RepeatWrapping
  t.repeat.set(repeat[0], repeat[1])
  t.anisotropy = 4
  return t
}

// --- Shared bits -----------------------------------------------------------------------------
function pad(g, mat, trim = '#3a3440') {
  put(g, new BoxGeometry(P, 0.3, P), mat, 0, 0.15, 0, false).receiveShadow = true
  const tm = std(trim, 0.8)
  for (const [x, z, w, d] of [[0, -HP + 0.15, P, 0.3], [0, HP - 0.15, P, 0.3], [-HP + 0.15, 0, 0.3, P - 0.6], [HP - 0.15, 0, 0.3, P - 0.6]]) {
    put(g, new BoxGeometry(w, 0.42, d), tm, x, 0.21, z, false)
  }
}
function logMesh(len, r = 0.18, seg = 10) {
  const g = new Group()
  const body = new Mesh(new CylinderGeometry(r, r * 1.05, len, seg), M.log)
  body.castShadow = true
  g.add(body)
  for (const s of [-1, 1]) {
    const cap = new Mesh(new CircleGeometry(r * 0.95, seg), M.logEnd)
    cap.rotation.x = (s * -Math.PI) / 2
    cap.position.y = (s * len) / 2 + s * 0.002
    g.add(cap)
  }
  return g
}
function stoneRing(g, radius, count, mat, size, seed = 1) {
  const rand = mulberry32(seed)
  const geo = new DodecahedronGeometry(size, 0)
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2
    const s = put(g, geo, mat, Math.cos(a) * radius, size * 0.5, Math.sin(a) * radius)
    s.rotation.set(rand() * 3, rand() * 3, rand() * 3)
    s.scale.set(1 + rand() * 0.3, 0.7 + rand() * 0.25, 1 + rand() * 0.3)
  }
}
function lantern(g, x, y, z, color = '#ffcf5a') {
  put(g, new BoxGeometry(0.4, 0.06, 0.4), M.iron, x, y + 0.32, z)
  put(g, new BoxGeometry(0.34, 0.5, 0.34), std('#fff0b0', 0.3, 0, { emissive: color, emissiveIntensity: 1.6, transparent: true, opacity: 0.9 }), x, y, z, false)
  put(g, new BoxGeometry(0.4, 0.06, 0.4), M.iron, x, y - 0.27, z)
}

// --- Canvas painters ---------------------------------------------------------------------------
const brickTex = (repeat) =>
  canvasTex(256, 256, (c, s) => {
    const r = mulberry32(31)
    c.fillStyle = '#d8c8b0'
    c.fillRect(0, 0, s, s)
    const bh = s / 8
    const bw = s / 4
    for (let row = 0; row < 8; row++)
      for (let i = -1; i < 5; i++) {
        const v = 0.78 + r() * 0.32
        c.fillStyle = `rgb(${178 * v},${70 * v},${48 * v})`
        c.fillRect(i * bw + (row % 2 ? bw / 2 : 0) + 3, row * bh + 3, bw - 6, bh - 6)
      }
  }, repeat)
const lavaTex = () =>
  canvasTex(256, 256, (c, s) => {
    const r = mulberry32(9)
    c.fillStyle = '#ff6a00'
    c.fillRect(0, 0, s, s)
    for (let i = 0; i < 70; i++) {
      const x = r() * s
      const y = r() * s
      const rad = 10 + r() * 30
      const dark = r() < 0.45
      for (const ox of [-s, 0, s])
        for (const oy of [-s, 0, s]) {
          const gr = c.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rad)
          gr.addColorStop(0, dark ? 'rgba(60,10,0,0.85)' : 'rgba(255,235,130,0.85)')
          gr.addColorStop(1, 'rgba(0,0,0,0)')
          c.fillStyle = gr
          c.fillRect(x + ox - rad, y + oy - rad, rad * 2, rad * 2)
        }
    }
  })
const crackedRockTex = () =>
  canvasTex(256, 256, (c, s) => {
    const r = mulberry32(14)
    c.fillStyle = '#2e2422'
    c.fillRect(0, 0, s, s)
    c.strokeStyle = '#ff6a10'
    c.lineCap = 'round'
    for (let i = 0; i < 14; i++) {
      let x = r() * s
      let y = r() * s
      c.lineWidth = 1.5 + r() * 2.5
      c.beginPath()
      c.moveTo(x, y)
      for (let k = 0; k < 5; k++) c.lineTo((x += (r() - 0.5) * 60), (y += (r() - 0.5) * 60))
      c.stroke()
    }
  }, [3, 3])
const wallTileTex = () =>
  canvasTex(128, 128, (c, s) => {
    c.fillStyle = '#cfd8e0'
    c.fillRect(0, 0, s, s)
    c.fillStyle = '#f4f8fb'
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) c.fillRect(x * 32 + 2, y * 32 + 2, 28, 28)
    c.fillStyle = '#7ab0e8'
    c.fillRect(0, 62, s, 4)
  }, [6, 2])
const runeTex = () =>
  canvasTex(512, 512, (c, s) => {
    c.clearRect(0, 0, s, s)
    c.translate(s / 2, s / 2)
    c.strokeStyle = '#e8b0ff'
    c.lineWidth = 6
    for (const r of [235, 200, 120]) {
      c.beginPath()
      c.arc(0, 0, r, 0, Math.PI * 2)
      c.stroke()
    }
    c.lineWidth = 4
    c.beginPath()
    for (let i = 0; i <= 6; i++) {
      const a = (i / 6) * Math.PI * 2 * 2 // star
      c.lineTo(Math.cos(a) * 200, Math.sin(a) * 200)
    }
    c.stroke()
    c.font = '700 34px serif'
    c.fillStyle = '#f0d0ff'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    const runes = 'ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃᛇᛈᛉᛊ'
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2
      c.save()
      c.rotate(a)
      c.fillText(runes[i], 0, -218)
      c.restore()
    }
  })
const gridTex = () =>
  canvasTex(128, 128, (c, s) => {
    c.fillStyle = '#12161c'
    c.fillRect(0, 0, s, s)
    c.strokeStyle = '#1e8a4a'
    c.lineWidth = 2
    c.strokeRect(1, 1, s - 2, s - 2)
    c.strokeStyle = 'rgba(40,220,110,0.25)'
    c.strokeRect(32, 32, 64, 64)
  }, [6, 6])
function codeScreen() {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 256
  const ctx = c.getContext('2d')
  const rand = mulberry32(77)
  const chars = '01ABCDEF<>/{}[];=+*#$'
  ctx.fillStyle = '#031208'
  ctx.fillRect(0, 0, 256, 256)
  ctx.font = '600 14px monospace'
  for (let y = 0; y < 256; y += 16)
    for (let x = 0; x < 256; x += 10) {
      ctx.fillStyle = `rgba(60,255,120,${0.35 + rand() * 0.65})`
      ctx.fillText(chars[Math.floor(rand() * chars.length)], x, y + 13)
    }
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.wrapS = t.wrapT = RepeatWrapping
  return t
}

// --- Builders ----------------------------------------------------------------------------------
export const STATION_BUILDERS = {
  pit(g) {
    const tile = new CanvasTexture(paintTiles(256, 3).color)
    tile.colorSpace = SRGBColorSpace
    tile.wrapS = tile.wrapT = RepeatWrapping
    tile.repeat.set(3, 3)
    pad(g, std('#c4beb6', 0.95, 0, { map: tile }), '#6a6660')
    // Outer ring of flat slabs, inner ring of dark stones, a glowing coal bed.
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2
      const s = put(g, new RoundedBoxGeometry(1.5, 0.3, 1.0, 2, 0.08), M.slab, Math.cos(a) * 4.2, 0.42, Math.sin(a) * 4.2)
      s.rotation.y = -a
    }
    stoneRing(g, 3.0, 16, M.darkStone, 0.62, 3)
    put(g, new CylinderGeometry(2.6, 2.7, 0.3, 28), M.charred, 0, 0.42, 0, false)
    const coalGeo = new IcosahedronGeometry(0.32, 0)
    const coals = []
    const rand = mulberry32(5)
    for (let i = 0; i < 46; i++) {
      const a = rand() * Math.PI * 2
      const r = Math.sqrt(rand()) * 2.3
      const m = put(g, coalGeo, M.coal.clone(), Math.cos(a) * r, 0.62 + rand() * 0.18, Math.sin(a) * r, false)
      m.rotation.set(rand() * 3, rand() * 3, 0)
      m.scale.setScalar(0.7 + rand() * 0.7)
      m.userData.phase = rand() * 6
      coals.push(m)
    }
    // Charred logs crossed over the coals.
    for (let i = 0; i < 3; i++) {
      const l = logMesh(3.2, 0.26)
      l.traverse((o) => o.isMesh && o.material === M.log && (o.material = M.charred))
      l.rotation.set(Math.PI / 2, (i / 3) * Math.PI, 0.12)
      l.position.set(0, 0.85, 0)
      g.add(l)
    }
    fire(g, 0, 0.6, 0, 2.2)
    // Stone seats and scattered pebbles.
    for (const [x, z] of [[-4.6, -4.4], [-4.6, 4.4]]) put(g, new RoundedBoxGeometry(1.6, 0.8, 1.2, 2, 0.15), M.stone, x, 0.7, z)
    const pebble = new DodecahedronGeometry(0.22, 0)
    for (let i = 0; i < 26; i++) {
      const a = rand() * Math.PI * 2
      const r = 5 + rand() * 1.3
      put(g, pebble, M.stone, Math.cos(a) * r, 0.36, Math.sin(a) * r, false).rotation.set(rand() * 3, rand() * 3, 0)
    }
    return {
      fireY: 1.1, emberRate: 14, smoke: 0.8, light: '#ff7a2a', fx: 'ember',
      update(dt, t) {
        for (const c of coals) c.material.emissiveIntensity = 0.5 + Math.sin(t * 2.3 + c.userData.phase) * 0.35
      },
    }
  },

  campfire(g) {
    pad(g, std('#6cbf4a', 0.95), '#4a7a2a')
    put(g, new CylinderGeometry(4.2, 4.2, 0.06, 36), std('#9a6a3a', 1), 0, 0.33, 0, false).receiveShadow = true
    stoneRing(g, 2.1, 15, M.stone, 0.5, 7)
    put(g, new CylinderGeometry(1.8, 1.8, 0.1, 24), M.coal, 0, 0.38, 0, false)
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2
      const l = logMesh(2.8, 0.17)
      l.position.set(Math.cos(a) * 0.75, 1.3, Math.sin(a) * 0.75)
      l.lookAt(0, 3.2, 0)
      l.rotateX(Math.PI / 2)
      g.add(l)
    }
    fire(g, 0, 0.35, 0, 2.6)
    // Cooking tripod with a hanging pot.
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.3
      const leg = put(g, new CylinderGeometry(0.06, 0.06, 4.4, 6), M.iron, Math.cos(a) * 1.25, 2.1, Math.sin(a) * 1.25)
      leg.lookAt(0, 4.3, 0)
      leg.rotateX(Math.PI / 2)
    }
    put(g, new CylinderGeometry(0.02, 0.02, 1.4, 4), M.iron, 0, 3.6, 0, false)
    const pot = put(g, new SphereGeometry(0.62, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.6), M.black, 0, 2.95, 0)
    pot.rotation.x = Math.PI
    put(g, new TorusGeometry(0.6, 0.05, 6, 20), M.iron, 0, 2.95, 0).rotation.x = Math.PI / 2
    // Log seats round the fire.
    for (const [x, z, r] of [[0, 4.6, 0], [0, -4.6, 0], [-4.6, 0, Math.PI / 2]]) {
      const b = logMesh(3.4, 0.38, 12)
      b.rotation.set(0, r, Math.PI / 2)
      b.position.set(x, 0.65, z)
      g.add(b)
    }
    // A ridge tent in the back corner.
    const tri = new Shape()
    tri.moveTo(-1.6, 0)
    tri.lineTo(1.6, 0)
    tri.lineTo(0, 2.4)
    tri.lineTo(-1.6, 0)
    const tent = put(g, new ExtrudeGeometry(tri, { depth: 3, bevelEnabled: false }), std('#ff8a2a', 0.8, 0, { side: DoubleSide }), -4.2, 0.3, 2.6)
    tent.rotation.y = Math.PI
    put(g, new PlaneGeometry(1.2, 1.6), std('#5a2a0a', 1), -4.2, 1.1, 2.62, false)
    // Firewood stack + lantern on a post.
    for (let row = 0; row < 3; row++)
      for (let i = 0; i < 4 - row; i++) {
        const l = logMesh(1.6, 0.24)
        l.rotation.x = Math.PI / 2
        l.position.set(-5.2 + i * 0.5 + row * 0.25, 0.55 + row * 0.42, -3.6)
        g.add(l)
      }
    put(g, new BoxGeometry(0.18, 2.6, 0.18), M.darkWood, 5.6, 1.6, -5.6)
    lantern(g, 5.6, 3.05, -5.6)
    // Log fence round the back and sides.
    const post = new CylinderGeometry(0.16, 0.18, 1.6, 8)
    const rail = (x0, z0, x1, z1) => {
      const len = Math.hypot(x1 - x0, z1 - z0)
      const n = Math.round(len / 1.8)
      for (let i = 0; i <= n; i++) put(g, post, M.darkWood, x0 + ((x1 - x0) * i) / n, 1.1, z0 + ((z1 - z0) * i) / n)
      for (const y of [0.85, 1.45]) {
        const r = put(g, new CylinderGeometry(0.08, 0.08, len, 6), M.wood, (x0 + x1) / 2, y, (z0 + z1) / 2)
        r.rotation.z = Math.PI / 2
        r.rotation.y = -Math.atan2(z1 - z0, x1 - x0)
      }
    }
    rail(-6.3, -6.3, -6.3, 6.3)
    rail(-6.3, -6.3, 3.5, -6.3)
    rail(-6.3, 6.3, 3.5, 6.3)
    return { fireY: 1.2, emberRate: 22, smoke: 1.1, light: '#ff8a3a', fx: 'ember' }
  },

  stove(g) {
    const checker = new CanvasTexture(paintChecker('#f4f4f4', '#202024', 128))
    checker.colorSpace = SRGBColorSpace
    checker.wrapS = checker.wrapT = RepeatWrapping
    checker.repeat.set(6, 6)
    pad(g, std('#ffffff', 0.5, 0, { map: checker }), '#2a2a30')
    // Back wall with tiled splash.
    put(g, new BoxGeometry(0.4, 5.2, P - 0.6), std('#ffffff', 0.6, 0, { map: wallTileTex() }), -HP + 0.5, 2.9, 0)
    const cab = std('#5a8ad8', 0.55)
    const counterTop = std('#f6f1e8', 0.3)
    const handle = M.steel
    const BX = -HP + 1.7 // front face of the back run is at BX + 0.9
    // Cabinet run (left and right of the stove).
    for (const z of [-4.2, 4.2]) {
      put(g, new BoxGeometry(1.8, 1.9, 3.2), cab, BX, 1.25, z)
      put(g, new BoxGeometry(2, 0.14, 3.4), counterTop, BX + 0.05, 2.27, z)
      for (const dz of [-0.8, 0.8]) {
        put(g, new BoxGeometry(0.04, 1.4, 1.4), std('#4a7ac8', 0.5), BX + 0.92, 1.2, z + dz, false)
        put(g, new BoxGeometry(0.08, 0.5, 0.08), handle, BX + 0.97, 1.5, z + dz * 0.25, false)
      }
      // Upper cabinets.
      put(g, new BoxGeometry(1.2, 1.5, 3.2), cab, -HP + 1.2, 4.4, z)
    }
    // Sink in the right run, cutting board + tomatoes + knife block on the left.
    put(g, new BoxGeometry(1.3, 0.2, 1.8), std('#9aa4ae', 0.2, 0.9), BX + 0.1, 2.28, 4.2, false)
    const tap = put(g, new TorusGeometry(0.35, 0.06, 8, 16, Math.PI), M.steel, BX - 0.6, 2.7, 4.2)
    tap.rotation.y = Math.PI / 2
    put(g, new BoxGeometry(1.2, 0.08, 1.6), std('#c8945a', 0.7), BX + 0.2, 2.38, -4.4)
    for (const [dx, dz] of [[0, -0.3], [0.3, 0.2], [-0.2, 0.4]]) put(g, new SphereGeometry(0.22, 12, 10), std('#e8262a', 0.35), BX + 0.2 + dx, 2.62, -4.4 + dz)
    put(g, new BoxGeometry(0.6, 0.8, 0.5), M.darkWood, BX - 0.4, 2.7, -3.3)
    for (let i = 0; i < 3; i++) put(g, new BoxGeometry(0.08, 0.35, 0.08), M.black, BX - 0.4, 3.2, -3.45 + i * 0.15, false)
    // The stove: body, cooktop, four gas burners, glowing oven window, knobs.
    put(g, new BoxGeometry(2, 2, 3.4), std('#f2f2f0', 0.3, 0.15), BX + 0.05, 1.3, 0)
    put(g, new BoxGeometry(2.05, 0.1, 3.45), M.black, BX + 0.05, 2.33, 0)
    const burnerMat = std('#2a0a00', 0.6, 0.3, { emissive: '#ff2a00', emissiveIntensity: 1.2 })
    for (const [dx, dz] of [[-0.45, -0.8], [-0.45, 0.8], [0.45, -0.8], [0.45, 0.8]]) {
      put(g, new TorusGeometry(0.34, 0.06, 8, 20), burnerMat, BX + 0.05 + dx, 2.4, dz, false).rotation.x = Math.PI / 2
      put(g, new BoxGeometry(0.9, 0.05, 0.08), M.iron, BX + 0.05 + dx, 2.44, dz, false)
      fire(g, BX + 0.05 + dx, 2.42, dz, 0.42, { core: '#e8fbff', outer: '#3a7aff', tip: '#7a3aff', speed: 1.6 })
    }
    put(g, new BoxGeometry(0.06, 1.2, 2.6), std('#d8d8d6', 0.3, 0.2), BX + 1.08, 1.15, 0)
    put(g, new BoxGeometry(0.07, 0.7, 1.8), std('#2a0800', 0.2, 0, { emissive: '#ff5a10', emissiveIntensity: 1.8 }), BX + 1.1, 1.15, 0, false)
    put(g, new BoxGeometry(0.12, 0.1, 2), M.steel, BX + 1.18, 1.9, 0, false)
    for (let i = 0; i < 5; i++) put(g, new CylinderGeometry(0.1, 0.1, 0.12, 12).rotateZ(Math.PI / 2), M.black, BX + 1.1, 2.1, -1.2 + i * 0.6, false)
    // Pan with a fried egg, a steaming pot.
    put(g, new CylinderGeometry(0.55, 0.5, 0.14, 20), M.black, BX + 0.5, 2.52, -0.8)
    put(g, new BoxGeometry(0.9, 0.06, 0.12), M.black, BX + 1.3, 2.55, -0.8)
    put(g, new CylinderGeometry(0.38, 0.4, 0.04, 16), M.white, BX + 0.5, 2.6, -0.8, false)
    put(g, new SphereGeometry(0.14, 10, 8), std('#ffb81a', 0.3), BX + 0.5, 2.62, -0.8, false).scale.y = 0.5
    put(g, new CylinderGeometry(0.5, 0.45, 0.7, 18), std('#c0c4c8', 0.2, 0.9), BX - 0.4, 2.78, 0.8)
    put(g, new CylinderGeometry(0.52, 0.52, 0.06, 18), std('#a0a4a8', 0.2, 0.9), BX - 0.4, 3.15, 0.8)
    // Extractor hood.
    put(g, new BoxGeometry(1.8, 0.5, 3.6), std('#c8ccd0', 0.3, 0.7), -HP + 1.3, 4.6, 0)
    put(g, new BoxGeometry(0.9, 1.5, 1.4), std('#c8ccd0', 0.3, 0.7), -HP + 0.9, 5.5, 0)
    // Fridge at the end of the run.
    put(g, new RoundedBoxGeometry(2.2, 4.6, 2, 2, 0.12), std('#eef2f4', 0.3, 0.2), -HP + 1.6, 2.6, HP - 1.4)
    put(g, new BoxGeometry(0.04, 0.02, 1.9), std('#b8c0c8'), -HP + 2.72, 3.4, HP - 1.4, false)
    for (const y of [2.2, 4]) put(g, new BoxGeometry(0.1, 0.9, 0.1), M.steel, -HP + 2.78, y, HP - 2.1, false)
    // Hanging utensil rail.
    put(g, new CylinderGeometry(0.04, 0.04, 2.4, 6).rotateX(Math.PI / 2), M.steel, -HP + 0.8, 3.6, -4.2, false)
    for (let i = 0; i < 4; i++) put(g, new BoxGeometry(0.05, 0.7, 0.18), M.steel, -HP + 0.85, 3.2, -5 + i * 0.5, false)
    return { fireY: 2.6, fireX: BX + 0.05, emberRate: 5, smoke: 0, steam: [BX - 0.4, 3.4, 0.8], light: '#7aa0ff', fx: 'spark' }
  },

  oven(g) {
    pad(g, std('#ffffff', 0.9, 0, { map: brickTex([4, 4]) }), '#5a2a1a')
    const brick = std('#ffffff', 0.9, 0, { map: brickTex([1, 1.4]) })
    const brickWide = std('#ffffff', 0.9, 0, { map: brickTex([2, 0.6]) })
    const FX = -HP + 1.9 // front of the fireplace
    // Side walls (L-shaped room corner) and the fireplace.
    put(g, new BoxGeometry(0.6, 5, P - 0.6), std('#ffffff', 0.9, 0, { map: brickTex([5, 2]) }), -HP + 0.6, 2.8, 0)
    for (const s of [-1, 1]) put(g, new BoxGeometry(1.4, 4.4, 1.4), brick, FX - 0.4, 2.5, s * 2.4)
    put(g, new BoxGeometry(1.4, 1.4, 6.2), brickWide, FX - 0.4, 5.3, 0)
    put(g, new BoxGeometry(1.6, 0.25, 6.6), std('#4a2a18', 0.8), FX - 0.3, 6.1, 0) // mantel
    put(g, new BoxGeometry(2.2, 7, 2.2), brick, FX - 0.9, 9.5, 0) // chimney
    put(g, new BoxGeometry(2.6, 0.35, 2.6), std('#5a2a1a', 0.9), FX - 0.9, 13.1, 0)
    put(g, new BoxGeometry(1.2, 3.4, 3.4), std('#1a0e0a', 1), FX - 1.2, 2, 0, false) // firebox back
    put(g, new BoxGeometry(2.6, 0.3, 5.4), std('#8a8480', 0.9), FX + 0.4, 0.45, 0) // hearth slab
    // Grate + logs + fire.
    for (let i = 0; i < 5; i++) put(g, new BoxGeometry(1.2, 0.08, 0.08), M.iron, FX - 0.4, 0.85, -0.9 + i * 0.45, false)
    for (let i = 0; i < 3; i++) {
      const l = logMesh(2.2, 0.24)
      l.rotation.x = Math.PI / 2
      l.rotation.z = (i - 1) * 0.3
      l.position.set(FX - 0.5 + i * 0.25, 1.05 + (i === 1 ? 0.32 : 0), 0)
      g.add(l)
    }
    fire(g, FX - 0.4, 0.95, 0, 2.2)
    // Mantel candles + clock.
    for (const z of [-2.6, 2.6]) {
      put(g, new CylinderGeometry(0.12, 0.12, 0.6, 10), std('#fff4e0', 0.6), FX - 0.3, 6.55, z)
      const f = flame({ w: 0.22, h: 0.4, speed: 1.8 })
      f.position.set(FX - 0.3, 6.85, z)
      g.add(f)
    }
    put(g, new CylinderGeometry(0.45, 0.45, 0.15, 20).rotateZ(Math.PI / 2), M.gold, FX - 0.3, 6.75, 0)
    put(g, new CircleGeometry(0.38, 20).rotateY(Math.PI / 2), M.white, FX - 0.2, 6.75, 0, false)
    // Rug, armchair, fire tools, wood basket.
    put(g, new BoxGeometry(4, 0.05, 5), std('#b8262a', 0.95), 1.4, 0.33, 0, false)
    put(g, new BoxGeometry(3.4, 0.06, 4.4), std('#e8c23a', 0.95), 1.4, 0.34, 0, false)
    put(g, new BoxGeometry(3, 0.07, 4), std('#b8262a', 0.95), 1.4, 0.35, 0, false)
    const chair = std('#7a1a2a', 0.8)
    put(g, new RoundedBoxGeometry(1.8, 0.9, 1.8, 2, 0.2), chair, 2.6, 0.9, -4.6)
    put(g, new RoundedBoxGeometry(1.8, 1.6, 0.5, 2, 0.2), chair, 2.6, 1.9, -5.3)
    for (const s of [-1, 1]) put(g, new RoundedBoxGeometry(0.4, 1, 1.8, 2, 0.15), chair, 2.6 + s * 0.9, 1.4, -4.6)
    put(g, new CylinderGeometry(0.04, 0.04, 1.8, 6), M.iron, FX + 0.9, 1.2, 3.4)
    put(g, new CylinderGeometry(0.25, 0.25, 0.06, 12), M.iron, FX + 0.9, 0.35, 3.4)
    put(g, new CylinderGeometry(0.7, 0.6, 0.8, 16, 1, true), std('#8a5a2a', 0.9, 0, { side: DoubleSide }), FX + 0.4, 0.7, -4.2)
    for (let i = 0; i < 4; i++) {
      const l = logMesh(1.2, 0.16)
      l.rotation.set(Math.PI / 2, 0, (i - 1.5) * 0.3)
      l.position.set(FX + 0.4 + (i - 1.5) * 0.25, 1.1, -4.2)
      g.add(l)
    }
    return { fireY: 1.4, fireX: FX - 0.4, emberRate: 16, smoke: 0, chimney: [FX - 0.9, 13.4, 0], light: '#ff7020', fx: 'ember' }
  },

  arcane(g) {
    const rune = std('#2e2048', 0.7)
    put(g, new BoxGeometry(P, 0.3, P), rune, 0, 0.15, 0, false).receiveShadow = true
    put(g, new CylinderGeometry(6.2, 6.4, 0.3, 8), std('#3a2a5a', 0.6), 0, 0.4, 0, false)
    const circle = put(g, new CircleGeometry(5.6, 48), new MeshStandardMaterial({ map: runeTex(), transparent: true, emissive: '#b04aff', emissiveIntensity: 1.2, emissiveMap: null, depthWrite: false }), 0, 0.57, 0, false)
    circle.rotation.x = -Math.PI / 2
    circle.material.emissiveMap = circle.material.map
    const crystalMat = std('#c78aff', 0.15, 0.1, { emissive: '#a03aff', emissiveIntensity: 1.3, transparent: true, opacity: 0.92 })
    const crystals = []
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6
      const x = Math.cos(a) * 5
      const z = Math.sin(a) * 5
      if (x < -3) continue // the arch stands at the back
      put(g, new CylinderGeometry(0.45, 0.6, 2.4, 6), M.darkStone, x, 1.6, z)
      put(g, new CylinderGeometry(0.7, 0.7, 0.25, 6), std('#5a3a8a', 0.6), x, 2.9, z)
      const c = put(g, new OctahedronGeometry(0.55, 0), crystalMat, x, 3.9, z, false)
      c.scale.y = 1.8
      crystals.push(c)
    }
    // The portal arch at the back: a ring of blocks with a swirling disc.
    const arch = new Group()
    arch.position.set(-HP + 1.3, 0, 0)
    arch.rotation.y = Math.PI / 2
    g.add(arch)
    const frame = std('#1a1430', 0.6, 0.3)
    const glowBlock = neon('#d04aff', 2.4)
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2
      const b = put(arch, new BoxGeometry(1.1, 1.1, 1.3), frame, Math.cos(a) * 3.6, 4.4 + Math.sin(a) * 3.6, 0)
      b.rotation.z = a
      if (i % 2) put(arch, new BoxGeometry(0.4, 0.4, 1.4), glowBlock, Math.cos(a) * 3.6, 4.4 + Math.sin(a) * 3.6, 0, false).rotation.z = a
    }
    const disc = new ShaderMaterial({
      uniforms: { uTime: fxTime },
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: AdditiveBlending,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform float uTime; varying vec2 vUv;
        void main(){ vec2 p = vUv * 2.0 - 1.0; float r = length(p); float a = atan(p.y, p.x);
          float s = sin(a * 4.0 + r * 16.0 - uTime * 3.5) * 0.5 + 0.5;
          vec3 c = mix(vec3(0.3, 0.05, 0.8), vec3(1.0, 0.35, 1.0), s) * (1.5 - r);
          c += vec3(1.0, 0.9, 1.0) * smoothstep(0.3, 0.0, r);
          gl_FragColor = vec4(c, smoothstep(1.0, 0.85, r)); }`,
    })
    put(arch, new CircleGeometry(3.2, 48), disc, 0, 4.4, 0, false)
    put(arch, new BoxGeometry(9, 0.6, 2), frame, 0, 0.6, 0)
    // Central brazier.
    put(g, new CylinderGeometry(0.4, 0.7, 1.6, 8), M.darkStone, 0, 1.3, 0)
    put(g, new CylinderGeometry(1.5, 0.6, 0.7, 12, 1, true), std('#2a1a3a', 0.5, 0.6, { side: DoubleSide }), 0, 2.4, 0)
    fire(g, 0, 2.2, 0, 2, { core: '#ffffff', outer: '#d03aff', tip: '#3a6aff', speed: 1.2 })
    const ring = put(g, new TorusGeometry(2.4, 0.07, 6, 48), neon('#d07aff', 2.5), 0, 4.6, 0, false)
    const ring2 = put(g, new TorusGeometry(1.8, 0.05, 6, 40), neon('#7ab0ff', 2.5), 0, 5.2, 0, false)
    // Floating rune stones orbiting the brazier.
    const stones = []
    for (let i = 0; i < 5; i++) {
      const s = put(g, new BoxGeometry(0.5, 0.7, 0.18), std('#4a3a6a', 0.5, 0, { emissive: '#b04aff', emissiveIntensity: 0.6 }), 0, 0, 0)
      stones.push(s)
    }
    return {
      fireY: 2.8, emberRate: 12, smoke: 0, light: '#c050ff', fx: 'magic', fxColor: ['#ffffff', '#c04aff'],
      update(dt, t) {
        ring.rotation.set(Math.PI / 2, 0, t * 0.6)
        ring2.rotation.set(Math.PI / 2.3, Math.sin(t * 0.5) * 0.4, -t * 0.9)
        circle.rotation.z = t * 0.08
        crystals.forEach((c, i) => {
          c.position.y = 3.9 + Math.sin(t * 1.5 + i) * 0.22
          c.rotation.y = t + i
        })
        stones.forEach((s, i) => {
          const a = t * 0.7 + (i / stones.length) * Math.PI * 2
          s.position.set(Math.cos(a) * 3, 3.2 + Math.sin(t * 2 + i) * 0.3, Math.sin(a) * 3)
          s.rotation.y = -a
        })
      },
    }
  },

  lava(g) {
    pad(g, std('#ffffff', 0.95, 0, { map: crackedRockTex(), emissive: '#ff3a00', emissiveIntensity: 0.25 }), '#1a1210')
    const basalt = std('#2e2624', 0.95, 0, { flatShading: true })
    const lt = lavaTex()
    const lavaMat = new MeshStandardMaterial({ color: '#ff7a1a', emissive: '#ff4a00', emissiveMap: lt, emissiveIntensity: 1.9, map: lt, roughness: 0.6 })
    // Stepped volcano at the back half of the pad.
    const VX = -2.2
    const tiers = [9.6, 7.6, 5.6, 3.8]
    tiers.forEach((w, i) => put(g, new BoxGeometry(w, 1.1, w), basalt, VX, 0.85 + i * 1.1, 0))
    const topY = 0.3 + tiers.length * 1.1
    const lake = put(g, new BoxGeometry(2.8, 0.1, 2.8), lavaMat, VX, topY + 0.02, 0, false)
    void lake
    // Lava falls down the front and sides, step by step.
    for (const [dx, dz, rot] of [[1, 0, 0], [0, 1, Math.PI / 2], [0, -1, -Math.PI / 2]]) {
      tiers.forEach((w, i) => {
        const y = 0.85 + i * 1.1
        const s = put(g, new BoxGeometry(0.12, 1.12, 1.1), lavaMat, VX + dx * (w / 2 + 0.01), y, dz * (w / 2 + 0.01), false)
        s.rotation.y = rot
        put(g, new BoxGeometry(1.05, 0.06, 1.1), lavaMat, VX + dx * (w / 2 - 0.5), y + 0.57, dz * (w / 2 - 0.5), false).rotation.y = rot
      })
    }
    // Lava pool spreading at the volcano's foot.
    const pool = put(g, new CircleGeometry(2.4, 32), lavaMat, VX + 5.8, 0.32, 0, false)
    pool.rotation.x = -Math.PI / 2
    pool.scale.set(0.6, 1.6, 1)
    const rand = mulberry32(17)
    const rockGeo = new DodecahedronGeometry(0.6, 0)
    for (let i = 0; i < 16; i++) {
      const a = rand() * Math.PI * 2
      const r = 5.4 + rand() * 0.8
      const m = put(g, rockGeo, basalt, Math.cos(a) * r, 0.45, Math.sin(a) * r)
      m.scale.setScalar(0.5 + rand() * 0.8)
      m.rotation.set(rand() * 3, rand() * 3, 0)
    }
    fire(g, VX - 0.4, topY, 0.4, 1.6, { core: '#fff0a0', outer: '#ff4a00', tip: '#ff0000' })
    fire(g, VX + 0.6, topY, -0.5, 1.3, { core: '#fff0a0', outer: '#ff4a00', tip: '#ff0000' })
    const bubbles = []
    for (let i = 0; i < 6; i++) {
      const b = put(g, new SphereGeometry(0.24, 10, 8), lavaMat, VX + (rand() - 0.5) * 2.2, topY + 0.05, (rand() - 0.5) * 2.2, false)
      b.userData.phase = rand() * 5
      bubbles.push(b)
    }
    return {
      fireY: topY + 0.4, fireX: VX, emberRate: 26, smoke: 1.5, light: '#ff5010', fx: 'spark',
      update(dt, t) {
        lt.offset.set(t * 0.02, t * 0.013)
        for (const b of bubbles) {
          const k = (t * 0.6 + b.userData.phase) % 1
          b.scale.setScalar(Math.sin(k * Math.PI) * 1.3 + 0.01)
        }
      },
    }
  },

  reactor(g) {
    pad(g, std('#ffffff', 0.4, 0.6, { map: gridTex() }), '#0a2a14')
    const strip = neon('#3aff7a', 2.2)
    for (const s of [-1, 1]) put(g, new BoxGeometry(P - 0.6, 0.06, 0.14), strip, 0, 0.44, s * (HP - 0.35), false)
    // Server racks along the back and sides, with blinking LEDs.
    const rack = std('#1a1e26', 0.35, 0.8)
    const blinks = []
    const ledGreen = neon('#3aff7a', 2.2)
    const ledCyan = neon('#38f6ff', 2.2)
    const racks = [[-HP + 1, -4.4, 0], [-HP + 1, 4.4, 0], [-1.6, -HP + 1, Math.PI / 2], [-1.6, HP - 1, -Math.PI / 2], [1.8, -HP + 1, Math.PI / 2], [1.8, HP - 1, -Math.PI / 2]]
    for (const [x, z, ry] of racks) {
      const r = new Group()
      r.position.set(x, 0, z)
      r.rotation.y = ry
      g.add(r)
      put(r, new BoxGeometry(1.4, 5, 2.2), rack, 0, 2.8, 0)
      for (let i = 0; i < 9; i++) {
        put(r, new BoxGeometry(0.06, 0.32, 1.9), std('#2a303a', 0.4, 0.7), 0.71, 0.8 + i * 0.5, 0, false)
        const led = put(r, new BoxGeometry(0.05, 0.08, 0.5), i % 3 ? ledGreen : ledCyan, 0.75, 0.8 + i * 0.5, -0.5 + (i % 2) * 0.4, false)
        blinks.push(led)
      }
    }
    // The big code screen on the back wall + desk with keyboard and chair.
    const screen = codeScreen()
    put(g, new BoxGeometry(0.4, 4.4, 6), std('#101418', 0.4, 0.7), -HP + 0.6, 3.6, 0)
    const sm = put(g, new PlaneGeometry(5.4, 3.8), new MeshStandardMaterial({ map: screen, emissive: '#ffffff', emissiveMap: screen, emissiveIntensity: 1.4, color: '#000000' }), -HP + 0.81, 3.6, 0, false)
    sm.rotation.y = Math.PI / 2
    put(g, new BoxGeometry(1.6, 0.12, 3.6), std('#2a303a', 0.4, 0.6), -HP + 2.6, 1.7, 0)
    for (const s of [-1, 1]) put(g, new BoxGeometry(1.4, 1.4, 0.12), std('#2a303a', 0.4, 0.6), -HP + 2.6, 1, s * 1.7)
    put(g, new BoxGeometry(0.5, 0.06, 1.6), std('#0e1014', 0.4), -HP + 2.8, 1.8, 0, false)
    put(g, new BoxGeometry(0.45, 0.02, 1.5), ledGreen, -HP + 2.8, 1.84, 0, false)
    put(g, new CylinderGeometry(0.5, 0.5, 0.15, 16), std('#16181c', 0.5), -HP + 3.9, 1.1, 0)
    put(g, new BoxGeometry(0.15, 1.1, 1), std('#16181c', 0.5), -HP + 4.35, 1.7, 0)
    put(g, new CylinderGeometry(0.06, 0.06, 0.8, 8), M.steel, -HP + 3.9, 0.7, 0)
    // Plasma core in front, on a pedestal, inside spinning rings.
    const CX = 1.2
    put(g, new CylinderGeometry(1.3, 1.7, 1.2, 8), rack, CX, 0.9, 0)
    put(g, new TorusGeometry(1.4, 0.08, 6, 32), strip, CX, 1.5, 0, false).rotation.x = Math.PI / 2
    const core = put(g, new SphereGeometry(0.8, 24, 16), neon('#7affb0', 3), CX, 3.1, 0, false)
    const rings = []
    for (let i = 0; i < 3; i++) rings.push(put(g, new TorusGeometry(1.3 + i * 0.35, 0.08, 8, 40), std('#9aa4b0', 0.3, 0.9), CX, 3.1, 0))
    fire(g, CX, 1.5, 0, 1.4, { core: '#ffffff', outer: '#3aff7a', tip: '#00a0ff', speed: 1.8 })
    // Floor cables from the racks to the core.
    for (const z of [-2.6, 2.6]) {
      const cable = put(g, new TorusGeometry(2.4, 0.08, 6, 20, Math.PI), std('#0a0c10', 0.6), -1.4, 0.32, z * 0.4, false)
      cable.rotation.x = -Math.PI / 2
    }
    return {
      fireY: 3.1, fireX: CX, emberRate: 14, smoke: 0, light: '#3aff8a', fx: 'magic', fxColor: ['#ffffff', '#3aff7a'],
      update(dt, t) {
        rings.forEach((r, i) => {
          r.rotation.x = t * (0.8 + i * 0.4)
          r.rotation.y = t * (0.5 - i * 0.3)
        })
        core.scale.setScalar(1 + Math.sin(t * 6) * 0.06)
        blinks.forEach((b, i) => (b.visible = Math.sin(t * 3 + i * 1.7) > -0.3))
        screen.offset.y = -t * 0.12
      },
    }
  },
}

// Colliders for each station's solid furniture (pad space offsets added to the station's x, z).
const SOLIDS = {
  pit: [[0.8, 0.4, 0.6, -4.6, 0.7, -4.4], [0.8, 0.4, 0.6, -4.6, 0.7, 4.4]],
  campfire: [[1.7, 0.4, 0.4, 0, 0.6, 4.6], [1.7, 0.4, 0.4, 0, 0.6, -4.6], [0.4, 0.4, 1.7, -4.6, 0.6, 0], [1.6, 1.2, 1.5, -4.2, 1.2, 1.1], [0.2, 1, 6.3, -6.3, 1, 0], [4.9, 1, 0.2, -1.4, 1, -6.3], [4.9, 1, 0.2, -1.4, 1, 6.3]],
  stove: [[1.2, 1.4, 6.2, -HP + 2, 1.4, 0], [1.1, 2.4, 1, -HP + 1.6, 2.4, HP - 1.4]],
  oven: [[1, 2.5, 0.7, -HP + 1.5, 2.5, -2.4], [1, 2.5, 0.7, -HP + 1.5, 2.5, 2.4], [0.6, 2.5, P / 2 - 0.3, -HP + 0.6, 2.5, 0], [1, 1, 1, 2.6, 1, -4.8]],
  arcane: [[0.6, 2.5, 4.5, -HP + 1.3, 2.5, 0]],
  lava: [[4.8, 0.85, 4.8, -2.2, 0.85, 0], [3.8, 1.4, 3.8, -2.2, 1.4, 0], [2.8, 2.5, 2.8, -2.2, 2.5, 0], [1.9, 3, 1.9, -2.2, 3, 0]],
  reactor: [[0.7, 2.5, 1.1, -HP + 1, 2.5, -4.4], [0.7, 2.5, 1.1, -HP + 1, 2.5, 4.4], [1.1, 2.5, 0.7, -1.6, 2.5, -HP + 1], [1.1, 2.5, 0.7, -1.6, 2.5, HP - 1], [1.1, 2.5, 0.7, 1.8, 2.5, -HP + 1], [1.1, 2.5, 0.7, 1.8, 2.5, HP - 1], [0.8, 1, 1.8, -HP + 2.6, 1, 0], [1.4, 0.75, 1.4, 1.2, 0.75, 0]],
}
// Arcane pillars (all but the ones the arch replaces).
for (let i = 0; i < 6; i++) {
  const a = (i / 6) * Math.PI * 2 + Math.PI / 6
  const x = Math.cos(a) * 5
  if (x >= -3) SOLIDS.arcane.push([0.5, 1.5, 0.5, x, 1.5, Math.sin(a) * 5])
}
export function solidStation(id, x, z) {
  solidBox(HP, 0.15, HP, x, 0.15, z) // the pad itself (0.3 m: the controller steps up onto it)
  for (const [hx, hy, hz, dx, y, dz] of SOLIDS[id] ?? []) solidBox(hx, hy, hz, x + dx, y, z + dz)
}

export { Color, ConeGeometry }

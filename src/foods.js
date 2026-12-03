// The slice stack's props: one modelled object per layer (butter sticks in
// printed wrappers, holey cheese, a frosted layer cake, a wax wheel, a soap bar,
// an ice block ... down to a glowing star core). Each builder works in layer
// space: x and z within +-S/2, y from 0 (bottom of the slot) to H (top).
// Every part also records its cross-section on the cut plane (z = 0) with an
// "inside" colour, so slicezone.js can cap the two halves when a layer is cut.
import {
  BoxGeometry, CanvasTexture, Color, ConeGeometry, CylinderGeometry, DodecahedronGeometry, ExtrudeGeometry, Group, IcosahedronGeometry,
  LatheGeometry, Mesh, MeshStandardMaterial, OctahedronGeometry, Shape, SphereGeometry, SRGBColorSpace, TorusGeometry, Vector2,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mulberry32 } from './textures.js'

const FONT = 'Fredoka, "Arial Black", sans-serif'
const std = (color, extra = {}) => new MeshStandardMaterial({ color, roughness: 0.6, metalness: 0, ...extra })

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d'), w, h)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 4
  return t
}

// --- Part helpers: add a mesh and record its cut-plane cross-section ---------------------
function kit(group, caps) {
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new Mesh(geo, mat)
    m.position.set(x, y, z)
    m.rotation.set(rx, ry, rz)
    group.add(m)
    return m
  }
  return {
    add,
    // Axis-aligned box (optionally rounded) centred at (x, y, z).
    box(w, h, d, mat, x, y, z, cap, round = 0) {
      const geo = round > 0 ? new RoundedBoxGeometry(w, h, d, 3, round) : new BoxGeometry(w, h, d)
      const m = add(geo, mat, x, y, z)
      if (cap && Math.abs(z) < d / 2) caps.push({ x, y, w: w - round * 0.6, h: h - round * 0.6, color: cap })
      return m
    },
    // Upright cylinder.
    cyl(rt, rb, h, mat, x, y, z, cap, seg = 28) {
      const m = add(new CylinderGeometry(rt, rb, h, seg), mat, x, y, z)
      const r = Math.max(rt, rb)
      if (cap && Math.abs(z) < r) {
        const half = Math.sqrt(r * r - z * z)
        caps.push({ x, y, w: half * 2 * ((rt + rb) / (2 * r)), h, color: cap })
      }
      return m
    },
    // Cylinder lying along X.
    log(r, len, mat, x, y, z, cap, seg = 16) {
      const m = add(new CylinderGeometry(r, r, len, seg), mat, x, y, z, 0, 0, Math.PI / 2)
      if (cap && Math.abs(z) < r) caps.push({ x, y, w: len, h: 2 * Math.sqrt(r * r - z * z), color: cap })
      return m
    },
    ball(r, mat, x, y, z, cap, detail = 16) {
      const m = add(new SphereGeometry(r, detail, Math.max(8, detail * 0.6)), mat, x, y, z)
      if (cap && Math.abs(z) < r) {
        const s = Math.sqrt(r * r - z * z) * 1.6
        caps.push({ x, y, w: s, h: s, color: cap })
      }
      return m
    },
  }
}

// --- Textures ---------------------------------------------------------------------------
const butterWrap = () =>
  canvasTex(512, 128, (c, w, h) => {
    c.fillStyle = '#fbf6e6'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#ffe9a0'
    c.fillRect(0, 0, w, 8)
    c.fillRect(0, h - 8, w, 8)
    c.strokeStyle = '#2a4ac8'
    c.lineWidth = 3
    for (let i = 0; i < 9; i++) {
      c.beginPath()
      c.moveTo(40 + i * 48, 14)
      c.lineTo(40 + i * 48, i % 2 ? 28 : 36)
      c.stroke()
    }
    c.fillStyle = '#2a4ac8'
    c.font = `700 52px ${FONT}`
    c.textBaseline = 'middle'
    c.fillText('BUTTER', 210, 76)
    c.font = `600 30px ${FONT}`
    c.fillText('4 OZ.', 60, 70)
    c.font = `500 14px ${FONT}`
    c.fillText('NET WT. (113 g) · SALTED', 60, 100)
  })
const holes = (base, dark, seed, n = 18) =>
  canvasTex(256, 256, (c, w, h) => {
    const r = mulberry32(seed)
    c.fillStyle = base
    c.fillRect(0, 0, w, h)
    for (let i = 0; i < n; i++) {
      const x = r() * w
      const y = r() * h
      const s = 8 + r() * 22
      const g = c.createRadialGradient(x - s * 0.2, y - s * 0.2, 1, x, y, s)
      g.addColorStop(0, dark)
      g.addColorStop(0.8, dark)
      g.addColorStop(1, base)
      c.fillStyle = g
      c.beginPath()
      c.ellipse(x, y, s, s * 0.85, r() * 3, 0, Math.PI * 2)
      c.fill()
    }
  })
const label = (text, bg, fg, w = 512, h = 128) =>
  canvasTex(w, h, (c) => {
    c.fillStyle = bg
    c.fillRect(0, 0, w, h)
    c.fillStyle = fg
    c.font = `700 ${h * 0.5}px ${FONT}`
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText(text, w / 2, h / 2 + 4)
  })
const bark = () =>
  canvasTex(256, 256, (c, w, h) => {
    const r = mulberry32(4)
    c.fillStyle = '#6a3f1e'
    c.fillRect(0, 0, w, h)
    for (let i = 0; i < 70; i++) {
      c.fillStyle = `rgba(30,15,5,${0.2 + r() * 0.3})`
      c.fillRect(r() * w, 0, 2 + r() * 5, h)
    }
  })
const rings = () =>
  canvasTex(128, 128, (c, w) => {
    c.fillStyle = '#e8b878'
    c.fillRect(0, 0, w, w)
    c.strokeStyle = 'rgba(140,80,30,0.6)'
    for (let r = 6; r < 64; r += 7) {
      c.lineWidth = 2
      c.beginPath()
      c.arc(64, 64, r, 0, Math.PI * 2)
      c.stroke()
    }
  })
const tread = () =>
  canvasTex(256, 64, (c, w, h) => {
    c.fillStyle = '#2a2a30'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#16161a'
    for (let x = 0; x < w; x += 16) {
      c.beginPath()
      c.moveTo(x, 0)
      c.lineTo(x + 10, h / 2)
      c.lineTo(x, h)
      c.lineTo(x + 6, h)
      c.lineTo(x + 16, h / 2)
      c.lineTo(x + 6, 0)
      c.fill()
    }
  })

// --- Cut faces ----------------------------------------------------------------------------
// What the inside looks like when a layer is sliced open (the caps' maps): w x h metres of face,
// painted on a canvas of the same aspect. Canvas y runs top -> bottom of the face.
function face(w, h, draw) {
  const cw = 512
  const ch = Math.max(64, Math.round((cw * h) / w))
  return canvasTex(cw, ch, (c) => draw(c, cw, ch, mulberry32(Math.round(w * 100 + h * 10))))
}
const vgrad = (c, h, stops) => {
  const g = c.createLinearGradient(0, 0, 0, h)
  for (const [at, col] of stops) g.addColorStop(at, col)
  return g
}
// A hole in a soft cut face: dark hollow, light rim on its lower lip.
function hollow(c, x, y, rx, ry, dark, rim) {
  const g = c.createRadialGradient(x, y - ry * 0.3, ry * 0.1, x, y, Math.max(rx, ry))
  g.addColorStop(0, dark)
  g.addColorStop(0.75, dark)
  g.addColorStop(1, 'rgba(0,0,0,0)')
  c.fillStyle = g
  c.beginPath()
  c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
  c.fill()
  c.strokeStyle = rim
  c.lineWidth = Math.max(1.5, ry * 0.18)
  c.beginPath()
  c.ellipse(x, y, rx * 0.92, ry * 0.92, 0, 0.15 * Math.PI, 0.85 * Math.PI)
  c.stroke()
}
// Fine streaks the blade drags across a smooth face.
function bladeLines(c, w, h, r, n, alpha) {
  for (let i = 0; i < n; i++) {
    const y = r() * h
    c.strokeStyle = r() < 0.5 ? `rgba(255,255,255,${alpha * (0.5 + r())})` : `rgba(120,70,0,${alpha * 0.6 * (0.5 + r())})`
    c.lineWidth = 0.6 + r() * 1.4
    c.beginPath()
    c.moveTo(0, y)
    for (let x = 0; x <= w; x += 32) c.lineTo(x, y + Math.sin(x * 0.02 + i) * 1.5)
    c.stroke()
  }
}
function sheen(c, w, h, alpha) {
  const g = c.createLinearGradient(0, 0, w, h)
  g.addColorStop(0.25, 'rgba(255,255,255,0)')
  g.addColorStop(0.42, `rgba(255,255,255,${alpha})`)
  g.addColorStop(0.5, 'rgba(255,255,255,0)')
  c.fillStyle = g
  c.fillRect(0, 0, w, h)
}

const FACES = {
  // Smooth, glossy, a darker rind at the edges, a few tiny air pockets.
  butter: (w, h) =>
    face(w, h, (c, W, Hh, r) => {
      c.fillStyle = vgrad(c, Hh, [[0, '#fff2b0'], [0.5, '#ffe27a'], [1, '#f7cf55']])
      c.fillRect(0, 0, W, Hh)
      bladeLines(c, W, Hh, r, 26, 0.12)
      for (let i = 0; i < 14; i++) hollow(c, r() * W, r() * Hh, 1.5 + r() * 3, 1 + r() * 2, 'rgba(200,150,40,0.55)', 'rgba(255,250,220,0.8)')
      c.strokeStyle = 'rgba(214,160,40,0.55)'
      c.lineWidth = 7
      c.strokeRect(0, 0, W, Hh)
      sheen(c, W, Hh, 0.35)
    }),
  // Holes everywhere, some sliced in half at the edges.
  cheese: (w, h) =>
    face(w, h, (c, W, Hh, r) => {
      c.fillStyle = vgrad(c, Hh, [[0, '#ffe07a'], [1, '#ffc93b']])
      c.fillRect(0, 0, W, Hh)
      for (let i = 0; i < 26; i++) {
        const s = 6 + r() * 16
        const x = i < 4 ? (i % 2 ? W + 2 : -2) : r() * W
        const y = i >= 4 && i < 8 ? (i % 2 ? Hh + 2 : -2) : r() * Hh
        hollow(c, x, y, s, s * (0.75 + r() * 0.2), 'rgba(196,124,14,0.95)', 'rgba(255,244,190,0.9)')
      }
      c.strokeStyle = 'rgba(216,148,26,0.6)'
      c.lineWidth = 6
      c.strokeRect(0, 0, W, Hh)
      sheen(c, W, Hh, 0.18)
    }),
  // Frosting, sponge with pores and chips, jam, cream, sponge, a baked bottom.
  cake: (w, h) =>
    face(w, h, (c, W, Hh, r) => {
      const band = (y0, y1, col) => {
        c.fillStyle = col
        c.fillRect(0, y0 * Hh, W, (y1 - y0) * Hh + 1)
      }
      const sponge = (y0, y1) => {
        c.fillStyle = vgrad(c, Hh, [[y0, '#e6ac62'], [y1, '#cf8c45']])
        c.fillRect(0, y0 * Hh, W, (y1 - y0) * Hh + 1)
        for (let i = 0; i < 260; i++) {
          c.fillStyle = r() < 0.6 ? `rgba(150,90,30,${0.25 + r() * 0.35})` : `rgba(255,220,150,${0.3 + r() * 0.4})`
          c.beginPath()
          c.arc(r() * W, (y0 + r() * (y1 - y0)) * Hh, 0.8 + r() * 2.2, 0, Math.PI * 2)
          c.fill()
        }
        for (let i = 0; i < 9; i++) {
          c.fillStyle = '#4a2410'
          c.beginPath()
          c.ellipse(r() * W, (y0 + 0.1 + r() * (y1 - y0 - 0.2)) * Hh, 3 + r() * 3, 2.5 + r() * 2, r() * 3, 0, Math.PI * 2)
          c.fill()
        }
      }
      // Face height H*0.84: frosting 0.68..0.84H, sponge 0.4..0.68, cream 0.3..0.4, sponge 0..0.3 (from the bottom).
      band(0, 0.2, '#ff8ec0')
      c.fillStyle = '#ffb4d6'
      c.fillRect(0, 0, W, 0.035 * Hh)
      sponge(0.2, 0.52)
      // Frosting soaks into the top of the sponge in drips.
      c.fillStyle = '#ff8ec0'
      for (let x = 0; x < W; x += 14 + r() * 18) {
        c.beginPath()
        c.ellipse(x, 0.2 * Hh, 5 + r() * 6, 3 + r() * 7, 0, 0, Math.PI * 2)
        c.fill()
      }
      band(0.52, 0.56, '#c4122a')
      band(0.56, 0.645, '#fff6ea')
      sponge(0.645, 0.98)
      band(0.98, 1, '#a8642c')
    }),
  // Red wax shell round a pale cheese with crystals.
  wax: (w, h) =>
    face(w, h, (c, W, Hh, r) => {
      c.fillStyle = '#d81a2a'
      c.fillRect(0, 0, W, Hh)
      const m = 10
      c.fillStyle = vgrad(c, Hh, [[0, '#fbedb8'], [1, '#efd88c']])
      c.fillRect(m, m, W - m * 2, Hh - m * 2)
      for (let i = 0; i < 70; i++) {
        c.fillStyle = `rgba(255,255,255,${0.4 + r() * 0.5})`
        c.fillRect(m + r() * (W - m * 2), m + r() * (Hh - m * 2), 1.5 + r() * 2, 1.5 + r() * 2)
      }
      for (let i = 0; i < 7; i++) hollow(c, m + r() * (W - m * 2), m + r() * (Hh - m * 2), 3 + r() * 5, 2.5 + r() * 4, 'rgba(190,150,60,0.7)', 'rgba(255,250,220,0.8)')
      c.fillStyle = 'rgba(255,120,120,0.5)'
      c.fillRect(0, 0, W, 3)
    }),
  // Swirled pastel layers, satin smooth.
  soap: (w, h) =>
    face(w, h, (c, W, Hh, r) => {
      c.fillStyle = '#ffb8de'
      c.fillRect(0, 0, W, Hh)
      const cols = ['#fff0f8', '#d9b8ff', '#ff9ad0', '#ffffff', '#b8e8ff']
      for (let k = 0; k < 6; k++) {
        c.strokeStyle = cols[k % cols.length]
        c.globalAlpha = 0.75
        c.lineWidth = 4 + r() * 8
        c.beginPath()
        const y0 = (0.12 + k * 0.15) * Hh
        const ph = r() * 6
        for (let x = 0; x <= W; x += 6) c.lineTo(x, y0 + Math.sin(x * 0.018 + ph) * Hh * 0.08 + Math.sin(x * 0.05 + k) * Hh * 0.03)
        c.stroke()
      }
      c.globalAlpha = 1
      bladeLines(c, W, Hh, r, 18, 0.1)
      sheen(c, W, Hh, 0.3)
    }),
  // Clear blue with columns of trapped bubbles and a few cracks.
  ice: (w, h) =>
    face(w, h, (c, W, Hh, r) => {
      c.fillStyle = vgrad(c, Hh, [[0, '#f2fdff'], [0.5, '#c6efff'], [1, '#9edcf6']])
      c.fillRect(0, 0, W, Hh)
      for (let k = 0; k < 8; k++) {
        const x = r() * W
        for (let i = 0; i < 10; i++) {
          c.strokeStyle = `rgba(255,255,255,${0.4 + r() * 0.4})`
          c.lineWidth = 1
          c.beginPath()
          c.arc(x + (r() - 0.5) * 8, r() * Hh, 1 + r() * 2.5, 0, Math.PI * 2)
          c.stroke()
        }
      }
      c.strokeStyle = 'rgba(255,255,255,0.85)'
      for (let k = 0; k < 5; k++) {
        let x = r() * W
        let y = r() * Hh
        c.lineWidth = 1 + r() * 1.5
        c.beginPath()
        c.moveTo(x, y)
        for (let i = 0; i < 6; i++) c.lineTo((x += (r() - 0.5) * 60), (y += (r() - 0.5) * 30))
        c.stroke()
      }
      c.strokeStyle = 'rgba(255,255,255,0.7)'
      c.lineWidth = 8
      c.strokeRect(0, 0, W, Hh)
    }),
  // Ganache with a caramel core (the ooze comes from here).
  choco: (w, h) =>
    face(w, h, (c, W, Hh) => {
      c.fillStyle = '#3e1c0a'
      c.fillRect(0, 0, W, Hh)
      c.fillStyle = vgrad(c, Hh, [[0, '#6b3a1e'], [1, '#55290f']])
      c.fillRect(5, 5, W - 10, Hh - 10)
      c.fillStyle = vgrad(c, Hh, [[0.35, '#f0a83a'], [0.5, '#e0902a'], [0.65, '#c4741a']])
      c.beginPath()
      c.roundRect(10, Hh * 0.36, W - 20, Hh * 0.28, Hh * 0.14)
      c.fill()
      c.fillStyle = 'rgba(255,230,160,0.45)'
      c.fillRect(14, Hh * 0.4, W - 28, 2)
    }),
  // The wrapped end: red paper, silver foil, chocolate with its caramel core.
  chocoWrap: (w, h) =>
    face(w, h, (c, W, Hh) => {
      c.fillStyle = '#d8202a'
      c.fillRect(0, 0, W, Hh)
      c.fillStyle = '#e8e8f0'
      c.fillRect(6, 6, W - 12, Hh - 12)
      c.fillStyle = '#55290f'
      c.fillRect(10, 10, W - 20, Hh - 20)
      c.fillStyle = '#e0902a'
      c.fillRect(14, Hh * 0.62, W - 28, Hh * 0.12)
    }),
}

// --- Builders ------------------------------------------------------------------------------
// Each returns nothing; it fills `g` through the kit `k`. H = slot height, S = footprint.
const FOODS = {
  butter(k, H, S) {
    // Three wrapped sticks side by side, butter showing at the ends.
    const wrap = butterWrap()
    const paper = std('#ffffff', { map: wrap, roughness: 0.75 })
    const plain = std('#fbf6e6', { roughness: 0.8 })
    const butter = std('#ffe07a', { roughness: 0.45 })
    const d = S / 3.2
    for (let i = 0; i < 3; i++) {
      const z = (i - 1) * (d + 0.1)
      // Box faces: +x, -x, +y, -y, +z, -z -> ends are butter, top + sides printed.
      k.add(new RoundedBoxGeometry(S * 0.92, H * 0.88, d, 2, 0.12), [butter, butter, paper, plain, paper, paper], 0, H * 0.46, z)
    }
    // The cut face (middle stick).
    return [{ x: 0, y: H * 0.46, w: S * 0.9, h: H * 0.84, color: '#ffe07a', map: FACES.butter(S * 0.9, H * 0.84) }]
  },
  cheese(k, H, S) {
    const map = holes('#ffcb3a', '#d8941a', 11)
    const cheese = std('#ffffff', { map, roughness: 0.55 })
    k.box(S * 0.9, H * 0.9, S * 0.8, cheese, 0, H * 0.45, 0, '#ffd04a', 0.25)
    // A cut wedge sits on top corner.
    const wedge = new Shape()
    wedge.moveTo(0, 0)
    wedge.lineTo(3, 0)
    wedge.lineTo(0, 1.6)
    const wg = new ExtrudeGeometry(wedge, { depth: 2.4, bevelEnabled: false })
    k.add(wg, cheese, S * 0.12, H * 0.9, -S * 0.36)
    const w = S * 0.9 - 0.15
    const h = H * 0.9 - 0.15
    return [{ x: 0, y: H * 0.45, w, h, color: '#ffd04a', map: FACES.cheese(w, h) }]
  },
  cake(k, H, S) {
    const sponge = std('#d99a52', { roughness: 0.8 })
    const cream = std('#fff6ea', { roughness: 0.5 })
    const frosting = std('#ff8ec0', { roughness: 0.35 })
    const r = S * 0.44
    k.cyl(r, r, H * 0.3, sponge, 0, H * 0.15, 0, '#d99a52')
    k.cyl(r, r, H * 0.1, cream, 0, H * 0.35, 0, '#fff6ea')
    k.cyl(r, r, H * 0.28, sponge, 0, H * 0.54, 0, '#d99a52')
    k.cyl(r * 1.03, r * 1.03, H * 0.16, frosting, 0, H * 0.76, 0, '#ff8ec0')
    // Frosting drips round the rim.
    const drip = new SphereGeometry(0.42, 10, 8)
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2
      const m = k.add(drip, frosting, Math.cos(a) * r * 1.02, H * 0.66 - (i % 3) * 0.12, Math.sin(a) * r * 1.02)
      m.scale.set(1, 1.6, 1)
    }
    // Whipped cream dollops with cherries.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      k.add(new ConeGeometry(0.55, 0.8, 10), cream, Math.cos(a) * r * 0.72, H * 0.9, Math.sin(a) * r * 0.72)
      k.add(new SphereGeometry(0.32, 12, 10), std('#e8102a', { roughness: 0.25 }), Math.cos(a) * r * 0.72, H * 1.02, Math.sin(a) * r * 0.72)
    }
    // Sprinkles.
    const rand = mulberry32(5)
    const cols = ['#ff3a3a', '#3ab0ff', '#ffe23a', '#3adb5a', '#ffffff'].map((c) => std(c))
    const sg = new BoxGeometry(0.42, 0.1, 0.12)
    for (let i = 0; i < 60; i++) {
      const a = rand() * Math.PI * 2
      const d = Math.sqrt(rand()) * r * 0.62
      k.add(sg, cols[i % cols.length], Math.cos(a) * d, H * 0.85, Math.sin(a) * d, 0, rand() * 3, 0)
    }
    // One cross-section for the whole stack of sponge, jam, cream and frosting.
    return [{ x: 0, y: H * 0.42, w: r * 2.04, h: H * 0.84, color: '#d99a52', map: FACES.cake(r * 2.04, H * 0.84) }]
  },
  wax(k, H, S) {
    // A cheese wheel sealed in red wax, with the pull strip.
    const wax = std('#d81a2a', { roughness: 0.3 })
    const r = S * 0.45
    k.cyl(r, r, H * 0.82, wax, 0, H * 0.43, 0, '#f6e3a0', 40)
    k.add(new TorusGeometry(r * 0.98, 0.22, 10, 48), wax, 0, H * 0.84, 0, Math.PI / 2)
    k.add(new TorusGeometry(r * 0.98, 0.22, 10, 48), wax, 0, H * 0.03, 0, Math.PI / 2)
    const strip = k.add(new BoxGeometry(r * 2.04, 0.12, 0.7), std('#f2f2f2', { roughness: 0.6 }), 0, H * 0.86, 0)
    strip.rotation.y = 0.5
    k.add(new BoxGeometry(1.6, 0.1, 0.9), std('#f2f2f2'), r * 0.9, H * 0.86, r * 0.48)
    return [{ x: 0, y: H * 0.43, w: r * 2, h: H * 0.82, color: '#f6e3a0', map: FACES.wax(r * 2, H * 0.82) }]
  },
  soap(k, H, S) {
    const soap = std('#ff9ad0', { roughness: 0.25 })
    const top = std('#ffffff', {
      map: canvasTex(256, 256, (c, w) => {
        c.fillStyle = '#ff9ad0'
        c.fillRect(0, 0, w, w)
        c.strokeStyle = '#ffd0ea'
        c.lineWidth = 14
        c.beginPath()
        c.ellipse(128, 128, 96, 60, 0, 0, Math.PI * 2)
        c.stroke()
        c.fillStyle = '#ffd0ea'
        c.font = `700 52px ${FONT}`
        c.textAlign = 'center'
        c.textBaseline = 'middle'
        c.fillText('SOAP', 128, 132)
      }),
      roughness: 0.25,
    })
    k.add(new RoundedBoxGeometry(S * 0.86, H * 0.82, S * 0.62, 4, 0.7), [soap, soap, top, soap, soap, soap], 0, H * 0.41, 0)
    const bubble = std('#ffffff', { transparent: true, opacity: 0.45, roughness: 0.05, metalness: 0.3 })
    const rand = mulberry32(8)
    for (let i = 0; i < 9; i++) k.ball(0.25 + rand() * 0.55, bubble, (rand() - 0.5) * S * 0.7, H * 0.85 + rand() * 0.3, (rand() - 0.5) * S * 0.45, null, 12)
    return [{ x: 0, y: H * 0.41, w: S * 0.82, h: H * 0.76, color: '#ffb8de', map: FACES.soap(S * 0.82, H * 0.76) }]
  },
  ice(k, H, S) {
    const ice = std('#c8f4ff', { transparent: true, opacity: 0.72, roughness: 0.05, metalness: 0.1, emissive: '#3ab0ff', emissiveIntensity: 0.12 })
    const frost = std('#ffffff', { transparent: true, opacity: 0.6, roughness: 0.4 })
    k.box(S * 0.86, H * 0.9, S * 0.86, ice, 0, H * 0.45, 0, '#d8f8ff', 0.35)
    const rand = mulberry32(3)
    for (let i = 0; i < 6; i++) {
      const s = 0.8 + rand()
      const m = k.add(new RoundedBoxGeometry(s, s, s, 2, 0.15), ice, (rand() - 0.5) * S * 0.7, H * 0.9 + s * 0.4, (rand() - 0.5) * S * 0.7)
      m.rotation.set(rand(), rand(), rand())
    }
    k.box(S * 0.87, 0.18, S * 0.87, frost, 0, H * 0.9, 0, null, 0.08)
    const w = S * 0.86 - 0.21
    const h = H * 0.9 - 0.21
    return [{ x: 0, y: H * 0.45, w, h, color: '#d8f8ff', map: FACES.ice(w, h) }]
  },
  choco(k, H, S) {
    const choco = std('#5a2c14', { roughness: 0.35 })
    const dark = std('#4a2210', { roughness: 0.4 })
    k.box(S * 0.9, H * 0.4, S * 0.7, dark, 0, H * 0.2, 0, '#5a2c14', 0.1)
    // Raised segments (3 x 4).
    const seg = new RoundedBoxGeometry(S * 0.2, H * 0.22, S * 0.15, 2, 0.12)
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 3; j++) k.add(seg, choco, (i - 1.5) * S * 0.215, H * 0.48, (j - 1) * S * 0.21)
    // Foil + red paper sleeve over one end.
    k.box(S * 0.36, H * 0.72, S * 0.74, std('#e8e8f0', { metalness: 0.9, roughness: 0.25 }), S * 0.27, H * 0.33, 0, '#5a2c14', 0.05)
    const sleeve = std('#ffffff', { map: label('CHOCO', '#d8202a', '#ffe45a') })
    k.box(S * 0.3, H * 0.8, S * 0.78, sleeve, S * 0.29, H * 0.37, 0, '#5a2c14', 0.04)
    // Open slab (left of the sleeve), the two open segments on the cut line, the wrapped end.
    const slabW = S * 0.59
    const caps = [{ x: -S * 0.155, y: H * 0.2, w: slabW, h: H * 0.38, color: '#5a2c14', map: FACES.choco(slabW, H * 0.38) }]
    for (const i of [0, 1]) caps.push({ x: (i - 1.5) * S * 0.215, y: H * 0.48, w: S * 0.18, h: H * 0.2, color: '#5a2c14', map: FACES.choco(S * 0.18, H * 0.2) })
    caps.push({ x: S * 0.29, y: H * 0.37, w: S * 0.3, h: H * 0.8, color: '#5a2c14', map: FACES.chocoWrap(S * 0.3, H * 0.8) })
    return caps
  },
  wood(k, H, S) {
    const barkMat = std('#ffffff', { map: bark(), roughness: 0.9 })
    const ringMat = std('#ffffff', { map: rings(), roughness: 0.8 })
    const r = H * 0.25
    const len = S * 0.9
    const place = (y, z) => {
      const m = k.add(new CylinderGeometry(r, r, len, 14), [barkMat, ringMat, ringMat], 0, y, z, 0, 0, Math.PI / 2)
      return m
    }
    for (let i = 0; i < 4; i++) place(r, (i - 1.5) * r * 2.05)
    for (let i = 0; i < 3; i++) place(r * 2.75, (i - 1) * r * 2.05)
    return [
      { x: 0, y: r, w: len, h: 2 * r, color: '#e8b878' },
      { x: 0, y: r * 2.75, w: len, h: 2 * r, color: '#e8b878' },
    ]
  },
  clay(k, H, S) {
    const clay = std('#c8643c', { roughness: 0.85 })
    const pts = []
    for (let i = 0; i <= 10; i++) {
      const t = i / 10
      pts.push(new Vector2(S * (0.3 + t * 0.12) + Math.sin(t * 3) * 0.2, t * H * 0.85))
    }
    const pot = k.add(new LatheGeometry(pts, 32), clay, 0, 0, 0)
    pot.material.side = 2
    k.add(new TorusGeometry(S * 0.43, 0.28, 10, 40), std('#d8744a', { roughness: 0.8 }), 0, H * 0.86, 0, Math.PI / 2)
    k.cyl(S * 0.4, S * 0.4, 0.2, std('#5a3a1e', { roughness: 1 }), 0, H * 0.72, 0, null)
    return [{ x: 0, y: H * 0.43, w: S * 0.82, h: H * 0.85, color: '#b0542e' }]
  },
  rubber(k, H, S) {
    const tyreMat = std('#ffffff', { map: tread(), roughness: 0.9 })
    const side = std('#26262c', { roughness: 0.85 })
    const r = S * 0.4
    k.add(new TorusGeometry(r * 0.78, r * 0.24, 16, 40), side, 0, H * 0.45, 0, Math.PI / 2)
    k.cyl(r, r, H * 0.62, tyreMat, 0, H * 0.45, 0, '#202024', 40)
    k.cyl(r * 0.5, r * 0.5, H * 0.66, std('#c0c4cc', { metalness: 0.9, roughness: 0.3 }), 0, H * 0.45, 0, '#9aa0a8', 24)
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2
      k.cyl(0.18, 0.18, H * 0.7, std('#5a5e66', { metalness: 0.8 }), Math.cos(a) * r * 0.3, H * 0.45, Math.sin(a) * r * 0.3, null, 8)
    }
  },
  brick(k, H, S) {
    const mortar = std('#d8ccb8', { roughness: 1 })
    k.box(S * 0.9, H * 0.92, S * 0.6, mortar, 0, H * 0.46, 0, '#d8ccb8')
    const rand = mulberry32(21)
    const bw = S * 0.21
    const bh = H * 0.27
    for (let row = 0; row < 3; row++)
      for (let i = -2; i <= 2; i++) {
        const x = i * (bw + 0.12) + (row % 2 ? bw / 2 : 0)
        if (Math.abs(x) > S * 0.42) continue
        const m = std(new Color('#b24a32').offsetHSL(0, 0, (rand() - 0.5) * 0.1).getStyle(), { roughness: 0.9 })
        for (const z of [-S * 0.31, S * 0.31]) k.box(bw, bh, 0.12, m, x, 0.2 + bh / 2 + row * (bh + 0.1), z, null, 0.04)
        k.box(bw, 0.12, S * 0.62, m, x, H * 0.92, 0, null, 0.04)
      }
    return [{ x: 0, y: H * 0.46, w: S * 0.9, h: H * 0.92, color: '#b85a3c' }]
  },
  stone(k, H, S) {
    const stone = std('#8a8d93', { roughness: 0.95, flatShading: true })
    const g = new IcosahedronGeometry(1, 1)
    const p = g.attributes.position
    const rand = mulberry32(13)
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (0.85 + rand() * 0.3), p.getY(i) * (0.85 + rand() * 0.3), p.getZ(i) * (0.85 + rand() * 0.3))
    g.computeVertexNormals()
    const m = k.add(g, stone, 0, H * 0.5, 0)
    m.scale.set(S * 0.45, H * 0.5, S * 0.4)
    for (let i = 0; i < 6; i++) {
      const s = 0.5 + rand() * 0.7
      const pebble = k.add(new DodecahedronGeometry(s, 0), stone, (rand() - 0.5) * S * 0.8, s * 0.6, (rand() > 0.5 ? 1 : -1) * S * 0.4)
      pebble.rotation.set(rand() * 3, rand() * 3, 0)
    }
    return [{ x: 0, y: H * 0.5, w: S * 0.82, h: H * 0.88, color: '#6a6d73' }]
  },
  glass(k, H, S) {
    const glass = std('#bfefff', { transparent: true, opacity: 0.35, roughness: 0.02, metalness: 0.4 })
    const edge = std('#7ad8c8', { transparent: true, opacity: 0.7, roughness: 0.05 })
    for (let i = 0; i < 3; i++) {
      k.box(S * 0.86, H * 0.26, S * 0.8, glass, (i - 1) * 0.3, H * (0.15 + i * 0.3), 0, '#cff6ff', 0.1)
      k.box(S * 0.86, 0.06, S * 0.8, edge, (i - 1) * 0.3, H * (0.28 + i * 0.3), 0, null)
    }
  },
  iron(k, H, S) {
    // An anvil.
    const iron = std('#4a4e56', { metalness: 0.85, roughness: 0.35 })
    k.box(S * 0.5, H * 0.25, S * 0.5, iron, 0, H * 0.125, 0, '#3a3e44', 0.1)
    k.box(S * 0.26, H * 0.35, S * 0.3, iron, 0, H * 0.42, 0, '#3a3e44')
    k.box(S * 0.62, H * 0.32, S * 0.38, iron, -S * 0.05, H * 0.75, 0, '#3a3e44', 0.08)
    k.add(new ConeGeometry(H * 0.16, S * 0.28, 16), iron, S * 0.4, H * 0.78, 0, 0, 0, -Math.PI / 2)
    k.box(S * 0.58, 0.05, S * 0.34, std('#8a909a', { metalness: 1, roughness: 0.15 }), -S * 0.05, H * 0.915, 0, null)
  },
  steel(k, H, S) {
    // Three stacked I-beams.
    const steel = std('#b8c2cc', { metalness: 0.9, roughness: 0.25 })
    const ib = new Shape()
    const w = S * 0.26
    const h = H * 0.42
    const f = 0.18
    ib.moveTo(-w / 2, 0)
    ib.lineTo(w / 2, 0)
    ib.lineTo(w / 2, f)
    ib.lineTo(0.12, f)
    ib.lineTo(0.12, h - f)
    ib.lineTo(w / 2, h - f)
    ib.lineTo(w / 2, h)
    ib.lineTo(-w / 2, h)
    ib.lineTo(-w / 2, h - f)
    ib.lineTo(-0.12, h - f)
    ib.lineTo(-0.12, f)
    ib.lineTo(-w / 2, f)
    const geo = new ExtrudeGeometry(ib, { depth: S * 0.9, bevelEnabled: false }).translate(0, 0, -S * 0.45)
    geo.rotateY(Math.PI / 2)
    for (let i = 0; i < 3; i++) k.add(geo, steel, 0, 0, (i - 1) * w * 1.1)
    for (let i = 0; i < 2; i++) k.add(geo, steel, 0, h + 0.02, (i - 0.5) * w * 1.1)
    return [{ x: 0, y: h, w: S * 0.9, h: h * 2, color: '#9aa4ae' }]
  },
  titanium(k, H, S) {
    const ti = std('#9aa3c7', { metalness: 0.85, roughness: 0.3 })
    k.add(new CylinderGeometry(S * 0.45, S * 0.47, H * 0.7, 6), ti, 0, H * 0.35, 0)
    const bolt = std('#e0e4f0', { metalness: 1, roughness: 0.2 })
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6
      k.add(new CylinderGeometry(0.35, 0.35, 0.3, 6), bolt, Math.cos(a) * S * 0.36, H * 0.75, Math.sin(a) * S * 0.36)
    }
    k.add(new CylinderGeometry(S * 0.2, S * 0.2, 0.3, 6), std('#5ab0ff', { emissive: '#3a8aff', emissiveIntensity: 0.8, metalness: 0.5 }), 0, H * 0.78, 0)
    return [{ x: 0, y: H * 0.35, w: S * 0.88, h: H * 0.7, color: '#7a84a8' }]
  },
  diamond(k, H, S) {
    const gem = std('#9ff6ff', { transparent: true, opacity: 0.78, roughness: 0.02, metalness: 0.3, emissive: '#2ac8ff', emissiveIntensity: 0.5, flatShading: true })
    const pts = [new Vector2(0.001, 0), new Vector2(S * 0.42, H * 0.6), new Vector2(S * 0.3, H * 0.92), new Vector2(0.001, H * 0.92)]
    k.add(new LatheGeometry(pts, 8), gem, 0, 0, 0)
    return [{ x: 0, y: H * 0.5, w: S * 0.6, h: H * 0.8, color: '#c8fbff' }]
  },
  obsidian(k, H, S) {
    const obs = std('#2a1840', { roughness: 0.08, metalness: 0.3, flatShading: true, emissive: '#3a1060', emissiveIntensity: 0.25 })
    k.box(S * 0.86, H * 0.4, S * 0.8, obs, 0, H * 0.2, 0, '#1a0a2a', 0.1)
    const rand = mulberry32(31)
    for (let i = 0; i < 9; i++) {
      const h = H * (0.5 + rand() * 0.5)
      const m = k.add(new ConeGeometry(0.7 + rand() * 0.6, h, 5), obs, (rand() - 0.5) * S * 0.7, H * 0.4 + h / 2 - 0.2, (rand() - 0.5) * S * 0.6)
      m.rotation.set((rand() - 0.5) * 0.5, rand() * 3, (rand() - 0.5) * 0.5)
    }
  },
  meteor(k, H, S) {
    const g = new IcosahedronGeometry(1, 2)
    const p = g.attributes.position
    const rand = mulberry32(41)
    for (let i = 0; i < p.count; i++) {
      const s = 0.85 + rand() * 0.25
      p.setXYZ(i, p.getX(i) * s, p.getY(i) * s, p.getZ(i) * s)
    }
    g.computeVertexNormals()
    const rock = std('#3a3040', { roughness: 0.9, flatShading: true, emissive: '#8a2aff', emissiveIntensity: 0.15 })
    const m = k.add(g, rock, 0, H * 0.5, 0)
    m.scale.set(S * 0.44, H * 0.5, S * 0.4)
    const glow = std('#d08aff', { emissive: '#b04aff', emissiveIntensity: 1.6 })
    for (let i = 0; i < 7; i++) k.ball(0.35 + rand() * 0.4, glow, (rand() - 0.5) * S * 0.6, H * (0.3 + rand() * 0.5), (rand() > 0.5 ? 1 : -1) * S * 0.36, null, 10)
    return [{ x: 0, y: H * 0.5, w: S * 0.8, h: H * 0.9, color: '#8a4aff' }]
  },
  starcore(k, H, S) {
    const core = std('#ffe066', { emissive: '#ff9a00', emissiveIntensity: 1.4, roughness: 0.3 })
    const m = k.add(new OctahedronGeometry(1, 2), core, 0, H * 0.5, 0)
    m.scale.set(S * 0.36, H * 0.48, S * 0.36)
    const ring = std('#fff6c0', { emissive: '#ffd060', emissiveIntensity: 1.2, metalness: 0.6 })
    k.add(new TorusGeometry(S * 0.42, 0.18, 8, 48), ring, 0, H * 0.5, 0, Math.PI / 2)
    k.add(new TorusGeometry(S * 0.38, 0.12, 8, 48), ring, 0, H * 0.5, 0, Math.PI / 2.6, 0.4)
    return [{ x: 0, y: H * 0.5, w: S * 0.7, h: H * 0.9, color: '#ffd040' }]
  },
}

// Builds one layer's prop. Returns { group, caps: [{ x, y, w, h, color }] }.
export function buildFood(id, H, S) {
  const group = new Group()
  const caps = []
  const k = kit(group, caps)
  const extra = FOODS[id]?.(k, H, S)
  // A builder may hand back its own cross-section instead of the per-part ones.
  const finalCaps = extra ?? caps
  group.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = false
      o.receiveShadow = true
    }
  })
  return { group, caps: finalCaps }
}

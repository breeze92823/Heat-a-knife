// The juice of cutting food (FOOD_FX in config, per LAYERS id), driven by slicezone.js: when a
// food layer splits, this adds what makes it satisfying to watch:
//   strings  melted cheese (and the wax wheel's cheese) stretching across the slot, thinning,
//            snapping one by one and recoiling into drips
//   drips    melt sliding down the cut faces (butter, wax, frosting, water, the caramel ooze)
//   flaps    torn wrapper strips peeling up along the cut (butter paper, the chocolate's sleeve)
//   cracks   ice crazing across the faces as it splits
//   bubbles  soap bubbles floating up the slot and popping
//   debris   crumbs, sprinkles, wax flakes, shards, soap / chocolate curls and a cherry: they
//            bounce, land on the stack or the floor of the slot and stay a while (the mess)
//   steam    off the hot blade's cut
// Everything is pooled (InstancedMesh) so a deep dive costs a handful of draw calls.
import {
  BoxGeometry, CanvasTexture, Color, CylinderGeometry, DodecahedronGeometry, DoubleSide, DynamicDrawUsage, Euler,
  InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, OctahedronGeometry, PlaneGeometry,
  Quaternion, SphereGeometry, SRGBColorSpace, TorusGeometry, Vector3,
} from 'three'
import { FOOD_FX, FOOD_FX_COMMON as C } from './config.js'
import { state } from './state.js'
import { mulberry32 } from './textures.js'
import * as fa from './foodaudio.js'

const rnd = (a, b) => a + Math.random() * (b - a)
const pick = (list) => list[(Math.random() * list.length) | 0]
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)
const HIDE = new Matrix4().makeScale(0, 0, 0)
const Y = new Vector3(0, 1, 0)
const m4 = new Matrix4()
const q4 = new Quaternion()
const e3 = new Euler()
const sc = new Vector3()
const pA = new Vector3()
const pB = new Vector3()
const pC = new Vector3()
const pD = new Vector3()
const col = new Color()
const segD = new Vector3()
const segM = new Vector3()
const sP = new Vector3()
const sQ = new Vector3()
const brk = new Vector3()
const tip = new Vector3()
const mid = new Vector3()

// --- Pools ---------------------------------------------------------------------------------
function makePool(root, geo, mat, cap) {
  const mesh = new InstancedMesh(geo, mat, cap)
  mesh.instanceMatrix.setUsage(DynamicDrawUsage)
  mesh.frustumCulled = false
  for (let i = 0; i < cap; i++) {
    mesh.setMatrixAt(i, HIDE)
    mesh.setColorAt(i, col.set('#ffffff'))
  }
  root.add(mesh)
  const items = Array.from({ length: cap }, (_, i) => ({ i, on: false, p: new Vector3(), v: new Vector3(), r: new Vector3(), w: new Vector3() }))
  let cursor = 0
  return {
    mesh,
    items,
    take(color) {
      const it = items[cursor]
      cursor = (cursor + 1) % cap
      it.on = true
      if (color) {
        mesh.setColorAt(it.i, col.set(color))
        mesh.instanceColor.needsUpdate = true
      }
      return it
    },
    hide(it) {
      it.on = false
      mesh.setMatrixAt(it.i, HIDE)
    },
  }
}

// One segment of a strand from P to Q, radius r.
function segment(mesh, idx, P, Q, r) {
  segD.subVectors(Q, P)
  const len = segD.length()
  if (len < 1e-4 || r <= 0) {
    mesh.setMatrixAt(idx, HIDE)
    return
  }
  q4.setFromUnitVectors(Y, segD.divideScalar(len))
  segM.addVectors(P, Q).multiplyScalar(0.5)
  m4.compose(segM, q4, sc.set(r, len, r))
  mesh.setMatrixAt(idx, m4)
}
// Point u (0..1) on a sagging strand from A to B.
function strand(out, A, B, u, sag) {
  return out.lerpVectors(A, B, u).setY(out.y - sag * 4 * u * (1 - u))
}

// --- Textures --------------------------------------------------------------------------------
const texCache = new Map()
function canvasTex(key, w, h, draw) {
  if (texCache.has(key)) return texCache.get(key)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d'), w, h)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  texCache.set(key, t)
  return t
}
// A wrapper strip: printed lines, torn top edge (cut out of the alpha).
const paperTex = (color, print) =>
  canvasTex(`paper${color}${print}`, 128, 64, (c, w, h) => {
    const r = mulberry32(7)
    c.fillStyle = color
    c.fillRect(0, 0, w, h)
    c.fillStyle = print
    c.globalAlpha = 0.8
    c.fillRect(0, h - 12, w, 4)
    for (let x = 8; x < w; x += 22) c.fillRect(x, h - 30, 3, 12)
    c.globalAlpha = 1
    c.globalCompositeOperation = 'destination-out'
    c.beginPath()
    c.moveTo(0, 0)
    for (let x = 0; x <= w; x += 6) c.lineTo(x, 4 + r() * 16)
    c.lineTo(w, 0)
    c.fill()
  })
// Ice crazing: white cracks spreading out from the middle.
const crackTex = () =>
  canvasTex('crack', 512, 128, (c, w, h) => {
    const r = mulberry32(21)
    c.strokeStyle = 'rgba(255,255,255,0.95)'
    for (let k = 0; k < 22; k++) {
      let x = w / 2 + (r() - 0.5) * 40
      let y = h / 2 + (r() - 0.5) * 30
      const a = r() * Math.PI * 2
      c.lineWidth = 1 + r() * 2.2
      c.beginPath()
      c.moveTo(x, y)
      for (let i = 0; i < 9; i++) c.lineTo((x += Math.cos(a + (r() - 0.5) * 1.2) * 26), (y += Math.sin(a + (r() - 0.5) * 1.2) * 9))
      c.stroke()
    }
  })

// --- The module ------------------------------------------------------------------------------
// root: the slice zone's group; stack: { top, size, layerHeight, cx, cz }.
export function createFoodFx({ root, particles, stack }) {
  const { top, size, layerHeight: H, cx, cz } = stack
  const half = size / 2
  let floorY = top - H // the floor of the slot: top of the first layer the knife can't cut
  let gapHalf = 0 // how far the cut faces are apart / 2, right now

  const std = (extra) => new MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, ...extra })
  const BITS = {
    crumb: makePool(root, new DodecahedronGeometry(0.11, 0), std({ roughness: 0.85 }), 260),
    sprinkle: makePool(root, new BoxGeometry(0.3, 0.07, 0.08), std({ roughness: 0.5 }), 120),
    curl: makePool(root, new TorusGeometry(0.2, 0.05, 5, 14, 4.4), std({ roughness: 0.35 }), 60),
    flake: makePool(root, new BoxGeometry(0.34, 0.05, 0.24), std({ roughness: 0.3 }), 80),
    shard: makePool(root, new OctahedronGeometry(0.2, 0), std({ roughness: 0.3 }), 80),
    ice: makePool(root, new OctahedronGeometry(0.22, 0), std({ roughness: 0.05, transparent: true, opacity: 0.75, emissive: '#3ab0ff', emissiveIntensity: 0.15 }), 80),
    cherry: makePool(root, new SphereGeometry(0.3, 14, 10), std({ roughness: 0.2 }), 4),
  }
  const drips = makePool(root, new SphereGeometry(1, 10, 8), std({ roughness: 0.15 }), 140)
  const bubbles = makePool(root, new SphereGeometry(1, 14, 10), std({ roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.28, depthWrite: false }), 40)
  const strandGeo = new CylinderGeometry(1, 1, 1, 6, 1, true)
  const strandMats = new Map()
  const strandMat = (c) => strandMats.get(c) ?? strandMats.set(c, std({ color: c, roughness: 0.3, emissive: c, emissiveIntensity: 0.12 })).get(c)
  const flapGeo = new PlaneGeometry(1, 0.7).translate(0, 0.35, 0) // hinged along its bottom edge
  const crackGeo = new PlaneGeometry(1, 1)

  const sets = new Map() // layer -> its running effects
  const amount = () => (state.settings?.lowFx ? C.lowFx : 1)
  const count = (n) => Math.max(1, Math.round(n * amount()))

  // --- Debris ------------------------------------------------------------------------------
  function spawnBits(kind, n, colors, x, y, z, { out = [0.5, 3], up = [2, 6], sx = 3, spin = 12, scale = [0.7, 1.3] } = {}) {
    const pool = BITS[kind]
    for (let k = 0; k < count(n); k++) {
      const it = pool.take(pick(colors))
      it.p.set(x + rnd(-sx, sx), y + rnd(0, 0.3), z + rnd(-0.15, 0.15))
      it.v.set(rnd(-1.5, 1.5), rnd(up[0], up[1]), (Math.random() < 0.5 ? -1 : 1) * rnd(out[0], out[1]))
      it.r.set(rnd(0, 6), rnd(0, 6), rnd(0, 6))
      it.w.set(rnd(-spin, spin), rnd(-spin, spin), rnd(-spin, spin))
      it.s = rnd(scale[0], scale[1])
      it.rest = -1
      it.bounces = 0
      it.onTop = false
      it.kind = kind
    }
  }
  function updateBits(dt) {
    for (const kind in BITS) {
      const pool = BITS[kind]
      for (const it of pool.items) {
        if (!it.on) continue
        let k = 1
        if (it.rest >= 0) {
          it.rest -= dt
          // In the slot when it closes, or the slot opened under it: gone / falls again.
          if (!it.onTop && gapHalf < 0.35) it.rest = Math.min(it.rest, 0.15)
          if (it.onTop && Math.abs(it.p.z - cz) < gapHalf - 0.1) it.rest = -1
          k = clamp01(it.rest / 1.2)
          if (it.rest <= 0 && it.rest > -1) {
            pool.hide(it)
            continue
          }
        } else {
          it.v.y -= C.gravity * dt
          it.p.addScaledVector(it.v, dt)
          it.r.addScaledVector(it.w, dt)
          const inX = Math.abs(it.p.x - cx) < half
          const dz = it.p.z - cz
          const inFoot = inX && Math.abs(dz) < half + gapHalf
          const r = 0.08 * it.s
          let floor = -Infinity
          let onTop = false
          if (inFoot && Math.abs(dz) >= gapHalf && it.p.y >= top - 0.3) {
            floor = top
            onTop = true
          } else if (inFoot) {
            floor = floorY
            // The cut faces are the slot's walls.
            const lim = Math.max(0.05, gapHalf - 0.12)
            if (it.p.y < top - 0.05 && Math.abs(dz) > lim) {
              it.p.z = cz + Math.sign(dz) * lim
              it.v.z *= -0.3
            }
            if (gapHalf < 0.35 && it.p.y < top - 0.3) {
              pool.hide(it)
              continue
            }
          }
          if (it.p.y < floorY - 30) {
            pool.hide(it)
            continue
          }
          if (it.p.y <= floor + r) {
            it.p.y = floor + r
            if (Math.abs(it.v.y) > 2.5 && it.bounces < 2) {
              it.v.y = -it.v.y * (kind === 'cherry' ? 0.55 : 0.32)
              it.v.x *= 0.6
              it.v.z *= 0.6
              it.w.multiplyScalar(0.6)
              it.bounces++
              if (kind === 'cherry') fa.boing(it.bounces === 1 ? 1 : 0.6)
              else fa.patter()
            } else {
              it.v.set(0, 0, 0)
              it.w.set(0, 0, 0)
              it.rest = rnd(C.rest[0], C.rest[1]) * (kind === 'cherry' ? 1.2 : 1)
              it.onTop = onTop
              if (kind !== 'cherry') fa.patter()
            }
          }
        }
        e3.set(it.r.x, it.r.y, it.r.z)
        q4.setFromEuler(e3)
        const s = it.s * k
        m4.compose(it.p, q4, sc.set(s, s, s))
        pool.mesh.setMatrixAt(it.i, m4)
      }
      pool.mesh.instanceMatrix.needsUpdate = true
    }
  }

  // --- Drips on the faces (half-local coordinates, so they ride the halves) -----------------------
  function addDrip(set, h, x, y, d, delay = 0) {
    const it = drips.take(d.color)
    it.set = set
    it.h = h
    it.x = x
    it.y = y
    it.z = -h.userData.s * (d.size * 0.4 + 0.02)
    it.age = -delay
    it.size = d.size * rnd(0.8, 1.2)
    it.speed = d.speed * rnd(0.7, 1.3)
    it.color = d.color
  }
  function updateDrips(dt) {
    for (const it of drips.items) {
      if (!it.on) continue
      if (!sets.has(it.set.l) || sets.get(it.set.l) !== it.set) {
        drips.hide(it)
        continue
      }
      it.age += dt
      if (it.age < 0) {
        drips.mesh.setMatrixAt(it.i, HIDE)
        continue
      }
      const grow = clamp01(it.age / 0.3)
      if (it.age > 0.25) it.y -= (it.speed + (it.age - 0.25) * it.speed * 0.6) * dt
      const len = 1 + Math.min(1.8, it.age * 1.1)
      if (it.y < 0.12) {
        // Falls off the bottom of the face.
        it.h.localToWorld(pA.set(it.x, it.y, it.z))
        particles.emit('crumb', pA.x, pA.y, pA.z, 1, { exact: true, c0: it.color, c1: it.color, spread: 0.2, upScale: 0, scale: it.size * 2 })
        fa.plip()
        drips.hide(it)
        continue
      }
      it.h.localToWorld(pA.set(it.x, it.y + it.size * len * 0.3, it.z))
      m4.compose(pA, q4.identity(), sc.set(it.size * grow, it.size * len * grow, it.size * 0.6 * grow))
      drips.mesh.setMatrixAt(it.i, m4)
    }
    drips.mesh.instanceMatrix.needsUpdate = true
  }

  // --- Bubbles ---------------------------------------------------------------------------------
  function addBubble(y) {
    const it = bubbles.take(pick(['#ffffff', '#ffd6ee', '#d9e8ff']))
    it.p.set(cx + rnd(-3, 3), y + rnd(-0.5, 0.5), cz + rnd(-0.3, 0.3))
    it.vy = rnd(1.2, 2.6)
    it.ph = rnd(0, 6)
    it.life = rnd(1.4, 3)
    it.size = rnd(0.1, 0.26)
    it.pop = -1
  }
  function updateBubbles(dt, t) {
    for (const it of bubbles.items) {
      if (!it.on) continue
      let s = it.size
      if (it.pop >= 0) {
        it.pop += dt
        s *= 1 + it.pop * 6
        if (it.pop > 0.06) {
          bubbles.hide(it)
          continue
        }
      } else {
        it.p.y += it.vy * dt
        it.p.x += Math.sin(t * 3 + it.ph) * 0.5 * dt
        it.p.z += Math.cos(t * 2.3 + it.ph) * 0.3 * dt
        it.life -= dt
        if (it.life <= 0) {
          it.pop = 0
          particles.emit('star', it.p.x, it.p.y, it.p.z, 2, { exact: true, scale: 0.25, c0: '#ffffff', c1: '#ffd6ee', spread: 1 })
          fa.pop()
        }
      }
      m4.compose(it.p, q4.identity(), sc.set(s, s, s))
      bubbles.mesh.setMatrixAt(it.i, m4)
    }
    bubbles.mesh.instanceMatrix.needsUpdate = true
  }

  // --- A layer splits ------------------------------------------------------------------------
  // l: slicezone's layer ({ layer, halves, y, yb }), i: its index.
  function split(l) {
    const def = FOOD_FX[l.layer.id]
    if (!def) return
    if (sets.has(l)) dispose(sets.get(l))
    const set = { l, def, age: 0, strings: null, flaps: [], cracks: [], bubbles: count(def.bubbles ?? 0), bubbleClock: 0 }
    sets.set(l, set)
    const yt = l.yb + H // top of this layer
    const deep = yt < top - 0.1 // under the stack's top: debris stays in the slot
    const out = deep ? [0, 0.6] : [0.5, 3]
    const L = l.layer

    if (def.crumbs) spawnBits('crumb', def.crumbs.n, def.crumbs.colors, cx, yt, cz, { out })
    if (def.sprinkles) spawnBits('sprinkle', def.sprinkles.n, def.sprinkles.colors, cx, yt, cz, { out, up: [3, 7], spin: 16 })
    if (def.flakes) spawnBits('flake', def.flakes.n, def.flakes.colors, cx, yt, cz, { out: deep ? out : [1, 4], up: [3, 7], spin: 14 })
    if (def.shards) spawnBits(L.id === 'ice' ? 'ice' : 'shard', def.shards.n, def.shards.colors, cx, yt, cz, { out: deep ? out : [1, 4], up: [3, 8], spin: 16, scale: [0.5, 1.4] })
    if (def.curls) spawnBits('curl', def.curls.n, def.curls.colors, cx, yt, cz, { out: deep ? out : [1, 3], up: [3, 6], spin: 9, scale: [0.8, 1.5] })
    if (def.cherry) {
      const it = BITS.cherry.take('#e8102a')
      it.p.set(cx + pick([-1, 1]) * size * 0.32, yt, cz)
      it.v.set(rnd(-1, 1), rnd(5, 7), (Math.random() < 0.5 ? -1 : 1) * rnd(0.2, 1))
      it.r.set(0, 0, 0)
      it.w.set(rnd(-6, 6), 0, rnd(-6, 6))
      it.s = 1
      it.rest = -1
      it.bounces = 0
      it.kind = 'cherry'
    }
    if (def.splat) particles.emit('crumb', cx, yt, cz, 14, { c0: def.splat, c1: '#ffffff', spread: 5, scale: 0.8 })
    if (def.foil) particles.emit('star', cx + size * 0.25, yt - H * 0.25, cz, def.foil, { c0: '#ffffff', c1: '#c8c8d8', scale: 0.45, spread: 3 })
    if (def.frost) particles.emit('dust', cx, l.y, cz, 8, { c0: def.frost, c1: '#ffffff', area: 3, scale: 0.9 })

    // Drips: a few per face, starting one after another.
    if (def.drips) {
      const d = def.drips
      for (const h of l.halves) {
        for (let k = 0; k < count(d.n); k++) addDrip(set, h, rnd(d.x[0], d.x[1]), H * rnd(d.y[0], d.y[1]), d, rnd(0.05, 0.9))
      }
    }
    // Strings across the slot.
    if (def.strings) {
      const s = def.strings
      const n = count(s.n)
      const mesh = new InstancedMesh(strandGeo, strandMat(s.color), n * 4)
      mesh.instanceMatrix.setUsage(DynamicDrawUsage)
      mesh.frustumCulled = false
      root.add(mesh)
      const list = []
      for (let k = 0; k < n; k++) {
        list.push({
          x: rnd(s.x[0], s.x[1]), y: H * rnd(s.y[0], s.y[1]), r0: rnd(s.r[0], s.r[1]), snap: rnd(s.snap[0], s.snap[1]),
          snapped: false, t: 0, u: rnd(0.35, 0.65), rs: 0, dripped: false,
        })
      }
      set.strings = { mesh, list, color: s.color }
    }
    // Wrapper strips peeling up along the cut.
    if (def.flaps) {
      const f = def.flaps
      const mat = new MeshStandardMaterial({ map: paperTex(f.color, f.print), alphaTest: 0.5, side: DoubleSide, roughness: 0.75 })
      const n = f.n
      const w = (f.x[1] - f.x[0]) / n
      for (const h of l.halves) {
        const s = h.userData.s
        for (let k = 0; k < n; k++) {
          const m = new Mesh(flapGeo, mat)
          m.position.set(f.x[0] + w * (k + 0.5), H * f.y + 0.02, -s * 0.01)
          m.scale.set(w * 0.95, rnd(0.8, 1.2), 1)
          m.userData = { s, delay: rnd(0, 0.25), from: (s * Math.PI) / 2, to: s * rnd(0.05, 0.4) }
          m.rotation.x = m.userData.from
          h.add(m)
          set.flaps.push(m)
        }
      }
      setTimeout(() => fa.flap(), 60)
    }
    // Ice crazes across both faces.
    if (def.cracks) {
      for (const h of l.halves) {
        const s = h.userData.s
        const m = new Mesh(crackGeo, new MeshBasicMaterial({ map: crackTex(), transparent: true, depthWrite: false, opacity: 0.95 }))
        m.position.set(0, H * 0.45, -s * 0.012)
        m.rotation.y = s > 0 ? Math.PI : 0
        m.scale.set(0.01, 0.01, 1)
        h.add(m)
        set.cracks.push(m)
      }
    }
  }

  function dispose(set) {
    if (set.strings) {
      root.remove(set.strings.mesh)
      set.strings.mesh.dispose()
    }
    for (const m of set.flaps) {
      m.parent?.remove(m)
      m.material.dispose()
    }
    for (const m of set.cracks) {
      m.parent?.remove(m)
      m.material.dispose()
    }
    sets.delete(set.l)
  }

  // The halves met again: its strings, flaps and drips go; the top layer puffs at the seam.
  function closed(l, i) {
    const set = sets.get(l)
    if (!set) return
    dispose(set)
    if (i === 0) {
      particles.emit('dust', cx, top + 0.1, cz, 8, { area: 4, scale: 1.2, c0: l.layer.color, c1: '#ffffff' })
      fa.patter()
    }
  }

  function updateSet(set, dt, t) {
    const { l, def } = set
    set.age += dt
    const [h0, h1] = l.halves
    // Steam off the hot cut.
    if (def.steam && set.age < def.steam && Math.random() < dt * 9 * amount()) {
      particles.emit('smoke', cx + rnd(-2.5, 2.5), l.y + rnd(0, H * 0.4), cz + rnd(-0.3, 0.3), 1, { exact: true, c0: '#ffffff', c1: '#dde6ee', scale: 0.32, alpha: 0.55 })
    }
    // Bubbles out of the soap.
    if (set.bubbles > 0) {
      set.bubbleClock -= dt
      if (set.bubbleClock <= 0) {
        set.bubbleClock = rnd(0.04, 0.12)
        set.bubbles--
        addBubble(l.y)
      }
    }
    // Strings: stretch with the gap, thin out, snap past their length, recoil into drips.
    if (set.strings) {
      const { mesh, list, color } = set.strings
      list.forEach((s, k) => {
        h0.localToWorld(pA.set(s.x, s.y, 0))
        h1.localToWorld(pB.set(s.x, s.y, 0))
        const L = pA.distanceTo(pB)
        const base = k * 4
        if (!s.snapped) {
          const r = Math.max(0.022, s.r0 * Math.sqrt(0.4 / Math.max(L, 0.4)))
          const sag = 0.05 + L * 0.1
          for (let j = 0; j < 4; j++) segment(mesh, base + j, strand(sP, pA, pB, j / 4, sag), strand(sQ, pA, pB, (j + 1) / 4, sag), r)
          if (L > s.snap) {
            s.snapped = true
            s.rs = r * 1.4
            strand(pC, pA, pB, s.u, sag)
            particles.emit('crumb', pC.x, pC.y, pC.z, 1, { exact: true, c0: color, c1: color, spread: 0.3, scale: 0.5 })
            fa.snap()
          }
        } else {
          s.t += dt
          const e = clamp01(s.t / 0.28)
          const sag = 0.05 + L * 0.1
          strand(brk, pA, pB, s.u, sag)
          const r = s.rs * (1 - e * 0.5)
          // Each stub springs back to its own face, drooping as it goes.
          for (const [j, A] of [[0, pA], [2, pB]]) {
            tip.lerpVectors(brk, A, e)
            tip.y -= 0.6 * Math.sin(e * Math.PI) + e * 0.2
            mid.lerpVectors(A, tip, 0.5)
            mid.y -= 0.15 * (1 - e)
            if (e >= 1) {
              mesh.setMatrixAt(base + j, HIDE)
              mesh.setMatrixAt(base + j + 1, HIDE)
            } else {
              segment(mesh, base + j, A, mid, r)
              segment(mesh, base + j + 1, mid, tip, r * 0.8)
            }
          }
          if (e >= 1 && !s.dripped) {
            s.dripped = true
            const d = { color, size: s.r0 * 1.6, speed: 0.3 }
            addDrip(set, h0, s.x, s.y, d)
            addDrip(set, h1, s.x, s.y, d)
          }
        }
      })
      mesh.instanceMatrix.needsUpdate = true
    }
    // Flaps peel up with a springy overshoot.
    for (const m of set.flaps) {
      const u = Math.max(0, set.age - m.userData.delay) * 5
      const spring = 1 - Math.exp(-u) * Math.cos(u * 1.6)
      m.rotation.x = m.userData.from + (m.userData.to - m.userData.from) * spring
    }
    // Cracks race across the face, then fade.
    for (const m of set.cracks) {
      const u = clamp01(set.age / 0.22)
      const e = 1 - Math.pow(1 - u, 3)
      m.scale.set(Math.max(0.01, size * 0.85 * e), Math.max(0.01, H * 0.85 * e), 1)
      m.material.opacity = 0.95 * clamp01(1 - (set.age - 0.4) / 2)
    }
  }

  return {
    // The floor of the slot this cut opens (top of the first layer it can't cut).
    setFloor(depth) {
      floorY = top - depth * H
    },
    split,
    closed,
    // gap: how far apart the top layer's faces are now (m).
    update(dt, t, gap) {
      gapHalf = gap / 2
      for (const set of sets.values()) updateSet(set, dt, t)
      updateBits(dt)
      updateDrips(dt)
      updateBubbles(dt, t)
    },
  }
}

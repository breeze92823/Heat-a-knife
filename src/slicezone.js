// The slice pit: a tall stack of material layers (LAYERS, top to bottom) in a
// deep shaft, and the slicing cinematic. On slice(), a giant copy of the
// equipped knife drops onto the stack and chops down through every layer its
// heat beats: each layer splits in two halves that slide apart (crumbs in the
// layer's colour, a material-specific cut sound, a reward callback), then the
// knife stops on the first layer it cannot cut (clang + sparks), rises out
// and the halves slide back together. cameraShot() gives the framing the main
// loop blends the chase camera toward while it plays.
import { BoxGeometry, CanvasTexture, Color, Group, Mesh, MeshStandardMaterial, Plane, PlaneGeometry, RepeatWrapping, SRGBColorSpace, Vector3 } from 'three'
import { buildFood } from './foods.js'
import { bake } from './bake.js'
import { FOOD_FX, FOOD_FX_COMMON, LAYERS, LAYER_HEIGHT } from './config.js'
import { createFoodFx } from './foodfx.js'
import * as foodAudio from './foodaudio.js'
import { PIT } from './map.js'
import { sign } from './props.js'
import { buildKnife, heatGlow } from './knives.js'
import { mulberry32 } from './textures.js'
import { neon } from './propkit.js'
import * as audio from './audio.js'

const SIZE = 12 // stack footprint, m
const TOP = 2.4 // y of the top of the stack (it stands proud of the rim)

function canvas(w = 128, h = 128) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

function paintStrata() {
  const c = canvas(64, 1024)
  const ctx = c.getContext('2d')
  const rand = mulberry32(12)
  const bands = ['#c98a5a', '#b8754a', '#a8623e', '#8a4a3a', '#6a3a40', '#4a2a48', '#2a1a40', '#1a1030']
  const step = 1024 / bands.length
  bands.forEach((b, i) => {
    const g = ctx.createLinearGradient(0, i * step, 0, (i + 1) * step)
    g.addColorStop(0, b)
    g.addColorStop(1, bands[Math.min(bands.length - 1, i + 1)])
    ctx.fillStyle = g
    ctx.fillRect(0, i * step, 64, step)
  })
  for (let i = 0; i < 260; i++) {
    ctx.fillStyle = `rgba(0,0,0,${0.08 + rand() * 0.12})`
    ctx.fillRect(rand() * 64, rand() * 1024, 3 + rand() * 10, 2 + rand() * 5)
  }
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.wrapS = RepeatWrapping
  return t
}

// --- The zone ---------------------------------------------------------------------------
export function createSliceZone(scene, particles) {
  const root = new Group()
  scene.add(root)
  const cx = PIT.cx
  const cz = PIT.cz
  const H = LAYER_HEIGHT

  // Shaft walls: inward-facing planes only, so a camera outside a wall sees through it.
  const strata = paintStrata()
  const wallMat = new MeshStandardMaterial({ map: strata, roughness: 0.95 })
  const S = PIT.shaft
  const w = S.x1 - S.x0
  const d = PIT.depth
  const top = PIT.shaftTop
  const wallGeo = new PlaneGeometry(w, d + top)
  const wallH = d + top
  for (const [x, z, ry] of [[cx, S.z0, 0], [cx, S.z1, Math.PI], [S.x0, cz, Math.PI / 2], [S.x1, cz, -Math.PI / 2]]) {
    const m = new Mesh(wallGeo, wallMat)
    m.position.set(x, top - wallH / 2 - (d + top - wallH), z)
    m.rotation.y = ry
    m.receiveShadow = true
    root.add(m)
  }
  const floor = new Mesh(new PlaneGeometry(w, w), new MeshStandardMaterial({ color: '#1a1020', roughness: 1 }))
  floor.rotation.x = -Math.PI / 2
  floor.position.set(cx, -d, cz)
  root.add(floor)
  // Glowing crystals in the walls light the way down.
  const crystalMat = neon('#ff7a3a', 2)
  const rand = mulberry32(3)
  for (let i = 0; i < 26; i++) {
    const side = i % 4
    const y = top - 2 - rand() * (d + top - 6)
    const t = (rand() - 0.5) * (w - 2)
    const m = new Mesh(new BoxGeometry(0.4, 0.4, 0.4), crystalMat)
    if (side === 0) m.position.set(cx + t, y, S.z0 + 0.1)
    else if (side === 1) m.position.set(cx + t, y, S.z1 - 0.1)
    else if (side === 2) m.position.set(S.x0 + 0.1, y, cz + t)
    else m.position.set(S.x1 - 0.1, y, cz + t)
    m.rotation.set(rand() * 3, rand() * 3, 0)
    root.add(m)
  }

  // Stack layers: one modelled prop per layer (foods.js), baked to a few draw calls.
  // The two halves for the split are made the first time the layer is cut.
  const layers = LAYERS.map((layer, i) => {
    const yb = TOP - (i + 1) * H
    const food = buildFood(layer.id, H - 0.05, SIZE)
    const whole = bake(food.group)
    whole.position.set(cx, yb, cz)
    whole.traverse((o) => {
      if (o.isMesh) {
        o.receiveShadow = true
        o.castShadow = i < 2
      }
    })
    root.add(whole)
    const y = yb + H / 2
    const label = sign([{ text: layer.name, size: 64 }], 1.5)
    label.position.set(cx - SIZE / 2 - 0.6, y, cz - SIZE / 2 - 0.6)
    root.add(label)
    return { layer, whole, caps: food.caps, halves: null, capMats: [], label, y, yb, open: 0, state: 'whole', age: 0, sq0: 1, def: FOOD_FX[layer.id] }
  })

  // Two clipped copies of the baked prop, each with its cut face capped in the inside colour.
  const capGeo = new PlaneGeometry(1, 1)
  function makeHalves(l) {
    return [-1, 1].map((s) => {
      const local = new Plane(new Vector3(0, 0, s), 0) // keeps this side of z = 0 (layer space)
      const world = new Plane()
      const g = new Group()
      l.whole.traverse((o) => {
        if (!o.isMesh) return
        const clip = (m) => {
          const c = m.clone()
          c.clippingPlanes = [world]
          c.clipShadows = true
          return c
        }
        g.add(new Mesh(o.geometry, Array.isArray(o.material) ? o.material.map(clip) : clip(o.material)))
      })
      for (const c of l.caps) {
        const mat = new MeshStandardMaterial({ color: c.map ? '#ffffff' : c.color, map: c.map ?? null, roughness: 0.7 })
        l.capMats.push(mat)
        const cap = new Mesh(capGeo, mat)
        cap.scale.set(c.w, c.h, 1)
        cap.position.set(c.x, c.y, s * -0.002)
        cap.rotation.y = s > 0 ? Math.PI : 0
        g.add(cap)
      }
      g.position.copy(l.whole.position)
      g.visible = false
      g.userData = { s, local, world }
      root.add(g)
      return g
    })
  }

  // Strings, drips, flaps, cracks, bubbles, steam and the debris of cut food (foodfx.js).
  const foodFx = createFoodFx({ root, particles, stack: { top: TOP, size: SIZE, layerHeight: H, cx, cz } })

  const bedrock = new Mesh(new BoxGeometry(SIZE, 2, SIZE), new MeshStandardMaterial({ color: '#141018', roughness: 0.9 }))
  bedrock.position.set(cx, TOP - LAYERS.length * H - 1, cz)
  root.add(bedrock)
  const arrow = sign([{ text: '➜ Butter', color: '#ffd23a', size: 72 }], 1.7)
  root.add(arrow)

  let shownDepth = -1
  // Redraws the layer labels for the current heat: reachable layers plain, the next one with its requirement.
  function setDepth(depth, fmt) {
    if (depth === shownDepth) return
    shownDepth = depth
    layers.forEach((l, i) => {
      if (i < depth) l.label.userData.draw([{ text: l.layer.name, size: 64, color: '#ffffff' }])
      else l.label.userData.draw([{ text: `${l.layer.name} · ${fmt(l.layer.tough)}°`, size: 60, color: i === depth ? '#ff8a8a' : '#a8a8b8' }])
    })
    const target = layers[Math.max(0, depth - 1)]
    arrow.userData.draw([{ text: `➜ ${target.layer.name}`, color: '#ffd23a', size: 72 }])
    arrow.position.set(cx - SIZE / 2 - 0.6, target.y + 1.5, cz - SIZE / 2 - 0.6)
  }

  // --- Cinematic ---------------------------------------------------------------------
  let knife = null
  let knifeId = ''
  let glowT = 0
  let run = null // active slice
  const shot = { pos: new Vector3(), look: new Vector3(), weight: 0 }

  function ensureKnife(id) {
    if (knife && knifeId === id) return
    if (knife) root.remove(knife)
    knife = buildKnife(id, { shadows: false })
    knifeId = id
    const s = 12.5 / knife.userData.length
    knife.scale.setScalar(s)
    knife.userData.scale = s
    knife.rotation.set(0, 0, -Math.PI / 2) // length along +X, edge facing down
    knife.visible = false
    root.add(knife)
  }

  // depth: layers it can cut; opts: { knifeId, glow (0..1), onCut(i, pos), onDone() }
  function slice(depth, opts) {
    if (run) return false
    foodFx.setFloor(depth)
    ensureKnife(opts.knifeId)
    glowT = opts.glow
    run = { depth, t: 0, phase: 'drop', cut: 0, opts, y: TOP + 7, hold: 0 }
    knife.visible = true
    audio.whoosh(1)
    return true
  }

  const edgeY = () => run.y // the blade edge's height
  function placeKnife() {
    // The grip sits west of the stack, the blade spans it; offset so the edge is at run.y.
    const s = knife.userData.scale
    knife.position.set(cx - SIZE / 2 - 0.9 * s * 0.12 - 0.6, run.y + 0.08 * s, cz)
  }

  // Squeezing a food layer under the dive knife before it gives (k: fraction of its height).
  function press(i, k) {
    const w = layers[i].whole
    w.scale.set(1 + k * 0.3, 1 - k, 1 + k * 0.3)
  }

  // opts: { squash (how squeezed it was), dur (s the blade spends in it), entered (the press already
  // played the food's entry sound), quiet (no cut sound: another player's dive far away) }.
  function splitLayer(i, opts = {}) {
    const l = layers[i]
    l.state = 'opening'
    l.open = 0
    l.age = 0
    l.sq0 = 1 - (opts.squash ?? 0)
    l.halves ??= makeHalves(l)
    l.whole.visible = false
    l.whole.scale.set(1, 1, 1)
    l.halves.forEach((h) => (h.visible = true))
    const col = l.layer.color
    for (let k = 0; k < 3; k++) particles.emit('crumb', cx + (Math.random() - 0.5) * SIZE, l.y + H * 0.4, cz, 6, { c0: col, c1: col, spread: 6 })
    if (l.def) {
      foodFx.split(l)
      if (!opts.quiet) foodAudio.cut(l.layer.id, opts.dur ?? 0.15, !opts.entered)
    } else {
      particles.emit('spark', cx - 2, l.y + H * 0.4, cz, 4, { c0: '#ffffff', c1: '#ffb020' })
      if (!opts.quiet) audio.cut(l.layer.sound, i)
    }
  }

  // A fresh cut face: wet-glossy and glowing from the hot blade, drying and cooling.
  const heatCol = new Color(FOOD_FX_COMMON.heatColor)
  function freshFace(l) {
    const [r0, dry] = FOOD_FX_COMMON.fresh
    const k = Math.exp(-l.age / (dry / 3))
    const rough = l.def.rough + (r0 - l.def.rough) * k
    const heat = l.def.heat * Math.exp(-l.age * FOOD_FX_COMMON.heatFade)
    for (const m of l.capMats) {
      m.roughness = rough
      m.emissive.copy(heatCol)
      m.emissiveIntensity = heat
    }
  }

  function update(dt, t) {
    // Halves easing open / closed.
    const OPEN = FOOD_FX_COMMON.open
    layers.forEach((l, i) => {
      if (l.state === 'whole') return
      const def = l.def
      l.age += dt
      const target = l.state === 'closing' ? 0 : 1
      // Food parts at its own pace; cheese clings together first (the pull).
      let rate = l.state === 'closing' ? 10 : (def?.openRate ?? 7)
      if (def?.stick && l.state === 'opening' && l.age < def.stick) rate *= 0.25
      l.open += (target - l.open) * (1 - Math.exp(-rate * dt))
      // Squashed by the press, it springs back and jiggles.
      let ys = 1
      if (def) {
        const w = Math.PI * 2 * (def.wobbleHz ?? 3)
        ys = 1 + ((l.sq0 - 1) * Math.cos(w * l.age) + def.wobble * Math.sin(w * l.age)) * Math.exp(-4 * l.age)
        freshFace(l)
      }
      const xs = 1 - (ys - 1) * 0.4
      l.halves.forEach((h) => {
        const s = h.userData.s
        h.position.z = cz + s * l.open * OPEN
        h.rotation.x = s * l.open * 0.12
        h.scale.set(xs, ys, xs)
        h.updateMatrixWorld()
        h.userData.world.copy(h.userData.local).applyMatrix4(h.matrixWorld)
      })
      if (l.state === 'closing' && l.open < 0.01) {
        l.state = 'whole'
        l.whole.visible = true
        l.halves.forEach((h) => {
          h.visible = false
          h.rotation.x = 0
          h.scale.set(1, 1, 1)
        })
        if (def) foodFx.closed(l, i)
      }
    })
    const top0 = layers[0]
    foodFx.update(dt, t, top0.state === 'whole' ? 0 : top0.open * OPEN * 2)

    if (knife) heatGlow(knife.userData.blade, glowT * (0.85 + Math.sin(t * 20) * 0.05))
    if (!run) {
      shot.weight = Math.max(0, shot.weight - dt * 2.2)
      return
    }
    shot.weight = Math.min(1, shot.weight + dt * 3)
    run.t += dt
    const layerTop = (i) => TOP - i * H
    switch (run.phase) {
      case 'drop': {
        run.y -= dt * 30
        if (run.y <= TOP) {
          run.y = TOP
          run.phase = run.depth > 0 ? 'cut' : 'blocked'
          if (run.depth > 0) splitLayer(0)
          else hitBlock()
        }
        break
      }
      case 'cut': {
        // Constant speed through each layer; slightly faster the deeper it runs.
        const speed = H / Math.max(0.07, 0.16 - run.cut * 0.004)
        run.y -= speed * dt
        const reached = Math.floor((TOP - run.y) / H)
        while (run.cut < reached && run.cut < run.depth) {
          run.opts.onCut?.(run.cut, new Vector3(cx - SIZE / 2 - 0.5, layers[run.cut].y, cz - SIZE / 2))
          run.cut++
          if (run.cut < run.depth) splitLayer(run.cut, { dur: H / speed })
        }
        if (run.cut >= run.depth) {
          run.y = layerTop(run.depth)
          run.phase = 'blocked'
          hitBlock()
        }
        particles.emit('ember', cx - 1 + Math.random() * 4, run.y + 0.2, cz, 1, { exact: true })
        break
      }
      case 'blocked': {
        run.hold += dt
        const bounce = Math.max(0, Math.sin(Math.min(run.hold, 0.3) * Math.PI / 0.3)) * 0.35
        run.y = layerTop(run.depth) + bounce
        if (run.hold > 0.55) {
          run.phase = 'rise'
          audio.whoosh(0.7)
          for (const l of layers) if (l.state === 'opening') l.state = 'closing'
          setTimeout(() => audio.thud(), 250)
        }
        break
      }
      case 'rise': {
        run.y += dt * (40 + run.t * 10)
        if (run.y > TOP + 10) {
          knife.visible = false
          const done = run.opts.onDone
          run = null
          done?.()
          return
        }
        break
      }
    }
    placeKnife()
    const y = edgeY()
    // From the platform side, nearly along the blade's edge so the halves part left and right.
    shot.look.set(cx - 0.5, y - 2.2, cz)
    shot.pos.set(cx - 21, Math.min(y + 5, 10), cz - 4.5)
  }

  function hitBlock() {
    const x = cx + 1
    const y = TOP - run.depth * H
    particles.emit('spark', x, y + 0.1, cz, 26, { spread: 7 })
    particles.emit('glow', x, y + 0.2, cz, 1, { exact: true })
    if (run.depth < LAYERS.length) {
      const col = LAYERS[run.depth].color
      particles.emit('crumb', x, y + 0.1, cz, 8, { c0: col, c1: col })
    }
    audio.clang()
    run.opts.onBlocked?.(run.depth)
  }

  return {
    root,
    slice,
    update,
    setDepth,
    shot,
    get active() {
      return !!run
    },
    // Where the top of the stack is (for prompts and the guide arrow).
    centre: new Vector3(cx, TOP, cz),
    // For the player's dive (dive.js): the stack's measurements, parting one layer (halves,
    // crumbs, the material's cut sound) and closing every parted layer again.
    stack: { top: TOP, size: SIZE, layerHeight: H, cx, cz },
    openLayer: splitLayer,
    press,
    // A cut is starting that goes `depth` layers down (where the debris lands).
    beginCut(depth) {
      foodFx.setFloor(depth)
    },
    // How far apart layer i's cut faces are right now (m).
    gap: (i) => (layers[i] && layers[i].state !== 'whole' ? layers[i].open * FOOD_FX_COMMON.open * 2 : 0),
    // Whether layer i is parted (or still closing).
    isOpen: (i) => !!layers[i] && layers[i].state !== 'whole',
    // The layer's food juice settings (FOOD_FX), or undefined.
    food: (i) => layers[i]?.def,
    closeLayers() {
      for (const l of layers) if (l.state === 'opening') l.state = 'closing'
    },
  }
}

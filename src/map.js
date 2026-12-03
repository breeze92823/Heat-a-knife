// The island lobby. Layout (metres, +X east, +Z south, spawn at z = 20 facing north):
//   centre        stone plaza, free-potion gift on the lawn
//   west  (-X)    the heat lane: seven stations from Ember Pit (south) to Plasma Reactor (north)
//   north (-Z)    the knife gallery: a front row and a raised back terrace of pedestals
//   east  (+X)    the Slice Zone: a long checkered walkway on the lip of a wide stepped pit
//   south (+Z)    egg podiums, leaderboards and the sealed worlds portal
// Terraced green hills ring the valley on every side (valley.js).
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, Vector2 } from 'three'
import { EGGS, KNIVES, LAYERS, LAYER_HEIGHT, STATIONS, SUN_SPLITTER, WORLDS_PORTAL } from './config.js'
import { RAPIER, addFixed } from './physics.js'
import { neon, put, solidBox } from './propkit.js'
import { mulberry32, paintChecker, paintGrass, paintRock, paintText, paintTiles, toTexture } from './textures.js'
import { buildBoard, buildBrazier, buildEggPodium, buildFlowers, buildGift, buildLamps, buildPedestal, buildPortal, buildStation, buildTrees } from './props.js'
import { buildKnife } from './knives.js'
import { buildValley } from './valley.js'

export const HALF = 70
// The playable plateau. It reaches further east to fit the big slice pit.
export const BOUNDS = { x0: -HALF, x1: 100, z0: -HALF, z1: HALF }
// The slice pit: a wide funnel of coloured terrace rings stepping down to the shaft the stack stands in.
const RINGS = { count: 8, inset: 1.8, drop: 1.4 }
export const PIT = {
  x0: 42, x1: 92, z0: -25, z1: 25, cx: 67, cz: 0,
  rings: RINGS,
  shaftTop: -RINGS.count * RINGS.drop - 0.6,
  depth: LAYERS.length * LAYER_HEIGHT + 8,
}
PIT.shaft = { x0: PIT.x0 + RINGS.count * RINGS.inset, x1: PIT.x1 - RINGS.count * RINGS.inset, z0: PIT.z0 + RINGS.count * RINGS.inset, z1: PIT.z1 - RINGS.count * RINGS.inset }
export const SLICE_PAD = { x0: 33, x1: 42, z0: -25, z1: 25 } // standing here = in the Slice Zone
// Heat lane: seven big pads (STATION_PAD, stations.js) side by side, fronts facing east onto the walkway.
export const STATION_X = -52
export const STATION_Z = [43.5, 29, 14.5, 0, -14.5, -29, -43.5]

// A flat quad on the ground whose UVs are world metres / tile (seamless across pieces).
function groundQuad(parent, x0, z0, x1, z1, y, mat, tile) {
  const geo = new PlaneGeometry(x1 - x0, z1 - z0)
  geo.rotateX(-Math.PI / 2)
  const pos = geo.attributes.position
  const uv = geo.attributes.uv
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + cx) / tile, -(pos.getZ(i) + cz) / tile)
  const m = new Mesh(geo, mat)
  m.position.set(cx, y, cz)
  m.receiveShadow = true
  parent.add(m)
  return m
}

// A slab of ground: visible top (world-UV) + dirt sides, and its collider.
function groundBlock(parent, x0, z0, x1, z1, top, side, topMat, sideMat, tile) {
  const h = top - side
  const box = new Mesh(new BoxGeometry(x1 - x0, h, z1 - z0), sideMat)
  box.position.set((x0 + x1) / 2, side + h / 2 - 0.02, (z0 + z1) / 2)
  box.receiveShadow = true
  parent.add(box)
  groundQuad(parent, x0, z0, x1, z1, top, topMat, tile)
  addFixed(RAPIER.ColliderDesc.cuboid((x1 - x0) / 2, h / 2, (z1 - z0) / 2), { x: (x0 + x1) / 2, y: side + h / 2, z: (z0 + z1) / 2 })
}

export function buildMap(scene, particles) {
  const root = new Group()
  scene.add(root)

  // --- Materials --------------------------------------------------------------
  const grass = paintGrass(512)
  const grassMat = new MeshStandardMaterial({ map: toTexture(grass.color, { srgb: true }), bumpMap: toTexture(grass.height), bumpScale: 0.6, roughness: 0.95 })
  const tiles = paintTiles(512, 4)
  const pathMat = new MeshStandardMaterial({ color: '#e9dcc4', map: toTexture(tiles.color, { srgb: true }), normalMap: toTexture(tiles.normal), normalScale: new Vector2(0.7, 0.7), roughnessMap: toTexture(tiles.roughness), roughness: 1 })
  const lanePathMat = pathMat.clone()
  lanePathMat.color.set('#d8c8e8')
  const rock = paintRock(256)
  const cliffMat = new MeshStandardMaterial({ color: '#b5527e', map: toTexture(rock.color, { srgb: true, repeat: 0.25 }), normalMap: toTexture(rock.normal, { repeat: 0.25 }), roughness: 1 })

  // --- Plateau, with the slice pit cut out ------------------------------------------
  const B = BOUNDS
  groundBlock(root, B.x0, B.z0, PIT.x0, B.z1, 0, -8, grassMat, cliffMat, 8)
  groundBlock(root, PIT.x1, B.z0, B.x1, B.z1, 0, -8, grassMat, cliffMat, 8)
  groundBlock(root, PIT.x0, B.z0, PIT.x1, PIT.z0, 0, -8, grassMat, cliffMat, 8)
  groundBlock(root, PIT.x0, PIT.z1, PIT.x1, B.z1, 0, -8, grassMat, cliffMat, 8)
  // Invisible fence round the plateau.
  const mx = (B.x0 + B.x1) / 2
  const hw = (B.x1 - B.x0) / 2
  for (const [x, z, hx, hz] of [[mx, B.z0 - 0.5, hw, 0.5], [mx, B.z1 + 0.5, hw, 0.5], [B.x0 - 0.5, 0, 0.5, HALF], [B.x1 + 0.5, 0, 0.5, HALF]]) solidBox(hx, 4, hz, x, 4, z)

  // --- Paths ------------------------------------------------------------------------
  const P = 0.03
  groundQuad(root, -17, -7, 17, 24, P, pathMat, 6) // central plaza
  groundQuad(root, -45.5, -51, -36, 51, P, lanePathMat, 6) // heat lane walkway
  groundQuad(root, -36, 2, -17, 12, P + 0.001, pathMat, 6) // plaza -> lane
  groundQuad(root, -4, -30, 4, -7, P, pathMat, 6) // plaza -> gallery
  groundQuad(root, -30, -40, 30, -28, P + 0.002, pathMat, 6) // gallery floor
  groundQuad(root, 17, -3.5, SLICE_PAD.x0, 3.5, P, pathMat, 6) // plaza -> slice zone
  groundQuad(root, -4, 24, 4, 40, P, pathMat, 6) // plaza -> eggs
  groundQuad(root, -28, 40, 40, 66, P + 0.001, pathMat, 6) // egg court
  // Path borders (low kerbs) for a crafted look.
  const kerb = new MeshStandardMaterial({ color: '#8a7ea8', roughness: 0.8 })
  for (const [x0, z0, x1, z1] of [[-17, -7.3, 17, -7], [-17, 24, -4, 24.3], [4, 24, 17, 24.3], [-36.3, -51, -36, 2], [-36.3, 12, -36, 51]]) {
    put(root, new BoxGeometry(x1 - x0, 0.25, z1 - z0), kerb, (x0 + x1) / 2, 0.12, (z0 + z1) / 2, false)
  }

  // --- The valley walls: blocky terraced hills on every side (valley.js) ---------------
  buildValley(root, BOUNDS)

  // --- Heat lane ---------------------------------------------------------------------
  const stations = STATIONS.map((def, i) => buildStation(root, particles, def, STATION_X, STATION_Z[i], def.rebirths > 0))
  const lane = paintText('HEAT LANE', { color: '#ffd23a', font: '700 120px Fredoka, sans-serif' })
  const laneSign = new Mesh(new PlaneGeometry(14, 3.2), new MeshStandardMaterial({ map: toTexture(lane.canvas, { srgb: true }), transparent: true, roughness: 0.8 }))
  laneSign.rotation.set(-Math.PI / 2, 0, Math.PI / 2)
  laneSign.position.set(-40.5, 0.06, 0)
  root.add(laneSign)

  // --- Knife gallery -------------------------------------------------------------------
  // Raised back terrace with three steps (0.45 m each: the controller autosteps them).
  const deckMat = new MeshStandardMaterial({ color: '#7c6aa8', roughness: 0.8 })
  const stepMat = new MeshStandardMaterial({ color: '#9a8ac0', roughness: 0.8 })
  for (let i = 0; i < 3; i++) {
    const y = 0.45 * (i + 1)
    const z0 = -40 - i
    const step = put(root, new BoxGeometry(56, y, 1), stepMat, 0, y / 2, z0 - 0.5)
    step.castShadow = false
    solidBox(28, y / 2, 0.5, 0, y / 2, z0 - 0.5)
  }
  put(root, new BoxGeometry(56, 1.8, 9), deckMat, 0, 0.9, -47.5)
  solidBox(28, 0.9, 4.5, 0, 0.9, -47.5)
  const wall = put(root, new BoxGeometry(58, 6, 1.2), new MeshStandardMaterial({ color: '#5a4a88', roughness: 0.9 }), 0, 3, -52.6)
  wall.receiveShadow = true
  solidBox(29, 3, 0.6, 0, 3, -52.6)
  put(root, new BoxGeometry(58, 0.3, 0.2), neon('#ffd23a', 1.8), 0, 5.9, -51.9, false)
  const galleryTitle = paintText('KNIFE GALLERY', { color: '#ffffff', font: '700 120px Fredoka, sans-serif' })
  const gt = new Mesh(new PlaneGeometry(18, 3), new MeshStandardMaterial({ map: toTexture(galleryTitle.canvas, { srgb: true }), transparent: true }))
  gt.position.set(0, 4.2, -51.95)
  root.add(gt)

  const pedestals = []
  const front = ['butter', 'paring', SUN_SPLITTER.id, 'steak', 'bread']
  front.forEach((id, i) => pedestals.push({ id, ...buildPedestal(root, (i - 2) * 7, 0, -34, buildKnife(id), id === SUN_SPLITTER.id) }))
  const back = KNIVES.filter((k) => !front.includes(k.id)).map((k) => k.id)
  back.forEach((id, i) => pedestals.push({ id, ...buildPedestal(root, (i - (back.length - 1) / 2) * 6.4, 1.8, -47, buildKnife(id)) }))
  for (const p of pedestals) solidBox(1.6, 0.25, 1.6, p.center.x, p.center.y + 0.25, p.center.z)

  // --- Slice Zone ----------------------------------------------------------------------
  // The walkway: a long checkered strip on the pit's west lip.
  const padW = SLICE_PAD.x1 - SLICE_PAD.x0
  const padL = SLICE_PAD.z1 - SLICE_PAD.z0
  const checker = toTexture(paintChecker('#ff6a1a', '#ff9a2a', 128), { srgb: true, repeat: 1 })
  checker.repeat.set(padW / 2.2, padL / 2.2)
  const padMat = new MeshStandardMaterial({ map: checker, roughness: 0.7 })
  const pad = put(root, new BoxGeometry(padW, 0.3, padL), padMat, (SLICE_PAD.x0 + SLICE_PAD.x1) / 2, 0.15, 0, false)
  pad.receiveShadow = true
  solidBox(padW / 2, 0.15, padL / 2, (SLICE_PAD.x0 + SLICE_PAD.x1) / 2, 0.15, 0)
  const sz = paintText('SLICE ZONE', { color: '#ffffff', outline: '#2a1020', font: '700 130px Fredoka, sans-serif', outlineWidth: 22 })
  const szMesh = new Mesh(new PlaneGeometry(30, 6), new MeshStandardMaterial({ map: toTexture(sz.canvas, { srgb: true }), transparent: true, roughness: 0.7 }))
  szMesh.rotation.set(-Math.PI / 2, 0, -Math.PI / 2) // reads upright from the walkway, facing the pit
  szMesh.position.set(SLICE_PAD.x0 + padW * 0.42, 0.32, 0)
  root.add(szMesh)
  const braziers = [buildBrazier(root, SLICE_PAD.x0 + 2, SLICE_PAD.z0 - 2.5), buildBrazier(root, SLICE_PAD.x0 + 2, SLICE_PAD.z1 + 2.5)]
  // Glowing lip along the walkway edge.
  put(root, new BoxGeometry(0.5, 0.5, padL), neon('#ffd23a', 1.6), SLICE_PAD.x1 - 0.25, 0.45, 0, false)

  // The funnel: colour bands stepping down and in. Built from one-sided quads (terrace tops facing
  // up, risers facing the pit) so the slice camera can sit inside the funnel and see through it.
  const RING_COLORS = ['#ffd23a', '#ff9a2a', '#ff5a3a', '#e8326a', '#c13aa0', '#8a4ad8', '#4a6ae8', '#2ab0e8']
  const quad = (mat, w, h, x, y, z, rx, ry) => {
    const m = new Mesh(new PlaneGeometry(w, h), mat)
    m.position.set(x, y, z)
    m.rotation.set(rx, ry, 0, 'YXZ')
    m.receiveShadow = true
    root.add(m)
  }
  for (let k = 0; k < RINGS.count; k++) {
    const mat = new MeshStandardMaterial({ color: RING_COLORS[k % RING_COLORS.length], roughness: 0.75 })
    const top = -k * RINGS.drop - 0.02
    const o = k * RINGS.inset // outer edge inset of this band
    const n = (k + 1) * RINGS.inset // inner edge inset
    const x0 = PIT.x0 + o
    const x1 = PIT.x1 - o
    const z0 = PIT.z0 + o
    const z1 = PIT.z1 - o
    const w = RINGS.inset
    // Terrace tops (a frame of four strips).
    quad(mat, x1 - x0, w, (x0 + x1) / 2, top, z0 + w / 2, -Math.PI / 2, 0)
    quad(mat, x1 - x0, w, (x0 + x1) / 2, top, z1 - w / 2, -Math.PI / 2, 0)
    quad(mat, z1 - z0 - 2 * w, w, x0 + w / 2, top, (z0 + z1) / 2, -Math.PI / 2, Math.PI / 2)
    quad(mat, z1 - z0 - 2 * w, w, x1 - w / 2, top, (z0 + z1) / 2, -Math.PI / 2, Math.PI / 2)
    // Risers on the inner edge, down to the next band (the last one down to the shaft).
    const rh = k === RINGS.count - 1 ? top - PIT.shaftTop : RINGS.drop
    const ry = top - rh / 2
    const ix0 = PIT.x0 + n
    const ix1 = PIT.x1 - n
    const iz0 = PIT.z0 + n
    const iz1 = PIT.z1 - n
    const riserMat = mat.clone()
    riserMat.color.offsetHSL(0, 0, -0.08)
    quad(riserMat, ix1 - ix0, rh, (ix0 + ix1) / 2, ry, iz0, 0, 0) // north riser faces +Z
    quad(riserMat, ix1 - ix0, rh, (ix0 + ix1) / 2, ry, iz1, 0, Math.PI) // south riser faces -Z
    quad(riserMat, iz1 - iz0, rh, ix0, ry, (iz0 + iz1) / 2, 0, Math.PI / 2) // west riser faces +X
    quad(riserMat, iz1 - iz0, rh, ix1, ry, (iz0 + iz1) / 2, 0, -Math.PI / 2) // east riser faces -X
  }
  // The pit's outer lip: a short riser from the ground down to the first band is not needed
  // (band 0 is flush with the ground); a bright frame marks the edge instead.
  for (const [x, z, w, d] of [[PIT.cx, PIT.z0 - 0.3, PIT.x1 - PIT.x0 + 1.2, 0.6], [PIT.cx, PIT.z1 + 0.3, PIT.x1 - PIT.x0 + 1.2, 0.6], [PIT.x1 + 0.3, PIT.cz, 0.6, PIT.z1 - PIT.z0]]) {
    put(root, new BoxGeometry(w, 0.4, d), new MeshStandardMaterial({ color: '#7a3a9a', roughness: 0.8 }), x, 0.2, z, false)
  }

  // Nobody falls in: walls all the way round the hole.
  solidBox((PIT.x1 - PIT.x0) / 2, 3, 0.4, PIT.cx, 3, PIT.z0 - 0.4)
  solidBox((PIT.x1 - PIT.x0) / 2, 3, 0.4, PIT.cx, 3, PIT.z1 + 0.4)
  solidBox(0.4, 3, (PIT.z1 - PIT.z0) / 2, PIT.x0 - 0.1, 3, PIT.cz)
  solidBox(0.4, 3, (PIT.z1 - PIT.z0) / 2, PIT.x1 + 0.4, 3, PIT.cz)

  // --- Egg court, boards, portal -------------------------------------------------------------
  const eggs = EGGS.map((egg, i) => buildEggPodium(root, egg, (i - 1.5) * 12, 47))
  const boards = {
    rebirths: buildBoard(root, -11, 61, 'REBIRTHS', '#ff4a6a'),
    trophies: buildBoard(root, 0, 61, 'TROPHIES', '#ffc72a'),
    heat: buildBoard(root, 11, 61, 'HEAT', '#ff7a1a'),
  }
  const portal = buildPortal(root, 33, 52, WORLDS_PORTAL.rebirths)
  const gift = buildGift(root, 12, 15)

  // --- Decor ------------------------------------------------------------------------------
  const trees = []
  const tr = mulberry32(5)
  for (let i = 0; i < 46; i++) {
    const side = i % 4
    const t = tr() * 2 - 1
    let x
    let z
    if (side === 0) [x, z] = [t * 62, -62 + tr() * 6]
    else if (side === 1) [x, z] = [-68 + tr() * 2.5, t * 62]
    else if (side === 2) [x, z] = [t * 40 - 20, 66.5 + tr() * 2.5]
    else [x, z] = [94 + tr() * 4, t * 60]
    trees.push({ x, z, scale: 0.9 + tr() * 0.8, pine: tr() < 0.35 })
  }
  // A few trees inside the plaza lawns.
  trees.push({ x: -24, z: 22, scale: 1.2 }, { x: 22, z: 26, scale: 1.1 }, { x: -24, z: -20, scale: 1.3, pine: true }, { x: 22, z: -22, scale: 1.2 }, { x: 58, z: 36, scale: 1.4 }, { x: 74, z: 44, scale: 1.1, pine: true }, { x: 60, z: -40, scale: 1.3 }, { x: 80, z: -48, scale: 1.2, pine: true })
  buildTrees(root, trees)
  buildLamps(root, [
    { x: -18, z: -8 }, { x: 18, z: -8 }, { x: -18, z: 25 }, { x: 18, z: 25 },
    { x: -5, z: -18 }, { x: 5, z: -18 }, { x: -5, z: 32 }, { x: 5, z: 32 },
    { x: -35, z: -14 }, { x: -35, z: 18 }, { x: 24, z: -4.5 }, { x: 24, z: 4.5 },
    { x: -27, z: 41 }, { x: 39, z: 41 }, { x: -29, z: -29 }, { x: 29, z: -29 },
  ])
  buildFlowers(root, [
    { x: -25, z: 0, w: 12, d: 12, n: 60 }, { x: 24, z: 15, w: 10, d: 14, n: 50 }, { x: 10, z: -18, w: 10, d: 10, n: 40 },
    { x: -12, z: -18, w: 12, d: 10, n: 40 }, { x: 22, z: 34, w: 30, d: 8, n: 50 }, { x: -18, z: 32, w: 22, d: 10, n: 50 },
    { x: 67, z: -45, w: 30, d: 20, n: 60 }, { x: 67, z: 45, w: 30, d: 16, n: 50 }, { x: -48, z: 60, w: 18, d: 8, n: 40 },
  ])
  // Hedges along the plaza lawns.
  const hedgeMat = new MeshStandardMaterial({ color: '#3f9a32', roughness: 0.9 })
  for (const [x, z, w, d] of [[-10.5, -7.8, 9, 1], [10.5, -7.8, 9, 1], [-17.8, 18, 1, 10], [17.8, 18, 1, 10], [-17.8, -2, 1, 8], [17.8, 10, 1, 8]]) {
    put(root, new BoxGeometry(w, 1, d), hedgeMat, x, 0.5, z)
    solidBox(w / 2, 0.5, d / 2, x, 0.5, z)
  }

  return { root, stations, pedestals, eggs, boards, portal, gift, braziers }
}

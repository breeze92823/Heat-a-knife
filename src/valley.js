// The valley the island sits in: blocky terraced hills rising on every side
// (no sea), bright grass tops over magenta-rock cliff faces, with blocky trees
// scattered on the steps. One InstancedMesh of columns (grass-top/rock-side
// material pair = 2 draw calls) and three for the trees, so thousands of
// blocks cost a handful of draw calls.
import { BoxGeometry, CanvasTexture, Color, InstancedMesh, MeshStandardMaterial, Object3D, RepeatWrapping, SRGBColorSpace } from 'three'
import { VALLEY } from './config.js'
import { mulberry32 } from './textures.js'

function tex(draw, size = 128) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  draw(c.getContext('2d'), size)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.wrapS = t.wrapT = RepeatWrapping
  t.anisotropy = 4
  return t
}

// Grass top: soft mottling plus a 2x2 grid of raised pads (a toy-block feel without studs).
function paintTop(ctx, s) {
  const rand = mulberry32(8)
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, s, s)
  for (let i = 0; i < 220; i++) {
    ctx.fillStyle = `rgba(${rand() < 0.5 ? '0,40,0' : '255,255,200'},${0.04 + rand() * 0.06})`
    ctx.fillRect(rand() * s, rand() * s, 4 + rand() * 10, 4 + rand() * 10)
  }
  ctx.strokeStyle = 'rgba(0,50,0,0.18)'
  ctx.lineWidth = 3
  ctx.strokeRect(1.5, 1.5, s - 3, s - 3)
  ctx.strokeStyle = 'rgba(0,50,0,0.08)'
  ctx.beginPath()
  ctx.moveTo(s / 2, 0)
  ctx.lineTo(s / 2, s)
  ctx.moveTo(0, s / 2)
  ctx.lineTo(s, s / 2)
  ctx.stroke()
}
// Cliff side: horizontal rock strata with a grass lip on the top edge.
function paintSide(ctx, s) {
  const rand = mulberry32(19)
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, s, s)
  for (let y = 0; y < s; y += 8) {
    ctx.fillStyle = `rgba(60,0,40,${0.05 + rand() * 0.1})`
    ctx.fillRect(0, y, s, 3 + rand() * 4)
  }
  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = `rgba(40,0,30,${0.08 + rand() * 0.1})`
    ctx.fillRect(rand() * s, rand() * s, 6 + rand() * 18, 3 + rand() * 4)
  }
}

// bounds: the plateau rectangle { x0, x1, z0, z1 } the hills rise around.
export function buildValley(root, bounds) {
  const { cell, inner, outer, step, levels, treeChance } = VALLEY
  const rand = mulberry32(1234)
  const cols = []
  const mx = (bounds.x0 + bounds.x1) / 2
  const mz = (bounds.z0 + bounds.z1) / 2
  const n = Math.ceil(outer / cell)
  for (let gx = -n; gx < n; gx++) {
    for (let gz = -n; gz < n; gz++) {
      const x = mx + (gx + 0.5) * cell
      const z = mz + (gz + 0.5) * cell
      // Distance outside the play rectangle (Chebyshev, so the rings are square-ish like terraces).
      const d = Math.max(bounds.x0 - x, x - bounds.x1, bounds.z0 - z, z - bounds.z1)
      if (d < inner || Math.hypot(x - mx, z - mz) > outer) continue
      // Rising steps with a little noise so the rim is irregular.
      const wobble = Math.sin(x * 0.045 + z * 0.02) * 1.3 + Math.cos(z * 0.05 - x * 0.03) * 1.1
      const level = Math.max(1, Math.min(levels, Math.floor((d + wobble * 4) / (cell * 1.6)) + 1 + (rand() < 0.18 ? 1 : 0)))
      cols.push({ x, z, h: level * step })
    }
  }

  const topMat = new MeshStandardMaterial({ color: VALLEY.grass, map: tex(paintTop), roughness: 0.9 })
  const sideMat = new MeshStandardMaterial({ color: VALLEY.rock, map: tex(paintSide), roughness: 0.95 })
  const BASE = -10 // columns reach down below the plateau's underside
  const geo = new BoxGeometry(cell, 1, cell)
  geo.translate(0, 0.5, 0)
  // Box groups: +x, -x, +y, -y, +z, -z -> sides use material 1, the top material 0.
  geo.clearGroups()
  geo.addGroup(0, 12, 1)
  geo.addGroup(12, 6, 0)
  geo.addGroup(18, 18, 1)
  const blocks = new InstancedMesh(geo, [topMat, sideMat], cols.length)
  const dummy = new Object3D()
  const tint = new Color()
  cols.forEach((c, i) => {
    dummy.position.set(c.x, BASE, c.z)
    dummy.scale.set(1, c.h - BASE, 1)
    dummy.updateMatrix()
    blocks.setMatrixAt(i, dummy.matrix)
    blocks.setColorAt(i, tint.setHSL(0, 0, 0.9 + rand() * 0.1))
  })
  blocks.receiveShadow = true
  blocks.castShadow = false
  root.add(blocks)

  // Blocky trees on the steps.
  const spots = cols.filter(() => rand() < treeChance)
  const trunk = new InstancedMesh(new BoxGeometry(0.9, 3.2, 0.9).translate(0, 1.6, 0), new MeshStandardMaterial({ color: '#7a3a5a', roughness: 0.9 }), spots.length)
  const crown = new InstancedMesh(new BoxGeometry(4.2, 2.6, 4.2).translate(0, 4.3, 0), new MeshStandardMaterial({ color: VALLEY.leaves, roughness: 0.85 }), spots.length)
  const top = new InstancedMesh(new BoxGeometry(2.6, 1.6, 2.6).translate(0, 6.3, 0), new MeshStandardMaterial({ color: VALLEY.leaves, roughness: 0.85 }), spots.length)
  const leaf = new Color()
  spots.forEach((c, i) => {
    const s = 0.8 + rand() * 0.7
    dummy.position.set(c.x + (rand() - 0.5) * cell * 0.5, c.h, c.z + (rand() - 0.5) * cell * 0.5)
    dummy.rotation.set(0, rand() * Math.PI, 0)
    dummy.scale.setScalar(s)
    dummy.updateMatrix()
    for (const m of [trunk, crown, top]) m.setMatrixAt(i, dummy.matrix)
    leaf.setHSL(0.27 + rand() * 0.07, 0.7, 0.42 + rand() * 0.12)
    crown.setColorAt(i, leaf)
    top.setColorAt(i, leaf.offsetHSL(0, 0, 0.06))
  })
  for (const m of [trunk, crown, top]) {
    m.castShadow = true
    root.add(m)
  }
}

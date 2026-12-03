// What follows a character around: pets (the equipped egg pets, the cartoon animals from pets.js,
// hopping along in a loose formation behind their owner) and the trail ribbon (a fading vertical
// strip of the trail's colours, rebuilt from the last second of positions).
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, ShaderMaterial, Vector3 } from 'three'
import { animatePet, buildPet } from './pets.js'

export function createPets(scene, particles) {
  const pets = [] // { key, group, pos, vel }
  let keyList = ''
  const tmp = new Vector3()

  // list: [{ info, rarityIndex }] — rebuilt only when it changes.
  function setPets(list) {
    const key = list.map((p) => p.info.id).join(',')
    if (key === keyList) return
    keyList = key
    for (const p of pets) scene.remove(p.group)
    pets.length = 0
    list.forEach((p, i) => {
      const group = buildPet(p.info)
      group.scale.setScalar(0.85 + p.rarityIndex * 0.12)
      scene.add(group)
      pets.push({ group, pos: new Vector3(), info: p.info, phase: i * 1.7, sparkle: p.rarityIndex >= 3, mythic: p.rarityIndex >= 4, clock: 0, placed: false, yaw: 0 })
    })
  }

  function update(dt, t, owner, facing) {
    const n = pets.length
    pets.forEach((p, i) => {
      // Fan out behind the owner, on the ground.
      const spread = n > 1 ? (i / (n - 1) - 0.5) * 2.8 : 0
      const back = 1.9 + Math.abs(spread) * 0.3
      const sx = Math.sin(facing)
      const cz = Math.cos(facing)
      tmp.set(owner.x - sx * back + cz * spread, owner.y, owner.z - cz * back - sx * spread)
      if (!p.placed) {
        p.pos.copy(tmp)
        p.placed = true
      }
      const before = p.pos.clone()
      p.pos.lerp(tmp, 1 - Math.exp(-5 * dt))
      p.group.position.copy(p.pos)
      // Face where it is going; when it stands still, the way its owner faces.
      const moved = Math.hypot(p.pos.x - before.x, p.pos.z - before.z)
      const want = moved > 0.004 ? Math.atan2(p.pos.x - before.x, p.pos.z - before.z) : facing
      let d = want - p.yaw
      d = Math.atan2(Math.sin(d), Math.cos(d))
      p.yaw += d * Math.min(1, dt * 8)
      p.group.rotation.y = p.yaw
      animatePet(p.group, t * (moved > 0.004 ? 2.2 : 1), p.phase, moved > 0.004 ? 0.18 : 0.05)
      p.clock -= dt
      if (p.sparkle && p.clock <= 0 && particles) {
        p.clock = p.mythic ? 0.08 : 0.3
        particles.emit(p.mythic ? 'magic' : 'ember', p.pos.x, p.pos.y + 0.8, p.pos.z, 1, { c0: p.info.core, c1: p.info.outer, exact: true, scale: 0.8 })
      }
    })
  }

  return { setPets, update }
}

// --- Trail ribbon ------------------------------------------------------------------------
const SAMPLES = 36
export function createTrail(scene) {
  const geo = new BufferGeometry()
  const pos = new Float32Array(SAMPLES * 2 * 3)
  const col = new Float32Array(SAMPLES * 2 * 4)
  const idx = []
  for (let i = 0; i < SAMPLES - 1; i++) {
    const a = i * 2
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
  }
  geo.setIndex(idx)
  geo.setAttribute('position', new BufferAttribute(pos, 3))
  geo.setAttribute('color', new BufferAttribute(col, 4))
  const mat = new ShaderMaterial({
    vertexShader: 'attribute vec4 color; varying vec4 vC; void main(){ vC = color; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'varying vec4 vC; void main(){ gl_FragColor = vec4(vC.rgb * 1.3, vC.a); }',
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
  })
  const mesh = new Mesh(geo, mat)
  mesh.frustumCulled = false
  mesh.visible = false
  scene.add(mesh)
  const hist = Array.from({ length: SAMPLES }, () => new Vector3())
  let colors = null
  let clock = 0
  let primed = false
  const c = new Color()

  return {
    dispose() {
      scene.remove(mesh)
      geo.dispose()
      mat.dispose()
    },
    setColors(list) {
      colors = list ? list.map((x) => new Color(x)) : null
      mesh.visible = !!colors
      primed = false
    },
    update(dt, p) {
      if (!colors) return
      if (!primed) {
        hist.forEach((h) => h.set(p.x, p.y, p.z))
        primed = true
      }
      clock += dt
      if (clock > 1 / 40) {
        clock = 0
        for (let i = SAMPLES - 1; i > 0; i--) hist[i].copy(hist[i - 1])
      }
      hist[0].set(p.x, p.y, p.z)
      for (let i = 0; i < SAMPLES; i++) {
        const h = hist[i]
        const u = i / (SAMPLES - 1)
        const a = (1 - u) * (1 - u)
        pos.set([h.x, h.y + 0.25, h.z, h.x, h.y + 1.25, h.z], i * 6)
        const f = u * (colors.length - 1)
        const k = Math.min(colors.length - 2, Math.floor(f))
        if (colors.length === 1) c.copy(colors[0])
        else c.copy(colors[k]).lerp(colors[k + 1], f - k)
        col.set([c.r, c.g, c.b, a * 0.9, c.r, c.g, c.b, a * 0.35], i * 8)
      }
      geo.attributes.position.needsUpdate = true
      geo.attributes.color.needsUpdate = true
    },
  }
}

// Set pieces that exist only while the intro plays: the steel training block
// (built as two halves so it can be cut), a bed of big blocky flowers the giant
// lands in, light shafts in the sky, and one-shot effect meshes (shockwave
// ring, slash arc, launch beam). Everything is additive/emissive and cheap;
// dispose() frees it all when the intro ends.
import {
  AdditiveBlending,
  BoxGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  RingGeometry,
  ShaderMaterial,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mulberry32, toTexture } from '../textures.js'

// --- Steel block -------------------------------------------------------------------------------
// An H-frame: two bolted side plates joined by a thick centre slab. CUT_Y splits it.
export const BLOCK = { w: 3.4, h: 3.0, d: 1.6, cutY: 2.1, plate: 0.38 }

// Pale brushed steel: light base with faint horizontal grain (the reference block reads almost white).
function steelMat() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#e4ebf3'
  ctx.fillRect(0, 0, 128, 128)
  const rand = mulberry32(8)
  for (let y = 0; y < 128; y++) {
    ctx.fillStyle = rand() < 0.5 ? `rgba(120,140,170,${rand() * 0.16})` : `rgba(255,255,255,${rand() * 0.35})`
    ctx.fillRect(0, y, 128, 1)
  }
  const t = toTexture(c, { srgb: true, repeat: 1 })
  return new MeshStandardMaterial({ color: '#ffffff', map: t, metalness: 0.2, roughness: 0.42, emissive: '#000000' })
}

function buildHalf(y0, y1, steel, bolt, boltCore, glowMat, top) {
  const g = new Group()
  const B = BLOCK
  const h = y1 - y0
  const cy = (y0 + y1) / 2
  for (const sx of [-1, 1]) {
    const plate = new Mesh(new RoundedBoxGeometry(B.plate, h, B.d, 2, 0.05), steel)
    plate.position.set(sx * (B.w / 2 - B.plate / 2), cy, 0)
    plate.castShadow = plate.receiveShadow = true
    g.add(plate)
    // Hex bolts down the outer face and along the front edge.
    for (let i = 0; i < 2; i++) {
      const y = y0 + h * (0.3 + i * 0.4)
      for (const z of [-0.45, 0.45]) {
        const b = new Mesh(new CylinderGeometry(0.11, 0.11, 0.08, 6).rotateZ(Math.PI / 2), bolt)
        b.position.set(sx * (B.w / 2 + 0.02), y, z)
        g.add(b)
        const c = new Mesh(new CylinderGeometry(0.05, 0.05, 0.1, 10).rotateZ(Math.PI / 2), boltCore)
        c.position.copy(b.position)
        g.add(c)
      }
      const f = new Mesh(new CylinderGeometry(0.1, 0.1, 0.06, 6).rotateX(Math.PI / 2), bolt)
      f.position.set(sx * (B.w / 2 - B.plate / 2), y, B.d / 2 + 0.02)
      g.add(f)
      const fc = new Mesh(new CylinderGeometry(0.045, 0.045, 0.08, 10).rotateX(Math.PI / 2), boltCore)
      fc.position.copy(f.position)
      g.add(fc)
    }
  }
  // Centre slab (inset a little from the plates' faces), its share of the 0.6..2.6 band.
  const s0 = Math.max(y0, 0.55)
  const s1 = Math.min(y1, 2.75)
  if (s1 > s0) {
    const slab = new Mesh(new BoxGeometry(B.w - B.plate * 2, s1 - s0, B.d * 0.86), steel)
    slab.position.set(0, (s0 + s1) / 2, 0)
    slab.castShadow = slab.receiveShadow = true
    g.add(slab)
    // Horizontal groove lines across the front, like riveted sheets.
    for (const y of [0.95, 2.15]) {
      if (y < s0 || y > s1) continue
      const line = new Mesh(new BoxGeometry(B.w - B.plate * 2, 0.04, 0.02), boltCore)
      line.position.set(0, y, (B.d * 0.86) / 2 + 0.01)
      g.add(line)
    }
  }
  // Molten cut face (hidden until the cut).
  const face = new Mesh(new BoxGeometry(B.w + 0.02, 0.14, B.d + 0.02), glowMat)
  face.position.y = top ? y0 + 0.06 : y1 - 0.06
  face.visible = false
  g.add(face)
  g.userData.face = face
  return g
}

export function buildStage(scene) {
  const root = new Group()
  root.name = 'intro-stage'
  scene.add(root)
  const disposables = []
  const track = (m) => (disposables.push(m), m)

  // --- The block ---
  const steel = track(steelMat())
  const bolt = track(new MeshStandardMaterial({ color: '#dfe6ef', metalness: 0.7, roughness: 0.3 }))
  const boltCore = track(new MeshStandardMaterial({ color: '#5a7aa8', metalness: 0.5, roughness: 0.4 }))
  const glowMat = track(new MeshStandardMaterial({ color: '#ff8a2a', emissive: '#ff6a00', emissiveIntensity: 3, roughness: 0.4 }))
  const block = new Group()
  root.add(block)
  const lower = buildHalf(0, BLOCK.cutY, steel, bolt, boltCore, glowMat, false)
  const upper = buildHalf(BLOCK.cutY, BLOCK.h, steel, bolt, boltCore, glowMat, true)
  block.add(lower, upper)

  // --- Flower bed for the landing ---
  const flowers = new Group()
  root.add(flowers)
  const rand = mulberry32(31)
  const petalCols = ['#ff5aa8', '#ff7ab8', '#ffd23a', '#ffffff', '#ff9a3a']
  const stemMat = track(new MeshStandardMaterial({ color: '#2fa83a', roughness: 0.8 }))
  const eyeMat = track(new MeshStandardMaterial({ color: '#ffcf2a', roughness: 0.6 }))
  const petalMats = petalCols.map((c) => track(new MeshStandardMaterial({ color: c, roughness: 0.7 })))
  const flowerList = []
  for (let i = 0; i < 18; i++) {
    const f = new Group()
    const a = rand() * Math.PI * 2
    const r = 2.6 + rand() * 4.2
    f.position.set(Math.cos(a) * r, 0, Math.sin(a) * r)
    const s = 0.8 + rand() * 0.9
    f.scale.setScalar(s)
    f.rotation.y = rand() * 6
    const stem = new Mesh(new BoxGeometry(0.16, 1.1, 0.16), stemMat)
    stem.position.y = 0.55
    const head = new Mesh(new RoundedBoxGeometry(0.95, 0.38, 0.95, 2, 0.08), petalMats[i % petalMats.length])
    head.position.y = 1.2
    const eye = new Mesh(new BoxGeometry(0.42, 0.2, 0.42), eyeMat)
    eye.position.y = 1.42
    for (const m of [stem, head, eye]) {
      m.castShadow = true
      f.add(m)
    }
    f.userData.color = petalCols[i % petalCols.length]
    flowers.add(f)
    flowerList.push(f)
  }

  // --- Light shafts in the sky ---
  const beamMat = track(
    new ShaderMaterial({
      uniforms: { uColor: { value: new Color('#bff4ff') }, uAlpha: { value: 0.5 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 uColor; uniform float uAlpha; varying vec2 vUv;
        void main(){ float edge = sin(vUv.x * 3.14159); float fade = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.55, vUv.y);
        gl_FragColor = vec4(uColor, uAlpha * edge * edge * fade); }`,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
    }),
  )
  const shafts = new Group()
  root.add(shafts)
  for (const [x, z, r, tilt] of [[-30, -70, 3.2, 0.12], [40, -80, 2.4, -0.18], [-8, -95, 1.8, 0.05]]) {
    const m = new Mesh(new CylinderGeometry(r, r * 1.6, 140, 16, 1, true), beamMat)
    m.position.set(x, 60, z)
    m.rotation.z = tilt
    m.renderOrder = 3
    shafts.add(m)
  }

  // --- One-shot effects ---
  const ringMat = track(new ShaderMaterial({
    uniforms: { uAlpha: { value: 0 }, uColor: { value: new Color('#ffe2a0') } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform float uAlpha; uniform vec3 uColor; varying vec2 vUv;
      void main(){ float r = vUv.x; gl_FragColor = vec4(uColor, uAlpha * smoothstep(0.0, 0.6, r) * smoothstep(1.0, 0.7, r)); }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
  }))
  // Ring UVs: x = 0 inner .. 1 outer.
  const ringGeo = new RingGeometry(0.6, 1, 64, 1)
  const uv = ringGeo.attributes.uv
  const pos = ringGeo.attributes.position
  for (let i = 0; i < uv.count; i++) uv.setX(i, Math.hypot(pos.getX(i), pos.getY(i)) > 0.8 ? 1 : 0)
  const ring = new Mesh(ringGeo, ringMat)
  ring.rotation.x = -Math.PI / 2
  ring.visible = false
  ring.renderOrder = 7
  root.add(ring)

  const arcMat = track(new ShaderMaterial({
    uniforms: { uAlpha: { value: 0 }, uSweep: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform float uAlpha; uniform float uSweep; varying vec2 vUv;
      void main(){
        float along = vUv.x; float across = vUv.y;
        float lead = smoothstep(uSweep, uSweep - 0.55, along) * step(along, uSweep);
        float band = smoothstep(0.0, 0.45, across) * smoothstep(1.0, 0.8, across);
        vec3 col = mix(vec3(1.0, 0.45, 0.05), vec3(1.0, 0.97, 0.8), smoothstep(0.55, 0.95, across));
        gl_FragColor = vec4(col * 2.2, uAlpha * lead * band);
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
  }))
  // Arc: a flat crescent swept round the giant (child of a pivot turned to his yaw). Pivot space:
  // +Z forward; ring angle a points along (cos a, 0, -sin a), so the cut runs from his right
  // (a = -PI) through the front (-PI/2) to his left (0). UV x runs along the swing, y across it.
  const ARC = { start: -Math.PI - 0.25, len: Math.PI + 0.5, r0: 1.8, r1: 6.4 }
  const arcGeo = new RingGeometry(ARC.r0, ARC.r1, 48, 1, ARC.start, ARC.len)
  {
    const p = arcGeo.attributes.position
    const u = arcGeo.attributes.uv
    for (let i = 0; i < p.count; i++) {
      let a = Math.atan2(p.getY(i), p.getX(i))
      if (a > ARC.start + ARC.len + 0.01) a -= Math.PI * 2
      u.setXY(i, (a - ARC.start) / ARC.len, (Math.hypot(p.getX(i), p.getY(i)) - ARC.r0) / (ARC.r1 - ARC.r0))
    }
  }
  const arc = new Mesh(arcGeo, arcMat)
  arc.rotation.x = -Math.PI / 2
  arc.renderOrder = 7
  const arcPivot = new Group()
  arcPivot.add(arc)
  arcPivot.visible = false
  root.add(arcPivot)

  const trailMat = track(new ShaderMaterial({
    uniforms: { uAlpha: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform float uAlpha; varying vec2 vUv;
      void main(){ float edge = sin(vUv.x * 3.14159); vec3 col = mix(vec3(0.55, 0.85, 1.0), vec3(1.0), edge * edge);
        gl_FragColor = vec4(col * 1.6, uAlpha * edge * smoothstep(0.0, 0.2, vUv.y)); }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
  }))
  const trail = new Mesh(new CylinderGeometry(0.55, 0.9, 1, 16, 1, true).translate(0, 0.5, 0), trailMat)
  trail.visible = false
  trail.renderOrder = 7
  root.add(trail)

  return {
    root,
    block,
    lower,
    upper,
    flowers,
    flowerList,
    shafts,
    beamMat,
    ring,
    ringMat,
    arc: arcPivot,
    arcMat,
    // Arc UV position of a blade pointing `ang` (radians, 0 = his forward, + = toward his left).
    arcAlong: (ang) => (ang - Math.PI / 2 - ARC.start) / ARC.len,
    trail,
    trailMat,
    glowMat,
    steel,
    dispose() {
      scene.remove(root)
      root.traverse((o) => o.geometry?.dispose?.())
      for (const m of disposables) {
        m.map?.dispose?.()
        m.dispose()
      }
    },
  }
}

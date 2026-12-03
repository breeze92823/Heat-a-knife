// Visual effects: a pooled GPU-point particle system (one additive pool for
// fire, sparks and sparkles, one alpha pool for smoke and crumbs) and the
// procedural flame shader used by every fire in the world (camera-facing
// quads with scrolling fbm noise, no textures).
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Mesh,
  NormalBlending,
  PlaneGeometry,
  Points,
  ShaderMaterial,
} from 'three'

// --- Shared clock -----------------------------------------------------------------
export const fxTime = { value: 0 }
let bloomBoost = 1
export function setFxBloom(on) {
  bloomBoost = on ? 1.8 : 1
  for (const m of flameMats) m.uniforms.uBoost.value = bloomBoost
}

// --- Particles -----------------------------------------------------------------------
const VERT = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute float aShape;
  attribute vec3 aColor;
  uniform float uScale;
  varying float vAlpha;
  varying float vShape;
  varying vec3 vColor;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = aSize * uScale / max(0.1, -mv.z);
    vAlpha = aAlpha;
    vShape = aShape;
    vColor = aColor;
  }`
const FRAG = /* glsl */ `
  uniform float uBoost;
  varying float vAlpha;
  varying float vShape;
  varying vec3 vColor;
  void main() {
    if (vAlpha <= 0.0) discard;
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float r = length(p);
    float a;
    if (vShape < 0.5) a = smoothstep(1.0, 0.0, r);                       // soft dot
    else if (vShape < 1.5) {                                             // four-point star
      float s = max(smoothstep(0.22, 0.0, abs(p.x)) * smoothstep(1.0, 0.0, abs(p.y)),
                    smoothstep(0.22, 0.0, abs(p.y)) * smoothstep(1.0, 0.0, abs(p.x)));
      a = max(s, smoothstep(0.45, 0.0, r));
    } else if (vShape < 2.5) a = step(r, 0.9) * (0.75 + 0.25 * smoothstep(0.9, 0.3, r)); // chunk
    else a = smoothstep(1.0, 0.25, r) * (0.6 + 0.4 * smoothstep(0.2, 0.9, r));  // puffy smoke
    gl_FragColor = vec4(vColor * uBoost, a * vAlpha);
  }`

// Presets: life [min,max], speed, spread, gravity, drag, size [start,end], colours, alpha, shape.
const PRESETS = {
  fire: { pool: 'add', life: [0.5, 0.9], up: [1.6, 3], spread: 0.5, gravity: 1.5, drag: 1.5, size: [1.6, 0.3], c0: '#ffe08a', c1: '#ff3a00', alpha: 0.9, shape: 0 },
  ember: { pool: 'add', life: [1.2, 2.4], up: [1, 2.5], spread: 0.8, gravity: 0.4, drag: 0.6, size: [0.22, 0.05], c0: '#ffd27a', c1: '#ff4a00', alpha: 1, shape: 0, wobble: 1.5 },
  spark: { pool: 'add', life: [0.3, 0.7], up: [2, 6], spread: 5, gravity: -14, drag: 1, size: [0.3, 0.05], c0: '#ffffff', c1: '#ff8a00', alpha: 1, shape: 0 },
  star: { pool: 'add', life: [0.6, 1.2], up: [2, 7], spread: 4, gravity: -6, drag: 1.4, size: [0.9, 0.1], c0: '#ffffff', c1: '#ffd23a', alpha: 1, shape: 1 },
  magic: { pool: 'add', life: [0.8, 1.6], up: [0.4, 1.6], spread: 1, gravity: 0.6, drag: 1, size: [0.5, 0.05], c0: '#ffffff', c1: '#c04aff', alpha: 1, shape: 1, wobble: 2 },
  glow: { pool: 'add', life: [0.3, 0.5], up: [0, 0.2], spread: 0.1, gravity: 0, drag: 2, size: [3, 6], c0: '#ffd08a', c1: '#ff4a00', alpha: 0.6, shape: 0 },
  smoke: { pool: 'alpha', life: [2, 3.5], up: [0.8, 1.8], spread: 0.4, gravity: 0.3, drag: 0.5, size: [1.2, 4], c0: '#6a6260', c1: '#bdb8b4', alpha: 0.32, shape: 3, wobble: 0.6 },
  crumb: { pool: 'alpha', life: [0.7, 1.3], up: [1, 5], spread: 5, gravity: -16, drag: 0.4, size: [0.55, 0.35], c0: '#ffffff', c1: '#ffffff', alpha: 1, shape: 2 },
  dust: { pool: 'alpha', life: [0.6, 1.1], up: [0.3, 1.2], spread: 1.8, gravity: 0.5, drag: 2, size: [0.8, 2.2], c0: '#e8dcc8', c1: '#e8dcc8', alpha: 0.35, shape: 3 },
}

function makePool(scene, capacity, blending) {
  const geo = new BufferGeometry()
  const pos = new Float32Array(capacity * 3)
  const col = new Float32Array(capacity * 3)
  const size = new Float32Array(capacity)
  const alpha = new Float32Array(capacity)
  const shape = new Float32Array(capacity)
  geo.setAttribute('position', new BufferAttribute(pos, 3))
  geo.setAttribute('aColor', new BufferAttribute(col, 3))
  geo.setAttribute('aSize', new BufferAttribute(size, 1))
  geo.setAttribute('aAlpha', new BufferAttribute(alpha, 1))
  geo.setAttribute('aShape', new BufferAttribute(shape, 1))
  const mat = new ShaderMaterial({
    uniforms: { uScale: { value: 300 }, uBoost: { value: 1 } },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    blending,
  })
  const points = new Points(geo, mat)
  points.frustumCulled = false
  points.renderOrder = blending === AdditiveBlending ? 6 : 5
  scene.add(points)
  return {
    capacity,
    geo,
    mat,
    pos,
    col,
    size,
    alpha,
    shape,
    vel: new Float32Array(capacity * 3),
    life: new Float32Array(capacity),
    max: new Float32Array(capacity),
    grav: new Float32Array(capacity),
    drag: new Float32Array(capacity),
    s0: new Float32Array(capacity),
    s1: new Float32Array(capacity),
    a0: new Float32Array(capacity),
    c0: new Float32Array(capacity * 3),
    c1: new Float32Array(capacity * 3),
    wob: new Float32Array(capacity),
    cursor: 0,
    live: 0,
  }
}

const tmpA = new Color()
const tmpB = new Color()

export function createParticles(scene, quality = 1) {
  const pools = {
    add: makePool(scene, Math.round(2400 * quality) + 200, AdditiveBlending),
    alpha: makePool(scene, Math.round(1000 * quality) + 100, NormalBlending),
  }
  let budget = quality

  // Emits `count` particles of preset `type` at (x, y, z). opts may override
  // colours (c0/c1), size scale, spread, up speed, and an initial velocity (vx, vy, vz).
  function emit(type, x, y, z, count = 1, opts = {}) {
    const p = PRESETS[type]
    const pool = pools[p.pool]
    count = Math.max(1, Math.round(count * (opts.exact ? 1 : budget)))
    tmpA.set(opts.c0 ?? p.c0)
    tmpB.set(opts.c1 ?? p.c1)
    const sc = opts.scale ?? 1
    const spread = opts.spread ?? p.spread
    const area = opts.area ?? 0
    for (let n = 0; n < count; n++) {
      const i = pool.cursor
      pool.cursor = (pool.cursor + 1) % pool.capacity
      const i3 = i * 3
      pool.pos[i3] = x + (Math.random() - 0.5) * area
      pool.pos[i3 + 1] = y + (Math.random() - 0.5) * area * 0.3
      pool.pos[i3 + 2] = z + (Math.random() - 0.5) * area
      const up = p.up[0] + Math.random() * (p.up[1] - p.up[0])
      const ang = Math.random() * Math.PI * 2
      const r = Math.random() * spread
      pool.vel[i3] = Math.cos(ang) * r + (opts.vx ?? 0)
      pool.vel[i3 + 1] = up * (opts.upScale ?? 1) + (opts.vy ?? 0)
      pool.vel[i3 + 2] = Math.sin(ang) * r + (opts.vz ?? 0)
      const life = p.life[0] + Math.random() * (p.life[1] - p.life[0])
      pool.life[i] = life
      pool.max[i] = life
      pool.grav[i] = p.gravity
      pool.drag[i] = p.drag
      pool.s0[i] = p.size[0] * sc * (0.7 + Math.random() * 0.6)
      pool.s1[i] = p.size[1] * sc
      pool.a0[i] = p.alpha * (opts.alpha ?? 1)
      pool.c0[i3] = tmpA.r
      pool.c0[i3 + 1] = tmpA.g
      pool.c0[i3 + 2] = tmpA.b
      pool.c1[i3] = tmpB.r
      pool.c1[i3 + 1] = tmpB.g
      pool.c1[i3 + 2] = tmpB.b
      pool.shape[i] = p.shape
      pool.wob[i] = p.wobble ?? 0
    }
  }

  function updatePool(pool, dt, t) {
    const { pos, vel, life, max, col, size, alpha } = pool
    let live = 0
    for (let i = 0; i < pool.capacity; i++) {
      if (life[i] <= 0) {
        if (alpha[i] !== 0) {
          alpha[i] = 0
          size[i] = 0
        }
        continue
      }
      live++
      life[i] -= dt
      const i3 = i * 3
      const k = Math.exp(-pool.drag[i] * dt)
      vel[i3] *= k
      vel[i3 + 2] *= k
      vel[i3 + 1] = vel[i3 + 1] * k + pool.grav[i] * dt
      if (pool.wob[i] > 0) {
        vel[i3] += Math.sin(t * 3 + i) * pool.wob[i] * dt
        vel[i3 + 2] += Math.cos(t * 2.6 + i * 1.7) * pool.wob[i] * dt
      }
      pos[i3] += vel[i3] * dt
      pos[i3 + 1] += vel[i3 + 1] * dt
      pos[i3 + 2] += vel[i3 + 2] * dt
      const u = 1 - Math.max(0, life[i]) / max[i] // 0 -> 1 over the life
      size[i] = pool.s0[i] + (pool.s1[i] - pool.s0[i]) * u
      alpha[i] = pool.a0[i] * Math.min(1, u * 8) * (1 - u * u)
      col[i3] = pool.c0[i3] + (pool.c1[i3] - pool.c0[i3]) * u
      col[i3 + 1] = pool.c0[i3 + 1] + (pool.c1[i3 + 1] - pool.c0[i3 + 1]) * u
      col[i3 + 2] = pool.c0[i3 + 2] + (pool.c1[i3 + 2] - pool.c0[i3 + 2]) * u
    }
    pool.live = live
    const g = pool.geo.attributes
    g.position.needsUpdate = true
    g.aColor.needsUpdate = true
    g.aSize.needsUpdate = true
    g.aAlpha.needsUpdate = true
    g.aShape.needsUpdate = true
  }

  return {
    emit,
    setQuality(q) {
      budget = q
    },
    setBloom(on) {
      pools.add.mat.uniforms.uBoost.value = on ? 1.6 : 1
    },
    resize(height, pixelRatio) {
      const s = height * pixelRatio * 0.9
      pools.add.mat.uniforms.uScale.value = s
      pools.alpha.mat.uniforms.uScale.value = s
    },
    update(dt, t) {
      updatePool(pools.add, dt, t)
      updatePool(pools.alpha, dt, t)
    },
    get live() {
      return pools.add.live + pools.alpha.live
    },
  }
}

// --- Flame shader ------------------------------------------------------------------
const FLAME_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    // Cylindrical billboard: keep the quad upright, turn it to face the camera.
    vec3 centre = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    vec3 toCam = cameraPosition - centre;
    toCam.y = 0.0;
    toCam = normalize(toCam + vec3(1e-4, 0.0, 0.0));
    vec3 right = vec3(toCam.z, 0.0, -toCam.x);
    float sx = length(modelMatrix[0].xyz);
    float sy = length(modelMatrix[1].xyz);
    vec3 world = centre + right * position.x * sx + vec3(0.0, position.y * sy, 0.0);
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }`
const FLAME_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uSeed;
  uniform float uBoost;
  uniform float uSpeed;
  uniform vec3 uCore;
  uniform vec3 uOuter;
  uniform vec3 uTip;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
  void main() {
    vec2 uv = vUv;
    float t = uTime * uSpeed + uSeed * 17.0;
    float n = fbm(vec2(uv.x * 3.2 + uSeed, uv.y * 3.0 - t * 2.2));
    float n2 = fbm(vec2(uv.x * 6.0 - uSeed, uv.y * 5.0 - t * 3.4));
    float x = (uv.x - 0.5) * 2.0 + (n - 0.5) * 0.55 * uv.y;
    float y = uv.y;
    float width = mix(0.95, 0.05, pow(y, 0.9)) * (0.75 + 0.5 * n2);
    float d = abs(x) / max(width, 0.01);
    float body = smoothstep(1.0, 0.35, d);
    float top = smoothstep(1.0, 0.45, y + (n - 0.5) * 0.45);
    float bottom = smoothstep(0.0, 0.12, y);
    float a = body * top * bottom;
    float core = smoothstep(0.65, 0.0, d) * smoothstep(0.8, 0.1, y + (n2 - 0.5) * 0.3);
    vec3 col = mix(uOuter, uCore, core);
    col = mix(col, uTip, smoothstep(0.45, 0.95, y) * (1.0 - core));
    gl_FragColor = vec4(col * uBoost * (0.75 + core * 0.9), a);
  }`

const flameMats = new Set()
const flameGeo = new PlaneGeometry(1, 1).translate(0, 0.5, 0)

// A flame quad: width w, height h, base at the mesh origin. Colours core -> outer -> tip.
export function flame({ w = 1, h = 1.6, core = '#fff2b0', outer = '#ff6a00', tip = '#ff1a00', speed = 1, seed = Math.random() * 10 } = {}) {
  const mat = new ShaderMaterial({
    uniforms: {
      uTime: fxTime,
      uSeed: { value: seed },
      uBoost: { value: bloomBoost },
      uSpeed: { value: speed },
      uCore: { value: new Color(core) },
      uOuter: { value: new Color(outer) },
      uTip: { value: new Color(tip) },
    },
    vertexShader: FLAME_VERT,
    fragmentShader: FLAME_FRAG,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
  })
  flameMats.add(mat)
  const m = new Mesh(flameGeo, mat)
  m.scale.set(w, h, 1)
  m.renderOrder = 4
  m.frustumCulled = true
  return m
}
// A fire = 3 overlapping flames for depth.
export function fire(parent, x, y, z, size = 1, colors = {}) {
  const group = []
  const layout = [
    [0, 0, 1, 1],
    [-0.28, 0.08, 0.7, 0.75],
    [0.3, -0.06, 0.65, 0.7],
  ]
  for (const [dx, dz, ws, hs] of layout) {
    const f = flame({ w: size * ws, h: size * 1.7 * hs, ...colors })
    f.position.set(x + dx * size, y, z + dz * size)
    parent.add(f)
    group.push(f)
  }
  return group
}

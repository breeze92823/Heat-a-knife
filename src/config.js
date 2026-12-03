// Every tunable constant lives here; the rest of src/ holds no theme values.

// --- Identity -------------------------------------------------------------
export const GAME_SLUG = 'heat-a-knife' // slug registered on bloxity.io
export const GAME_TITLE = 'Heat a Knife'

// Forces the Bloxity SDK and avatar CDN to be treated as unavailable (see .env.example).
export const DEV_MODE = import.meta.env.VITE_DEV_MODE === 'true'

// --- World (metres: +X east, +Z south, +Y up) -------------------------------
export const GROUND_Y = 0
// The ground (world.js): one convex slab of land in a sea. The shoreline sweeps from
// the front edge (-Z) back toward +Z on both wings.
export const BEACH = {
  front: -46, // z of the shoreline at the front edge
  back: 90, // z of the back edge
  halfWidth: 75, // x extent of the wings
  wingZ: 24, // z of the shoreline at the far left/right ends
  gateEdge: 21.5, // half-width of the straight shoreline at the front edge
  depth: 4, // slab thickness above the sea floor
  tile: 18, // m per sand texture tile
  fenceHeight: 3, // invisible wall around the sand so nobody walks into the sea
}
export const WATER = { level: -0.6, size: 1400, color: '#12a9e6', shallow: '#7ff0ff' }
export const SPAWN = { x: 0, y: 0.05, z: 20 }
export const SPAWN_FACING = Math.PI // yaw the character faces on spawn (PI = toward -Z)

// --- Player modes (modes.js) -------------------------------------------------
// 'character' = third-person chase cam with the avatar on screen.
// 'player' = first-person, the camera is the player's eyes and the avatar is hidden.
export const MODES = ['character', 'player']
export const START_MODE = 'character'

// --- Physics (physics.js, player.js) ------------------------------------------
export const PHYSICS = {
  gravity: -22, // m/s^2 for dynamic bodies and the player
  fixedStep: 1 / 60, // s per physics tick; rendering interpolates between ticks
  maxSubSteps: 5, // a long frame never runs more ticks than this
  walkSpeed: 8, // m/s
  sprintSpeed: 14, // m/s with Shift held
  accel: 70, // m/s^2 toward the target velocity on the ground
  airAccel: 22, // m/s^2 steering while airborne
  decel: 60, // m/s^2 when no key is held
  turnSpeed: 12, // rad/s the body turns toward its heading
  jumpSpeed: 8.5, // m/s
  coyoteTime: 0.1, // s after leaving a ledge a jump still counts
  jumpBuffer: 0.12, // s a jump pressed before landing is remembered
  stepHeight: 0.45, // m autostep
  maxSlope: 50, // degrees the player can walk up
  snapToGround: 0.4, // m the controller stays glued to downward steps and slopes
  pushMass: 80, // kg the character weighs when shoving crates
  killY: -6, // sank this far: respawn
}
export const PLAYER_DIMS = { radius: 0.75, height: 1.8 } // capsule the character controller moves

// --- Look ------------------------------------------------------------------
export const RENDER = { exposure: 1.0 }
export const FOG = { near: 140, far: 520 }
// The two lighting moods lighting.js blends between (key N toggles).
export const TIME_OF_DAY = {
  transition: 2.5, // s to blend day <-> night
  day: {
    zenith: '#1576f0',
    horizon: '#a9e2ff',
    sunColor: '#fff4de',
    // Sun + hemi + env together keep the pale sand (#eed39c) near its own tan;
    // much more and ACES washes it (and the props) out to grey-white.
    sunIntensity: 2.4,
    sunElevation: 55, // degrees above the horizon
    sunAzimuth: 35, // degrees, 0 = from +Z
    hemiSky: '#e4f2ff',
    hemiGround: '#d8c39a',
    hemiIntensity: 0.8,
    envIntensity: 0.45,
    lampIntensity: 0,
    stars: 0,
    exposure: 0.95,
  },
  night: {
    zenith: '#050b22',
    horizon: '#24345e',
    sunColor: '#9fb4ff', // the moon
    sunIntensity: 0.55,
    sunElevation: 38,
    sunAzimuth: -60,
    hemiSky: '#3a4c80',
    hemiGround: '#1a1a22',
    hemiIntensity: 0.35,
    envIntensity: 0.25,
    lampIntensity: 30,
    stars: 1,
    exposure: 1.15,
  },
}
export const LIGHT = {
  shadowRange: 40, // half-width of the sun's shadow box around the player
  lampColor: '#ffb35c',
  lampDistance: 22,
}

// Default (fallback) character look, used only when player.glb cannot load.
export const CHARACTER_COLORS = { skin: '#f2c79a', suit: '#2f6fd0', hair: '#4a2f1c' }

export const MATERIAL_PBR = {
  PLAYER: { roughness: 0.7, metalness: 0 },
  GROUND: { roughness: 0.95, metalness: 0 },
}

// --- Graphics presets, picked by the Bloxity graphics_quality setting ----------
export const GRAPHICS_PRESETS = {
  Low: { shadows: false, shadowMap: 512, antialias: false, dpr: 1, bloom: false, particles: 0.35 },
  Medium: { shadows: true, shadowMap: 1024, antialias: false, dpr: 1.25, bloom: false, particles: 0.6 },
  High: { shadows: true, shadowMap: 2048, antialias: true, dpr: 2, bloom: true, particles: 1 },
  Ultra: { shadows: true, shadowMap: 4096, antialias: true, dpr: 2, bloom: true, particles: 1 },
}

// Bloom (postfx.js): only HDR-bright pixels (above threshold, linear, before
// tone mapping) glow: neon rails, waterfall, VIP gate, particles. Sunlit sand
// stays under the threshold.
export const BLOOM = { strength: 0.6, radius: 0.35, threshold: 2.0 }
// Neon materials (propkit.js): k = HDR colour multiplier with bloom on; with
// bloom off they are capped at plainMax so they stay coloured, not white.
export const NEON = { k: 3.5, plainMax: 1.2 }

// Phones and tablets default to a lighter preset when the portal sends no value,
// and any preset is capped there (a phone at DPR 3 renders 9x the pixels; bloom
// is a full-screen multi-pass blur, so it stays off on phones).
export const COARSE_POINTER = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
export const DEFAULT_GRAPHICS = COARSE_POINTER ? 'Medium' : 'High'
export const MOBILE_GRAPHICS_CAP = { dpr: 1.5, shadowMap: 1024, particles: 0.6 }

// The preset to render with on this device.
export function graphicsPreset(name) {
  const p = GRAPHICS_PRESETS[name] ?? GRAPHICS_PRESETS[DEFAULT_GRAPHICS]
  if (!COARSE_POINTER) return p
  const cap = MOBILE_GRAPHICS_CAP
  return { ...p, dpr: Math.min(p.dpr, cap.dpr), shadowMap: Math.min(p.shadowMap, cap.shadowMap), bloom: false, particles: Math.min(p.particles, cap.particles) }
}

// --- Touch controls (touch.js) --------------------------------------------------
export const TOUCH = {
  deadZone: 0.12, // fraction of the joystick radius that does nothing
  lookScale: 1.5, // touch drag pixels -> look, relative to a mouse pixel
  pinchPixelsPerNotch: 30, // finger spread change that equals one wheel notch
}

// --- Camera (camera.js) -------------------------------------------------------
export const CAMERA = {
  fov: 70,
  near: 0.1,
  far: 1200,
  startPitch: 0.14, // radians above the horizon (low chase cam)
  minPitch: -0.35,
  maxPitch: 1.25,
  firstPersonPitch: 1.45, // |pitch| limit looking up/down in player mode
  eyeHeight: 0.92, // eye height as a fraction of player height (player mode)
  distance: 12.4, // resting boom length, m
  minDistance: 2.5, // wheel in past this enters player mode
  maxDistance: 26,
  followLerp: 14, // 1/s: the one smoothing stage, on the point the camera follows
  targetHeight: 1.2, // look-at point as a fraction of player height
  lookSensitivity: 0.0026, // rad per pixel of mouse movement
  zoomStep: 0.9, // m per wheel notch
  zoomEase: 12, // 1/s the zoom glides to its target
  speedFov: 6, // degrees the FOV widens at sprint speed
  speedEase: 3, // 1/s the speed framing eases in and out
  clearEase: 6, // 1/s the boom eases back out once a wall stops blocking it
}

// --- Bloxity (bloxity.js, avatar/) -------------------------------------------------
// SDK setting keys this game listens for; registering a listener makes the control
// appear in the portal's settings menu.
export const SETTINGS = {
  graphics_quality: { def: DEFAULT_GRAPHICS, type: 'enum', values: ['Low', 'Medium', 'High', 'Ultra'] },
  camera_sensitivity: { def: '1', type: 'number', min: 0.1, max: 5 },
  show_fps: { def: 'false', type: 'bool' },
  master_volume: { def: '80', type: 'number', min: 0, max: 100 }, // 80 = the game's own mix
  music_volume: { def: '80', type: 'number', min: 0, max: 100 },
}

// The base rig, measured from player.glb: origin at the feet, 6.4 units tall at bind pose.
export const RIG_HEIGHT = 6.4
// Bind-pose values of the rig nodes the SDK proportions drive.
export const RIG = { armOffsetX: 2, legOffsetX: 0.6, neckOffsetY: 0.6 }
// getProportions() ranges, straight from the SDK spec; clamped before they reach the scene graph.
export const PROPORTIONS = {
  height: { def: 1, min: 0.5, max: 1.6 },
  shoulderWidth: { def: 1, min: 0.5, max: 1.5 },
  armLength: { def: 1, min: 0.05, max: 3 },
  legOffsetX: { def: 1, min: -0.7, max: 5 },
  torsoScaleX: { def: 1, min: 0.3, max: 2 },
  neckHeight: { def: 1, min: 0.94, max: 1.2 },
  headScale: { def: 1, min: 0.3, max: 2.6 },
}

// Procedural animation (avatar/animator.js), ported from Clean Leaves for Loot.
// Rotations are radians in CHARACTER space: +X swings a limb backward, +Y yaws, +Z rolls.
const deg = (d) => (d * Math.PI) / 180
export const ANIM = {
  airborneDelay: 0.07, // s off the ground before the air pose (ignores a step down a ledge)
  // Walk -> run is one cycle at two depths; phase advances with distance travelled.
  locomotion: {
    minFrequency: 0.7,
    maxFrequency: 3.6,
    strideDistance: 3.8, // m per cycle
    idleSpeed: 0.6,
    walkSpeed: 2.5,
    runSpeed: 8,
    sprintSpeed: 13,
    hipSwing: { walk: deg(22), run: deg(42), sprint: deg(56) },
    kneeBend: { walk: deg(30), run: deg(58), sprint: deg(72) },
    armSwing: { walk: deg(18), run: deg(36), sprint: deg(52) },
    elbowBend: { walk: deg(14), run: deg(44), sprint: deg(70) },
    torsoTwist: { walk: deg(4), run: deg(7), sprint: deg(9) },
    torsoLean: { walk: deg(3), run: deg(10), sprint: deg(18) },
    headCounterTwist: { walk: deg(2), run: deg(4), sprint: deg(5) },
    torsoRoll: { walk: deg(2), run: deg(3), sprint: deg(3) },
    bob: { walk: 0.03, run: 0.07, sprint: 0.09 }, // m, on the avatar root
    bankAngle: deg(9),
    bankRate: 8,
  },
  idle: {
    breathFrequency: 0.35,
    breathAmount: deg(1.8),
    breathBob: 0.007,
    basePose: {
      ArmL1: { x: deg(-4), z: deg(8) },
      ArmL2: { x: deg(12) },
      ArmR1: { x: deg(-4), z: deg(-8) },
      ArmR2: { x: deg(12) },
      LegL1: { x: deg(-4) },
      LegR1: { x: deg(4) },
    },
  },
  airborne: {
    rise: {
      LegL1: { x: deg(-38) }, LegR1: { x: deg(8) }, LegL2: { x: deg(62) }, LegR2: { x: deg(40) },
      ArmL1: { x: deg(-40), z: deg(34) }, ArmR1: { x: deg(-30), z: deg(-34) },
      ArmL2: { x: deg(30) }, ArmR2: { x: deg(30) }, Spine1: { x: deg(6) },
    },
    fall: {
      LegL1: { x: deg(-14) }, LegR1: { x: deg(10) }, LegL2: { x: deg(22) }, LegR2: { x: deg(18) },
      ArmL1: { x: deg(-70), z: deg(40) }, ArmR1: { x: deg(-60), z: deg(-40) },
      ArmL2: { x: deg(20) }, ArmR2: { x: deg(20) }, Spine1: { x: deg(-4) },
    },
    velocityReference: 8, // m/s vertical speed that reads as fully rising / falling
  },
  landing: {
    duration: 0.16,
    pose: {
      LegL1: { x: deg(-34) }, LegR1: { x: deg(-34) }, LegL2: { x: deg(58) }, LegR2: { x: deg(58) },
      ArmL1: { x: deg(-18), z: deg(20) }, ArmR1: { x: deg(-18), z: deg(-20) }, Spine1: { x: deg(14) },
    },
    bobY: -0.2,
  },
  transitions: { toLocomotion: 0.14, toAirborne: 0.12, toLanding: 0.06 }, // s to blend a pose change
}

export const FONT_FAMILY = 'Fredoka'

export function clamp(n, min, max) {
  return n < min ? min : n > max ? max : n
}

// Coerce one raw SDK string against its SETTINGS entry.
export function coerceSetting(key, raw) {
  const spec = SETTINGS[key]
  if (!spec) return raw
  const value = raw === '' || raw == null ? spec.def : raw
  if (spec.type === 'bool') return value === 'true' || value === true
  if (spec.type === 'enum') return spec.values.includes(value) ? value : spec.def
  const n = Number(value)
  return clamp(Number.isFinite(n) ? n : Number(spec.def), spec.min, spec.max)
}

// =============================================================================
// --- Game: Heat a Knife --------------------------------------------------------
// Loop: stand in a heat station to heat the knife (degrees) -> fill the level bar
// and LEVEL UP (raises the trophy Mult.) -> SLICE the stack in the pit: the knife
// cuts every layer whose toughness its heat beats, each paying trophies x Mult.
// -> buy knives (heat x), hatch flames (heat +%), rebirth (resets heat, level and
// trophies; +heat and +trophy bonus, unlocks hotter stations).
// Every price is in Trophies: nothing is ever sold for premium currency.
// =============================================================================
export const GAME = {
  baseHeat: 2, // degrees/s at the Ember Pit with the Butter Knife and no boosts
  levelBase: 32, // degrees the first level-up needs
  levelGrowth: 1.8, // each level needs this many times the last one
  rebirthLevelBase: 8, // level needed for the first rebirth
  rebirthLevelStep: 4, // + levels for every rebirth after it (4 = ~10x heat each: rebirths slow down past ~R14)
  rebirthHeatBonus: 1, // heat x(1 + this * rebirths)
  rebirthTrophyBonus: 0.5, // trophies x(1 + this * rebirths)
  flameSlots: 3, // equipped flames
  flameSlotsPerRebirths: 4, // +1 slot every this many rebirths
  flameStorage: 60,
  potionMinutes: 5,
  freePotionEvery: 240, // s between free potion gifts on the lawn
  sliceLayerTime: 0.16, // s the knife takes through one layer
  autoSliceGap: 0.35, // s between automatic slices
  stationRadius: 6.6, // m around a station's centre that heats the knife (pads are 13.5 m)
}

// Heating feedback (game.js): popups, particles, rings, the arm pose and sounds while
// the player stands in a station.
export const HEAT_FX = {
  popEvery: 0.38, // s between "+N°" popups (each shows the heat gained in that time)
  popRing: [0.9, 2.1], // m from the player the popups appear (min, max)
  popHeight: [0.6, 2.6], // m above the feet
  wispRate: 26, // fire wisps per second flowing from the fire into the blade
  spiralRate: 14, // embers per second spiralling up around the player
  ringEvery: 0.9, // s between ground heat rings
  ringSize: [1.2, 4.6], // ring radius start -> end, m
  ringLife: 1.1, // s
  flare: 0.45, // how much bigger the station's flames get while someone heats (0.45 = +45%)
  armIn: 3.5, // 1/s the arm eases into / out of the heating pose
  faceFireSpeed: 4, // rad/s the idle player turns to face the fire
  leaveMargin: 1.6, // m past the station's heating radius (GAME.stationRadius) LEAVE puts the player
  steamAfter: 2.5, // s the knife keeps steaming after leaving the fire
}

// Knife rack. mult multiplies heat gain. `shape` picks the model in knives.js.
// Prices are paced (scratch simulator, efficient play buying boosts too) for the Plasma Blade at ~10 h:
// Carving ~15 min, Cleaver ~30 min, Machete ~1 h, Katana ~2 h, Scimitar ~4.5 h, Plasma ~10 h.
export const KNIVES = [
  { id: 'butter', name: 'Butter Knife', price: 0, mult: 1, shape: 'butter', handle: '#e8e4dc', accent: '#b9b4aa' },
  { id: 'paring', name: 'Paring Knife', price: 15, mult: 2, shape: 'paring', handle: '#2c2c30', accent: '#c0c0c0' },
  { id: 'steak', name: 'Steak Knife', price: 35, mult: 4, shape: 'steak', handle: '#6b3b1f', accent: '#d8d8d8' },
  { id: 'bread', name: 'Bread Knife', price: 90, mult: 8, shape: 'bread', handle: '#c98b4e', accent: '#e0c090' },
  { id: 'chef', name: "Chef's Knife", price: 260, mult: 16, shape: 'chef', handle: '#18181c', accent: '#d0d0d0' },
  { id: 'santoku', name: 'Santoku', price: 850, mult: 32, shape: 'santoku', handle: '#5a3a22', accent: '#e8d9b0' },
  { id: 'carving', name: 'Carving Knife', price: 25000, mult: 64, shape: 'carving', handle: '#3b2a1a', accent: '#c4a060' },
  { id: 'cleaver', name: 'Cleaver', price: 15e6, mult: 128, shape: 'cleaver', handle: '#26262a', accent: '#9a9a9a' },
  { id: 'machete', name: 'Machete', price: 1.75e9, mult: 256, shape: 'machete', handle: '#3d5a2a', accent: '#6b6b5a' },
  { id: 'katana', name: 'Katana', price: 8.5e9, mult: 512, shape: 'katana', handle: '#1a1a48', accent: '#d4af37' },
  { id: 'scimitar', name: 'Scimitar', price: 3.75e10, mult: 1024, shape: 'scimitar', handle: '#6a1a1a', accent: '#ffd257' },
  { id: 'plasma', name: 'Plasma Blade', price: 8.5e10, mult: 2048, shape: 'plasma', handle: '#202028', accent: '#38f6ff' },
]
// Always 3x the best regular knife you own. Was a premium item in the reference:
// here it costs Trophies, priced a little above the knife it beats.
export const SUN_SPLITTER = { id: 'sun', name: 'Sun Splitter', shape: 'sun', factor: 3, priceFactor: 4, minPrice: 450, handle: '#7a3d00', accent: '#ffcc33' }

// Heat stations along the west lane. mult multiplies heat gain; rebirths unlocks it.
export const STATIONS = [
  { id: 'pit', name: 'Ember Pit', mult: 1, rebirths: 0 },
  { id: 'campfire', name: 'Campfire', mult: 4, rebirths: 1 },
  { id: 'stove', name: 'Kitchen Stove', mult: 15, rebirths: 2 },
  { id: 'oven', name: 'Brick Oven', mult: 60, rebirths: 4 },
  { id: 'arcane', name: 'Arcane Brazier', mult: 300, rebirths: 6 },
  { id: 'lava', name: 'Lava Pool', mult: 1000, rebirths: 9 },
  { id: 'reactor', name: 'Plasma Reactor', mult: 3000, rebirths: 12 },
]

// The slice stack, top to bottom. The knife cuts a layer when heat >= tough;
// each cut layer pays `reward` trophies x Mult. `sound` picks the cut sound.
export const LAYERS = [
  { id: 'butter', name: 'Butter', tough: 0, reward: 1, sound: 'soft', color: '#ffe48a' },
  { id: 'cheese', name: 'Cheese', tough: 18, reward: 1, sound: 'soft', color: '#ffc93b' },
  { id: 'cake', name: 'Cake', tough: 55, reward: 2, sound: 'soft', color: '#ffd9e6' },
  { id: 'wax', name: 'Wax', tough: 150, reward: 3, sound: 'soft', color: '#f4efe2' },
  { id: 'soap', name: 'Soap', tough: 400, reward: 5, sound: 'soft', color: '#9fe8ff' },
  { id: 'ice', name: 'Ice', tough: 1000, reward: 8, sound: 'glass', color: '#bfefff' },
  { id: 'choco', name: 'Chocolate', tough: 2600, reward: 13, sound: 'crisp', color: '#6b3a1e' },
  { id: 'wood', name: 'Wood', tough: 6500, reward: 20, sound: 'crisp', color: '#b7793f' },
  { id: 'clay', name: 'Clay', tough: 16000, reward: 32, sound: 'soft', color: '#c8643c' },
  { id: 'rubber', name: 'Rubber', tough: 42000, reward: 50, sound: 'soft', color: '#2d2d33' },
  { id: 'brick', name: 'Brick', tough: 110000, reward: 80, sound: 'hard', color: '#b24a32' },
  { id: 'stone', name: 'Stone', tough: 280000, reward: 130, sound: 'hard', color: '#8a8d93' },
  { id: 'glass', name: 'Glass', tough: 750000, reward: 210, sound: 'glass', color: '#aee9ff' },
  { id: 'iron', name: 'Iron', tough: 2.1e6, reward: 340, sound: 'metal', color: '#6f7378' },
  { id: 'steel', name: 'Steel', tough: 6.5e6, reward: 550, sound: 'metal', color: '#b8c2cc' },
  { id: 'titanium', name: 'Titanium', tough: 2.2e7, reward: 900, sound: 'metal', color: '#9aa3c7' },
  { id: 'diamond', name: 'Diamond', tough: 8e7, reward: 1500, sound: 'glass', color: '#9ff6ff' },
  { id: 'obsidian', name: 'Obsidian', tough: 3e8, reward: 2500, sound: 'glass', color: '#2a1840' },
  { id: 'meteor', name: 'Meteorite', tough: 1.2e9, reward: 4200, sound: 'metal', color: '#4a3a5a' },
  { id: 'starcore', name: 'Star Core', tough: 5e9, reward: 7000, sound: 'metal', color: '#ffe066' },
]
export const LAYER_HEIGHT = 3 // m per layer of the stack

// Food layers' cut juice (foodfx.js, foodaudio.js, slicezone.js, dive.js), keyed by LAYERS id.
// Layers without an entry cut the old way. Per food:
//   resist   s the dive knife presses in (the layer squashes by `squash` of its height) before it gives
//   wobble   jelly amplitude of the halves after the split (wobbleHz how fast), openRate how fast
//            they part (stick: s they cling together first, for the cheese pull)
//   rough    the cut face's settled roughness (it starts wet-glossy, FOOD_FX_COMMON.fresh); heat:
//            how hot it glows orange from the blade at first; steam: s of steam out of the slot
//   crumbs/sprinkles/flakes/shards/curls: debris bits (n, colours) that land and stay a while
//   drips    melt running down the cut faces (y/x: range on the face as fractions of H / metres)
//   strings  stretchy strands across the slot that thin out and snap (r radius, snap length range)
//   flaps    torn wrapper strips peeling up along the cut (y: top of the wrapper, fraction of H)
//   smear    the colour it leaves on the dive knife's blade
export const FOOD_FX = {
  butter: {
    resist: 0.03, squash: 0.06, wobble: 0.05, wobbleHz: 3.4, openRate: 5, rough: 0.35, heat: 0.5, steam: 1,
    crumbs: { n: 10, colors: ['#ffe48a', '#fff3c0'] },
    drips: { n: 6, color: '#ffd860', size: 0.16, speed: 0.55, y: [0.45, 0.85], x: [-4.5, 4.5] },
    flaps: { n: 4, y: 0.9, x: [-5, 5], color: '#fbf6e6', print: '#2a4ac8' },
    smear: '#ffe07a',
  },
  cheese: {
    resist: 0.06, squash: 0.08, wobble: 0.05, wobbleHz: 3, openRate: 2.4, stick: 0.3, rough: 0.5, heat: 0.35, steam: 0.6,
    strings: { n: 14, color: '#ffd04a', r: [0.06, 0.14], snap: [1, 4.2], y: [0.15, 0.85], x: [-4.5, 4.5] },
    crumbs: { n: 6, colors: ['#ffc93b', '#ffe07a'] },
    drips: { n: 2, color: '#ffd04a', size: 0.14, speed: 0.4, y: [0.4, 0.8], x: [-4, 4] },
    smear: '#ffd04a',
  },
  cake: {
    resist: 0.07, squash: 0.16, wobble: 0.14, wobbleHz: 2.6, openRate: 4, rough: 0.85, heat: 0.15,
    crumbs: { n: 22, colors: ['#d99a52', '#e6ac62', '#fff6ea', '#ff8ec0'] },
    sprinkles: { n: 18, colors: ['#ff3a3a', '#3ab0ff', '#ffe23a', '#3adb5a', '#ffffff'] },
    cherry: true, splat: '#ff8ec0',
    drips: { n: 2, color: '#ff8ec0', size: 0.15, speed: 0.35, y: [0.7, 0.8], x: [-4, 4] },
    smear: '#ff8ec0',
  },
  wax: {
    resist: 0.06, squash: 0.05, wobble: 0.03, wobbleHz: 3.4, openRate: 3, rough: 0.6, heat: 0.4, steam: 0.8,
    flakes: { n: 14, colors: ['#d81a2a', '#a8101c'] },
    strings: { n: 5, color: '#f6e3a0', r: [0.05, 0.1], snap: [0.8, 2.6], y: [0.25, 0.7], x: [-4, 4] },
    drips: { n: 4, color: '#d81a2a', size: 0.15, speed: 0.45, y: [0.75, 0.82], x: [-5, 5] },
    smear: '#d81a2a',
  },
  soap: {
    resist: 0.05, squash: 0.06, wobble: 0.08, wobbleHz: 3, openRate: 4.5, rough: 0.3, heat: 0.12,
    curls: { n: 9, colors: ['#ffb8de', '#fff0f8', '#d9b8ff'] },
    bubbles: 10,
    crumbs: { n: 5, colors: ['#ffb8de'] },
    smear: '#ffb8de',
  },
  ice: {
    resist: 0.08, squash: 0.02, wobble: 0.01, wobbleHz: 5, openRate: 6, rough: 0.06, heat: 0, steam: 1.8, cracks: true,
    shards: { n: 16, colors: ['#e8fbff', '#bfefff'] },
    drips: { n: 4, color: '#bfefff', size: 0.12, speed: 0.7, y: [0.5, 0.9], x: [-4.5, 4.5] },
    frost: '#e8fbff',
    smear: '#e8fbff',
  },
  choco: {
    resist: 0.07, squash: 0.03, wobble: 0.015, wobbleHz: 5, openRate: 6, rough: 0.4, heat: 0.3, steam: 0.5,
    shards: { n: 12, colors: ['#5a2c14', '#4a2210'] },
    curls: { n: 5, colors: ['#6b3a1e', '#4a2210'] },
    flaps: { n: 2, y: 0.77, x: [1.8, 5.1], color: '#d8202a', print: '#ffe45a' },
    drips: { n: 4, color: '#e0902a', size: 0.22, speed: 0.22, y: [0.18, 0.22], x: [-5, 1.4] }, // the caramel ooze
    foil: 6,
    smear: '#6b3a1e',
  },
}
export const FOOD_FX_COMMON = {
  fresh: [0.08, 2.4], // a new cut face starts this rough (wet gloss) and dries to `rough` over this many s
  heatColor: '#ff7a2a', heatFade: 2.2, // the blade's heat on the face, fading at this rate (1/s)
  rest: [12, 18], // s a landed crumb stays before it fades
  gravity: 20, // m/s² for the debris
  open: 2.2, // m each half moves out (slicezone)
  reveal: { slow: 0.2, time: 1.5 }, // "FIRST CUT" close-up: the dive's time scale and real seconds
  lowFx: 0.5, // debris counts x this with Low Effects on
}

export const RARITIES = {
  common: { name: 'Common', color: '#b8c0cc' },
  uncommon: { name: 'Uncommon', color: '#5ee05a' },
  rare: { name: 'Rare', color: '#45a8ff' },
  epic: { name: 'Epic', color: '#c561ff' },
  mythic: { name: 'Mythic', color: '#ff4fd8' },
}

// Eggs hatch pets: cute animals that follow you (pets.js builds them). bonus = +heat while
// equipped (1 = +100%; shown as "x(1 + bonus) Heat"). chance is a weight. core / outer colour
// the pet's sparkles. `model` drives pets.js: type + colours. `look` paints the egg (hatch.js,
// eggs.js): shell colour, crack pattern, glowing crack colour and the topper on its crown.
// (The list keeps the key `flames` for state.js; the window calls them Pets.)
export const EGGS = [
  {
    id: 'ember', name: 'Ember Egg', price: 250, shell: '#ff8a2a', spots: '#ffd23a', glow: '#ff5a00',
    look: { base: '#8c8a90', dark: '#4a484e', crack: '#ff8a1a', pattern: 'hex', topper: 'flame', topColor: '#ffb21a' },
    flames: [
      { id: 'flamechick', name: 'Flame Chick', rarity: 'common', chance: 50, bonus: 0.1, core: '#fff2a0', outer: '#ffb21a', model: { type: 'chick', body: '#ffd83a', accent: '#ff7a1a' } },
      { id: 'marshmallow', name: 'Marshmallow', rarity: 'uncommon', chance: 35, bonus: 0.15, core: '#ffffff', outer: '#ffc8a8', model: { type: 'marshmallow', body: '#fbf6ee', accent: '#7a4a2a' } },
      { id: 'sparkbunny', name: 'Spark Bunny', rarity: 'rare', chance: 13, bonus: 0.2, core: '#fff8a0', outer: '#ffe81a', model: { type: 'bunny', body: '#3c3438', belly: '#f2e4b8', accent: '#ffee1a' } },
      { id: 'emberfox', name: 'Ember Fox', rarity: 'epic', chance: 2, bonus: 0.5, core: '#fff0c0', outer: '#ff6a1a', model: { type: 'fox', body: '#ff7a2a', belly: '#fff4e0', accent: '#ffd23a' } },
    ],
  },
  {
    id: 'chili', name: 'Chili Egg', price: 18000, shell: '#e22a2a', spots: '#3fae3a', glow: '#ff2a00',
    look: { base: '#d8282e', dark: '#8a1418', crack: '#ffd23a', pattern: 'spots', spots: '#3fae3a', topper: 'stem', topColor: '#3fae3a' },
    flames: [
      { id: 'chilicat', name: 'Chili Cat', rarity: 'common', chance: 55, bonus: 0.6, core: '#ffd0a0', outer: '#ff3a1a', model: { type: 'cat', body: '#e8342a', belly: '#ffd8c0', accent: '#3fae3a' } },
      { id: 'pepperpup', name: 'Pepper Pup', rarity: 'uncommon', chance: 28, bonus: 1, core: '#d8ff9a', outer: '#3cc23a', model: { type: 'dog', body: '#4cc23a', belly: '#e8ffd0', accent: '#1f7a2a' } },
      { id: 'salsaslime', name: 'Salsa Slime', rarity: 'rare', chance: 12, bonus: 1.6, core: '#ffe08a', outer: '#ff7a00', model: { type: 'slime', body: '#ff6a1a', accent: '#ffd23a' } },
      { id: 'ghostpepper', name: 'Ghost Pepper', rarity: 'epic', chance: 4.98, bonus: 2.5, core: '#ffffff', outer: '#b03aff', model: { type: 'ghost', body: '#f4ecff', accent: '#b03aff' } },
      { id: 'chilidragon', name: 'Chili Dragon', rarity: 'mythic', chance: 0.02, bonus: 12, core: '#fff0a0', outer: '#ff0040', model: { type: 'dragon', body: '#e8202e', belly: '#ffd23a', accent: '#3fae3a', glow: true } },
    ],
  },
  {
    id: 'volcano', name: 'Volcano Egg', price: 325000, shell: '#2a2230', spots: '#ff4a1a', glow: '#ff3a00',
    look: { base: '#2e2832', dark: '#141016', crack: '#ff4a1a', pattern: 'hex', topper: 'flame', topColor: '#ff3a1a' },
    flames: [
      { id: 'magmablob', name: 'Magma Blob', rarity: 'common', chance: 55, bonus: 2, core: '#ffc070', outer: '#e03a0a', model: { type: 'slime', body: '#3a2a2e', accent: '#ff5a1a', glow: true } },
      { id: 'lavabear', name: 'Lava Bear', rarity: 'uncommon', chance: 28, bonus: 3.5, core: '#ffe090', outer: '#ff5a00', model: { type: 'bear', body: '#5a3a2e', belly: '#ff9a4a', accent: '#ff5a1a' } },
      { id: 'obsidiancat', name: 'Obsidian Cat', rarity: 'rare', chance: 12, bonus: 5.5, core: '#e0c0ff', outer: '#5a2a9a', model: { type: 'cat', body: '#26202e', belly: '#5a2a9a', accent: '#c88aff' } },
      { id: 'volcanodragon', name: 'Volcano Dragon', rarity: 'epic', chance: 4.98, bonus: 9, core: '#fff0c0', outer: '#ff1a1a', model: { type: 'dragon', body: '#3a2a30', belly: '#ff7a1a', accent: '#ff3a1a', glow: true } },
      { id: 'phoenix', name: 'Phoenix', rarity: 'mythic', chance: 0.02, bonus: 40, core: '#ffffd0', outer: '#ffaa00', model: { type: 'bird', body: '#ff5a1a', belly: '#ffd23a', accent: '#ffee6a', glow: true } },
    ],
  },
  {
    id: 'meteor', name: 'Meteor Egg', price: 8e6, shell: '#2c2050', spots: '#3ae8ff', glow: '#8a4aff',
    look: { base: '#2a2048', dark: '#120c24', crack: '#3ae8ff', pattern: 'hex', topper: 'flame', topColor: '#3ae8ff' },
    flames: [
      { id: 'starbunny', name: 'Star Bunny', rarity: 'common', chance: 55, bonus: 8, core: '#ffffff', outer: '#8ab0ff', model: { type: 'bunny', body: '#dfe8ff', belly: '#ffffff', accent: '#8ab0ff' } },
      { id: 'cometfox', name: 'Comet Fox', rarity: 'uncommon', chance: 28, bonus: 14, core: '#e0fbff', outer: '#30c8ff', model: { type: 'fox', body: '#30b8ff', belly: '#e8fbff', accent: '#ffffff' } },
      { id: 'nebulaghost', name: 'Nebula Ghost', rarity: 'rare', chance: 12, bonus: 22, core: '#ffd8ff', outer: '#d040ff', model: { type: 'ghost', body: '#d8a8ff', accent: '#ff6ad8', glow: true } },
      { id: 'supernovadragon', name: 'Supernova Dragon', rarity: 'epic', chance: 4.98, bonus: 35, core: '#ffffff', outer: '#ffcc30', model: { type: 'dragon', body: '#ffcc30', belly: '#ffffff', accent: '#ff6a1a', glow: true } },
      { id: 'voidphoenix', name: 'Void Phoenix', rarity: 'mythic', chance: 0.02, bonus: 150, core: '#f0d0ff', outer: '#4010a0', model: { type: 'bird', body: '#2a1060', belly: '#c88aff', accent: '#3ae8ff', glow: true } },
    ],
  },
]
export const HATCH_TRIPLE_PRICE = 2.8 // x3 hatch costs this many single hatches

// Trails window: a ribbon behind you that multiplies trophies. Unlocked in order, bought with
// Trophies. `colors` paint the ribbon and the window swatch; `style` adds the swatch pattern.
export const TRAILS = [
  { id: 'white', name: 'White', price: 20, trophies: 1.1, colors: ['#ffffff', '#dfe6ee'] },
  { id: 'red', name: 'Red', price: 30, trophies: 1.2, colors: ['#c8323a', '#7a1a22'] },
  { id: 'blue', name: 'Blue', price: 90, trophies: 1.35, colors: ['#3a6ad8', '#1f3a8a'] },
  { id: 'green', name: 'Green', price: 130, trophies: 1.5, colors: ['#3ec24a', '#1f7a2a'] },
  { id: 'yellow', name: 'Yellow', price: 600, trophies: 1.75, colors: ['#ffe14a', '#e0a21a'] },
  { id: 'pink', name: 'Pink', price: 7500, trophies: 2, colors: ['#ff8ad8', '#d83aa0'] },
  { id: 'purple', name: 'Purple', price: 80000, trophies: 2.5, colors: ['#a86aff', '#5a2ab8'] },
  { id: 'fire', name: 'Fire', price: 600000, trophies: 3, colors: ['#ffd23a', '#ff5a1a', '#d8202a'] },
  { id: 'electric', name: 'Electric', price: 5e6, trophies: 4, style: 'electric', colors: ['#8ad8e0', '#2a5a7a'] },
  { id: 'galaxy', name: 'Galaxy', price: 55e6, trophies: 5, style: 'galaxy', colors: ['#9a6ad8', '#3a2a8a'] },
  { id: 'gold', name: 'Gold', price: 2.8e9, trophies: 7, style: 'gold', colors: ['#d8c08a', '#8a6a3a'] },
  { id: 'rainbow', name: 'Rainbow', price: 2e11, trophies: 10, style: 'rainbow', colors: ['#ff5a5a', '#ffd23a', '#5aff6a', '#3ab0ff', '#c03aff'] },
]

export const POTIONS = {
  heat: { name: 'Heat Potion', label: '2x Heat', desc: 'x2 heat', color: '#ff5a2a' },
  trophy: { name: 'Trophy Potion', label: '2x Trophies', desc: 'x2 trophies', color: '#ffc72a' },
  luck: { name: 'Luck Potion', label: '2x Luck', desc: 'x2 rare flame luck', color: '#3adb5a' },
  speed: { name: 'Speed Potion', label: 'Speed Boost', desc: '+30% walk speed', color: '#3ab0ff' },
}

// Playtime Rewards window: `at` = seconds played this session. trophies / heat x(1 + rebirths);
// an egg hatches one free pet; a potion goes to Items > Potions.
export const GIFTS = [
  { at: 300, egg: 'ember' },
  { at: 600, potion: 'luck' },
  { at: 900, potion: 'trophy' },
  { at: 1500, heat: 250 },
  { at: 2400, trophies: 1000 },
  { at: 3600, heat: 600 },
]

// Shop passes and packs. In the reference these cost premium currency; here
// every one is bought with Trophies at a fair (slightly high) price.
export const PASSES = {
  autoSlice: { name: 'Auto Slice', desc: 'Slices for you while you stand in the Slice Zone', price: 5000 },
  doubleTrophies: { name: '2x Trophies', desc: 'Doubles every trophy you earn, forever', price: 400000 },
  extraFlame: { name: '+1 Flame Slot', desc: 'Equip one more flame', price: 15000 },
  // Egg panel buttons (premium passes in the reference; Trophies here).
  tripleHatch: { name: 'Open x3', desc: 'Open three eggs at once', price: 15000 },
  autoHatch: { name: 'Auto Open', desc: 'Keeps opening eggs while you stand at one', price: 10000 },
}

// Hatching (hatch.js): the slice-to-hatch step and the reveal, in seconds.
export const HATCH = {
  autoSliceAfter: 6, // s before the egg slices itself if the player never swipes
  autoModeSlice: 0.55, // s before an auto-open egg slices itself
  revealHold: 2.4, // s an auto-open reveal stays before the next egg (tap skips)
  tapAfter: 0.5, // s before a tap can dismiss the reveal
  minSwipe: 0.35, // swipe length across an egg, in egg radii, that counts as a slice
}
export const HEAT_PACKS = [
  { heat: 1e7, price: 5e6, color: '#2ab8ff' },
  { heat: 2.5e7, price: 12e6, color: '#d23aff' },
  { heat: 5e7, price: 23e6, color: '#ff3a6a' },
  { heat: 1e8, price: 44e6, color: '#ffc72a' },
]
export const POTION_PRICES = { heat: 1500, trophy: 2500, luck: 2000, speed: 800 }

export const WORLDS_PORTAL = { rebirths: 15 } // the next world is not built yet: the portal stays sealed

// =============================================================================
// --- Left HUD windows (src/ui/, src/meta.js), music and the server link (src/net.js) ---
// Reference UI: Rebirth, Trails, Flames, Daily Rewards, Playtime Rewards, Settings, Items.
// Every price is in Trophies (the reference's premium "Lucky Roll" costs Trophies here).
// =============================================================================
// Game server. Dev builds talk to a local backend (npm start in Heat-a-knife-backend); deployed
// builds resolve this game's endpoint through the Bloxity SDK unless a URL is set per channel.
const SERVER_URL_DEV = import.meta.env.VITE_SERVER_URL_DEV || (import.meta.env.DEV ? 'ws://localhost:2567' : '')
const SERVER_URL_MAIN = import.meta.env.VITE_SERVER_URL_MAIN || ''
export const SERVER_URL = import.meta.env.MODE === 'production' ? SERVER_URL_MAIN : SERVER_URL_DEV
export const NET = {
  saveDebounce: 3, // s after the last change before a save is sent
  saveMaxWait: 20, // s at most between the first unsaved change and its save
  requestTimeout: 8, // s to wait for a server answer (Daily claim)
  retryAfter: 3, // s before reconnecting after a drop
}

// HUD "+N% Boost": more trophies for every other player in your server.
export const BOOST = { perPlayer: 0.1, max: 0.5 }

// Settings > Music: a soft synthesized loop (music.js). MIDI note numbers; 0 = rest.
export const MUSIC = {
  volume: 0.5,
  bpm: 92,
  chords: [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]], // C, Am, F, G
  melody: [72, 0, 76, 79, 0, 76, 74, 0, 72, 0, 69, 72, 0, 74, 76, 0, 77, 0, 76, 74, 0, 72, 69, 0, 71, 0, 74, 79, 0, 77, 74, 0],
}

// Flames window: roll for a knife flame. `chance` = 1 in N (with x1 luck); `heat` multiplies all
// heat while equipped. The best flame found is equipped automatically.
export const FLAME_RARITY_ORDER = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic']
export const FLAME_RARITIES = {
  common: { name: 'Common', color: '#dfe5ee', card: '#59626f' },
  uncommon: { name: 'Uncommon', color: '#7dff6a', card: '#3f7448' },
  rare: { name: 'Rare', color: '#6ac8ff', card: '#355e8c' },
  epic: { name: 'Epic', color: '#d68aff', card: '#5a3a8a' },
  legendary: { name: 'Legendary', color: '#ffd23a', card: '#806226' },
  mythic: { name: 'Mythic', color: '#ff6ad8', card: '#82285e' },
}
export const FLAME_ROLLS = {
  price: 1000, // Trophies per roll
  luckyPrice: 25000, // Trophies per Lucky Roll (premium in the reference)
  luckyLuck: 5, // luck multiplier of a Lucky Roll
  autoGap: 0.5, // s between auto rolls
  spin: 0.9, // s the reveal flickers (manual roll)
  autoSpin: 0.3, // s the reveal flickers (auto roll)
  stopAtOptions: ['rare', 'epic', 'legendary', 'mythic'],
  stopAtDefault: 'legendary',
  announceFrom: 'epic', // rarity that gets a big toast
  flames: [
    { id: 'spark', name: 'Spark', chance: 1, heat: 1.05, rarity: 'common', core: '#fff6c8', outer: '#c8ccd6' },
    { id: 'smoke', name: 'Smoke', chance: 2, heat: 1.1, rarity: 'common', core: '#e8ecf2', outer: '#7a8494' },
    { id: 'candle', name: 'Candle', chance: 4, heat: 1.25, rarity: 'uncommon', core: '#fff2a0', outer: '#ffb21a' },
    { id: 'torch', name: 'Torch', chance: 8, heat: 1.5, rarity: 'uncommon', core: '#ffe07a', outer: '#ff7a1a' },
    { id: 'bonfire', name: 'Bonfire', chance: 16, heat: 2, rarity: 'uncommon', core: '#ffd25a', outer: '#ff4a1a' },
    { id: 'frost', name: 'Frost Flame', chance: 40, heat: 3, rarity: 'rare', core: '#e8ffff', outer: '#3ac8ff' },
    { id: 'ocean', name: 'Ocean Flame', chance: 100, heat: 4, rarity: 'rare', core: '#c8f6ff', outer: '#1a6aff' },
    { id: 'toxic', name: 'Toxic Flame', chance: 250, heat: 6, rarity: 'rare', core: '#f0ffa0', outer: '#2adb3a' },
    { id: 'shadow', name: 'Shadow Flame', chance: 600, heat: 9, rarity: 'epic', core: '#c8a8ff', outer: '#3a1a6a' },
    { id: 'spirit', name: 'Spirit Flame', chance: 1500, heat: 14, rarity: 'epic', core: '#ffffff', outer: '#a85aff' },
    { id: 'plasma', name: 'Plasma Flame', chance: 4000, heat: 22, rarity: 'epic', core: '#ffd8ff', outer: '#ff2ad8' },
    { id: 'solar', name: 'Solar Flame', chance: 10000, heat: 35, rarity: 'legendary', core: '#ffffd0', outer: '#ffb21a' },
    { id: 'dragon', name: 'Dragon Flame', chance: 25000, heat: 55, rarity: 'legendary', core: '#fff0a0', outer: '#ff1a3a' },
    { id: 'void', name: 'Void Flame', chance: 100000, heat: 100, rarity: 'mythic', core: '#f0d0ff', outer: '#2a0a5a' },
    { id: 'celestial', name: 'Celestial Flame', chance: 1000000, heat: 250, rarity: 'mythic', core: '#ffffff', outer: '#ff6ad8' },
  ],
}

// Daily Rewards (server: DAILY_DAYS = days.length). Same shape as GIFTS; trophies / heat x(1 + rebirths).
export const DAILY = {
  days: [
    { potion: 'trophy' },
    { egg: 'ember' },
    { potion: 'luck' },
    { trophies: 1500 },
    { potion: 'heat' },
    { egg: 'chili' },
    { egg: 'meteor' },
  ],
}

// The valley around the island (valley.js): terraced block hills on every side, no sea.
export const VALLEY = {
  cell: 8, // m per hill column
  inner: 1, // m outside the plateau edge where the first step starts
  outer: 330, // m radius of the hills
  step: 3.2, // m per terrace level
  levels: 14,
  treeChance: 0.16,
  grass: '#5fe03a',
  rock: '#b4507e',
  leaves: '#4fd02a',
}

// =============================================================================
// --- Rare Slices (src/rare/rareslice.js) ------------------------------------------
// Every slice rolls for a rare slice before the knife drops. A hit plays a short cutscene (a
// "1/N" counter climbing over dramatic shots, the tier reveal, then the giant knife plunging
// `layers` MORE layers than the heat allows) and the whole cut pays x`trophies`. It is a reward
// spike to keep players slicing, so it scales with their own progress (layer rewards x Mult.)
// instead of paying a fixed sum. Pity keeps it reachable: every dry slice adds luck and
// `guaranteeAt` forces one; a new player's `firstAt`-th slice is always a Great Slice.
// Bonus layers that would go past the bottom of the stack become x`overflowMult` each.
// Free: nothing here is sold (the Luck Potion, bought with Trophies, doubles the odds).
// =============================================================================
export const RARE_SLICE = {
  // Rarest first. chance = 1 in N with x1 luck. The colours paint the reveal and the result.
  tiers: [
    { id: 'titan', name: 'TITAN SLICE', chance: 1000, layers: 6, trophies: 8, color: '#ff4a2a', light: '#ffd23a', tint: '#ff2a00' },
    { id: 'mega', name: 'MEGA SLICE', chance: 400, layers: 3, trophies: 5, color: '#d070ff', light: '#ffb0f0', tint: '#8a1aff' },
    { id: 'great', name: 'GREAT SLICE', chance: 100, layers: 1, trophies: 3, color: '#4ab8ff', light: '#c8f4ff', tint: '#0a7aff' },
  ],
  pityRamp: 120, // dry slices that add x1 luck (120 slices without a rare = x2 odds)
  guaranteeAt: 200, // dry slices that force at least the commonest tier
  firstAt: 8, // a player's 8th slice ever is a guaranteed Great Slice (once)
  luckPotion: 2, // odds x this while a Luck Potion is active
  overflowMult: 1.6, // trophies x this per bonus layer that would pass the bottom of the stack
  announceFrom: 'mega', // this tier and rarer get the top-centre announcement
  // Cutscene timing (s).
  stageTime: 0.95, // each counter stage (one camera shot)
  holdTime: 0.55, // the beat on the last stage before the reveal
  revealTime: 1.8, // the tier name on screen before the plunge
  slowMo: 0.45, // time scale of the giant knife's plunge
  resultTime: 2.6, // the result card after the cut
  knifeGrow: 2.6, // the held knife grows to this scale during the build-up
}

// The ordinary slice (dive.js): the player leaps off the Slice Zone walkway, flips head-first
// over the stack and plunges through every layer the knife's heat beats, then sticks in the first
// one it can't ("STUCK IN CHEESE!") and springs back to the walkway.
export const DIVE = {
  windup: 0.22, // s crouching before the leap
  leap: 0.95, // s for the arc from the walkway to the apex above the stack
  apex: 15, // m above the top of the stack at the top of the arc
  fallSpeed: 14, // m/s leaving the apex
  fallAccel: 70, // m/s² diving onto the stack
  layerTime: [0.17, 0.07], // s through one layer: the first, and the floor it speeds up to
  layerSpeedUp: 0.008, // s less per layer cut
  stuckHold: 1.8, // s stuck in the layer before springing out
  back: 0.85, // s for the arc back to the walkway
  knifeLength: 1.7, // m of the big dive knife (blade + handle)
  metresPerLayer: 31, // the depth readout: shown metres per layer (a show number, not world metres)
  beamColor: '#fff1b8',
  shake: 0.35, // m of camera shake on a hard impact (x0 with Reduced Motion)
}

// =============================================================================
// --- Bloxity features (bloxity.js; backend constants.ts) ------------------------
// =============================================================================
// Leaderboards: all-time, higher wins. The server reports the scores; ids are permanent.
export const LEADERBOARDS = [
  { id: 'rebirths', label: 'Rebirths', order: 'desc', mode: 'best', format: 'number', reset: 'none' },
  { id: 'total_trophies', label: 'Total Trophies', order: 'desc', mode: 'best', format: 'compact', reset: 'none' },
  { id: 'best_heat', label: 'Best Heat', order: 'desc', mode: 'best', format: 'compact', reset: 'none' },
]
// The screens Boxity may put banners around. Gameplay stays without them.
export const AD_SCREENS = { menu: {}, panel: {}, gameplay: {} }
// Rewarded ads (Items window). `placement` is checked by the backend (AD_REWARDS).
export const AD_REWARDS = {
  potion: { placement: 'free-potion', label: 'Free Potion', reward: null }, // the server picks which
  egg: { placement: 'free-egg', label: 'Free Egg', reward: { egg: 'ember' } },
}
// Other players (remotePlayers.js): drawn at most `max`, pose sent every `sendEvery` s.
export const REMOTE = { max: 12, mobileMax: 6, pets: 8, mobilePets: 3, friendsEvery: 60, friendColor: '#ffd23a', sendEvery: 0.1, follow: 12, snap: 10, nameHeight: 0.62, nameAt: 2.55 }

// Game state and economy formulas. Everything that changes
// progress goes through the functions here so the HUD can listen for events.
import { EGGS, GAME, GIFTS, HATCH_TRIPLE_PRICE, HEAT_PACKS, KNIVES, LAYERS, PASSES, POTION_PRICES, POTIONS, STATIONS, SUN_SPLITTER, TRAILS } from './config.js'

const fresh = () => ({
  trophies: 0,
  heat: 0,
  level: 1,
  rebirths: 0,
  bestHeat: 0, // all-time, for the leaderboard
  totalTrophies: 0,
  knives: ['butter'],
  knife: 'butter',
  flames: [], // { uid, egg, id, equipped }
  flameSeq: 0,
  trails: [],
  trail: '',
  potions: { heat: 0, trophy: 0, luck: 0, speed: 0 },
  active: {}, // potion id -> seconds left
  passes: {}, // id -> true
  autoSlice: false,
  autoLevel: false,
  giftsClaimed: [],
  freePotionAt: 0, // playtime when the lawn gift is ready again
  playtime: 0, // seconds, all sessions
  session: 0, // seconds this session (gifts)
  objective: 0,
  introSeen: false, // the first-time intro cutscene was watched or skipped (src/intro/)
  stats: { slices: 0, deepest: 0, hatched: 0, heatedAt: {} },
  sound: true,
  volume: 0.8,
  // Left HUD windows (meta.js): rolled Flames and Settings.
  aura: '', // equipped rolled flame (FLAME_ROLLS id), '' = none
  auras: [], // rolled flames found
  rolls: 0,
  settings: { music: true, sfx: true, lowFx: false, reducedMotion: false, reminders: false },
})

export const state = fresh()

// --- Events ------------------------------------------------------------------
const listeners = new Map()
export function on(evt, fn) {
  if (!listeners.has(evt)) listeners.set(evt, new Set())
  listeners.get(evt).add(fn)
  return () => listeners.get(evt).delete(fn)
}
export function emit(evt, data) {
  listeners.get(evt)?.forEach((fn) => fn(data))
  if (evt !== 'any') listeners.get('any')?.forEach((fn) => fn(evt, data))
}

// --- Save ----------------------------------------------------------------------------------------
// Progress is saved only by the backend (net.js loads it and saves through setSaver): nothing is
// kept in the browser. Without a server, progress lasts the page.
let saver = null
export function setSaver(fn) {
  saver = fn
}
export function save() {
  saver?.()
}
// Puts the persisted `keys` back to a new player's values (net.js: before loading another save).
export function resetProgress(keys) {
  const base = fresh()
  for (const k of keys) state[k] = base[k]
}

// --- Number formatting -----------------------------------------------------------
const SUFFIX = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc']
export function fmt(n) {
  if (!Number.isFinite(n)) return '∞'
  n = Math.floor(n)
  if (Math.abs(n) < 10000) return n.toLocaleString('en-US')
  let i = 0
  let v = n
  while (Math.abs(v) >= 1000 && i < SUFFIX.length - 1) {
    v /= 1000
    i++
  }
  const s = v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)
  return (s.includes('.') ? s.replace(/\.?0+$/, '') : s) + SUFFIX[i]
}
export function fmtTime(s) {
  s = Math.max(0, Math.ceil(s))
  const m = Math.floor(s / 60)
  return `${m}:${String(s % 60).padStart(2, '0')}`
}

// --- Formulas ---------------------------------------------------------------------
export const levelReq = (level = state.level) => Math.round(GAME.levelBase * Math.pow(GAME.levelGrowth, level - 1))
export const rebirthLevel = (r = state.rebirths) => GAME.rebirthLevelBase + GAME.rebirthLevelStep * r
export const rebirthHeat = () => levelReq(rebirthLevel() - 1)
export const canRebirth = () => state.level >= rebirthLevel()
export const rebirthProgress = () => (canRebirth() ? 1 : Math.min(1, state.heat / rebirthHeat()))
export const canLevelUp = () => state.heat >= levelReq()

export const knifeById = (id) => (id === SUN_SPLITTER.id ? SUN_SPLITTER : KNIVES.find((k) => k.id === id))
export function bestRegularMult() {
  let m = 1
  for (const k of KNIVES) if (state.knives.includes(k.id)) m = Math.max(m, k.mult)
  return m
}
export function knifeMult(id = state.knife) {
  if (id === SUN_SPLITTER.id) return bestRegularMult() * SUN_SPLITTER.factor
  return knifeById(id)?.mult ?? 1
}
export function sunPrice() {
  const next = KNIVES.find((k) => !state.knives.includes(k.id))
  const ref = next ? next.price : KNIVES[KNIVES.length - 1].price * 2
  return Math.max(SUN_SPLITTER.minPrice, Math.round(ref * SUN_SPLITTER.priceFactor))
}
export const knifePrice = (id) => (id === SUN_SPLITTER.id ? sunPrice() : knifeById(id).price)

export function flameInfo(f) {
  const egg = EGGS.find((e) => e.id === f.egg)
  return egg?.flames.find((x) => x.id === f.id)
}
export const flameSlots = () => GAME.flameSlots + Math.floor(state.rebirths / GAME.flameSlotsPerRebirths) + (state.passes.extraFlame ? 1 : 0)
export function flameBonus() {
  let b = 0
  for (const f of state.flames) if (f.equipped) b += flameInfo(f)?.bonus ?? 0
  return b
}

export const potionMult = (id) => (state.active[id] > 0 ? 2 : 1)
// Extra multipliers registered by other modules (meta.js: rolled flame -> heat, trail and server
// boost -> trophies).
const extraMults = { heat: [], trophy: [] }
export function addMult(kind, fn) {
  extraMults[kind].push(fn)
}
const extraMult = (kind) => extraMults[kind].reduce((m, fn) => m * fn(), 1)
export const heatMult = (stationMult = 1) =>
  GAME.baseHeat * stationMult * knifeMult() * (1 + flameBonus()) * (1 + GAME.rebirthHeatBonus * state.rebirths) * potionMult('heat') * extraMult('heat')
export const trophyMult = () => state.level * (1 + GAME.rebirthTrophyBonus * state.rebirths) * (state.passes.doubleTrophies ? 2 : 1) * potionMult('trophy') * extraMult('trophy')
// The "xN Mult." shown on the HUD: level x rebirth bonus (passes/potions excluded).
export const displayMult = () => Math.floor(state.level * (1 + GAME.rebirthTrophyBonus * state.rebirths))
export const speedBonus = () => (TRAILS.find((t) => t.id === state.trail)?.speed ?? 0) + (state.active.speed > 0 ? 0.3 : 0)

// How many layers the current heat cuts through.
export function sliceDepth(heat = state.heat) {
  let n = 0
  while (n < LAYERS.length && heat >= LAYERS[n].tough) n++
  return n
}
export const stationById = (id) => STATIONS.find((s) => s.id === id)
export const stationUnlocked = (s) => state.rebirths >= s.rebirths

// --- Actions ------------------------------------------------------------------------
export function addHeat(amount) {
  state.heat += amount
  if (state.heat > state.bestHeat) state.bestHeat = state.heat
  emit('heat')
}
export function addTrophies(n) {
  n = Math.floor(n)
  state.trophies += n
  state.totalTrophies += n
  emit('trophies', n)
}
function spend(price) {
  if (state.trophies < price) {
    emit('poor', price)
    return false
  }
  state.trophies -= price
  emit('trophies', -price)
  return true
}

export function levelUp() {
  if (!canLevelUp()) return false
  let ups = 0
  while (canLevelUp() && ups < 50) {
    state.level++
    ups++
  }
  emit('levelUp', ups)
  emit('changed')
  return true
}

export function rebirth() {
  if (!canRebirth()) return false
  state.rebirths++
  state.heat = 0
  state.level = 1
  state.trophies = 0
  emit('rebirth', state.rebirths)
  emit('changed')
  save()
  return true
}

export function buyKnife(id) {
  if (state.knives.includes(id)) return equipKnife(id)
  if (!spend(knifePrice(id))) return false
  state.knives.push(id)
  state.knife = id
  emit('knifeBought', id)
  emit('knife', id)
  emit('changed')
  save()
  return true
}
export function equipKnife(id) {
  if (!state.knives.includes(id)) return false
  state.knife = id
  emit('knife', id)
  emit('changed')
  return true
}

// Rolls one flame from an egg (luck potion pushes the odds toward the rare end).
function roll(egg) {
  const luck = potionMult('luck')
  const weights = egg.flames.map((f, i) => (i >= 2 ? f.chance * luck : f.chance))
  const total = weights.reduce((a, b) => a + b, 0)
  let r = Math.random() * total
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i]
    if (r <= 0) return egg.flames[i]
  }
  return egg.flames[0]
}
export const hatchPrice = (egg, count) => Math.round(egg.price * (count === 3 ? HATCH_TRIPLE_PRICE : 1))
// free: a reward egg (Daily / Playtime) that costs nothing.
export function hatch(eggId, count = 1, free = false) {
  const egg = EGGS.find((e) => e.id === eggId)
  if (!egg) return null
  if (state.flames.length + count > GAME_STORAGE()) {
    emit('toast', { text: 'Flame storage is full! Delete some flames first.', kind: 'bad' })
    return null
  }
  if (!free && !spend(hatchPrice(egg, count))) return null
  const out = []
  for (let i = 0; i < count; i++) {
    const f = roll(egg)
    const item = { uid: ++state.flameSeq, egg: egg.id, id: f.id, equipped: false }
    state.flames.push(item)
    out.push(item)
  }
  state.stats.hatched += count
  autoEquipIfBetter()
  emit('hatched', { egg, items: out })
  emit('flames')
  emit('changed')
  save()
  return out
}
const GAME_STORAGE = () => GAME.flameStorage

export function equipBestFlames() {
  const sorted = [...state.flames].sort((a, b) => (flameInfo(b)?.bonus ?? 0) - (flameInfo(a)?.bonus ?? 0))
  const slots = flameSlots()
  sorted.forEach((f, i) => (f.equipped = i < slots))
  emit('flames')
  emit('changed')
}
function autoEquipIfBetter() {
  const equipped = state.flames.filter((f) => f.equipped).length
  if (equipped < flameSlots()) {
    equipBestFlames()
    return
  }
  // Swap in a hatched flame that beats the weakest equipped one.
  const sorted = [...state.flames].sort((a, b) => (flameInfo(b)?.bonus ?? 0) - (flameInfo(a)?.bonus ?? 0))
  const best = new Set(sorted.slice(0, flameSlots()).map((f) => f.uid))
  for (const f of state.flames) f.equipped = best.has(f.uid)
}
export function toggleFlame(uid) {
  const f = state.flames.find((x) => x.uid === uid)
  if (!f) return
  if (!f.equipped && state.flames.filter((x) => x.equipped).length >= flameSlots()) {
    emit('toast', { text: `Only ${flameSlots()} flames can be equipped`, kind: 'bad' })
    return
  }
  f.equipped = !f.equipped
  emit('flames')
  emit('changed')
}
export function deleteFlame(uid) {
  state.flames = state.flames.filter((x) => x.uid !== uid)
  emit('flames')
  emit('changed')
}

export function buyTrail(id) {
  const t = TRAILS.find((x) => x.id === id)
  if (!t) return false
  if (!state.trails.includes(id)) {
    if (!spend(t.price)) return false
    state.trails.push(id)
    emit('bought', t.name)
  }
  state.trail = state.trail === id ? '' : id
  emit('trail', state.trail)
  emit('changed')
  save()
  return true
}

export function buyPass(id) {
  const p = PASSES[id]
  if (!p || state.passes[id]) return false
  if (!spend(p.price)) return false
  state.passes[id] = true
  if (id === 'autoSlice') state.autoSlice = true
  if (id === 'extraFlame') autoEquipIfBetter()
  emit('bought', p.name)
  emit('changed')
  save()
  return true
}
export function buyHeatPack(i) {
  const p = HEAT_PACKS[i]
  if (!p || !spend(p.price)) return false
  addHeat(p.heat)
  emit('bought', `+${fmt(p.heat)}° Heat`)
  emit('changed')
  return true
}
export function buyPotion(id) {
  if (!POTIONS[id] || !spend(POTION_PRICES[id])) return false
  state.potions[id]++
  emit('bought', POTIONS[id].name)
  emit('changed')
  return true
}
export function usePotion(id) {
  if (!(state.potions[id] > 0)) return false
  state.potions[id]--
  state.active[id] = (state.active[id] ?? 0) + GAME.potionMinutes * 60
  emit('potion', id)
  emit('changed')
  return true
}
export function givePotion(id, n = 1) {
  state.potions[id] = (state.potions[id] ?? 0) + n
  emit('changed')
}

export const giftReady = (i) => !state.giftsClaimed.includes(i) && state.session >= GIFTS[i].at
export const anyGiftReady = () => GIFTS.some((_, i) => giftReady(i))
// A Daily / Playtime reward { trophies | heat | potion | egg }; trophies and heat x(1 + rebirths).
export function grantReward(r) {
  const scale = 1 + state.rebirths
  if (r.trophies) addTrophies(r.trophies * scale)
  if (r.heat) addHeat(r.heat * scale)
  if (r.potion) givePotion(r.potion)
  if (r.egg) hatch(r.egg, 1, true)
  save()
}
export function claimGift(i) {
  if (!giftReady(i)) return false
  const g = GIFTS[i]
  state.giftsClaimed.push(i)
  grantReward(g)
  emit('gift', i)
  emit('changed')
  return true
}

// Per-second bookkeeping: playtime and potion timers.
export function tick(dt) {
  state.playtime += dt
  state.session += dt
  for (const k of Object.keys(state.active)) {
    if (state.active[k] > 0) {
      state.active[k] -= dt
      if (state.active[k] <= 0) {
        delete state.active[k]
        emit('potionEnd', k)
        emit('changed')
      }
    }
  }
}

// The systems behind the left HUD's windows: rolled Flames (a knife aura found by 1/N odds),
// Daily Rewards (server clock, net.js), Playtime Rewards (state GIFTS), Settings and the server
// Boost. Gameplay numbers live in config.js; progress lives in `state` (saved by net.js).
import { AD_REWARDS, BOOST, DAILY, FLAME_RARITY_ORDER, FLAME_ROLLS, GAME, GIFTS, POTIONS, TRAILS } from './config.js'
import { addMult, claimGift, emit, giftReady, grantReward, on, potionMult, state } from './state.js'
import * as audio from './audio.js'
import * as music from './music.js'
import { net, request } from './net.js'
import { adsAvailable, overrideSetting, showRewarded } from './bloxity.js'

// --- Multipliers fed into state.js heatMult() / trophyMult() -------------------------------------
export const rolledFlame = (id = state.aura) => FLAME_ROLLS.flames.find((f) => f.id === id) ?? null
export const auraMult = () => rolledFlame()?.heat ?? 1
export const trailById = (id) => TRAILS.find((t) => t.id === id) ?? null
export const trailMult = () => trailById(state.trail)?.trophies ?? 1
// Other players in this server (net.js roster), each worth BOOST.perPlayer, capped.
let others = 0
export const boostPct = () => Math.min(BOOST.max, others * BOOST.perPlayer)
export const boostMult = () => 1 + boostPct()
export function setOtherPlayers(n) {
  if (n === others) return
  others = Math.max(0, n | 0)
  emit('boost', boostPct())
  emit('changed')
}
on('roster', setOtherPlayers) // net.js: players in this server besides you
addMult('heat', auraMult)
addMult('trophy', trailMult)
addMult('trophy', boostMult)

// --- Trophy spending (same events as state.js's own spend) -----------------------------------------
function spend(price) {
  if (state.trophies < price) {
    emit('poor', price)
    return false
  }
  state.trophies -= price
  emit('trophies', -price)
  return true
}

// --- Flames: roll for a knife aura ------------------------------------------------------------------
export const rarityRank = (r) => FLAME_RARITY_ORDER.indexOf(r)
export const rollLuck = (lucky = false) => potionMult('luck') * (lucky ? FLAME_ROLLS.luckyLuck : 1)
export const roller = { auto: false, stopAt: FLAME_ROLLS.stopAtDefault, busy: false, last: null, autoWait: 0 }

// Rarest first: each flame hits with luck / chance; the commonest is the fallback.
function pickFlame(luck) {
  const list = FLAME_ROLLS.flames
  for (let i = list.length - 1; i > 0; i--) if (Math.random() * list[i].chance < luck) return list[i]
  return list[0]
}

// Spends the price, rolls, records the find and equips it when it beats the equipped one.
// Returns { flame, isNew, equipped } or null (can't afford).
export function rollFlame(lucky = false) {
  if (!spend(lucky ? FLAME_ROLLS.luckyPrice : FLAME_ROLLS.price)) return null
  const flame = pickFlame(rollLuck(lucky))
  state.rolls = (state.rolls ?? 0) + 1
  const isNew = !state.auras.includes(flame.id)
  if (isNew) state.auras.push(flame.id)
  const equipped = flame.heat > auraMult()
  if (equipped) state.aura = flame.id
  roller.last = flame
  emit('flameRolled', { flame, isNew, equipped, lucky })
  if (equipped) emit('aura', state.aura)
  emit('changed')
  return { flame, isNew, equipped }
}

export function equipAura(id) {
  if (!state.auras.includes(id)) return false
  state.aura = state.aura === id ? '' : id
  emit('aura', state.aura)
  emit('changed')
  return true
}

export function setAutoRoll(on) {
  roller.auto = on
  roller.autoWait = 0
  emit('autoRoll', on)
}
export function cycleStopAt() {
  const opts = FLAME_ROLLS.stopAtOptions
  roller.stopAt = opts[(opts.indexOf(roller.stopAt) + 1) % opts.length]
  emit('autoRoll', roller.auto)
}
function autoRollTick(dt) {
  if (!roller.auto || roller.busy) return
  roller.autoWait -= dt
  if (roller.autoWait > 0) return
  roller.autoWait = FLAME_ROLLS.autoGap
  const r = rollFlame(false)
  if (!r) return setAutoRoll(false) // out of trophies
  if (rarityRank(r.flame.rarity) >= rarityRank(roller.stopAt)) setAutoRoll(false)
}

// --- Rewards (Daily + Playtime share the shape { trophies | heat | potion | egg }) ---------------------
// What a reward is worth right now (trophies and heat scale with rebirths, like state.js grants).
export const rewardScale = () => 1 + state.rebirths

// Daily Rewards: the server decides which days are unlocked (UTC days, daily.ts); offline there is
// one unlocked day per page load (nothing is saved without a server).
export const daily = { unlocked: 1, claimed: [], nextAt: 0, offset: 0, synced: false, pending: -1 }
on('daily', (view) => {
  daily.unlocked = view.unlocked
  daily.claimed = [...view.claimed]
  daily.nextAt = view.nextAt
  daily.offset = view.serverTime - Date.now()
  daily.synced = true
  emit('dailyChanged')
})
export const dailyNow = () => Date.now() + daily.offset
export const dailyLeft = () => (daily.nextAt ? Math.max(0, (daily.nextAt - dailyNow()) / 1000) : 0)
export const dailyReady = (i) => i < daily.unlocked && !daily.claimed.includes(i)
export const anyDailyReady = () => DAILY.days.some((_, i) => dailyReady(i))

export async function claimDailyDay(i) {
  if (!dailyReady(i) || daily.pending >= 0) return false
  const reward = DAILY.days[i]
  if (net.connected) {
    if (!net.hydrated) {
      emit('toast', { text: 'Loading your progress...', kind: 'bad' })
      return false
    }
    daily.pending = i
    emit('dailyChanged')
    const res = await request('claimDaily', { day: i }, 'dailyResult', (m) => m?.day === i)
    daily.pending = -1
    if (res && res.unlocked !== undefined) emit('daily', res)
    if (!res?.ok) {
      emit('toast', { text: res?.reason === 'save' ? 'Could not save, try again' : 'Not ready yet!', kind: 'bad' })
      emit('dailyChanged')
      return false
    }
  } else {
    daily.claimed.push(i)
  }
  grantReward(reward)
  emit('rewardClaimed', { source: 'daily', index: i, reward })
  emit('dailyChanged')
  emit('changed')
  return true
}
// The countdown reached the next UTC day: ask the server to unlock it.
let refreshAsked = 0
function dailyTick() {
  if (!daily.synced || !daily.nextAt || dailyNow() < daily.nextAt) return
  const t = performance.now()
  if (t - refreshAsked < 10000) return
  refreshAsked = t
  if (net.connected) request('dailyRefresh', {})
}

// Playtime Rewards: state.js GIFTS (seconds played this session).
export const playtimeLeft = (i) => Math.max(0, GIFTS[i].at - state.session)
export const playtimeReady = (i) => giftReady(i)
export function claimPlaytime(i) {
  if (!claimGift(i)) return false
  emit('rewardClaimed', { source: 'playtime', index: i, reward: GIFTS[i] })
  return true
}
export function nextPlaytime() {
  let best = -1
  for (let i = 0; i < GIFTS.length; i++) {
    if (state.giftsClaimed.includes(i) || giftReady(i)) continue
    if (best < 0 || GIFTS[i].at < GIFTS[best].at) best = i
  }
  return best
}

// --- Rewarded ads: the portal plays the ad, the server checks its token, then we grant --------------------
export const adsReady = () => adsAvailable() && net.connected && net.hydrated
let adBusy = false
let adSeq = 0
const AD_REFUSED = { skipped: 'Watch the whole ad to get the reward', 'no-fill': 'No ad available right now', blocked: 'An ad blocker stopped the ad', denied: 'No more reward ads for now, try later' }
export async function watchAd(kind) {
  const offer = AD_REWARDS[kind]
  if (!offer || adBusy || !adsReady()) return false
  const fail = (text) => {
    emit('toast', { text, kind: 'bad' })
    return false
  }
  if (kind === 'egg' && state.flames.length >= GAME.flameStorage) return fail('Flame storage is full! Delete some flames first.')
  adBusy = true
  try {
    const ad = await showRewarded(offer.placement)
    if (ad.status !== 'completed' || !ad.rewardToken) return fail(AD_REFUSED[ad.status] ?? 'The ad could not be played')
    const requestId = ++adSeq
    const res = await request('adReward', { rewardToken: ad.rewardToken, reward: offer.placement, requestId }, 'adRewardResult', (m) => m?.requestId === requestId)
    if (!res?.ok) return fail('Could not confirm the reward')
    grantReward(offer.reward ?? { potion: res.potion })
    if (res.potion) emit('toast', { text: `Free ${POTIONS[res.potion].name}! Use it from your Items.`, kind: 'good' })
    emit('changed')
    return true
  } finally {
    adBusy = false
  }
}

// --- Settings ---------------------------------------------------------------------------------------
export const SETTING_DEFAULTS = { music: true, sfx: true, lowFx: false, reducedMotion: false, reminders: false }
export const settings = () => (state.settings = { ...SETTING_DEFAULTS, ...state.settings })

let appliedLowFx = false
export function applySettings() {
  const s = settings()
  state.sound = s.sfx
  audio.setEnabled(s.sfx)
  music.setEnabled(s.music)
  document.documentElement.classList.toggle('kx-reduced', s.reducedMotion)
  // Low Effects: the Low graphics preset (no shadows/bloom, fewer particles) whatever the portal says.
  if (s.lowFx !== appliedLowFx) {
    appliedLowFx = s.lowFx
    overrideSetting('graphics_quality', s.lowFx ? 'Low' : undefined)
  }
  emit('settings', s)
}
export function setSetting(key, value) {
  settings()[key] = value
  applySettings()
  emit('changed')
}
export const notificationsSupported = () => typeof window.Notification === 'function'
export async function enableReminders(on) {
  if (!on) return setSetting('reminders', false)
  if (!notificationsSupported()) {
    emit('toast', { text: 'Reminders are not supported on this device', kind: 'bad' })
    return
  }
  let perm = Notification.permission
  if (perm === 'default') {
    try {
      perm = await Notification.requestPermission()
    } catch {
      perm = 'denied'
    }
  }
  if (perm !== 'granted') {
    emit('toast', { text: 'Allow notifications in your browser to get reminders', kind: 'bad' })
    return setSetting('reminders', false)
  }
  setSetting('reminders', true)
}

// While the tab is hidden, a reminder fires once for each reward that becomes ready.
const reminded = new Set()
function remind(key, body) {
  if (reminded.has(key)) return
  reminded.add(key)
  if (!settings().reminders || !document.hidden || !notificationsSupported() || Notification.permission !== 'granted') return
  try {
    new Notification('Heat a Knife', { body, tag: key })
  } catch {
    // Some browsers only allow notifications from a service worker: skip.
  }
}
function remindersTick() {
  for (let i = 0; i < GIFTS.length; i++) if (giftReady(i)) remind(`gift${i}`, 'A playtime reward is ready to claim!')
  if (anyDailyReady()) remind(`daily${daily.unlocked}`, 'Your daily reward is ready!')
}

// --- Per-frame ----------------------------------------------------------------------------------------
let slow = 0
export function tickMeta(dt) {
  autoRollTick(dt)
  slow += dt
  if (slow < 1) return
  slow = 0
  dailyTick()
  remindersTick()
}

export function installMeta() {
  applySettings()
  on('loaded', applySettings) // net.js: the saved settings arrived
}

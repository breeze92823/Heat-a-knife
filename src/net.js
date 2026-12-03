// Colyseus link to Heat-a-knife-backend (room "world"): loads and saves the persisted half of
// `state`, the server-clock Daily Rewards and the roster size (the HUD's Boost). Never throws and
// never blocks play: with no server (or an unreachable one) the game runs on local state that lasts
// the page. The server holds the only save; nothing is kept in the browser.
import { Client } from '@colyseus/sdk'
import { NET, SERVER_URL } from './config.js'
import { authState, canResolveServer, getPfp, getToken, launchRoomId, locateRoom, resolveServerEndpoint, subscribeAuth, updateRoom } from './bloxity.js'
import { emit, on, resetProgress, setSaver, state } from './state.js'

// The keys the server persists (backend src/sanitize.ts sanitizeProgress).
const SAVED = [
  'trophies', 'totalTrophies', 'heat', 'bestHeat', 'level', 'rebirths', 'knives', 'knife', 'flames', 'flameSeq',
  'trails', 'trail', 'aura', 'auras', 'rolls', 'potions', 'active', 'passes', 'autoSlice', 'autoLevel',
  'playtime', 'freePotionAt', 'objective', 'introSeen', 'stats', 'settings',
]
// Keyed objects merged over the fresh defaults so a key added later still has its default.
const MERGED = ['potions', 'stats', 'settings']

export const net = {
  room: null,
  connected: false,
  hydrated: false, // a progress/noProgress answer arrived: saving is allowed
  replaced: false, // this account opened elsewhere: this page stopped saving
  leaderboard: null,
  get players() {
    return this.room?.state?.players ?? null
  },
}

// --- Identity ----------------------------------------------------------------------------------
// Signed-in players send their Bloxity id and token (the server only believes the token); everyone
// else a per-page guest id (never saved).
const GUEST = `guest-${Math.random().toString(36).slice(2, 10)}`
function identity() {
  const u = authState.user
  const id = u && (u._id || u.id || u.userId || u.uid)
  const pfp = getPfp()
  if (!id) return { userId: GUEST, username: String(authState.guest?.displayName || authState.guest?.username || 'Guest'), pfp }
  return { userId: String(id), username: String(u.displayName || u.username || u.name || 'Player'), pfp, token: getToken() }
}

// --- Saving --------------------------------------------------------------------------------------
// Every save carries a `saveId`; it only counts as stored once the server answers `saved` ok, and
// is sent again otherwise.
let sentId = '' // the identity the server was last told
let ownerId = '' // the identity whose progress `state` holds
let stored = '' // snapshot the server is known to hold
let pending = null // { id, snap, at } sent and not answered yet
const knownSaveIds = new Set() // saves of ownerId this page loaded or sent
let saveSeq = 0
const PAGE = Math.random().toString(36).slice(2, 10)
let dirtyAt = 0 // first unsaved change (ms), 0 = clean
let changedAt = 0 // latest change (ms)
let checkedAt = 0 // latest save attempt (ms)
let warned = false // "could not save" was shown since the last stored save

const snapshot = () => JSON.stringify(Object.fromEntries(SAVED.map((k) => [k, state[k]])))
const isGuest = () => sentId.startsWith('guest-')

export function saveNow() {
  dirtyAt = 0
  const t = (checkedAt = performance.now())
  if (!net.connected || !net.hydrated || isGuest()) return
  const snap = snapshot()
  const waiting = pending && t - pending.at < NET.requestTimeout * 1000
  if (snap === (waiting ? pending.snap : stored)) return
  pending = { id: `${PAGE}-${++saveSeq}`, snap, at: t }
  knownSaveIds.add(pending.id)
  if (knownSaveIds.size > 50) knownSaveIds.delete(knownSaveIds.values().next().value)
  send('saveProgress', { ...JSON.parse(snap), saveId: pending.id })
}

function saved(msg) {
  if (!pending || msg?.saveId !== pending.id) return // an older save: a newer one is on its way
  if (msg.ok) {
    stored = pending.snap
    warned = false
  } else if (!warned) {
    warned = true
    emit('toast', { text: 'Could not save your progress. Retrying...', kind: 'bad' })
  }
  pending = null
}

function markDirty() {
  const t = performance.now()
  if (!dirtyAt) dirtyAt = t
  changedAt = t
}
// Debounced: NET.saveDebounce s after the last change, at most NET.saveMaxWait s after the first.
// Also every NET.saveMaxWait s: playtime and potion timers move without an event, and a failed save
// is retried.
function saveTick() {
  const t = performance.now()
  const due = dirtyAt
    ? t - changedAt >= NET.saveDebounce * 1000 || t - dirtyAt >= NET.saveMaxWait * 1000
    : t - checkedAt >= NET.saveMaxWait * 1000
  if (due) saveNow()
}

const refresh = () => {
  for (const evt of ['loaded', 'knife', 'trail', 'aura', 'flames', 'heat', 'changed']) emit(evt)
}

// Starts tracking saves for the identity the server just answered for.
function takeOwnership() {
  ownerId = sentId
  knownSaveIds.clear()
  pending = null
  stored = ''
}

// The server's save replaces whatever `state` holds.
function hydrate(doc) {
  const sawIntro = state.introSeen
  takeOwnership()
  if (doc.saveId) knownSaveIds.add(doc.saveId)
  resetProgress(SAVED) // nothing of a guest or of another account carries into this save
  for (const k of SAVED) {
    if (doc[k] === undefined) continue
    state[k] = MERGED.includes(k) ? { ...state[k], ...doc[k] } : doc[k]
  }
  if (!state.knives.includes('butter')) state.knives.unshift('butter')
  // Saves from before the intro existed: a player with real playtime has started already.
  if (doc.introSeen === undefined && (doc.playtime ?? 0) > 120) state.introSeen = true
  stored = snapshot() // what the server holds: don't echo it straight back
  // The intro finished before this answer arrived: the server doesn't know yet, so save it.
  if (sawIntro && doc.introSeen !== true) {
    state.introSeen = true
    stored = ''
  }
  dirtyAt = 0
  refresh()
}

function onProgress(doc) {
  net.hydrated = true
  // Reconnected, and nobody else has saved since: what is on screen is as new or newer (play went on
  // while the link was down), so keep it and save it.
  if (ownerId === sentId && knownSaveIds.has(doc.saveId)) {
    pending = null
    stored = ''
    emit('loaded')
    return saveNow()
  }
  hydrate(doc)
}

// New account, guest or no stored save.
function onNoProgress() {
  net.hydrated = true
  if (ownerId !== sentId) {
    // A guest's progress carries into the account they sign in to; an account's never carries into
    // another account or into signed-out play.
    const leftAccount = ownerId !== '' && !ownerId.startsWith('guest-')
    takeOwnership()
    if (leftAccount) {
      resetProgress(SAVED)
      refresh()
    } else emit('loaded')
  } else {
    stored = ''
    emit('loaded')
  }
  saveNow()
}

// --- Messages ---------------------------------------------------------------------------------------
export function send(type, payload) {
  try {
    net.room?.send(type, payload)
    return true
  } catch (err) {
    console.warn('[net] send failed', type, err)
    return false
  }
}

// Sends `type` and resolves with the first `replyType` message that `match`es (null on timeout or
// when offline). Used for the server-decided Daily Reward claim.
const waiters = new Map() // replyType -> Set<{ match, resolve }>
export function request(type, payload, replyType, match = () => true) {
  if (!replyType) return Promise.resolve(send(type, payload) ? true : null)
  return new Promise((resolve) => {
    if (!net.connected || !send(type, payload)) return resolve(null)
    const set = waiters.get(replyType) ?? new Set()
    waiters.set(replyType, set)
    const w = {
      match,
      resolve: (m) => {
        clearTimeout(w.timer)
        set.delete(w)
        resolve(m)
      },
    }
    w.timer = setTimeout(() => w.resolve(null), NET.requestTimeout * 1000)
    set.add(w)
  })
}
function answer(type, msg) {
  for (const w of waiters.get(type) ?? []) if (w.match(msg)) return w.resolve(msg)
}

// --- Connection ----------------------------------------------------------------------------------------
function attach(room) {
  net.room = room
  net.connected = true
  room.onMessage('progress', (doc) => onProgress(doc ?? {}))
  room.onMessage('noProgress', onNoProgress)
  room.onMessage('saved', saved)
  // The same account joined from another tab or device, which owns the save from now on.
  // Reconnecting would only push that one out in turn.
  room.onMessage('replaced', () => {
    net.replaced = true
    net.hydrated = false
    emit('toast', { text: 'Your account is playing somewhere else. Reload to continue here.', kind: 'bad' })
  })
  room.onMessage('serverError', () => {
    // The save exists but could not be read: never overwrite it.
    net.hydrated = false
    emit('toast', { text: 'Could not load your save. Progress will not be saved this session.', kind: 'bad' })
  })
  room.onMessage('daily', (view) => emit('daily', view))
  room.onMessage('dailyResult', (msg) => answer('dailyResult', msg))
  room.onMessage('adRewardResult', (msg) => answer('adRewardResult', msg))
  room.onMessage('leaderboard', (msg) => {
    net.leaderboard = msg
    emit('leaderboard', msg)
  })
  let roster = -1
  room.onStateChange(() => {
    const n = Math.max(0, (room.state?.players?.size ?? 1) - 1)
    if (n !== roster) emit('roster', (roster = n))
  })
  room.onLeave(() => {
    if (net.room !== room) return
    net.room = null
    net.connected = false
    net.hydrated = false
    pending = null
    emit('roster', 0)
    updateRoom('')
    if (!net.replaced) setTimeout(connect, NET.retryAfter * 1000) // keep trying; local play is unaffected meanwhile
  })
}

// The page's ?roomId= (a friend invite or the game page's Open Rooms), joined once; else the
// matchmaker's pick. `relay` pins the pod: invites need it with the room id.
let launchId = launchRoomId()
async function openRoom(options) {
  const wanted = launchId
  launchId = ''
  if (wanted) {
    try {
      const at = SERVER_URL ? { endpoint: SERVER_URL, roomId: wanted.split('~').pop(), relayRoomId: '' } : await locateRoom(wanted)
      if (at) return { room: await new Client(at.endpoint).joinById(at.roomId, options), relay: at.relayRoomId }
    } catch (err) {
      console.warn('[net] could not join the linked room', err?.message ?? err)
    }
    emit('toast', { text: 'That room is gone or full. Joining another.', kind: 'bad' })
  }
  const at = SERVER_URL ? { endpoint: SERVER_URL, relayRoomId: '' } : await resolveServerEndpoint(options.userId)
  return { room: await new Client(at.endpoint).joinOrCreate('world', options), relay: at.relayRoomId }
}

let connecting = false
async function connect() {
  if (!(SERVER_URL || canResolveServer()) || connecting || net.connected) return
  connecting = true
  try {
    const id = identity()
    sentId = id.userId
    const { room, relay } = await openRoom(id)
    attach(room)
    updateRoom(relay ? `${relay}~${room.roomId}` : room.roomId)
    switchIdentity() // signed in or out while the join was in flight
  } catch (err) {
    console.warn('[net] could not reach the server; playing offline', err?.message ?? err)
    setTimeout(connect, NET.retryAfter * 1000 * 3)
  } finally {
    connecting = false
  }
}

// Tells the server who is playing now, if that changed since it was last told.
function switchIdentity() {
  const id = identity()
  if (id.userId === sentId) return false
  saveNow() // under the old id, before switching
  net.hydrated = false
  pending = null
  sentId = id.userId
  send('identify', id)
  return true
}

export function initNet() {
  setSaver(saveNow) // state.save() (after a rebirth, a purchase...) saves at once
  on('any', markDirty)
  setInterval(saveTick, 1000)
  if (!SERVER_URL && !canResolveServer()) return console.info('[net] no server configured; playing offline')
  // The first ready call connects; later ones are sign-in / sign-out.
  subscribeAuth((s) => {
    if (!s.ready) return
    if (net.replaced) {
      if (identity().userId === sentId) return
      net.replaced = false // a different account: this page may play it
    }
    if (!net.connected) return void connect()
    if (switchIdentity()) return
    const id = identity()
    send('identify', { username: id.username, pfp: id.pfp })
  })
  window.addEventListener('beforeunload', saveNow)
  document.addEventListener('visibilitychange', () => document.hidden && saveNow())
}

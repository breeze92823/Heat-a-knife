// The Bloxity (Legion) SDK facade. Every SDK call goes through here. Nothing
// here may throw when the SDK is missing: a blocked sdk.bloxity.io leaves the
// game fully playable on the default avatar and keyboard controls.
// Docs: https://docs.bloxity.io/#html5
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { AD_SCREENS, GAME_SLUG, GAME_TITLE, LEADERBOARDS, SETTINGS, DEV_MODE, coerceSetting } from './config.js'
import { boxityEnv } from './boxityEnv.js'

export function sdk() {
  if (DEV_MODE) return null
  return (typeof window !== 'undefined' && window.Legion && window.Legion.SDK) || null
}

// --- State --------------------------------------------------------------
export const settings = {}
for (const key of Object.keys(SETTINGS)) settings[key] = coerceSetting(key, SETTINGS[key].def)

// `user` is only written from onUserChanged (re-reading getUser()). `ready`
// flips once auth has settled so the signed-in avatar load isn't pre-empted.
export const authState = { ready: false, user: null, guest: null }

let latestEquipped = null
let latestProportions = null
const avatarListeners = new Set()
const proportionListeners = new Set()
const authListeners = new Set()
const settingListeners = new Set()
const respawnListeners = new Set()
const adBreakListeners = new Set()
const emoteListeners = new Set()
const chatListeners = new Set()
const pointerLockListeners = new Set()
const unsubscribers = []

function emit(listeners, ...args) {
  for (const fn of listeners) {
    try {
      fn(...args)
    } catch (err) {
      console.warn('[bloxity] listener threw', err)
    }
  }
}

// Fires on any customizer change (may fire twice: optimistic, then confirmed;
// keep handlers idempotent). Each returns an unsubscribe.
export function onAvatarChanged(fn) {
  avatarListeners.add(fn)
  return () => avatarListeners.delete(fn)
}
export function onProportionsChanged(fn) {
  proportionListeners.add(fn)
  return () => proportionListeners.delete(fn)
}
export function subscribeAuth(fn) {
  authListeners.add(fn)
  fn(authState)
  return () => authListeners.delete(fn)
}
// fn(key, value) on every change of a SETTINGS key (already coerced).
export function onSetting(fn) {
  settingListeners.add(fn)
  return () => settingListeners.delete(fn)
}
// A game-side override of a portal setting (Settings > Low Effects forces graphics_quality 'Low').
// While set, listeners get the override instead of the portal's value; undefined clears it.
const overrides = {}
export function overrideSetting(key, value) {
  if (value === undefined) delete overrides[key]
  else overrides[key] = value
  emit(settingListeners, key, overrides[key] ?? settings[key])
}
// The portal's own pause-menu "Respawn" button.
export function onRespawnRequest(fn) {
  respawnListeners.add(fn)
  return () => respawnListeners.delete(fn)
}

// fn(playing) around every ad break (platform midrolls included): pause and mute meanwhile.
export function onAdBreak(fn) {
  adBreakListeners.add(fn)
  return () => adBreakListeners.delete(fn)
}
// fn(emoteId) when the player picks one in the portal's wheel, fn('') when they take it off.
export function onEmote(fn) {
  emoteListeners.add(fn)
  return () => emoteListeners.delete(fn)
}
// fn(message) for every chat message in this room: Boxity draws the chat, the game the bubbles.
export function onChat(fn) {
  chatListeners.add(fn)
  return () => chatListeners.delete(fn)
}
export function onPointerLock(fn) {
  pointerLockListeners.add(fn)
  return () => pointerLockListeners.delete(fn)
}

// One optional SDK feature: an SDK without it, or a throwing call, costs only that feature.
function optional(fn) {
  try {
    const off = fn()
    if (typeof off === 'function') unsubscribers.push(off)
  } catch (err) {
    console.warn('[bloxity] feature unavailable', err)
  }
}

// --- Auth ---------------------------------------------------------------
// The SDK fires onUserChanged immediately with a null user, then again once the
// portal handshake answers; a null user only settles auth after a grace period.
const GUEST_SETTLE_MS = 2500
let settleTimer = null

function settleAuth() {
  settleTimer = null
  if (authState.ready) return
  authState.ready = true
  emit(authListeners, authState)
}

function onUser() {
  const SDK = sdk()
  const user = SDK ? SDK.auth.getUser() : null
  latestEquipped = null // a different account's equip event must not linger
  latestProportions = null

  if (user || authState.ready) {
    if (settleTimer) clearTimeout(settleTimer)
    settleTimer = null
    authState.ready = true
  } else if (!settleTimer) {
    settleTimer = setTimeout(settleAuth, GUEST_SETTLE_MS)
  }
  authState.user = user
  try {
    authState.guest = user || typeof SDK.auth.getGuest !== 'function' ? null : SDK.auth.getGuest()
  } catch {
    authState.guest = null
  }
  emit(authListeners, authState)
}

// Name for the HUD badge.
export function displayName() {
  const u = authState.user
  if (u) return u.displayName || u.username || u.name || 'Player'
  const g = authState.guest
  if (g) return g.displayName || g.username || g.name || 'Guest'
  return sdk() ? 'Guest' : 'Offline'
}

// The player's Bloxity profile picture (user, else the guest's derived one) as an absolute
// http(s) URL, '' when there is none. Relative paths resolve against the CDN (staticUrl).
export function getPfp() {
  const raw = authState.user?.pfp || authState.guest?.pfp
  if (typeof raw !== 'string' || !raw) return ''
  try {
    const url = new URL(raw, boxityEnv().staticUrl)
    return /^https?:$/.test(url.protocol) ? url.href : ''
  } catch {
    return ''
  }
}

// --- Init ---------------------------------------------------------------
let initialised = false

export function init() {
  if (initialised) return
  initialised = true

  const SDK = sdk()
  if (!SDK) {
    if (DEV_MODE) console.info('[bloxity] VITE_DEV_MODE=true: skipping SDK/CDN, running on the default avatar')
    else console.info('[bloxity] SDK not loaded: running offline on the default avatar')
    authState.ready = true
    emit(authListeners, authState)
    return
  }

  try {
    SDK.init({ gameSlug: GAME_SLUG }) // the SDK learns its environment itself
    // Announced at once: Boxity decides what to show as soon as the game is up.
    optional(() => SDK.game.registerFeature('emotes'))
    optional(() => SDK.ads.onBreakStart(() => emit(adBreakListeners, true)))
    optional(() => SDK.ads.onBreakEnd(() => emit(adBreakListeners, false)))
    optional(() => SDK.ads.declareScreens(AD_SCREENS))
    optional(() => SDK.leaderboard.define(LEADERBOARDS)) // also shows the toolbar's trophy button
    optional(() => SDK.chat.onMessage((message) => emit(chatListeners, message)))
    SDK.game.loadingStep(`Loading ${GAME_TITLE}`)

    for (const key of Object.keys(SETTINGS)) {
      const off = SDK.settings.listen(key, (raw) => {
        const next = coerceSetting(key, raw)
        if (settings[key] === next) return
        settings[key] = next
        emit(settingListeners, key, overrides[key] ?? next)
      })
      if (typeof off === 'function') unsubscribers.push(off)
    }
    SDK.settings.triggerAll?.()

    unsubscribers.push(SDK.auth.onUserChanged(onUser))

    if (typeof SDK.avatar?.onAvatarChanged === 'function') {
      unsubscribers.push(
        SDK.avatar.onAvatarChanged((equipped) => {
          // The event payload wins over getEquipped(), which can lag the event.
          if (equipped && typeof equipped === 'object') latestEquipped = equipped
          emit(avatarListeners)
        }),
      )
    }
    if (typeof SDK.avatar?.onProportionsChanged === 'function') {
      unsubscribers.push(
        SDK.avatar.onProportionsChanged((proportions) => {
          if (proportions && typeof proportions === 'object') latestProportions = proportions
          emit(proportionListeners)
        }),
      )
    }

    unsubscribers.push(
      SDK.player.onEvent((event, data) => {
        if (event === 'respawn_request') emit(respawnListeners)
        else if (event === 'play_emote') emit(emoteListeners, String(data ?? ''))
        else if (event === 'stop_emote') emit(emoteListeners, '')
        else if (event === 'pointer_lock_changed') emit(pointerLockListeners, !!data)
      }),
    )

    SDK.game.loadingStep('Building the island')
  } catch (err) {
    console.warn('[bloxity] init failed; running without the SDK', err)
    authState.ready = true
    emit(authListeners, authState)
  }
}

export function loadingStep(text) {
  try {
    sdk()?.game.loadingStep(text)
  } catch {
    // Non-fatal.
  }
}

let announcedFirstFrame = false

// Call once the scene has rendered: tells the portal loading is done.
export function notifyFirstFrame() {
  if (announcedFirstFrame) return
  announcedFirstFrame = true
  const SDK = sdk()
  if (!SDK) return
  try {
    SDK.game.loadingEnd()
    SDK.game.gameplayStart()
  } catch {
    // Non-fatal.
  }
}

export function teardown() {
  for (const off of unsubscribers.splice(0)) {
    try {
      off()
    } catch {
      // Tearing down anyway.
    }
  }
  try {
    sdk()?.game.gameplayEnd()
  } catch {
    // Non-fatal.
  }
}

// --- Avatar accessors (null when the SDK is unavailable or the call throws) ---
export function getEquippedAvatar() {
  if (latestEquipped) return latestEquipped
  try {
    return sdk()?.avatar.getEquipped() ?? null
  } catch {
    return null
  }
}

// { height, shoulderWidth, armLength, legOffsetX, torsoScaleX, neckHeight,
// headScale }, normalised around 1.0; loader.js applyProportions() consumes it.
export function getProportions() {
  try {
    const current = sdk()?.avatar.getProportions()
    return latestProportions ? { ...current, ...latestProportions } : current ?? null
  } catch {
    return latestProportions
  }
}

// Skin texture URL with the worn face, shirt and pants already drawn on.
export function getSkinTextureUrl() {
  try {
    const url = sdk()?.avatar?.getSkinTextureUrl?.()
    return typeof url === 'string' && url ? url : null
  } catch {
    return null
  }
}

export const canCustomize = () => typeof sdk()?.avatar?.toggleCustomizer === 'function'

// Opens / closes the portal's avatar editor; edits come back through onAvatarChanged.
export function toggleCustomizer() {
  try {
    sdk()?.avatar.toggleCustomizer()
  } catch {
    // Ignore.
  }
}

// --- Game server ------------------------------------------------------
// Bloxity hosting has no fixed socket URL: the matchmaker picks a pod with room (or wakes one) and
// the SDK returns its endpoint (the dev channel reaches the dev backend, prod the prod one). Each
// endpoint is pinned to one pod, so net.js builds a new Client per resolve.
export function canResolveServer() {
  try {
    return typeof sdk()?.net?.resolveEndpoint === 'function'
  } catch {
    return false
  }
}
// { endpoint, relayRoomId }: relayRoomId is the matchmaker relay pinning the pod (the endpoint is
// {playUrl}/v1/ws/<relayRoomId>). Rejects (net.js retries with backoff) when the matchmaker can't answer.
export async function resolveServerEndpoint(userId) {
  const { endpoint, roomId, cold } = await sdk().net.resolveEndpoint(GAME_SLUG, userId ? { userId } : undefined)
  if (cold) console.info('[net] waking up a server...')
  return { endpoint, relayRoomId: roomId }
}

// The ?roomId= the page was opened with: the game page's Open Rooms Join button (a bare Colyseus
// room id) or a friend invite (what updateRoom() reported: "<relayRoomId>~<colyseusRoomId>").
export function launchRoomId() {
  try {
    return new URLSearchParams(location.search).get('roomId') || ''
  } catch {
    return ''
  }
}

// Where a launch room lives: { endpoint, roomId, relayRoomId }, or null when it is gone, full or
// can't be found. A bare id needs the matchmaker's cross-pod directory (a plain joinById through
// any relay would usually land on another pod); a relay~room id is joined through its relay.
export async function locateRoom(id) {
  const playUrl = (() => {
    try {
      return sdk()?.environment?.()?.playUrl
    } catch {
      return '' // Older SDK builds have no environment().
    }
  })()
  if (!playUrl || !id) return null
  const base = playUrl.replace(/\/$/, '')
  const [relay, roomId] = id.includes('~') ? id.split('~', 2) : ['', id]
  if (relay) return { endpoint: `${base.replace(/^http/i, 'ws')}/v1/ws/${encodeURIComponent(relay)}`, roomId, relayRoomId: relay }
  const res = await fetch(`${base}/v1/dir/${encodeURIComponent(GAME_SLUG)}/list`)
  const rooms = res.ok ? (await res.json())?.rooms ?? [] : []
  const r = rooms.find((r) => r.colyseusRoomId === roomId && !r.locked && r.players < r.maxPlayers)
  return r ? { endpoint: r.joinUrl, roomId: r.colyseusRoomId, relayRoomId: r.relayRoomId } : null
}

// Reports the room this player is in ('' = not in a joinable room), so the portal's friend invites
// land in it.
export function updateRoom(roomId) {
  try {
    sdk()?.game?.updateRoom?.(roomId)
  } catch {
    // Ignore.
  }
}

// --- Portal -----------------------------------------------------------
export function showMenu() {
  try {
    sdk()?.portal.showMenu(true)
  } catch {
    // Ignore.
  }
}

// Where Boxity draws its own controls over the game: the toolbar in the top-left corner and
// the chat feed under it, as [{ id, left, top, width, height }] in CSS px. fn runs now and on
// every change (resize, toolbar change). Without the SDK (dev mode, blocked CDN) it gets the
// default footprint the SDK itself assumes until the portal reports, so the HUD is laid out
// the same everywhere. Returns an unsubscribe.
export function onReservedAreas(fn) {
  try {
    const off = sdk()?.ui?.onReservedAreasChange?.((areas) => fn(Array.isArray(areas) ? areas : []))
    if (typeof off === 'function') return off
  } catch {
    // Fall back to the estimate below.
  }
  const update = () => fn(estimatedReservedAreas(window.innerWidth, window.innerHeight))
  window.addEventListener('resize', update)
  update()
  return () => window.removeEventListener('resize', update)
}

// The SDK's estimate (legion-sdk ui.estimatedAreas): an 8 px margin round one row of buttons,
// the whole width on narrow phones, and the chat feed under it.
function estimatedReservedAreas(w, h) {
  const compact = w < 640 || h <= 500
  const toolbarHeight = 16 + (w < 640 ? 32 : w < 768 ? 40 : 44)
  const chatWidth = compact ? Math.min(w * 0.7, 260) : Math.min(w * 0.8, 360)
  return [
    { id: 'toolbar', left: 0, top: 0, width: Math.min(w, w < 480 ? w : 330), height: toolbarHeight },
    { id: 'chat', left: 0, top: toolbarHeight, width: Math.round(chatWidth + 8), height: compact ? 140 : 180 },
  ]
}

// The signed-in player's token, which the game server verifies (never trusted from the id alone).
export function getToken() {
  try {
    return sdk()?.auth.getToken() || ''
  } catch {
    return ''
  }
}

// --- Looks ----------------------------------------------------------------------------------------
// What this player wears (signed in or guest): { equipped, proportions, outfit }, null without the SDK.
export function localLook() {
  // A guest's saved look travels with the guest identity.
  const equipped = latestEquipped ?? (authState.user ? null : authState.guest?.avatar) ?? getEquippedAvatar()
  if (!equipped) return null
  let outfit = ''
  try {
    outfit = sdk()?.avatar.getOutfitKey?.() || ''
  } catch {
    // Older SDK: dressed by hand.
  }
  return { equipped, proportions: getProportions(), outfit }
}
export function getSkinTextureUrlFor(equipped) {
  try {
    return sdk()?.avatar.getSkinTextureUrlFor?.(equipped) || null
  } catch {
    return null
  }
}
// A player-uploaded custom character ({ glbUrl }), or null.
export async function getCharacterFor(equipped) {
  try {
    return (await sdk()?.avatar.getCharacterFor?.(equipped)) ?? null
  } catch {
    return null
  }
}
// The platform character kit: dresses our player.glb rig from an outfit key. Null when Bloxity has
// it off or it can't draw this look (the caller dresses the rig by hand).
export async function dressRig(root, outfitKey) {
  try {
    return (await sdk()?.character?.dress({ THREE, GLTFLoader, root, outfitKey, proportions: 'game' })) ?? null
  } catch {
    return null
  }
}
// Bone-attached accessory slots, so one Bloxity adds later still shows up.
export function accessorySlots() {
  try {
    const slots = sdk()?.avatar.getAccessorySlots?.()
    return Array.isArray(slots) && slots.length ? slots : null
  } catch {
    return null
  }
}
export function accessoryUrls(field, id) {
  try {
    return sdk()?.avatar.getAccessoryUrls(field, id) ?? null
  } catch {
    return null
  }
}

// --- Ads --------------------------------------------------------------------------------------------
export function adsAvailable() {
  try {
    return !!sdk()?.ads?.isAvailable()
  } catch {
    return false
  }
}
// Resolves { status, rewardToken? }; only 'completed' earns anything.
export async function showRewarded(placement) {
  try {
    return (await sdk()?.ads?.showRewarded(placement)) ?? { status: 'disabled' }
  } catch {
    return { status: 'error' }
  }
}
// Reports the screen now showing ('' = one without banners).
export function showScreen(type) {
  try {
    if (type) sdk()?.ads?.screen(type)
    else sdk()?.ads?.hideScreen()
  } catch {
    // Ignore.
  }
}

// Where a hat or a torso item sits on a custom character's own head / torso (16 numbers), null for
// older characters.
export function characterMatrix(character, bone) {
  try {
    return sdk()?.avatar.characterAccessoryMatrix?.(character, bone) ?? null
  } catch {
    return null
  }
}

// --- Friends ------------------------------------------------------------------------------------------
// Boxity draws the friends and invite buttons itself (Platform UI rules), so the game has none: it
// reads the list to mark friends in the world. Invites go to the room last reported (updateRoom).
export async function getFriends() {
  try {
    const list = await sdk()?.social.getFriends()
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}
export async function inviteFriend(userId) {
  try {
    return !!(await sdk()?.social.inviteFriend(userId))
  } catch {
    return false
  }
}
export async function sendFriendRequest(userId) {
  try {
    return (await sdk()?.social.sendFriendRequest(userId)) ?? { success: false }
  } catch (err) {
    return { success: false, error: String(err?.message ?? err) }
  }
}
export function inviteLink() {
  try {
    return sdk()?.social.getInviteFriendsLink() || ''
  } catch {
    return ''
  }
}

// --- Other players ------------------------------------------------------------------------------------
// The portal toasts these only for the player's friends. `joined`: arrived after us.
export function announcePlayer(username, joined) {
  try {
    if (joined) sdk()?.game.playerJoined(username)
    else sdk()?.game.playerInRoom(username)
  } catch {
    // Ignore.
  }
}
export function chatBubble(target, message) {
  try {
    const chat = sdk()?.chat
    chat?.attachBubble(THREE, target, chat.bubbleText(message))
  } catch {
    // Cosmetic.
  }
}

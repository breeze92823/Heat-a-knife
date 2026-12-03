// The other players in this server: sends our pose, gear, Bloxity look and emotes (backend
// presence.ts), draws everyone else from the roster with their look, knife, pets, trail, name,
// emotes and slices (their dive into the stack, remoteDive.js), tells the portal who is here (friend-join toasts) and marks the player's Boxity friends. Chat bubbles find characters through groupFor().
import { Euler, Group, Vector3 } from 'three'
import { COARSE_POINTER, EGGS, KNIVES, RARITIES, REMOTE, SUN_SPLITTER, TRAILS } from './config.js'
import { createPets, createTrail } from './companions.js'
import * as bloxity from './bloxity.js'
import { net, send } from './net.js'
import { player } from './player.js'
import { state } from './state.js'
import { buildKnife } from './knives.js'
import { label } from './propkit.js'
import { armOverlay, attachKnife } from './wielder.js'
import { disposeAnimator, makeAnimator } from './avatar/animator.js'
import { buildCharacter } from './avatar/look.js'
import { createEmotePlayer } from './avatar/emotes.js'
import { createRemoteDiver } from './remoteDive.js'

const knifeIds = new Set([...KNIVES.map((k) => k.id), SUN_SPLITTER.id])
const rarities = Object.keys(RARITIES)
const petById = new Map(EGGS.flatMap((egg) => egg.flames).map((info) => [info.id, { info, rarityIndex: rarities.indexOf(info.rarity) }]))
const petList = (ids) => ids.split(',').map((id) => petById.get(id)).filter(Boolean).slice(0, COARSE_POINTER ? REMOTE.mobilePets : REMOTE.pets)
const round = (v) => Math.round(v * 100) / 100
const landing = new Euler()

function parseLook(json) {
  try {
    const l = JSON.parse(json)
    return l && typeof l === 'object' ? { equipped: l.e, proportions: l.p, outfit: l.o } : null
  } catch {
    return null
  }
}
function localLookJson() {
  const l = bloxity.localLook()
  return l ? JSON.stringify({ e: l.equipped, p: l.proportions, o: l.outfit }) : ''
}

// slicer: the slice zone (slicezone.js); stackBusy() -> the local player is slicing (the layers are theirs).
export function createRemotePlayers(scene, particles, { slicer, stackBusy } = {}) {
  const others = new Map() // sessionId -> entry
  const seen = new Set() // sessionIds already announced to the portal
  let room = null
  let settled = false // the players already here have been announced
  let sendClock = 0
  let slowClock = 0
  let sent = { pose: '', loadout: '', avatar: null, emote: '' }
  let emote = ''
  const target = new Vector3()
  let friends = new Set() // Boxity ids
  let friendsClock = 0

  function refreshFriends(dt) {
    friendsClock -= dt
    if (friendsClock > 0) return
    friendsClock = REMOTE.friendsEvery
    bloxity.getFriends().then((list) => (friends = new Set(list.map((f) => String(f._id)))))
  }

  function remove(sid) {
    const e = others.get(sid)
    if (!e) return
    others.delete(sid)
    e.gone = true
    disposeAnimator(e.animator)
    e.character?.dispose()
    e.diver?.dispose()
    e.pets.setPets([])
    e.trail.dispose()
    e.name?.material.map?.dispose()
    e.name?.material.dispose()
    scene.remove(e.group)
  }
  function reset(next) {
    for (const sid of [...others.keys()]) remove(sid)
    seen.clear()
    settled = false
    friendsClock = 0 // sign-in may have changed
    sent = { pose: '', loadout: '', avatar: null, emote: '' }
    room = next
  }

  // (Re)builds a player's character when their look or knife changes.
  async function dress(e, p) {
    const key = `${p.avatar}|${p.knife}`
    if (e.key === key || e.building) return
    e.building = true
    try {
      const character = await buildCharacter(parseLook(p.avatar))
      if (e.gone) return character.dispose()
      if (e.character) e.group.remove(e.character.group)
      disposeAnimator(e.animator)
      e.character?.dispose()
      e.character = character
      e.group.add(character.group)
      e.held = knifeIds.has(p.knife) ? attachKnife(character.group, buildKnife(p.knife, { shadows: false }), 1.45) : null
      if (e.held) e.held.visible = !e.diving
      e.animator = makeAnimator(character.group)
      if (e.animator) e.animator.overlay = e.diver ? e.diver.overlay(armOverlay({ swing: 0 })) : armOverlay({ swing: 0 })
      e.emote = createEmotePlayer(character.group)
      e.emoteSeq = -1
      e.key = key
    } catch (err) {
      console.warn('[remote] could not draw a player', err)
      e.key = key // keep what is drawn
    } finally {
      e.building = false
    }
  }

  function sendPresence(dt) {
    sendClock += dt
    slowClock += dt
    if (emote !== sent.emote) send('emote', { id: (sent.emote = emote) })
    if (sendClock < REMOTE.sendEvery) return
    sendClock = 0
    const p = player.renderPosition
    const pose = { x: round(p.x), y: round(p.y), z: round(p.z), yaw: round(player.facing), speed: round(Math.hypot(player.velocity.x, player.velocity.z)) }
    const poseKey = JSON.stringify(pose)
    if (poseKey !== sent.pose) {
      sent.pose = poseKey
      send('pose', pose)
    }
    if (slowClock < 1 && sent.avatar !== null) return
    slowClock = 0
    const loadout = { knife: state.knife, trail: state.trail, pets: state.flames.filter((f) => f.equipped).map((f) => f.id) }
    const loadoutKey = JSON.stringify(loadout)
    if (loadoutKey !== sent.loadout) {
      sent.loadout = loadoutKey
      send('loadout', loadout)
    }
    const avatar = localLookJson()
    if (avatar !== sent.avatar) send('setAvatar', { avatar: (sent.avatar = avatar) })
  }

  // Their equipped pets hop along behind them and their trail follows. pos: where the pets gather
  // (where they stand, also while they dive).
  function accompany(e, p, dt, t, jumped, pos = e.group.position) {
    if (e.petIds !== p.pets) {
      e.petIds = p.pets
      e.pets.setPets(petList(p.pets))
    }
    if (e.trailId !== p.trail || jumped) {
      e.trailId = p.trail
      e.trail.setColors(TRAILS.find((x) => x.id === p.trail)?.colors ?? null) // also restarts the ribbon
    }
    e.pets.update(dt, t, pos, e.group.rotation.y)
    e.trail.update(dt, e.group.position)
  }

  // Plays their dive while it runs: the character follows the diver, the held knife and name hide
  // (the diver carries the big knife), the pets wait where they stand. Returns whether it is playing.
  function dive(e, p, dt, t) {
    const on = !!e.diver?.update(dt, t, target)
    if (on !== e.diving) {
      e.diving = on
      if (e.held) e.held.visible = !on
      if (e.name) e.name.visible = !on
      if (on) e.emote?.stop()
      else {
        e.group.position.copy(target)
        e.group.rotation.set(0, landing.setFromQuaternion(e.diver.quaternion, 'YXZ').y, 0) // upright, keeping the landing heading
      }
    }
    if (!on) return false
    e.group.position.copy(e.diver.position)
    e.group.quaternion.copy(e.diver.quaternion)
    e.group.visible = true
    accompany(e, p, dt, t, false, target)
    e.animator?.update(dt, { grounded: true, speed: 0, verticalVelocity: 0, turn: 0 })
    return true
  }

  function update(dt, t) {
    if (net.room !== room) reset(net.room)
    if (!net.connected || !room?.state?.players) return
    sendPresence(dt)
    refreshFriends(dt)
    const players = room.state.players
    const here = new Set()
    players.forEach((p, sid) => {
      if (sid === room.sessionId) return
      here.add(sid)
      if (!seen.has(sid) && p.username) {
        seen.add(sid)
        bloxity.announcePlayer(p.username, settled)
      }
      let e = others.get(sid)
      if (!e) {
        if (others.size >= (COARSE_POINTER ? REMOTE.mobileMax : REMOTE.max)) return
        e = { group: new Group(), placed: false, boxityId: '', pets: createPets(scene, particles), petIds: '', trail: createTrail(scene), trailId: '', sliceSeq: p.sliceSeq, diving: false }
        if (slicer) e.diver = createRemoteDiver({ scene, particles, slicer, stackBusy: stackBusy ?? (() => false), listener: () => player.renderPosition })
        e.group.visible = false
        scene.add(e.group)
        others.set(sid, e)
      }
      e.boxityId = p.boxityId
      const friend = !!p.boxityId && friends.has(p.boxityId)
      const tag = `${friend ? '★ ' : ''}${p.username || 'Player'}`
      if (e.tag !== tag) {
        e.tag = tag
        if (e.name) {
          e.group.remove(e.name)
          e.name.material.map?.dispose()
          e.name.material.dispose()
        }
        e.name = label(tag, REMOTE.nameHeight, friend ? { color: REMOTE.friendColor } : undefined)
        e.name.position.y = REMOTE.nameAt
        e.group.add(e.name)
      }
      void dress(e, p)
      if (!p.x && !p.y && !p.z) return // no pose yet
      target.set(p.x, p.y, p.z)
      // A new slice: they dive into the stack from where they stand (only drawn: it pays nothing here).
      if (e.sliceSeq !== p.sliceSeq) {
        e.sliceSeq = p.sliceSeq
        if (e.diver && e.character && e.placed) e.diver.start(p.sliceDepth, knifeIds.has(p.knife) ? p.knife : 'butter', e.group.position)
      }
      if (dive(e, p, dt, t)) return
      const jumped = !e.placed || e.group.position.distanceTo(target) > REMOTE.snap
      if (jumped) e.group.position.copy(target)
      else e.group.position.lerp(target, 1 - Math.exp(-REMOTE.follow * dt))
      e.placed = true
      e.group.visible = true
      accompany(e, p, dt, t, jumped)
      if (!e.character) return
      const turn = Math.atan2(Math.sin(p.yaw - e.group.rotation.y), Math.cos(p.yaw - e.group.rotation.y))
      e.group.rotation.y += turn * (1 - Math.exp(-REMOTE.follow * dt))
      const vy = (target.y - e.group.position.y) * REMOTE.follow
      e.animator?.update(dt, { grounded: Math.abs(vy) < 2, speed: p.speed, verticalVelocity: vy, turn: 0 })
      if (e.emoteSeq !== p.emoteSeq) {
        e.emoteSeq = p.emoteSeq
        if (p.emote) e.emote.play(p.emote)
        else e.emote.stop()
      }
      e.emote.update(dt)
    })
    if (here.size || players.size) settled = true
    for (const sid of [...others.keys()]) if (!here.has(sid)) remove(sid)
  }

  return {
    update,
    // The emote the local player is playing ('' = none), replicated to everyone.
    setEmote: (id) => (emote = id),
    groupFor(boxityId) {
      for (const e of others.values()) if (boxityId && e.boxityId === boxityId) return e.group
      return null
    },
  }
}

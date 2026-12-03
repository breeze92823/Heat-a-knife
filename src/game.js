// Game rules and the per-frame glue: where the player stands decides what
// happens (heat at a station, slice on the platform, buy at a pedestal, hatch
// at an egg, grab the free potions), objectives guide the first hour, and every
// reward drives particles, sounds and HUD feedback.
import { AdditiveBlending, Color, Mesh, MeshBasicMaterial, PointLight, RingGeometry, Vector3 } from 'three'
import { GAME, HEAT_FX, KNIVES, LAYERS, POTIONS, RARITIES, STATIONS, SUN_SPLITTER, TRAILS, WORLDS_PORTAL } from './config.js'
import {
  addHeat, addTrophies, buyKnife, canLevelUp, canRebirth, equipKnife, flameInfo, fmt, fmtTime, givePotion, heatMult, knifeMult, knifePrice, levelReq, levelUp, on,
  rebirth, rebirthLevel, save, sliceDepth, speedBonus, state, stationUnlocked, tick, trophyMult,
} from './state.js'
import * as audio from './audio.js'
import * as bloxity from './bloxity.js'
import { buildMap, SLICE_PAD } from './map.js'
import { createSliceZone } from './slicezone.js'
import { createDive } from './dive.js'
import { createGuide } from './guide.js'
import { boardRows } from './boards.js'
import { net, send } from './net.js'
import { createPets, createTrail } from './companions.js'
import { createHud } from './hud/hud.js'
import { fireSpots } from './props.js'
import { buildKnife, heatGlow } from './knives.js'
import { attachKnife, armOverlay, SWING_TIME } from './wielder.js'
import { player, resetPlayer } from './player.js'
import { isFirstPerson } from './modes.js'
import { onKey } from './input.js'
import { eggKey, isHatching, showEggPanel } from './ui/hatch.js'
import { createRareSlices } from './rare/rareslice.js'

const RARITY_ORDER = ['common', 'uncommon', 'rare', 'epic', 'mythic']

export function createGame({ scene, camera, particles }) {
  audio.setEnabled(state.sound)
  audio.setVolume(state.volume)

  const map = buildMap(scene, particles)
  const slicer = createSliceZone(scene, particles)
  const dive = createDive({ scene, particles, slicer }) // the ordinary slice: the player dives into the stack
  const guide = createGuide(scene)
  const pets = createPets(scene, particles)
  const trail = createTrail(scene)
  const tmp = new Vector3()
  const feet = new Vector3()

  // --- HUD actions ----------------------------------------------------------------------
  let zone = null // 'slice' | station handle | null
  const hud = createHud({
    slice: () => trySlice(),
    toggleAutoSlice: () => {
      if (!state.passes.autoSlice) {
        hud.toast('Get the Auto Slice pass in the Shop!', 'bad')
        hud.openShop()
        return
      }
      state.autoSlice = !state.autoSlice
      audio.click()
    },
    levelUp: () => doLevelUp(),
    leave: () => leaveStation(),
    toggleAutoLevel: () => {
      state.autoLevel = !state.autoLevel
      audio.click()
    },
    buyKnife: (id) => {
      if (state.knives.includes(id)) {
        if (equipKnife(id)) audio.click()
      } else if (buyKnife(id)) audio.buy()
    },
  })

  // --- The held knife -----------------------------------------------------------------------
  let avatar = null
  let animator = null
  let held = null
  let heldGlow = 0
  const arm = { swing: 0, heat: 0 } // + inspect / headX / headY for the intro (wielder.js armOverlay)
  let cinematic = false // the intro cutscene is playing: no guide
  // Rare Slices (src/rare/rareslice.js): rolled on every slice, a hit plays its cutscene first.
  const rare = createRareSlices({
    particles, hud, slicer, arm,
    heldKnife: () => held,
    swing: () => {
      arm.swing = SWING_TIME
      audio.swing()
    },
    setCinematic: (on) => (cinematic = on),
  })
  function equipHeld() {
    if (!avatar) return
    if (held) held.removeFromParent()
    held = buildKnife(state.knife)
    attachKnife(avatar, held, 1.45)
  }
  on('knife', equipHeld)

  // --- Leveling, slicing, hatching -------------------------------------------------------------
  function doLevelUp() {
    if (!canLevelUp()) return
    const before = state.level
    levelUp()
    const p = player.renderPosition
    particles.emit('star', p.x, p.y + 1.6, p.z, 40, { spread: 6 })
    particles.emit('glow', p.x, p.y + 1, p.z, 1, { exact: true, c0: '#fff6a0', c1: '#ffb020', scale: 1.5 })
    audio.levelUp()
    hud.popup(`LEVEL ${state.level}!`, tmp.set(p.x, p.y + 2.6, p.z), '#ffe45a', true)
    if (state.level - before > 1) hud.toast(`+${state.level - before} levels!`, 'good')
  }

  let autoClock = 0
  function trySlice() {
    if (zone !== 'slice') {
      hud.toast('Stand in the Slice Zone to slice!', 'bad')
      return
    }
    if (slicer.active || rare.active || dive.active) return
    const depth = sliceDepth()
    // A rare slice cuts deeper than the heat allows and pays x lucky.mult, after its cutscene.
    const lucky = rare.roll()
    const cutTo = lucky ? lucky.depth(depth) : depth
    const mult = lucky ? lucky.mult : 1
    const glow = lucky ? 1 : Math.min(1, 0.35 + depth / 8)
    hud.swing()
    let total = 0
    let flown = 0
    // Ordinary slices are the player's own dive (dive.js); a rare one is the giant knife (slicezone.js).
    const opts = {
      knifeId: state.knife,
      glow,
      onCut(i, pos) {
        const n = Math.max(1, Math.round(LAYERS[i].reward * trophyMult() * mult))
        lucky?.cut(i, pos)
        total += n
        addTrophies(n)
        audio.coin(i)
        hud.popup(`+${fmt(n)} 🏆`, pos, '#ffd23a')
        if (flown < 4) {
          const v = pos.clone().project(camera)
          hud.flyTrophies((v.x * 0.5 + 0.5) * window.innerWidth, (-v.y * 0.5 + 0.5) * window.innerHeight, 2)
          flown++
        }
        return n
      },
      onBlocked(d) {
        if (!lucky && d < LAYERS.length && depth === d) {
          const next = LAYERS[d]
          if (state.stats.slices < 3) hud.toast(`${next.name} needs ${fmt(next.tough)}° — heat your knife more!`)
        }
      },
      onDone() {
        state.stats.slices++
        state.stats.deepest = Math.max(state.stats.deepest, depth)
        lucky?.done(total) // the dive shows its own total ("STUCK IN …! +N")
        autoClock = GAME.autoSliceGap
      },
    }
    const go = () => {
      send('slice', { depth: cutTo }) // the others see this player dive in (remotePlayers.js / remoteDive.js)
      return lucky
        ? slicer.slice(cutTo, opts)
        : dive.start(cutTo, {
          ...opts,
          from: player.renderPosition,
          back: () => player.renderPosition, // lands wherever the player now stands
          setHeld: (visible) => held && (held.visible = visible),
        })
    }
    if (lucky) lucky.play(go)
    else go()
  }

  // Hatching itself (egg panel, slice-to-hatch, reveal) is src/ui/hatch.js; this only announces.
  on('hatched', ({ egg, items }) => {
    const infos = items.map((f) => flameInfo(f))
    const best = infos.reduce((a, f) => (RARITY_ORDER.indexOf(f.rarity) > RARITY_ORDER.indexOf(a.rarity) ? f : a), infos[0])
    if (RARITY_ORDER.indexOf(best.rarity) >= 3) {
      const who = bloxity.displayName?.() || 'You'
      const odds = Math.round(egg.flames.reduce((a, f) => a + f.chance, 0) / best.chance)
      hud.announce(`${who} hatched the ${best.name.toUpperCase()}! (1/${odds.toLocaleString('en-US')})`, RARITIES[best.rarity].color)
    }
  })
  on('rebirth', (r) => {
    const p = player.renderPosition
    particles.emit('star', p.x, p.y + 1, p.z, 80, { spread: 9, c0: '#ffffff', c1: '#ff4a6a' })
    particles.emit('magic', p.x, p.y + 1, p.z, 50, { area: 3, c0: '#ffffff', c1: '#4ab0ff' })
    audio.rebirth()
    hud.toast(`Rebirth ${r}! Heat x${1 + GAME.rebirthHeatBonus * r}, trophies x${1 + GAME.rebirthTrophyBonus * r}`, 'good')
    const unlocked = STATIONS.find((s) => s.rebirths === r)
    if (unlocked) hud.announce(`${unlocked.name} unlocked! (${unlocked.mult}x heat)`, '#ff8a3a')
    syncStations()
  })
  on('knifeBought', (id) => {
    const p = player.renderPosition
    particles.emit('star', p.x, p.y + 1.5, p.z, 30, { c0: '#ffffff', c1: '#3adb5a' })
  })
  on('potion', (id) => {
    audio.potion()
    const p = player.renderPosition
    particles.emit('magic', p.x, p.y + 1, p.z, 30, { c0: '#ffffff', c1: POTIONS[id].color, area: 1.5 })
    hud.toast(`${POTIONS[id].name} active! (${POTIONS[id].desc})`, 'good')
  })
  on('potionEnd', (id) => hud.toast(`${POTIONS[id].name} wore off`))
  on('trail', () => trail.setColors(TRAILS.find((t) => t.id === state.trail)?.colors ?? null))
  trail.setColors(TRAILS.find((t) => t.id === state.trail)?.colors ?? null)

  function syncStations() {
    for (const s of map.stations) s.setLocked(!stationUnlocked(s.def))
  }
  syncStations()

  // --- Heating feedback ----------------------------------------------------------------------
  // While the player stands in an unlocked station: the fire flares up, the arm holds the
  // knife into it, fire wisps flow into the blade, embers spiral up, heat rings pulse out
  // from the feet and "+N°" popups scatter around the player (with rising-pitch ticks).
  const heat = { station: null, k: 0, popClock: 0, wispClock: 0, spiralClock: 0, spiralA: 0, ringClock: 0, steam: 0, wasReady: false }
  const knifeTip = new Vector3()
  const knifeMid = new Vector3()
  const popPos = new Vector3()
  const ringGeo = new RingGeometry(0.82, 1, 48).rotateX(-Math.PI / 2)
  const rings = Array.from({ length: 4 }, () => {
    const mesh = new Mesh(ringGeo, new MeshBasicMaterial({ color: '#ff8a3a', transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending }))
    mesh.visible = false
    mesh.renderOrder = 5
    scene.add(mesh)
    return { mesh, t: 1 }
  })
  let ringNext = 0

  function startHeating(s) {
    heat.station = s
    heat.popClock = 0.18
    heat.wasReady = canLevelUp()
    s.burst()
    hud.setHeating(true)
    audio.ignite()
    const f = s.firePos
    particles.emit('fire', f.x, f.y, f.z, 22, { c0: s.fxColor[0], c1: s.fxColor[1], spread: 1.4, scale: 1.3, area: 0.8 })
    particles.emit('spark', f.x, f.y + 0.4, f.z, 26, { spread: 5, c1: s.fxColor[1] })
    particles.emit('glow', f.x, f.y + 0.5, f.z, 1, { exact: true, c0: s.fxColor[0], c1: s.fxColor[1], scale: 1.6 })
  }
  function stopHeating() {
    heat.station.setHeat(0)
    heat.station = null
    hud.setHeating(false)
    audio.douse(Math.min(1, heldGlow / 0.75))
    heat.steam = HEAT_FX.steamAfter
  }
  // LEAVE (button or E): hop out of the pad toward the lane (stations face +X).
  function leaveStation() {
    const s = heat.station
    if (!s) return
    const p = player.renderPosition
    const to = {
      x: s.center.x + GAME.stationRadius + HEAT_FX.leaveMargin,
      y: p.y + 0.2,
      z: s.center.z + Math.max(-2, Math.min(2, p.z - s.center.z)),
    }
    particles.emit('dust', p.x, p.y + 0.1, p.z, 6, { exact: true })
    resetPlayer(to, Math.PI / 2)
    particles.emit('dust', to.x, to.y, to.z, 6, { exact: true })
    audio.whoosh(0.6)
  }
  function spawnRing(x, y, z, color) {
    const r = rings[ringNext]
    ringNext = (ringNext + 1) % rings.length
    r.t = 0
    r.mesh.position.set(x, y + 0.06, z)
    r.mesh.material.color.copy(color)
    r.mesh.visible = true
  }
  function updateRings(dt) {
    const [r0, r1] = HEAT_FX.ringSize
    for (const r of rings) {
      if (r.t >= 1) continue
      r.t = Math.min(1, r.t + dt / HEAT_FX.ringLife)
      const e = 1 - (1 - r.t) * (1 - r.t)
      r.mesh.scale.setScalar(r0 + (r1 - r0) * e)
      r.mesh.material.opacity = 0.7 * Math.pow(1 - r.t, 1.5)
      if (r.t >= 1) r.mesh.visible = false
    }
  }
  // Per frame. rate = degrees/s at this station, progress = level bar 0..1.
  function updateHeating(dt, t, p, rate, progress) {
    const s = heat.station
    const k = heat.k
    s.setHeat(k)
    const f = s.firePos
    // Blade points (the knife's local +Y runs along the blade).
    if (held) {
      const len = held.userData.length ?? 0.8
      held.localToWorld(knifeTip.set(0, len * 0.92, 0))
      held.localToWorld(knifeMid.set(0, len * 0.5, 0))
    } else {
      knifeTip.set(p.x, p.y + 1.4, p.z)
      knifeMid.copy(knifeTip)
    }
    // Turn to face the fire while standing still.
    const dx = f.x - p.x
    const dz = f.z - p.z
    if (!isFirstPerson() && Math.hypot(player.velocity.x, player.velocity.z) < 0.6 && Math.hypot(dx, dz) > 0.7) {
      const want = Math.atan2(dx, dz)
      const diff = Math.atan2(Math.sin(want - player.facing), Math.cos(want - player.facing))
      player.facing += Math.sign(diff) * Math.min(Math.abs(diff), HEAT_FX.faceFireSpeed * dt)
    }
    // Fire wisps drawn from the fire into the blade.
    heat.wispClock += dt * HEAT_FX.wispRate * k
    while (heat.wispClock >= 1) {
      heat.wispClock -= 1
      const sx = f.x + (Math.random() - 0.5) * 0.9
      const sy = f.y + 0.2 + Math.random() * 0.4
      const sz = f.z + (Math.random() - 0.5) * 0.9
      const v = 2.6
      particles.emit('fire', sx, sy, sz, 1, { vx: (knifeMid.x - sx) * v, vy: (knifeMid.y - sy) * v, vz: (knifeMid.z - sz) * v, upScale: 0.25, spread: 0.3, scale: 0.5, c0: s.fxColor[0], c1: s.fxColor[1] })
    }
    // The blade itself: sparks off the tip, embers, a hot glow that grows with the bar.
    particles.emit('spark', knifeTip.x, knifeTip.y, knifeTip.z, 1, { upScale: 0.5, spread: 2 })
    if (Math.random() < dt * (6 + progress * 10)) particles.emit('ember', knifeMid.x, knifeMid.y, knifeMid.z, 1, { area: 0.3 })
    if (Math.random() < dt * 10) particles.emit('glow', knifeMid.x, knifeMid.y, knifeMid.z, 1, { exact: true, scale: 0.18 + progress * 0.22, alpha: 0.5, c0: '#fff0c0', c1: s.fxColor[1] })
    // Embers spiralling up around the player.
    heat.spiralA += dt * 4.2
    heat.spiralClock += dt * HEAT_FX.spiralRate * k
    while (heat.spiralClock >= 1) {
      heat.spiralClock -= 1
      const a = heat.spiralA + (Math.random() < 0.5 ? 0 : Math.PI)
      const r = 1.05
      particles.emit('ember', p.x + Math.cos(a) * r, p.y + 0.15, p.z + Math.sin(a) * r, 1, { vx: -Math.sin(a) * 1.4, vz: Math.cos(a) * 1.4, upScale: 1.3, spread: 0.15, c1: s.fxColor[1] })
    }
    // Heat rings from the feet.
    heat.ringClock -= dt
    if (heat.ringClock <= 0) {
      heat.ringClock = HEAT_FX.ringEvery
      spawnRing(p.x, p.y, p.z, s.color)
    }
    // "+N°" popups scattered around the player.
    heat.popClock -= dt
    if (heat.popClock <= 0) {
      heat.popClock = HEAT_FX.popEvery
      // Alternate left / right of the player as the camera sees it, so popups never stack.
      heat.popSide = -(heat.popSide || 1)
      const [r0, r1] = HEAT_FX.popRing
      const [h0, h1] = HEAT_FX.popHeight
      const r = (r0 + Math.random() * (r1 - r0)) * heat.popSide
      const e = camera.matrixWorld.elements // column 0 = camera right, column 2 = camera back
      const back = (Math.random() - 0.5) * 1.2
      popPos.set(p.x + e[0] * r + e[8] * back, p.y + h0 + Math.random() * (h1 - h0), p.z + e[2] * r + e[10] * back)
      hud.heatPop(rate * HEAT_FX.popEvery, popPos)
      particles.emit('spark', popPos.x, popPos.y, popPos.z, 3, { spread: 1.6, upScale: 0.3, c1: s.fxColor[1] })
      audio.heatTick(progress)
    }
    // The bar just filled: a chime and a burst of stars off the blade (auto level-up has its own).
    const isReady = canLevelUp()
    if (isReady && !heat.wasReady && !state.autoLevel) {
      audio.heatReady()
      particles.emit('star', knifeTip.x, knifeTip.y, knifeTip.z, 18, { spread: 4, c0: '#ffffff', c1: '#ffd23a' })
    }
    heat.wasReady = isReady
  }

  // --- Keys --------------------------------------------------------------------------------------
  let nearPedestal = null
  let nearEgg = null
  const interact = () => {
    if (hud.modalOpen || isHatching()) return
    if (heat.station) leaveStation()
    else if (zone === 'slice') trySlice()
    else if (nearPedestal) {
      if (state.knives.includes(nearPedestal.id)) equipKnife(nearPedestal.id) && audio.click()
      else if (buyKnife(nearPedestal.id)) audio.buy()
    }
    else if (nearEgg) eggKey('KeyE')
  }
  onKey('KeyE', interact)
  onKey('KeyF', interact)
  onKey('KeyT', () => nearEgg && eggKey('KeyT')) // R (open x3) is in main.js, shared with respawn
  onKey('KeyL', doLevelUp)
  onKey('KeyB', () => (hud.modalOpen ? hud.closeWindow() : hud.openShop()))

  // --- Objectives ------------------------------------------------------------------------------
  const stationPos = (i) => map.stations[i].center
  const bestStation = () => {
    let best = 0
    STATIONS.forEach((s, i) => stationUnlocked(s) && (best = i))
    return stationPos(best)
  }
  const slicePos = new Vector3((SLICE_PAD.x0 + SLICE_PAD.x1) / 2, 0, 0)
  const pedestalPos = (id) => map.pedestals.find((p) => p.id === id).center
  const OBJECTIVES = [
    { text: () => 'Heat your knife!', target: () => stationPos(0), done: () => state.heat >= 20 },
    { text: () => (canLevelUp() ? 'Press LEVEL UP!' : 'Reach Level 2!'), target: () => (canLevelUp() ? null : stationPos(0)), done: () => state.level >= 2 },
    { text: () => 'Slice the stack!', target: () => slicePos, done: () => state.stats.slices >= 1 },
    { text: () => 'Buy the Paring Knife!', target: () => pedestalPos('paring'), done: () => state.knives.includes('paring') },
    { text: () => 'Reach Level 4!', target: () => (canLevelUp() ? null : stationPos(0)), done: () => state.level >= 4 },
    { text: () => 'Hatch a flame pet!', target: () => map.eggs[0].center, done: () => state.stats.hatched >= 1 },
  ]
  let rebirthBannerOn = false
  function currentObjective() {
    while (state.objective < OBJECTIVES.length && OBJECTIVES[state.objective].done()) state.objective++
    if (state.objective < OBJECTIVES.length) {
      const o = OBJECTIVES[state.objective]
      return { text: o.text(), target: o.target() }
    }
    const next = STATIONS.find((s) => !stationUnlocked(s))
    if (next && canRebirth()) return { text: `Rebirth to unlock the ${next.name}!`, target: null, rebirth: true }
    if (next) return { text: `Reach Level ${rebirthLevel()} to Rebirth!`, target: state.heat < levelReq() ? bestStation() : null }
    const d = sliceDepth()
    if (d < LAYERS.length) return { text: `Slice down to ${LAYERS[d].name}!`, target: bestStation() }
    return { text: 'You sliced it all! Keep heating!', target: null }
  }
  // The banner doubles as a rebirth button when a rebirth unlocks a new station.
  const banner = document.querySelector('.hk-objective')
  banner.addEventListener('click', () => {
    if (rebirthBannerOn && rebirth()) save()
  })

  // --- Fire light, boards, misc ------------------------------------------------------------------------
  const fireLight = new PointLight('#ff8a3a', 0, 16, 2)
  scene.add(fireLight)
  const lightColor = new Color()

  // Real players: the server's boards (saved accounts), plus this player's live score.
  function refreshBoards() {
    const serverName = net.players?.get(net.room.sessionId)?.username
    const name = serverName || bloxity.displayName?.() || 'You'
    const draw = (board, stat, value) => {
      const rows = boardRows(net.leaderboard?.boards?.[stat] ?? [], net.leaderboard?.ranks?.[stat], serverName, { name, value })
      board.draw(rows.map((r) => ({ ...r, value: fmt(r.value) })))
    }
    draw(map.boards.rebirths, 'rebirths', state.rebirths)
    draw(map.boards.trophies, 'totalTrophies', state.totalTrophies) // all-time earned, so spending never drops a place
    draw(map.boards.heat, 'bestHeat', state.bestHeat)
  }

  let boardClock = 0
  let lockToast = null
  let portalToast = 0
  let stepDist = 0
  let wasGrounded = true
  let giftShown = null

  function update(dt, t) {
    tick(dt)
    const p = player.renderPosition
    feet.set(p.x, p.y, p.z)

    // --- Where am I? ---
    let station = null
    for (const s of map.stations) {
      if (Math.hypot(p.x - s.center.x, p.z - s.center.z) < GAME.stationRadius) station = s
    }
    const inSlice = p.x > SLICE_PAD.x0 && p.x < SLICE_PAD.x1 && p.z > SLICE_PAD.z0 && p.z < SLICE_PAD.z1
    zone = inSlice ? 'slice' : station
    hud.setZone(inSlice ? 'slice' : null)

    // --- Heating ---
    let heating = false
    let heatRate = 0
    if (station) {
      if (stationUnlocked(station.def)) {
        heating = true
        const rate = heatMult(station.def.mult)
        addHeat(rate * dt)
        state.stats.heatedAt[station.def.id] = true
        if (heat.station !== station) {
          if (heat.station) stopHeating()
          startHeating(station)
        }
        heatRate = rate
        lockToast = null
      } else if (lockToast !== station) {
        lockToast = station
        hud.toast(`${station.def.name} needs ${station.def.rebirths} rebirth${station.def.rebirths === 1 ? '' : 's'}!`, 'bad')
        audio.error()
      }
    } else lockToast = null
    if (!heating && heat.station) stopHeating()
    heat.k += ((heating ? 1 : 0) - heat.k) * (1 - Math.exp(-HEAT_FX.armIn * dt))
    arm.heat = heat.k
    const progress = Math.min(1, state.heat / levelReq())
    if (heat.station) updateHeating(dt, t, p, heatRate, progress)
    updateRings(dt)
    if (state.autoLevel && canLevelUp()) doLevelUp()
    // After leaving the fire the hot blade steams for a moment.
    if (heat.steam > 0) {
      heat.steam -= dt
      if (held && Math.random() < dt * 9 * (heat.steam / HEAT_FX.steamAfter)) {
        held.localToWorld(knifeMid.set(0, (held.userData.length ?? 0.8) * 0.6, 0))
        particles.emit('smoke', knifeMid.x, knifeMid.y, knifeMid.z, 1, { c0: '#ffffff', c1: '#dcdcdc', scale: 0.35, alpha: 0.8 })
      }
    }

    // Knife glow: hot while heating, cools slowly afterwards.
    const target = heating ? 0.42 + progress * 0.33 : 0
    heldGlow += (target - heldGlow) * (1 - Math.exp(-(heating ? 2.5 : 0.5) * dt))
    if (held) heatGlow(held.userData.blade, heldGlow * (0.92 + Math.sin(t * 14) * 0.08))

    // --- Slicing ---
    slicer.setDepth(sliceDepth(), fmt)
    if (inSlice && state.autoSlice && state.passes.autoSlice && !slicer.active && !rare.active && !dive.active) {
      autoClock -= dt
      if (autoClock <= 0) trySlice()
    }
    slicer.update(dt * rare.timeScale * (0.5 + 0.5 * dive.timeScale), t) // the FIRST CUT close-up: the halves part only a bit slower, so the pull still plays out
    dive.update(dt, t)
    rare.update(dt, t) // after the knife glow: the cutscene recolours the blade

    // --- Pedestals ---
    nearPedestal = null
    for (const ped of map.pedestals) {
      const owned = state.knives.includes(ped.id)
      ped.setState(state.knife === ped.id ? 'equipped' : owned ? 'owned' : 'locked')
      ped.update(dt, t, particles)
      const d = Math.hypot(p.x - ped.center.x, p.z - ped.center.z)
      if (d < 2.6 && Math.abs(p.y - ped.center.y) < 1.6) nearPedestal = ped
    }
    hud.showKnifePrompt(nearPedestal?.id ?? null)
    if (boardClock <= 0) for (const ped of map.pedestals) ped.label.userData.draw(pedestalLines(ped.id))

    // --- Eggs ---
    nearEgg = null
    for (const e of map.eggs) {
      e.update(dt, t, particles)
      if (Math.hypot(p.x - e.center.x, p.z - e.center.z) < 5.4) nearEgg = e
    }
    showEggPanel(hud.modalOpen ? null : nearEgg?.egg ?? null)

    // --- Free potions ---
    const giftReady = state.playtime >= state.freePotionAt
    const giftText = giftReady ? 'ready' : fmtTime(state.freePotionAt - state.playtime)
    if (giftText !== giftShown) {
      giftShown = giftText
      map.gift.setReady(giftReady, `Free potions in ${giftText}`)
    }
    map.gift.update(dt, t)
    if (giftReady && Math.hypot(p.x - map.gift.center.x, p.z - map.gift.center.z) < 2.7) {
      const ids = Object.keys(POTIONS)
      const id = ids[Math.floor(Math.random() * ids.length)]
      givePotion(id)
      state.freePotionAt = state.playtime + GAME.freePotionEvery
      audio.potion()
      particles.emit('star', map.gift.center.x, 2, map.gift.center.z, 30, { c0: '#ffffff', c1: POTIONS[id].color })
      hud.toast(`Free ${POTIONS[id].name}! Use it from your Items.`, 'good')
    }

    // --- Portal ---
    const portalD = Math.hypot(p.x - map.portal.center.x, p.z - map.portal.center.z)
    portalToast -= dt
    if (portalD < 6 && portalToast <= 0) {
      portalToast = 6
      hud.toast(state.rebirths >= WORLDS_PORTAL.rebirths ? 'A new world is coming soon!' : `Worlds unlock at ${WORLDS_PORTAL.rebirths} rebirths`, 'bad')
    }

    // --- Stations, braziers, fire light, sound ---
    let nearest = null
    let nearestD = 1e9
    for (const spot of fireSpots) {
      const d = Math.hypot(p.x - spot.pos.x, p.z - spot.pos.z)
      if (d < nearestD) {
        nearestD = d
        nearest = spot
      }
    }
    for (const s of map.stations) s.update(dt, t, Math.abs(p.z - s.center.z) < 40 && Math.abs(p.x - s.center.x) < 45)
    for (const b of map.braziers) b.update(dt, t, particles, Math.hypot(p.x - 30, p.z) < 35)
    if (nearest && nearestD < 24) {
      fireLight.position.copy(nearest.pos)
      lightColor.copy(nearest.color)
      fireLight.color.copy(lightColor)
      fireLight.intensity = (18 + Math.sin(t * 17) * 3 + Math.sin(t * 7.3) * 4) * nearest.strength * Math.min(1, (24 - nearestD) / 8) * (1 + heat.k * 0.6)
    } else fireLight.intensity = 0
    const fireLevel = nearest ? Math.max(0, Math.min(1, (16 - nearestD) / 12)) * nearest.strength : 0
    audio.update(dt, { fire: fireLevel + heat.k * 0.4, sizzle: heat.k * (0.8 + progress * 0.7), heat: progress, hum: Math.max(0, 1 - portalD / 14) })

    // Footsteps, jumps, landings.
    const speed = Math.hypot(player.velocity.x, player.velocity.z)
    if (player.grounded && speed > 1) {
      stepDist += speed * dt
      if (stepDist > 2.1) {
        stepDist = 0
        audio.footstep(!!station || p.x < -36)
        if (speed > 10) particles.emit('dust', p.x, p.y + 0.1, p.z, 1, { exact: true })
      }
    }
    if (wasGrounded && !player.grounded && player.velocity.y > 2) audio.jump()
    if (!wasGrounded && player.grounded) {
      audio.land()
      particles.emit('dust', p.x, p.y + 0.1, p.z, 4, { exact: true })
    }
    wasGrounded = player.grounded
    player.speedScale = 1 + speedBonus()

    // --- Objective + guide ---
    const obj = currentObjective()
    hud.setObjective(obj.text)
    rebirthBannerOn = !!obj.rebirth
    banner.classList.toggle('hk-clickable', rebirthBannerOn)
    guide.update(dt, feet, slicer.active || dive.active || cinematic ? null : obj.target)

    // --- Companions ---
    const list = state.flames
      .filter((f) => f.equipped)
      .map((f) => {
        const info = flameInfo(f)
        return info && { info, rarityIndex: RARITY_ORDER.indexOf(info.rarity) }
      })
      .filter(Boolean)
    pets.setPets(list)
    pets.update(dt, t, p, player.facing, camera)
    trail.update(dt, p)

    // --- Bookkeeping ---
    boardClock -= dt
    if (boardClock <= 0) {
      boardClock = 3
      refreshBoards()
    }
    hud.update(dt, camera)
  }

  function pedestalLines(id) {
    const sun = id === SUN_SPLITTER.id
    const lines = [{ text: sun ? SUN_SPLITTER.name : KNIVES.find((k) => k.id === id).name, size: 58, color: sun ? '#ffb020' : '#ffffff' }]
    if (state.knife === id) lines.push({ text: 'Equipped', size: 52, color: '#ffe45a' })
    else if (state.knives.includes(id)) lines.push({ text: 'Owned', size: 52, color: '#6aff7a' })
    else lines.push({ text: `🏆 ${fmt(knifePrice(id))}`, size: 52, color: '#ffd23a' })
    lines.push({ text: sun ? '🔥 x3 your best knife' : `🔥 x${fmt(knifeMult(id))}`, size: 46, color: '#ffb08a' })
    return lines
  }

  return {
    update,
    slicer,
    dive, // main.js draws the avatar at dive.pose and blends the camera to dive.shot while it plays
    // The intro cutscene (src/intro/) drives the player's arm, swings and reads the held knife.
    arm,
    swing: () => {
      arm.swing = SWING_TIME
      audio.swing()
    },
    heldKnife: () => held,
    rare, // main.js: the rare-slice cutscene's camera
    setCinematic(on) {
      cinematic = on
    },
    hud,
    // main.js hands over each new avatar (bind pose) and its animator.
    setAvatar(next, nextAnimator) {
      avatar = next
      animator = nextAnimator
      if (animator) animator.overlay = dive.overlay(armOverlay(arm))
      held = null
      equipHeld()
    },
  }
}


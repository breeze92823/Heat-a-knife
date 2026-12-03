// The left HUD and its windows (Rebirth, Trails, Flames, Daily Rewards, Playtime Rewards,
// Settings, Items). installUI() builds them once; tickUI(dt) runs from the main loop.
import './ui.css'
import * as audio from '../audio.js'
import { installMeta, tickMeta } from '../meta.js'
import { closeWindow, openWindow, setWindowSounds, tickWindows } from './window.js'
import { createHud } from './hud.js'
import { createRebirth } from './rebirth.js'
import { createTrails } from './trails.js'
import { createFlames } from './flames.js'
import { createDaily } from './daily.js'
import { createPlaytime } from './playtime.js'
import { createSettings } from './settings.js'
import { createItems } from './items.js'
import { installHatch } from './hatch.js'

let hud = null
let items = null

export function installUI() {
  installMeta()
  setWindowSounds({ open: () => audio.open?.(), close: () => audio.close?.() })
  createRebirth()
  createTrails()
  createFlames()
  createDaily()
  createPlaytime()
  createSettings()
  items = createItems()
  hud = createHud(() => closeWindow(true))
  installHatch()
}

export function tickUI(dt) {
  tickMeta(dt)
  tickWindows(dt)
  hud?.tick(dt)
}

// For other modules (the gameplay HUD, the guide): open a window by id; 'potions' opens Items on
// its Potions tab.
export function openUI(id) {
  if (id === 'potions' || id === 'pets') {
    openWindow('items')
    items?.openTab(id)
    return
  }
  openWindow(id)
}
export { closeWindow as closeUI }

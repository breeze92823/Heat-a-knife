// How a Daily / Playtime reward looks: { icon (svg), name, cls } for { trophies | heat | potion | egg }.
import { EGGS, POTIONS } from '../config.js'
import { fmt } from '../state.js'
import { rewardScale } from '../meta.js'
import * as icons from './icons.js'

export const potionIcon = (id) => icons.potion(POTIONS[id]?.color, id)
export const eggById = (id) => EGGS.find((e) => e.id === id)
export const eggIcon = (e) => icons.egg(e.shell, e.spots, e.glow)

export function rewardView(r) {
  if (r.potion) return { icon: potionIcon(r.potion), name: POTIONS[r.potion]?.label ?? POTIONS[r.potion]?.name ?? r.potion, cls: r.potion === 'luck' ? 'kx-luck' : r.potion === 'heat' ? 'kx-heat' : 'kx-troph' }
  if (r.egg) {
    const e = eggById(r.egg)
    return { icon: eggIcon(e), name: e?.name ?? 'Egg', cls: `kx-egg kx-${r.egg}` }
  }
  if (r.trophies) return { icon: icons.trophy(), name: `+${fmt(r.trophies * rewardScale())}`, cls: 'kx-troph' }
  if (r.heat) return { icon: icons.flame(), name: `+${fmt(r.heat * rewardScale())}`, cls: 'kx-heat' }
  return { icon: icons.gift(), name: 'Gift', cls: '' }
}

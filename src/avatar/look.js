// A whole character from a Bloxity look { equipped, proportions, outfit } (bloxity.localLook(), or
// another player's synced one): a custom character when worn, else the base rig dressed by the
// platform character kit when Bloxity has it on, else by hand (loader.js). Null = the default.
import * as bloxity from '../bloxity.js'
import { loadBaseCharacter, loadCharacterModel } from './character.js'
import { applyProportions, attachCustomAccessories, attachEquippedAccessories } from './loader.js'

const nothing = () => {}

// Returns { group, custom, dispose }.
export async function buildCharacter(look, { skinTextureUrl } = {}) {
  if (!look?.equipped) return { group: await loadBaseCharacter(), custom: false, dispose: nothing }
  const character = await bloxity.getCharacterFor(look.equipped)
  if (character?.glbUrl) {
    const group = await loadCharacterModel(character.glbUrl)
    // Its own joints, mesh and skin: only the accessories go on, no proportions. When it fails to
    // load, the regular avatar below is drawn instead (never hide the player).
    if (group) {
      await attachCustomAccessories(group, look.equipped, character)
      return { group, custom: true, dispose: nothing }
    }
  }
  const group = await loadBaseCharacter()
  const handle = look.outfit ? await bloxity.dressRig(group, look.outfit) : null
  if (!handle) await attachEquippedAccessories(group, look.equipped, { skinTextureUrl: skinTextureUrl ?? bloxity.getSkinTextureUrlFor(look.equipped) })
  applyProportions(group, look.proportions)
  return {
    group,
    custom: false,
    dispose: () => {
      try {
        handle?.dispose()
      } catch {
        // The rig is thrown away anyway.
      }
    },
  }
}

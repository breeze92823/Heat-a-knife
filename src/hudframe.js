// Keeps the player in view above the bottom HUD. On short screens (landscape phones), in the Slice
// Zone and at an egg, the bottom block (SLICE!, level bar, heat packs; .hk-bottom) and the egg panel
// can cover the character.
// When the player's feet would be drawn under its top edge, the camera's projection is shifted up
// with setViewOffset (the camera itself doesn't move, so aiming and wall clearance are unchanged),
// eased, and capped at a share of the screen. Popups and raycasts use the same projection matrix,
// so they still line up. Cleared while a cutscene owns the camera and in first person.
import { Vector3 } from 'three'

const MAX_SHIFT = 0.2 // of the screen height
const MARGIN = 14 // px kept between the feet and the HUD's top edge
const EASE = 5 // 1/s

const feet = new Vector3()
let shift = 0 // eased, px the picture is moved up
let applied = 0 // px in the projection right now
let target = 0
let hudTop = Infinity
let acc = 1

// The top edge of what is docked at the bottom: the gameplay block and, while it is up, the egg
// panel (ui/hatch.js, docked above that block). Also publishes --hk-bottom-clear, the space the
// gameplay block takes from the bottom of the screen, for the egg panel to sit on.
const DOCKED = ['.hk-bottom', '.kx-eggpanel.kx-on']
let clearPx = -1
function measureHud() {
  hudTop = Infinity
  for (const sel of DOCKED) {
    const el = document.querySelector(sel)
    if (!el || (el.checkVisibility && !el.checkVisibility({ visibilityProperty: true }))) continue
    const r = el.getBoundingClientRect()
    if (r.height > 0) hudTop = Math.min(hudTop, r.top)
    if (sel === '.hk-bottom') {
      const clear = r.height > 0 ? Math.round(window.innerHeight - r.top + 10) : 0
      if (clear !== clearPx) {
        clearPx = clear
        document.documentElement.style.setProperty('--hk-bottom-clear', `${clear}px`)
      }
    }
  }
}

// camera: the world camera, after this frame's placement. position: the player's feet (world), or
// null to ease back to the plain projection (first person, the slice dive). cutscene: true while
// the intro / a rare slice frames its own shots: the plain projection at once.
export function frameAboveHud(camera, dt, position, cutscene = false) {
  const w = window.innerWidth
  const h = window.innerHeight
  acc += dt
  if (acc >= 0.25) {
    acc = 0
    measureHud()
  }
  if (cutscene || !position || hudTop === Infinity) {
    target = 0
    if (cutscene) shift = 0
  } else {
    camera.updateMatrixWorld()
    feet.copy(position).project(camera)
    // Screen y of the feet as if there were no offset (the current one moves everything up by `applied`).
    const y = (-feet.y * 0.5 + 0.5) * h + applied
    target = feet.z < 1 ? Math.max(0, Math.min(h * MAX_SHIFT, y + MARGIN - hudTop)) : 0
  }
  shift += (target - shift) * (1 - Math.exp(-EASE * dt))
  const px = Math.round(shift)
  const view = camera.view
  if (px === applied && (px === 0 || (view && view.fullWidth === w && view.fullHeight === h))) return
  applied = px
  if (px === 0) camera.clearViewOffset()
  else camera.setViewOffset(w, h, 0, px, w, h)
}

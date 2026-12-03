// Bloxity emotes. The portal draws the picker and sends an id; the clips come from the catalogue and
// apply straight to the standard rig: degrees as deltas over each bone's bind rotation, XYZ order,
// smoothstep between keys. Cosmetic: nothing here may throw.
import { Euler, Quaternion } from 'three'
import { boxityEnv } from '../boxityEnv.js'

const BLEND = 0.1 // s to ease into the pose
const DEG = Math.PI / 180

let catalogue = null
function loadEmotes() {
  catalogue ||= fetch(`${boxityEnv().apiUrl}/v1/avatar/emotes`)
    .then((res) => res.json())
    .then((body) => new Map(body.emotes.map((e) => [e.id, e])))
    .catch(() => {
      catalogue = null // try again at the next pick
      return new Map()
    })
  return catalogue
}

function sample(keys, t) {
  if (t <= keys[0][0]) return keys[0].slice(1)
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i]
    const b = keys[i + 1]
    if (t > b[0]) continue
    let s = (t - a[0]) / (b[0] - a[0] || 1)
    s = s * s * (3 - 2 * s)
    return [1, 2, 3].map((j) => a[j] + (b[j] - a[j]) * s)
  }
  return keys[keys.length - 1].slice(1)
}

// `root` must be a fresh character (still in its bind pose). Call update(dt) after the animator.
export function createEmotePlayer(root) {
  const bind = new Map()
  for (const [name, node] of Object.entries(root.nodes ?? {})) if (node.isBone) bind.set(name, node.quaternion.clone())
  const euler = new Euler()
  const q = new Quaternion()
  const touched = new Set()
  let id = ''
  let clip = null
  let t = 0

  function stop() {
    for (const name of touched) root.nodes[name].quaternion.copy(bind.get(name))
    touched.clear()
    id = ''
    clip = null
  }
  return {
    get id() {
      return id
    },
    stop,
    play(next) {
      stop()
      id = next
      t = 0
      loadEmotes().then((all) => {
        if (id !== next) return
        clip = all.get(next)?.clip ?? null
        if (!clip) id = '' // unknown id: ignore quietly
      })
    },
    update(dt) {
      if (!clip) return
      t += dt
      if (!clip.loop && t > clip.len) return stop()
      const time = clip.loop && clip.len > 0 ? t % clip.len : t
      const weight = Math.min(1, t / BLEND)
      try {
        for (const [name, keys] of Object.entries(clip.tracks)) {
          const base = bind.get(name)
          if (!base || !keys.length) continue
          const [x, y, z] = sample(keys, time)
          q.setFromEuler(euler.set(x * DEG, y * DEG, z * DEG, 'XYZ')).premultiply(base)
          root.nodes[name].quaternion.slerp(q, weight)
          touched.add(name)
        }
      } catch {
        stop() // a malformed clip
      }
    },
  }
}

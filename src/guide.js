// The objective guide: a line of glowing chevrons on the ground from the
// player toward the current target, scrolling forward, fading in at the
// player's feet and out at the target. One InstancedMesh, no allocations.
import { Color, DynamicDrawUsage, ExtrudeGeometry, InstancedMesh, MeshBasicMaterial, Object3D, Shape } from 'three'

const MAX = 28
const GAP = 1.9

export function createGuide(scene) {
  const s = new Shape()
  s.moveTo(-0.55, -0.2)
  s.lineTo(0, 0.3)
  s.lineTo(0.55, -0.2)
  s.lineTo(0.55, -0.48)
  s.lineTo(0, 0.02)
  s.lineTo(-0.55, -0.48)
  s.closePath()
  const geo = new ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: false })
  geo.rotateX(-Math.PI / 2) // flat on the ground, pointing -Z in local space
  const mat = new MeshBasicMaterial({ color: '#ffd23a', transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false })
  const mesh = new InstancedMesh(geo, mat, MAX)
  mesh.instanceMatrix.setUsage(DynamicDrawUsage)
  mesh.frustumCulled = false
  mesh.renderOrder = 3
  scene.add(mesh)
  const dummy = new Object3D()
  const col = new Color()
  for (let i = 0; i < MAX; i++) mesh.setColorAt(i, col.set('#ffffff'))
  let offset = 0

  return {
    // from: player feet, to: target (or null to hide).
    update(dt, from, to) {
      if (!to) {
        mesh.count = 0
        return
      }
      const dx = to.x - from.x
      const dz = to.z - from.z
      const len = Math.hypot(dx, dz)
      if (len < 5) {
        mesh.count = 0
        return
      }
      offset = (offset + dt * 2.4) % GAP
      const ux = dx / len
      const uz = dz / len
      const yaw = Math.atan2(-ux, -uz)
      const usable = len - 3
      let n = 0
      for (let d = 1.2 + offset; d < usable && n < MAX; d += GAP) {
        const fade = Math.min(1, (d - 1) / 2, (usable - d) / 3)
        const s = 0.4 + 0.6 * Math.max(0, fade)
        dummy.position.set(from.x + ux * d, 0.12 + Math.max(from.y, 0) * 0.0, from.z + uz * d)
        dummy.rotation.set(0, yaw, 0)
        dummy.scale.set(s, 1, s)
        dummy.updateMatrix()
        mesh.setMatrixAt(n, dummy.matrix)
        mesh.setColorAt(n, col.setRGB(1, 1, 1).multiplyScalar(Math.max(0.15, fade)))
        n++
      }
      mesh.count = n
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    },
  }
}

// Puts a knife in a character's right hand and poses the arm: a relaxed
// forward hold while walking, and a wind-up + chop for slicing. Works on
// both player.glb and the procedural fallback (which has no elbow bone).
import { Matrix4, Quaternion, Vector3 } from 'three'

const HOLD_TILT = 0.85 // radians the blade points up from horizontal

// Attaches `knife` (built in metres, blade along +Y, edge along +X) to `root`'s
// right hand. Call while the rig is in its bind pose (right after it is built).
export function attachKnife(root, knife, size = 1) {
  const elbow = root.nodes?.ArmR2
  const shoulder = root.nodes?.ArmR1
  const bone = elbow ?? shoulder
  if (!bone) return null
  root.updateMatrixWorld(true)
  const rootInv = new Matrix4().copy(root.matrixWorld).invert()
  const sPos = new Vector3().setFromMatrixPosition(shoulder.matrixWorld).applyMatrix4(rootInv)
  let hand
  if (elbow) {
    const ePos = new Vector3().setFromMatrixPosition(elbow.matrixWorld).applyMatrix4(rootInv)
    hand = ePos.clone().add(ePos.clone().sub(sPos).multiplyScalar(0.95))
  } else hand = sPos.clone().add(new Vector3(0, -2.25, 0.1))
  hand.z += 0.35 // in front of the fist
  // Knife axes in character space: blade forward and up, edge down.
  const a = HOLD_TILT
  const D = new Vector3(0, Math.sin(a), Math.cos(a))
  const E = new Vector3(0, -Math.cos(a), Math.sin(a))
  const Z = new Vector3().crossVectors(E, D)
  const qChar = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(E, D, Z))
  const rootQ = root.getWorldQuaternion(new Quaternion())
  const boneQ = bone.getWorldQuaternion(new Quaternion())
  const boneRel = rootQ.clone().invert().multiply(boneQ)
  const worldScale = bone.getWorldScale(new Vector3()).x
  bone.add(knife)
  knife.position.copy(bone.worldToLocal(hand.clone().applyMatrix4(root.matrixWorld)))
  knife.quaternion.copy(boneRel.invert().multiply(qChar))
  knife.scale.setScalar(size / worldScale)
  return knife
}

// Arm pose layer for animator.overlay. ctl.swing: seconds left of a swing (set > 0 to swing).
// Optional ctl.inspect / headX / headY: see the end of the overlay.
export function armOverlay(ctl) {
  const SWING = 0.5
  return (out, dt) => {
    let shoulderX = -0.7
    let elbowX = 0.75
    let twist = 0
    if (ctl.swing > 0) {
      ctl.swing = Math.max(0, ctl.swing - dt)
      const p = 1 - ctl.swing / SWING
      if (p < 0.35) {
        const k = p / 0.35
        shoulderX = -0.7 - k * 2.15
        elbowX = 0.75 + k * 0.3
        twist = k * 0.3
      } else if (p < 0.6) {
        const k = (p - 0.35) / 0.25
        shoulderX = -2.85 + k * 2.7
        elbowX = 1.05 - k * 0.9
        twist = 0.3 - k * 0.5
      } else {
        const k = (p - 0.6) / 0.4
        shoulderX = -0.15 - k * 0.55
        elbowX = 0.15 + k * 0.6
        twist = -0.2 + k * 0.2
      }
    }
    // Heating (game.js): ctl.heat 0..1 holds the knife straight out into the fire, with a
    // small jiggle as if turning it in the flames. A swing still wins over it.
    const h = ctl.swing > 0 ? 0 : ctl.heat ?? 0
    if (h > 0) {
      ctl.heatT = (ctl.heatT ?? 0) + dt
      const jig = Math.sin(ctl.heatT * 9) * 0.06 + Math.sin(ctl.heatT * 3.1) * 0.05
      shoulderX += (-1.25 + jig - shoulderX) * h
      elbowX += (0.2 - elbowX) * h
      twist += (-0.18 + Math.sin(ctl.heatT * 2.3) * 0.05 - twist) * h
    }
    // Cinematic extras (the intro): ctl.inspect 0..1 raises the knife to look at it,
    // ctl.headX / headY turn the head (+x looks down, +y turns to the character's left).
    const k = ctl.inspect ?? 0
    if (k > 0) {
      shoulderX += (-1.45 - shoulderX) * k
      elbowX += (1.5 - elbowX) * k
    }
    out.set('ArmR1', shoulderX, 0, -0.12 - k * 0.35)
    out.set('ArmR2', elbowX)
    out.add('Spine2', 0, twist, 0)
    if (ctl.headX || ctl.headY) out.add('Neck1', ctl.headX ?? 0, ctl.headY ?? 0, 0)
  }
}
export const SWING_TIME = 0.5

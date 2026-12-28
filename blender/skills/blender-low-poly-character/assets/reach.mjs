// Two-bone IK for a rigidly held prop or foot. Three.js, unit scale, world-space inputs.
import {Vector3, Quaternion, MathUtils} from 'three';

const pos = bone => bone.getWorldPosition(new Vector3());
const rot = bone => bone.getWorldQuaternion(new Quaternion()).normalize();

function setWorld(bone, rotation) {
  bone.quaternion.copy(rot(bone.parent).invert().multiply(rotation)).normalize();
  bone.updateWorldMatrix(true, false);
}

// tip = wrist or ankle. pole is a direction, not a point. Call after sampling the clip.
// Returns remaining distance. Deal with unreachable goals by moving the body or pivoting the prop.
export function reach(tip, goal, rotation, pole = null) {
  const mid = tip.parent, top = mid.parent;
  const start = pos(top), joint = pos(mid), end = pos(tip);
  const a = start.distanceTo(joint), b = joint.distanceTo(end);
  const axis = goal.clone().sub(start);
  const epsilon = 1e-6;
  if (Math.min(a,b) <= epsilon || axis.length() <= epsilon) throw Error('Degenerate IK chain or goal');
  const d = MathUtils.clamp(axis.length(), Math.abs(a-b) + epsilon, a+b - epsilon);
  axis.normalize();
  const lateral = pole ? pole.clone() : joint.clone().sub(start);
  lateral.addScaledVector(axis, -lateral.dot(axis));
  if (lateral.lengthSq() < 1e-9) {
    if (Math.abs(axis.z) < 0.9) lateral.set(0,0,1);
    else lateral.set(1,0,0);
    lateral.addScaledVector(axis, -lateral.dot(axis));
  }
  const along = (a*a + d*d - b*b) / (2*d);
  const height = Math.sqrt(Math.max(0, a*a - along*along));
  const desired = axis.clone().multiplyScalar(along).addScaledVector(lateral.normalize(), height);
  const turn = new Quaternion().setFromUnitVectors(joint.sub(start).normalize(), desired.normalize());
  setWorld(top, turn.multiply(rot(top)));
  const pivot = pos(mid);
  const bend = new Quaternion().setFromUnitVectors(
    pos(tip).sub(pivot).normalize(), goal.clone().sub(pivot).normalize());
  setWorld(mid, bend.multiply(rot(mid)));
  setWorld(tip, rotation);
  return pos(tip).distanceTo(goal);
}

/**
 * Auto motion within a shot (#2328): the view the author framed is the first
 * frame, and the camera moves on slowly from there, a little, then holds. Pure
 * math: which moves suit a view, where each one ends, and the camera at any
 * moment of it. Design: docs/shots.md, "Motion within a shot".
 *
 * shot.motion = { move, distance }, left out when off. `distance` (metres to
 * the subject) scales the move. Both are chosen while editing, so every
 * visitor sees the same move however much of the scene has loaded.
 */
import * as THREE from 'three';
import { DEFAULT_FOV_DEGREES } from './scene-camera-pose.js';

/** From the start of the glide to standing still at the end of the move. */
export const MOTION_MS = 8000;

export const MOVES = [
  'push',
  'slide-left',
  'slide-right',
  'arc-left',
  'arc-right',
  'pull'
];

// How far a move travels, as a share of the distance to the subject.
const PUSH = 0.2;
const PULL = 0.15;
const SLIDE = 0.15;
const ARC_RADIANS = THREE.MathUtils.degToRad(12);

const STEEP_DOWN = THREE.MathUtils.degToRad(-60);
const LOOKING_DOWN = THREE.MathUtils.degToRad(-15);

const UP = new THREE.Vector3(0, 1, 0);

const quaternionOf = ({ x, y, z }) =>
  new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'XYZ'));

const forwardOf = (quaternion) =>
  new THREE.Vector3(0, 0, -1).applyQuaternion(quaternion);

/** The shot's motion if this version can play it, else null. */
export function motionOf(shot) {
  const motion = shot?.motion;
  return MOVES.includes(motion?.move) && motion.distance > 0 ? motion : null;
}

/**
 * Every move, the best for this view first.
 * `depths`: metres to what is seen at the center, left and right of the view;
 * Infinity for open sky.
 */
export function rankMoves(cameraState, { center, left, right }) {
  const pitch = Math.asin(
    THREE.MathUtils.clamp(
      forwardOf(quaternionOf(cameraState.rotation)).y,
      -1,
      1
    )
  );
  let first;
  if (pitch < STEEP_DOWN) {
    first = ['push', 'pull'];
  } else if (pitch < LOOKING_DOWN) {
    first = ['arc-left', 'arc-right', 'push'];
  } else if (center === Infinity || Math.max(left, right) < center * 0.6) {
    // Open ahead, or both sides nearer than the middle: along a street. One
    // side alone may be a parked truck.
    first = ['push', 'slide-left', 'slide-right'];
  } else {
    // Facing something. Go away from the nearer foreground, which passes
    // through the picture and does not fill it.
    first =
      left < right
        ? ['slide-right', 'slide-left', 'push']
        : ['slide-left', 'slide-right', 'push'];
  }
  return [...first, ...MOVES.filter((move) => !first.includes(move))];
}

/** Where a move that starts on the framed view ends: { position, quaternion }. */
export function motionEnd(cameraState, { move, distance }) {
  const { x, y, z } = cameraState.position;
  const position = new THREE.Vector3(x, y, z);
  const quaternion = quaternionOf(cameraState.rotation);
  const forward = forwardOf(quaternion);
  const side = move.endsWith('left') ? -1 : 1;
  if (move === 'push') position.addScaledVector(forward, distance * PUSH);
  if (move === 'pull') position.addScaledVector(forward, -distance * PULL);
  if (move.startsWith('slide')) {
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(quaternion);
    position.addScaledVector(right, side * distance * SLIDE);
  }
  if (move.startsWith('arc')) {
    const subject = position.clone().addScaledVector(forward, distance);
    const turn = new THREE.Quaternion().setFromAxisAngle(
      UP,
      side * ARC_RADIANS
    );
    position.sub(subject).applyQuaternion(turn).add(subject);
    quaternion.premultiply(turn);
  }
  return { position, quaternion };
}

// Speed up gently, go steadily, slow to a stop. Shares of the whole.
const STEADY_FROM = 0.12;
const STEADY_UNTIL = 0.55;
function progress(t) {
  const speed = 2 / (1 + STEADY_UNTIL - STEADY_FROM);
  const early = Math.min(t, STEADY_FROM);
  const late = Math.max(0, t - STEADY_UNTIL);
  return (
    speed *
    ((early * early) / (2 * STEADY_FROM) +
      (t - early) -
      (late * late) / (2 * (1 - STEADY_UNTIL)))
  );
}

/** The glide to the framed view: longer from further away, 1 to 2.5 s. */
export const arrivalMs = (metres) => Math.min(2500, 1000 + metres * 15);

/**
 * The camera over a whole shot: from wherever it is now to the framed view and
 * on into the move, without stopping between the two. A camera already on the
 * framed view just moves on: it must never swing away and come back, which
 * makes people sick.
 *
 * `from`: { position, quaternion, fov }. Returns pose(t) for t from 0 to 1,
 * in the same shape; the object is reused.
 */
export function createShotMotion(from, cameraState, motion) {
  const { x, y, z } = cameraState.position;
  const startPosition = new THREE.Vector3(x, y, z);
  const startQuaternion = quaternionOf(cameraState.rotation);
  const end = motionEnd(cameraState, motion);
  const fov = cameraState.zoom || DEFAULT_FOV_DEGREES;
  const fromPosition = from.position.clone();
  const fromQuaternion = from.quaternion.clone();
  const fromFov = from.fov;
  const arrival = arrivalMs(fromPosition.distanceTo(startPosition)) / MOTION_MS;
  const out = {
    position: new THREE.Vector3(),
    quaternion: new THREE.Quaternion(),
    fov
  };
  return (t) => {
    const along = progress(t);
    out.position.lerpVectors(startPosition, end.position, along);
    out.quaternion.slerpQuaternions(startQuaternion, end.quaternion, along);
    out.fov = fov;
    const arrived = THREE.MathUtils.smootherstep(t, 0, arrival);
    if (arrived < 1) {
      out.position.lerpVectors(fromPosition, out.position, arrived);
      out.quaternion.slerp(fromQuaternion, 1 - arrived);
      out.fov = THREE.MathUtils.lerp(fromFov, fov, arrived);
    }
    return out;
  };
}

/* global AFRAME */
/**
 * Choose a shot's Auto motion (#2328) by looking at the scene: how far things
 * are, and whether anything stands where the move would start. No AI.
 */
import * as THREE from 'three';
import { motionStart, rankMoves } from '@/tested/shot-motion.js';
import { snapshotLookDistance } from '../nav-experimental/navMath.js';

const MIN_DISTANCE = 2;
const MAX_DISTANCE = 2000;
// Room to keep between the start of a move and whatever is behind it.
const CLEARANCE = 0.5;

function isScenery({ object }) {
  const materials = [object.material].flat();
  if (!materials.some((m) => m && m.visible !== false)) return false;
  for (let node = object; node; node = node.parent) {
    if (!node.visible) return false;
    if (node.el?.id === 'environment') return false; // the sky
  }
  return true;
}

function depthAlong(raycaster, far) {
  raycaster.near = 0;
  raycaster.far = far;
  const root = AFRAME.scenes[0].object3D;
  return (
    raycaster.intersectObject(root, true).find(isScenery)?.distance ?? Infinity
  );
}

function isClear(position, start) {
  const path = start.clone().sub(position);
  const length = path.length();
  const raycaster = new THREE.Raycaster(position, path.normalize());
  return depthAlong(raycaster, length + CLEARANCE) === Infinity;
}

/**
 * The motion for a view (`camera` is posed there), or null when no move has
 * room. `after` skips to the
 * one following that move ("Try another"); `move` asks for one in particular.
 */
export function planMotion(cameraState, camera, { after, move } = {}) {
  const raycaster = new THREE.Raycaster();
  // The middle one of three, from the center up: a car or a sign in front
  // must not pass for the subject.
  const depthAt = (x) =>
    [0, 0.25, 0.5]
      .map((y) => {
        raycaster.setFromCamera(new THREE.Vector2(x, y), camera);
        return depthAlong(raycaster, MAX_DISTANCE);
      })
      .sort((a, b) => a - b)[1];
  const depths = {
    center: depthAt(0),
    left: depthAt(-0.6),
    right: depthAt(0.6)
  };
  const { y: forwardY } = camera.getWorldDirection(new THREE.Vector3());
  const subject = THREE.MathUtils.clamp(
    depths.center === Infinity
      ? snapshotLookDistance(cameraState.position.y, forwardY)
      : depths.center,
    MIN_DISTANCE,
    MAX_DISTANCE
  );

  let moves = move ? [move] : rankMoves(cameraState, depths);
  const skip = moves.indexOf(after) + 1;
  moves = [...moves.slice(skip), ...moves.slice(0, skip)];
  for (const candidate of moves) {
    // Half the distance is half the move, for where the full one is blocked.
    for (const share of [1, 0.5]) {
      const motion = {
        move: candidate,
        distance: Math.round(subject * share * 100) / 100
      };
      const { position } = motionStart(cameraState, motion);
      if (isClear(camera.position, position)) return motion;
    }
  }
  return null;
}

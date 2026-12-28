/* global describe, it */
import assert from 'node:assert';
import * as THREE from 'three';
import {
  MOTION_MS,
  MOVES,
  arrivalMs,
  createShotMotion,
  motionOf,
  motionStart,
  rankMoves
} from '../../src/tested/shot-motion.js';

const view = (pitchDeg = 0, x = 0) => ({
  position: { x, y: 2, z: 0 },
  rotation: { x: THREE.MathUtils.degToRad(pitchDeg), y: 0, z: 0 },
  zoom: 40
});
const best = (pitch, center, left, right) =>
  rankMoves(view(pitch), { center, left, right })[0];
const camera = (x) => ({
  position: new THREE.Vector3(x, 2, 0),
  quaternion: new THREE.Quaternion(),
  fov: 60
});

describe('shot-motion', () => {
  it('picks a move that suits the view', () => {
    assert.equal(best(-85, 50, 50, 50), 'push');
    assert.equal(best(-35, 50, 50, 50), 'arc-left');
    assert.equal(best(0, Infinity, 8, 9), 'push'); // along a street
    assert.equal(best(0, 20, 19, 25), 'slide-right'); // facing a building
    assert.equal(best(0, 20, 25, 19), 'slide-left');
    assert.equal(best(0, 20, 21, 6), 'slide-left'); // a truck on one side
    assert.equal(best(0, 60, 9, 8), 'push'); // a street with an end
    assert.deepEqual(
      rankMoves(view(), { center: 9, left: 9, right: 9 }).sort(),
      [...MOVES].sort()
    );
  });

  it('keeps the subject in the middle of an arc, at the same distance', () => {
    const { position, quaternion } = motionStart(view(), {
      move: 'arc-left',
      distance: 50
    });
    const subject = new THREE.Vector3(0, 2, -50);
    assert.ok(position.x > 1);
    assert.ok(Math.abs(position.distanceTo(subject) - 50) < 1e-6);
    const aim = new THREE.Vector3(0, 0, -1).applyQuaternion(quaternion);
    assert.ok(aim.angleTo(subject.sub(position)) < 1e-6);
  });

  it('starts at the camera and ends exactly on the framed view', () => {
    for (const move of MOVES) {
      const pose = createShotMotion(camera(-20), view(-10, 5), {
        move,
        distance: 40
      });
      assert.deepEqual(pose(0).position.toArray(), [-20, 2, 0]);
      assert.equal(pose(0).fov, 60);
      const end = pose(1);
      assert.ok(end.position.distanceTo(new THREE.Vector3(5, 2, 0)) < 1e-9);
      assert.equal(end.fov, 40);
    }
  });

  it('does not stop between the glide and the move, and settles gently', () => {
    const pose = createShotMotion(camera(-20), view(0, 0), {
      move: 'slide-right',
      distance: 40
    });
    const step = 1 / 480;
    const speed = (t) =>
      pose(t + step)
        .position.clone()
        .distanceTo(pose(t).position.clone()) / step;
    const arrived = arrivalMs(16) / MOTION_MS;
    assert.ok(speed(arrived) > 0.9 * speed(arrived + 0.1));
    assert.ok(speed(1 - step) < 0.05 * speed(0.4));
  });

  it('ignores a motion it cannot play', () => {
    assert.equal(motionOf({ motion: { move: 'crane', distance: 5 } }), null);
    assert.equal(motionOf({ motion: { move: 'push' } }), null);
    assert.equal(motionOf({}), null);
  });
});

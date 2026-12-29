/* global describe, it */
import assert from 'node:assert';
import * as THREE from 'three';
import {
  MOTION_MS,
  MOVES,
  arrivalMs,
  createShotMotion,
  motionOf,
  motionEnd,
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
    const { position, quaternion } = motionEnd(view(), {
      move: 'arc-left',
      distance: 50
    });
    const subject = new THREE.Vector3(0, 2, -50);
    assert.ok(position.x < -1);
    assert.ok(Math.abs(position.distanceTo(subject) - 50) < 1e-6);
    const aim = new THREE.Vector3(0, 0, -1).applyQuaternion(quaternion);
    assert.ok(aim.angleTo(subject.sub(position)) < 1e-6);
  });

  it('goes from the camera to the end of the move, at the shot lens', () => {
    for (const move of MOVES) {
      const motion = { move, distance: 40 };
      const pose = createShotMotion(camera(-20), view(-10, 5), motion);
      assert.deepEqual(pose(0).position.toArray(), [-20, 2, 0]);
      assert.equal(pose(0).fov, 60);
      const end = motionEnd(view(-10, 5), motion);
      assert.ok(pose(1).position.distanceTo(end.position) < 1e-9);
      assert.equal(pose(1).fov, 40);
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
    const arrived = arrivalMs(20) / MOTION_MS;
    for (let t = 0.02; t < 0.5; t += 0.01) {
      assert.ok(speed(t) > 0.4 * speed(0.45), `slow at ${t}`);
    }
    assert.ok(speed(arrived) < 2 * speed(0.45));
    assert.ok(speed(1 - step) < 0.05 * speed(0.4));
  });

  it('moves on from the framed view without turning back or rushing', () => {
    for (const move of MOVES) {
      const pose = createShotMotion(camera(0), view(), { move, distance: 50 });
      const from = new THREE.Vector3(0, 2, 0);
      let off = 0;
      let fastest = 0;
      for (let i = 0; i <= 100; i++) {
        const now = pose(i / 100).position.distanceTo(from);
        assert.ok(now >= off - 1e-9, `${move} turns back`);
        fastest = Math.max(fastest, now - off);
        off = now;
      }
      assert.ok(off > 4);
      assert.ok(fastest < off * 0.017, `${move} rushes`);
    }
  });

  it('ignores a motion it cannot play', () => {
    assert.equal(motionOf({ motion: { move: 'crane', distance: 5 } }), null);
    assert.equal(motionOf({ motion: { move: 'push' } }), null);
    assert.equal(motionOf({}), null);
  });
});

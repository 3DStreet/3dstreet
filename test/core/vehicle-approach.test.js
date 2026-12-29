/* global describe, it */
import assert from 'node:assert';
import * as THREE from 'three';
import {
  HELI_CHASE,
  chaseView,
  createApproach,
  topDownView
} from '../../src/tested/vehicle-approach.js';

const spawn = { x: 10, y: 2, z: -5 };
const view = { ...chaseView(spawn, 0, HELI_CHASE), fov: 80 };
function cameraAt(x, y, z, look = [10, 2, -5]) {
  const camera = new THREE.PerspectiveCamera(50);
  camera.position.set(x, y, z);
  camera.lookAt(...look);
  return camera;
}

describe('vehicle-approach', () => {
  it('ends behind a vehicle, whichever way it faces', () => {
    assert.deepEqual(view.position.toArray(), [10, 10, 19]); // nose to -Z
    const left = chaseView(spawn, Math.PI / 2, HELI_CHASE); // nose to -X
    assert.ok(left.position.distanceTo(new THREE.Vector3(34, 10, -5)) < 1e-9);
  });

  it('starts at the camera and lands exactly on the chase view', () => {
    const camera = cameraAt(80, 60, 90, [70, 0, 0]);
    const { pose } = createApproach(camera, view);
    assert.ok(pose(0).position.distanceTo(camera.position) < 1e-9);
    assert.ok(pose(0).quaternion.angleTo(camera.quaternion) < 1e-6);
    const end = pose(1);
    assert.ok(end.position.distanceTo(view.position) < 1e-6);
    const aim = view.lookAt.clone().sub(view.position);
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(end.quaternion);
    assert.ok(forward.angleTo(aim) < 1e-6);
    assert.equal(end.fov, 80);
  });

  it('ends straight above a car, north up, without a last-moment spin', () => {
    const down = { ...topDownView(spawn), fov: 80 };
    const { ms, pose } = createApproach(cameraAt(2, 6, -33), down);
    const end = pose(1).quaternion.clone();
    assert.ok(pose(1).position.distanceTo(down.position) < 1e-6);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(end);
    assert.ok(up.angleTo(new THREE.Vector3(0, 0, -1)) < 1e-3);
    for (let i = 1, last = pose(0).quaternion.clone(); i <= 200; i++) {
      const now = pose(i / 200).quaternion;
      const speed = (last.angleTo(now) * 57.3) / (ms / 200000);
      assert.ok(speed < 90, `${speed} at ${i}`);
      last.copy(now);
    }
  });

  it('goes round the vehicle, never through it, without whipping', () => {
    for (const from of [
      cameraAt(10, 3, -30), // its nose
      cameraAt(10.1, 90, -5.1), // straight above
      cameraAt(-200, 120, -260),
      cameraAt(14, 10, 20)
    ]) {
      const { ms, pose } = createApproach(from, view);
      assert.ok(ms >= 1500 && ms <= 4500);
      const start = from.position.distanceTo(view.lookAt);
      const before = new THREE.Quaternion().copy(from.quaternion);
      for (let i = 1; i <= 200; i++) {
        const now = pose(i / 200);
        assert.ok(
          now.position.distanceTo(view.lookAt) > Math.min(start, 24) - 1
        );
        const degreesPerSecond =
          THREE.MathUtils.radToDeg(before.angleTo(now.quaternion)) /
          (ms / 200000);
        assert.ok(degreesPerSecond < 90, `${degreesPerSecond} at ${i}`);
        before.copy(now.quaternion);
      }
    }
  });
});

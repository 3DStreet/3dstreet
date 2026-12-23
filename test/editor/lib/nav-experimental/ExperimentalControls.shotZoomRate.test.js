// Toolbar zoom after returning to a stored pose (#2280). The +/- buttons step
// by a fraction of the distance to `center`, so a shot high above a city needs
// a center at the scale of that view, not one 30 m ahead of the camera.
import { describe, it, expect, beforeAll, beforeEach, afterEach } from 'vitest';
import * as H from './_harness.js';
import { snapshotLookDistance } from '../../../../src/editor/lib/nav-experimental/navMath.js';

let Controls;
beforeAll(async () => {
  Controls = await H.loadControls();
  H.useControlsClass(Controls);
});
beforeEach(() => {
  H.stubClock();
  H.clearSceneGlobals();
});
afterEach(() => H.teardownAll());

function rig() {
  const cam = H.makePerspectiveCam({ pos: [0, 15, 30], lookAt: [0, 1.6, 0] });
  const c = H.makeControls({ camera: cam, scene: H.groundPlaneScene() });
  c.center.set(0, 1.6, 0);
  return { cam, c };
}

function zoomStep({ cam, c }, sign) {
  const before = cam.position.clone();
  c._transition.zoomActionBar(sign);
  return cam.position.distanceTo(before);
}

describe('toolbar zoom rate at a stored aerial pose', () => {
  for (const [door, go, ms] of [
    ['focusCameraState', (c, s) => c.focusCameraState(s), 1000],
    ['newSceneCameraZoom', (c, s) => c.newSceneCameraZoom(s), 3000]
  ]) {
    it(`${door}: matches the rate of zooming out there by hand`, () => {
      const r = rig();
      while (r.cam.position.y < 2000) zoomStep(r, 1);
      const { x, y, z } = r.cam.position;
      const { x: rx, y: ry, z: rz } = r.cam.rotation;
      const state = {
        position: { x, y, z },
        rotation: { x: rx, y: ry, z: rz },
        zoom: r.cam.fov
      };
      const byHand = zoomStep(r, -1);

      const back = rig();
      go(back.c, state);
      H.tickAll(back.c, 16, Math.ceil(ms / 16) + 2);
      expect(back.cam.position.y).toBeCloseTo(y, 3);
      const returned = zoomStep(back, -1);
      expect(returned / byHand).toBeGreaterThan(0.9);
      expect(returned / byHand).toBeLessThan(1.1);
    });
  }
});

describe('snapshotLookDistance', () => {
  it('reaches the ground from any height at working tilts', () => {
    expect(snapshotLookDistance(15, -0.5)).toBeCloseTo(30);
    expect(snapshotLookDistance(2000, -0.5)).toBeCloseTo(4000);
    expect(snapshotLookDistance(9000, -1)).toBeCloseTo(9000);
  });

  it('scales with height when the view misses the ground', () => {
    expect(snapshotLookDistance(2000, 0)).toBe(2000);
    expect(snapshotLookDistance(2000, 0.3)).toBe(2000);
    expect(snapshotLookDistance(2000, -0.01)).toBe(2000);
  });

  it('stays short at street level', () => {
    expect(snapshotLookDistance(1.6, 0)).toBe(30);
    expect(snapshotLookDistance(1.6, 0.2)).toBe(30);
    expect(snapshotLookDistance(2, -0.0015)).toBe(30);
    expect(snapshotLookDistance(-5, -0.5)).toBe(30);
  });
});

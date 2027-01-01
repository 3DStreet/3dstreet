// #2345: buildings between the camera and what the user is looking at must not
// trap the camera. Orbiting into one keeps the pivot and leaves the camera
// where the drag ended; zooming passes through instead of slowing to nothing
// at the wall. The ground is never passed through.
import { describe, it, expect, beforeAll, beforeEach, afterEach } from 'vitest';
import * as H from './_harness.js';
import { ZOOM_PER_WHEEL_TICK } from '../../../../src/editor/lib/nav-experimental/constants.js';

const { THREE } = H;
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

const KINDS = {
  'Google 3D Tiles': { id: 'google3d', attrs: {} },
  '2.5D Buildings': { attrs: { 'osm-buildings': '' } },
  'a sign': { attrs: { mixin: 'sign' } }
};

function setup({
  kind = 'Google 3D Tiles',
  building,
  pos,
  lookAt = [0, 0, 0],
  side = THREE.DoubleSide
}) {
  const scene = H.representativeScene({
    groundY: 0,
    groundSize: 4000,
    scatter: null,
    building
  });
  if (building) {
    const box = scene.object3D.children[1];
    const { id, attrs } = KINDS[kind];
    box.el = {
      id,
      hasAttribute: (n) => n in attrs,
      getAttribute: (n) => attrs[n]
    };
    box.material.side = side;
  }
  const cam = H.makePerspectiveCam({ pos, lookAt });
  const dom = H.makeDomElement();
  const rect = dom.getBoundingClientRect();
  const at = {
    clientX: rect.left + rect.width / 2,
    clientY: rect.top + rect.height / 2
  };
  const c = H.makeControls({ camera: cam, dom, scene });
  H.tickInput(c);
  return { c, cam, at };
}

const pivotOf = (c) => c._latch.get('center');

function orbit({ c, at }, dx, dy = 0) {
  H.mouseDown(c, { ...at, button: 2 });
  const pivot = pivotOf(c).clone();
  for (let i = 1; i <= 20; i++) {
    H.mouseMove(c, {
      clientX: at.clientX + (dx * i) / 20,
      clientY: at.clientY + (dy * i) / 20
    });
    H.tickAll(c);
  }
  H.mouseUp(c);
  return pivot;
}

function zoom({ c, at }, ticks) {
  for (let i = 0; i < ticks; i++) {
    H.wheel(c, { dy: ticks > 0 ? -100 : 100, ...at });
    H.tickAll(c);
  }
}

const QUARTER_TURN_PX = Math.PI / 2 / 0.0035;
// 40 m wide, 150 m tall, a quarter turn from the start pose.
const TOWER = { cx: -90, cz: 0, width: 40, depth: 40, base: 0, height: 150 };
const START = [0, 61, 90];

describe('orbiting into a building (#2345)', () => {
  for (const [name, side] of [
    ['solid from both sides', THREE.DoubleSide],
    ['one-sided', THREE.FrontSide]
  ]) {
    it(`leaves the camera where the drag ended, same pivot next time (${name})`, () => {
      const s = setup({ building: TOWER, pos: START, side });
      const first = orbit(s, QUARTER_TURN_PX);
      const inside = s.cam.position.clone();
      expect(inside.x).toBeCloseTo(-90, 0);

      H.tickAll(s.c, 16, 100);
      expect(s.cam.position.distanceTo(inside)).toBeLessThan(1e-6);

      expect(orbit(s, 100).distanceTo(first)).toBeLessThan(0.5);
    });
  }

  it('keeps the pivot when the building is in the way but not around the camera', () => {
    const s = setup({
      building: { ...TOWER, cx: -60, width: 20 },
      pos: START
    });
    const first = orbit(s, QUARTER_TURN_PX);
    expect(orbit(s, 100).distanceTo(first)).toBeLessThan(0.5);
  });

  it('pans inside at close to the speed of a clear view', () => {
    const moved = (building) => {
      const s = setup({ building, pos: START });
      orbit(s, QUARTER_TURN_PX);
      const before = s.cam.position.clone();
      H.mouseDown(s.c, { ...s.at, button: 0 });
      H.mouseMove(s.c, { ...s.at, clientX: s.at.clientX + 100 });
      H.mouseUp(s.c);
      return s.cam.position.distanceTo(before);
    };
    const clear = moved(null);
    expect(moved(TOWER)).toBeGreaterThan(clear * 0.8);
    expect(moved(TOWER)).toBeLessThan(clear * 1.2);
  });

  it('zooms inside at close to the speed of a clear view', () => {
    const moved = (building) => {
      const s = setup({ building, pos: START });
      orbit(s, QUARTER_TURN_PX);
      const before = s.cam.position.clone();
      zoom(s, 5);
      return s.cam.position.distanceTo(before);
    };
    const clear = moved(null);
    expect(moved(TOWER)).toBeGreaterThan(clear * 0.8);
    expect(moved(TOWER)).toBeLessThan(clear * 1.2);
  });

  it('picks a new pivot after panning away outside', () => {
    const s = setup({
      building: { ...TOWER, cx: -60, width: 20 },
      pos: START
    });
    const first = orbit(s, QUARTER_TURN_PX);
    H.mouseDown(s.c, { ...s.at, button: 0 });
    H.mouseMove(s.c, { ...s.at, clientX: s.at.clientX + 60 });
    H.mouseUp(s.c);
    expect(orbit(s, 100).distanceTo(first)).toBeGreaterThan(5);
  });
});

describe('zooming in with a building in the way (#2345)', () => {
  // 30 m deep building between the camera and the ground at the origin.
  const WALL = { cx: 0, cz: 50, width: 60, depth: 30, base: 0, height: 60 };
  const POS = [0, 40, 100];

  for (const kind of ['Google 3D Tiles', '2.5D Buildings']) {
    it(`comes out the far side of ${kind}`, () => {
      const s = setup({ kind, building: WALL, pos: POS });
      zoom(s, 40);
      expect(s.cam.position.z).toBeLessThan(35);
      expect(s.cam.position.y).toBeGreaterThan(0);
    });
  }

  it('goes at the speed of a selected object behind it', () => {
    const rate = (building) => {
      const s = setup({ building, pos: POS });
      const object3D = new THREE.Object3D();
      object3D.updateMatrixWorld();
      globalThis.AFRAME = {
        INSPECTOR: {
          selectedEntity: {
            object3D,
            isConnected: true,
            hasAttribute: () => false
          }
        }
      };
      const before = s.cam.position.clone();
      zoom(s, 1);
      return s.cam.position.distanceTo(before);
    };
    expect(rate(WALL)).toBeCloseTo(rate(null), 1);
  });

  it('still slows down on small objects', () => {
    const s = setup({ kind: 'a sign', building: WALL, pos: POS });
    zoom(s, 40);
    expect(s.cam.position.z).toBeGreaterThan(65);
  });

  it('never passes through Google 3D ground', () => {
    // A wide, low slab: its top is the ground as far as the camera can see.
    const s = setup({
      building: { cx: 0, cz: 0, width: 3000, depth: 3000, base: 4, height: 1 },
      pos: [0, 40, 40],
      lookAt: [0, 5, 0]
    });
    zoom(s, 60);
    expect(s.cam.position.y).toBeGreaterThan(5);
  });

  it('does not change zooming on a clear view', () => {
    const s = setup({ building: null, pos: POS });
    const before = s.cam.position.clone();
    zoom(s, 1);
    expect(s.cam.position.distanceTo(before)).toBeCloseTo(
      ZOOM_PER_WHEEL_TICK * before.length(),
      1
    );
  });
});

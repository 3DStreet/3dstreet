// Touch navigation: one finger = left mouse drag, pinch = zoom, two-finger
// drag = right mouse drag. Driven by real pointer events on the canvas.
import { describe, it, expect, beforeAll, beforeEach, afterEach } from 'vitest';
import * as H from './_harness.js';
import {
  TOUCH_SLOP_PX,
  pinchTicks
} from '../../../../src/editor/lib/nav-experimental/touchGestureController.js';
import { dollyFactorForTicks } from '../../../../src/editor/lib/nav-experimental/navMath.js';
import { ZOOM_PER_WHEEL_TICK } from '../../../../src/editor/lib/nav-experimental/constants.js';

beforeAll(async () => H.useControlsClass(await H.loadControls()));
beforeEach(() => {
  H.stubClock();
  H.clearSceneGlobals();
});
afterEach(() => H.teardownAll());

const make = () => {
  const camera = H.makePerspectiveCam({ pos: [0, 40, 40] });
  const controls = H.makeControls({ camera, scene: H.groundPlaneScene() });
  return { camera, controls };
};
const fire = (target, type, id, [clientX, clientY], extra = {}) => {
  const event = new MouseEvent(type, { clientX, clientY, bubbles: true });
  Object.assign(event, {
    pointerId: id,
    pointerType: 'touch',
    isPrimary: id === 1,
    ...extra
  });
  target.dispatchEvent(event);
};
const down = (c, id, at, extra) =>
  fire(c._domElement, 'pointerdown', id, at, extra);
const move = (id, at) => fire(window, 'pointermove', id, at);
const up = (id, at = [0, 0], type = 'pointerup') => fire(window, type, id, at);
const pose = (cam) => [...cam.position.toArray(), ...cam.quaternion.toArray()];
const expectPose = (cam, expected) =>
  pose(cam).forEach((v, i) => expect(v).toBeCloseTo(expected[i], 6));

// The pose the same drag gives with a mouse button.
function mousePose(button, from, to) {
  const { camera, controls } = make();
  H.mouseDown(controls, {
    clientX: from[0],
    clientY: from[1],
    button
  });
  H.mouseMove(controls, { clientX: to[0], clientY: to[1] });
  H.mouseUp(controls);
  return pose(camera);
}

describe('one finger', () => {
  it('moves the camera exactly as a left mouse drag does', () => {
    const { camera, controls } = make();
    down(controls, 1, [600, 400]);
    move(1, [620, 400]); // past the slop: the drag starts here
    move(1, [700, 460]);
    up(1);
    expect(controls.touchPress).toBe('gesture');
    expect(camera.position.x).toBeLessThan(0); // the ground follows the finger
    expectPose(camera, mousePose(0, [620, 400], [700, 460]));
  });

  it('a tap leaves the camera alone and stays a tap', () => {
    const { camera, controls } = make();
    const before = pose(camera);
    down(controls, 1, [600, 400]);
    move(1, [600 + TOUCH_SLOP_PX - 1, 400]);
    up(1);
    expect(pose(camera)).toEqual(before);
    expect(controls.touchPress).toBe('tap');
  });

  it('a mouse press after a touch is not a touch', () => {
    const { controls } = make();
    down(controls, 1, [600, 400]);
    up(1);
    down(controls, 9, [600, 400], { pointerType: 'mouse', isPrimary: true });
    expect(controls.touchPress).toBe(null);
  });
});

describe('two fingers', () => {
  it('spreading zooms in and closing zooms out, without turning', () => {
    for (const [from, to, closer] of [
      [50, 200, true],
      [200, 50, false]
    ]) {
      const { camera, controls } = make();
      const height = camera.position.y;
      const turn = camera.quaternion.clone();
      down(controls, 1, [640 - from, 379]);
      down(controls, 2, [640 + from, 379]);
      for (let i = 1; i <= 10; i++) {
        const half = from + ((to - from) * i) / 10;
        move(1, [640 - half, 379]);
        move(2, [640 + half, 379]);
        H.tickInput(controls);
      }
      up(1);
      up(2);
      if (closer) expect(camera.position.y).toBeLessThan(height * 0.6);
      else expect(camera.position.y).toBeGreaterThan(height * 1.5);
      expect(camera.quaternion.angleTo(turn)).toBeCloseTo(0, 6);
    }
  });

  it('a pinch scales the distance by the change in finger spread', () => {
    const factor = dollyFactorForTicks(
      pinchTicks(100, 200),
      ZOOM_PER_WHEEL_TICK
    );
    expect(factor).toBeCloseTo(0.5, 9);
  });

  it('dragging together turns the camera as a right mouse drag does', () => {
    const { camera, controls } = make();
    down(controls, 1, [500, 400]);
    down(controls, 2, [700, 400]);
    move(1, [530, 400]); // one finger alone is a pinch
    expect(controls._latch.isActive()).toBe(false);
    up(1);
    up(2);

    down(controls, 1, [500, 400]);
    down(controls, 2, [700, 400]);
    for (let d = 4; d <= 80; d += 4) {
      move(1, [500 + d, 400]);
      move(2, [700 + d, 400]);
    }
    expect(controls._latch.get('mode')).toBe('rotate');
    up(1);
    up(2);
    expect(controls._latch.isActive()).toBe(false);
    // The drag starts once the centre passes the slop, at x = 610.
    expectPose(camera, mousePose(2, [610, 400], [680, 400]));
  });

  it('dragging together orbits when one finger leads, in any direction', () => {
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ]) {
      const { controls } = make();
      down(controls, 1, [500, 400]);
      down(controls, 2, [700, 400]);
      for (let d = 12; d <= 60; d += 12) {
        move(1, [500 + dx * d, 400 + dy * d]);
        move(2, [700 + dx * (d - 6), 400 + dy * (d - 6)]);
      }
      expect(controls._latch.get('mode')).toBe('rotate');
      up(1);
      up(2);
    }
  });

  it('a pinch against a resting finger zooms without turning', () => {
    const { camera, controls } = make();
    const height = camera.position.y;
    const turn = camera.quaternion.clone();
    down(controls, 1, [500, 400]);
    down(controls, 2, [600, 400]);
    for (let x = 610; x <= 800; x += 10) {
      move(2, [x, 400]);
      H.tickInput(controls);
    }
    expect(camera.position.y).toBeLessThan(height * 0.8);
    expect(camera.quaternion.angleTo(turn)).toBeCloseTo(0, 6);
  });

  it('a second finger ends the pan, and lifting it does not jump', () => {
    const { camera, controls } = make();
    down(controls, 1, [600, 400]);
    move(1, [640, 400]);
    move(1, [660, 400]);
    const panned = pose(camera);
    down(controls, 2, [900, 400]);
    expect(controls._latch.isActive()).toBe(false);
    up(1);
    move(2, [903, 400]);
    expect(pose(camera)).toEqual(panned);
    move(2, [930, 400]); // the finger left down pans on
    move(2, [960, 400]);
    expect(pose(camera)).not.toEqual(panned);
  });
});

describe('giving way', () => {
  it('a gizmo that grabs the press keeps the camera still until release', () => {
    const { camera, controls } = make();
    const before = pose(camera);
    down(controls, 1, [600, 400]);
    controls.enabled = false; // viewport.js, on a gizmo's mouseDown
    move(1, [700, 400]);
    controls.enabled = true;
    move(1, [800, 400]);
    up(1);
    expect(pose(camera)).toEqual(before);
    expect(controls.touchPress).toBe('gesture');
    down(controls, 1, [600, 400]);
    move(1, [640, 400]);
    move(1, [700, 400]);
    expect(pose(camera)).not.toEqual(before);
  });

  it('a press claimed at window capture never reaches the camera', () => {
    const { camera, controls } = make();
    document.body.appendChild(controls._domElement);
    const claim = (event) => event.stopPropagation();
    window.addEventListener('pointerdown', claim, true);
    const before = pose(camera);
    down(controls, 1, [600, 400]);
    window.removeEventListener('pointerdown', claim, true);
    move(1, [700, 400]);
    expect(pose(camera)).toEqual(before);
    controls._domElement.remove();
  });

  it('a cancelled touch ends the drag, and a lost release heals', () => {
    const { controls } = make();
    down(controls, 1, [600, 400]);
    move(1, [640, 400]);
    up(1, [0, 0], 'pointercancel');
    expect(controls._latch.isActive()).toBe(false);
    down(controls, 1, [600, 400]); // its release never arrives
    down(controls, 5, [200, 400], { isPrimary: true });
    move(5, [240, 400]);
    expect(controls._latch.get('mode')).toBe('pan');
  });

  it('does nothing while input is locked', () => {
    const { camera, controls } = make();
    controls.inputLocked = true;
    const before = pose(camera);
    down(controls, 1, [600, 400]);
    move(1, [700, 400]);
    move(1, [800, 400]);
    expect(pose(camera)).toEqual(before);
  });
});

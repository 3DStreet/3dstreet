/* global AFRAME, THREE */
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { elFactory } from './helpers.js';

vi.mock('../../src/store.js', () => ({
  default: { getState: () => ({}), subscribe: () => () => {} }
}));

// `plan-layer` under a `street-geo` origin: the pose it derives, and that it
// follows the origin (docs/plan-layers.md).

beforeAll(async () => {
  window.AFRAME_ASYNC = true;
  await import('aframe');
  window.STREET = window.STREET || { utils: {} };
  AFRAME.registerComponent('street-geo', {
    schema: {
      latitude: { type: 'number', default: 0 },
      longitude: { type: 'number', default: 0 },
      ellipsoidalHeight: { type: 'number', default: null }
    }
  });
  await import('../../src/aframe-components/plan-layer.js');
  window.AFRAME.emitReady();
});

let mounted;
afterEach(() => mounted?.remove());

async function mountPlan(plan) {
  const geo = await elFactory();
  mounted = geo.sceneEl;
  geo.setAttribute(
    'street-geo',
    'latitude: 37.76; longitude: -122.41; ellipsoidalHeight: -20'
  );
  const el = document.createElement('a-image');
  el.setAttribute('width', 40);
  el.setAttribute('height', 20);
  el.setAttribute('plan-layer', plan);
  geo.appendChild(el);
  await vi.waitFor(() => expect(el.hasLoaded).toBe(true));
  return { geo, el };
}

const PLAN =
  'latitude: 37.76; longitude: -122.41; heading: 0; elevation: 1; originHeight: -20';

it('lies flat, north up, at its elevation', async () => {
  const { el } = await mountPlan(PLAN);
  const { position, rotation } = el.object3D;
  expect(position.x).toBeCloseTo(0, 4);
  expect(position.y).toBeCloseTo(1, 6);
  expect(position.z).toBeCloseTo(0, 4);
  // Its top edge points along scene +X, which is north.
  const up = new THREE.Vector3(0, 1, 0).applyEuler(rotation);
  expect(up.x).toBeCloseTo(1, 6);
  expect(up.z).toBeCloseTo(0, 6);
});

it('stays on its ground when the origin moves', async () => {
  const { geo, el } = await mountPlan(PLAN);
  geo.setAttribute('street-geo', { latitude: 37.761, ellipsoidalHeight: -15 });
  await vi.waitFor(() => expect(el.object3D.position.x).toBeLessThan(-100));
  expect(el.object3D.position.x).toBeCloseTo(-111, 0);
  expect(el.object3D.position.y).toBeCloseTo(-4, 6);
});

it('draws over the map while translucent, and keeps clear areas clear when not', async () => {
  const { el } = await mountPlan(PLAN);
  const mesh = el.getObject3D('mesh');
  expect(mesh.renderOrder).toBe(0);
  expect(mesh.material.transparent).toBe(true);
  el.setAttribute('material', 'opacity', 0.5);
  expect(mesh.renderOrder).toBeGreaterThan(0);
  expect(mesh.material.opacity).toBe(0.5);
});

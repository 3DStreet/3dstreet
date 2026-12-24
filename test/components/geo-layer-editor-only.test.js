import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { elFactory } from './helpers.js';

const load = vi.hoisted(() => vi.fn(async () => []));
vi.mock('../../src/aframe-components/geo-layer-street-photos.js', () => ({
  streetPhotosKind: {
    load,
    build: () => ({
      object: new window.AFRAME.THREE.Group(),
      info: { status: 'ok' }
    })
  }
}));

beforeAll(async () => {
  window.AFRAME_ASYNC = true;
  await import('aframe');
  window.AFRAME.registerComponent('street-geo', {
    schema: { latitude: { default: 0 }, longitude: { default: 0 } }
  });
  await import('../../src/aframe-components/geo-layer.js');
  window.AFRAME.emitReady();
});

let sceneEl;
afterEach(() => {
  sceneEl?.remove();
  delete window.AFRAME.INSPECTOR;
});

it('loads street photos only once the editor opens', async () => {
  const geo = await elFactory();
  sceneEl = geo.sceneEl;
  geo.setAttribute('street-geo', { latitude: 37.79, longitude: -122.4 });
  window.AFRAME.INSPECTOR = { opened: false };
  const layer = document.createElement('a-entity');
  const loaded = new Promise((resolve) =>
    layer.addEventListener('loaded', resolve, { once: true })
  );
  layer.setAttribute('geo-layer', 'source: mapillary; radius: 100');
  geo.appendChild(layer);
  await loaded;
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(load).not.toHaveBeenCalled();

  // What Inspector.open does.
  const built = new Promise((resolve) =>
    layer.addEventListener('geo-layer-built', resolve, { once: true })
  );
  window.AFRAME.INSPECTOR.opened = true;
  sceneEl.pause();
  layer.play();
  await built;
  expect(load).toHaveBeenCalledTimes(1);

  // Opening it again does not search again.
  layer.pause();
  layer.play();
  expect(load).toHaveBeenCalledTimes(1);
});

it('searches elsewhere until the scene moves, and never saves where', async () => {
  load.mockClear();
  window.AFRAME.INSPECTOR = { opened: true };
  const geo = await elFactory();
  sceneEl = geo.sceneEl;
  geo.setAttribute('street-geo', { latitude: 37.79, longitude: -122.4 });
  const layer = document.createElement('a-entity');
  const built = () =>
    new Promise((resolve) =>
      layer.addEventListener('geo-layer-built', resolve, { once: true })
    );
  const first = built();
  layer.setAttribute('geo-layer', 'source: mapillary; radius: 100');
  geo.appendChild(layer);
  await first;
  const lastCenter = () => load.mock.lastCall[1].center;
  expect(lastCenter()).toBeUndefined();

  const center = { latitude: 37.8, longitude: -122.41 };
  await layer.components['geo-layer'].searchAround(center);
  expect(lastCenter()).toEqual(center);
  expect(layer.getAttribute('geo-layer').center).toBeUndefined();

  const moved = built();
  geo.setAttribute('street-geo', 'latitude', 40);
  await moved;
  expect(lastCenter()).toBeUndefined();
});

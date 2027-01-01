import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { elFactory } from './helpers.js';

vi.mock('@shared/services/firebase.js', () => ({
  firebaseConfig: { apiKey: 'test' }
}));
vi.mock('../../src/store.js', () => ({
  default: { getState: () => ({ modal: 'geo' }) }
}));
vi.mock('../../src/tested/basemap-providers.js', async (importOriginal) => ({
  ...(await importOriginal()),
  resolveBasemapSource: () => ({ urlTemplate: 'x', maxLevel: 1 }),
  resolveVectorTileSource: () => ({ urlTemplate: 'x', maxLevel: 1 })
}));
// Stand-ins for the layers: they only hold the location they were given.
vi.mock('../../src/aframe-components/map-tile-layers.js', () => {
  for (const name of LAYERS) {
    window.AFRAME.registerComponent(name, {
      schema: { latitude: { default: 0 }, longitude: { default: 0 } }
    });
  }
  return {};
});

const LAYERS = vi.hoisted(() => [
  'google-maps-aerial',
  'tiled-basemap',
  'osm-buildings',
  'osm-streets'
]);
const EXPECTED = {
  google3d: ['google-maps-aerial'],
  tiles2d: ['tiled-basemap'],
  osm3d: ['osm-buildings', 'osm-streets', 'tiled-basemap'],
  none: []
};
const FOLSOM = { latitude: 37.7637, longitude: -122.4152 };
const DOWNTOWN = { latitude: 37.7898, longitude: -122.4009 };
const located = (place, maps = 'google3d') => ({
  ...place,
  ellipsoidalHeight: 10,
  maps
});
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

/** Each map layer under the entity, with the latitude it draws. */
const layersOf = (geo) =>
  LAYERS.flatMap((name) =>
    Array.from(geo.querySelectorAll(`[${name}]`), (el) => [
      name,
      el.getAttribute(name).latitude
    ])
  ).sort();
const expected = (place, maps) =>
  EXPECTED[maps].map((name) => [name, place.latitude]);

let geo;
beforeAll(async () => {
  window.AFRAME_ASYNC = true;
  // The bundler replaces these reads; here they only have to exist.
  window.process ??= { env: {} };
  await import('aframe');
  await import('../../src/aframe-components/street-geo.js');
  window.AFRAME.emitReady();
});
beforeEach(async () => {
  const credit = document.createElement('div');
  credit.id = 'map-copyright';
  document.body.appendChild(credit);
  geo = await elFactory();
});
afterEach(() => {
  geo.sceneEl.remove();
  document.getElementById('map-copyright').remove();
});

it.each(['google3d', 'tiles2d', 'osm3d'])(
  'takes the %s layers down with the location, and builds one set for the next',
  async (maps) => {
    geo.setAttribute('street-geo', located(FOLSOM, maps));
    // The first layer of all waits for the map components to load.
    await vi.waitFor(() =>
      expect(layersOf(geo)).toEqual(expected(FOLSOM, maps))
    );

    // What undoing the first Set Location does.
    geo.removeAttribute('street-geo');
    await settle();
    expect(layersOf(geo)).toEqual([]);

    geo.setAttribute('street-geo', located(DOWNTOWN, maps));
    await settle();
    expect(layersOf(geo)).toEqual(expected(DOWNTOWN, maps));
  }
);

it('leaves data layers in place when the location goes', async () => {
  geo.setAttribute('street-geo', located(FOLSOM));
  const dataLayer = document.createElement('a-entity');
  geo.appendChild(dataLayer);
  await settle();
  geo.removeAttribute('street-geo');
  await settle();
  expect(Array.from(geo.children)).toEqual([dataLayer]);
});

it('keeps one set of layers at the current location through any edits', async () => {
  let seed = 7;
  const random = (n) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return Math.floor((seed / 2147483648) * n);
  };
  const maps = Object.keys(EXPECTED);
  const log = [];
  for (let step = 0; step < 300; step++) {
    const has = geo.hasAttribute('street-geo');
    const roll = random(5);
    if (has && roll === 0) {
      log.push('remove');
      geo.removeAttribute('street-geo');
    } else if (has && roll === 1) {
      const next = maps[random(4)];
      log.push(next);
      geo.setAttribute('street-geo', 'maps', next);
    } else {
      const place = [FOLSOM, DOWNTOWN][random(2)];
      log.push(place === FOLSOM ? 'folsom' : 'downtown');
      geo.setAttribute('street-geo', {
        ...place,
        ellipsoidalHeight: 10
      });
    }
    // Some edits land in the same tick, as undo and redo can.
    if (random(3) === 0) continue;
    await new Promise((resolve) => setTimeout(resolve, 0));
    const data = geo.getAttribute('street-geo');
    expect(layersOf(geo), log.slice(-8).join(' > ')).toEqual(
      data ? expected(data, data.maps) : []
    );
  }
});

it('uses only the final provider and style in a single edit', async () => {
  geo.setAttribute('street-geo', located(FOLSOM, 'tiles2d'));
  await vi.waitFor(() =>
    expect(layersOf(geo)).toEqual(expected(FOLSOM, 'tiles2d'))
  );
  const component = geo.components['street-geo'];
  const resolve = vi.spyOn(component, 'resolveTiledSource');
  geo.setAttribute('street-geo', 'basemapStyle', 'dark');
  geo.setAttribute('street-geo', 'basemapProvider', 'maptiler');
  await Promise.resolve();
  expect(resolve).toHaveBeenCalledOnce();
  expect(resolve).toHaveBeenCalledWith('dark', 'maptiler');
});

import { PbfWriter } from 'pbf';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { elFactory } from './helpers.js';

const GEO = { latitude: 37.7843, longitude: -122.4079 };
// Straight north from 200 m south of the origin, about 1 km.
const ROUTES = {
  version: 1,
  routes: [{ id: '1', name: '1', type: 3, color: '#005b95' }],
  shapes: [
    {
      route: 0,
      direction: 0,
      headsign: 'North',
      points: [3778250, -12240790, 900, 0]
    }
  ]
};

const message = (pbf, tag, write) =>
  pbf.writeMessage(tag, (_, inner) => write(inner), null);

function feed(reports) {
  const pbf = new PbfWriter();
  message(pbf, 1, (header) => header.writeStringField(1, '2.0'));
  for (const { id, time, lat } of reports) {
    message(pbf, 2, (entity) => {
      entity.writeStringField(1, id);
      message(entity, 4, (vehicle) => {
        message(vehicle, 1, (trip) => trip.writeStringField(5, '1'));
        message(vehicle, 2, (position) => {
          position.writeFloatField(1, lat);
          position.writeFloatField(2, GEO.longitude);
        });
        vehicle.writeVarintField(5, time);
      });
    });
  }
  return pbf.finish();
}

beforeAll(async () => {
  window.AFRAME_ASYNC = true;
  await import('aframe');
  window.AFRAME.registerComponent('street-geo', {
    schema: { latitude: { default: 0 }, longitude: { default: 0 } }
  });
  await import('../../src/aframe-components/geo-layer.js');
  window.AFRAME.emitReady();
});

let vehicles;
beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url) =>
      String(url).endsWith('/routes.json') ? Response.json(ROUTES) : vehicles()
    )
  );
});

let sceneEl;
afterEach(() => {
  sceneEl?.remove();
  vi.unstubAllGlobals();
});

async function addLayer() {
  const geo = await elFactory();
  sceneEl = geo.sceneEl;
  geo.setAttribute('street-geo', GEO);
  const layer = document.createElement('a-entity');
  const next = (type) =>
    new Promise((resolve) =>
      layer.addEventListener(type, resolve, { once: true })
    );
  const answered = next('geo-layer-info');
  layer.setAttribute('geo-layer', 'source: sf-muni; radius: 5000');
  geo.appendChild(layer);
  await answered;
  return layer;
}

const instances = (layer) =>
  layer
    .getObject3D('mesh')
    .children.filter((mesh) => mesh.isInstancedMesh && mesh.count);

it('draws moving vehicles without touching the saved settings', async () => {
  // The relay's clock is an hour ahead of this computer's.
  const served = Date.now() + 3600e3;
  const now = Math.floor(served / 1000);
  vehicles = () =>
    new Response(
      feed([
        { id: 'a', time: now - 125, lat: GEO.latitude },
        { id: 'a', time: now - 100, lat: GEO.latitude + 0.002 },
        { id: 'far away', time: now - 100, lat: GEO.latitude + 1 }
      ]),
      { headers: { 'X-Served-At': String(served) } }
    );
  const layer = await addLayer();
  const { info, layer: built } = layer.components['geo-layer'];
  expect(info).toMatchObject({ status: 'ok', feed: 'live', vehicles: 1 });

  const matrix = new window.AFRAME.THREE.Matrix4();
  const north = () => {
    instances(layer)[0].getMatrixAt(0, matrix);
    return matrix.elements[12];
  };
  built.tick(sceneEl.camera);
  const before = north();
  await new Promise((resolve) => setTimeout(resolve, 400));
  built.tick(sceneEl.camera);
  expect(north()).toBeGreaterThan(before);

  expect(layer.getDOMAttribute('geo-layer')).toEqual({
    source: 'sf-muni',
    radius: 5000
  });
  expect(layer.children.length).toBe(0);

  // Settings that need no rebuild.
  const { object } = built;
  layer.setAttribute('geo-layer', 'routes', false);
  expect(layer.getObject3D('mesh')).toBe(object);
  expect(object.children[0].visible).toBe(false);

  layer.remove();
  const calls = fetch.mock.calls.length;
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(fetch.mock.calls.length).toBe(calls);
});

it('still shows the routes when there are no live positions', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vehicles = () => Response.json({ reason: 'not-configured' }, { status: 503 });
  const layer = await addLayer();
  expect(layer.components['geo-layer'].info).toMatchObject({
    status: 'ok',
    feed: 'not-configured',
    vehicles: 0
  });
  expect(layer.getObject3D('mesh').children[0].children.length).toBe(1);
  expect(instances(layer).length).toBe(0);
});

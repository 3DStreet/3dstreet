import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { createSceneFrame } from '../../src/tested/geo-reference.js';
import { elFactory } from './helpers.js';
import { resolveBasemapSource } from '../../src/tested/basemap-providers.js';

const satellite = (provider) => {
  const { urlTemplate, attribution, maxLevel } = resolveBasemapSource({
    provider,
    style: 'satellite',
    keys: { [provider]: 'mock' }
  });
  return { urlTemplate, attribution, maxLevel };
};
let el, credit, green, camera;
const layer = () => el.components['tiled-basemap'];
const change = (data) => el.setAttribute('tiled-basemap', data);
const place = { latitude: 37.7749, longitude: -122.4194 };

beforeAll(async () => {
  window.AFRAME_ASYNC = true;
  await import('aframe');
  await import('../../src/aframe-components/tiled-basemap.js');
  window.AFRAME.emitReady();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#00ff00';
  ctx.fillRect(0, 0, 256, 256);
  green = await new Promise((resolve) => canvas.toBlob(resolve));
});
beforeEach(async () => {
  credit = document.createElement('span');
  credit.id = 'map-copyright';
  document.body.appendChild(credit);
  el = await elFactory();
  camera = new window.AFRAME.THREE.PerspectiveCamera(50, 1, 0.01, 100000);
  camera.position.z = 50;
  el.sceneEl.camera = camera;
  el.sceneEl.renderer.setSize(128, 128, false);
});
afterEach(() => {
  el.removeAttribute('tiled-basemap');
  el.sceneEl.remove();
  credit.remove();
  vi.restoreAllMocks();
});

// Inspect actual WebGL output: only mock tiles are green. Empty geometry,
// untextured planes and missing quadrants must all fail the same check.
function expectCoverage() {
  const renderer = el.sceneEl.renderer;
  const target = new window.AFRAME.THREE.WebGLRenderTarget(64, 64);
  const pixels = new Uint8Array(64 * 64 * 4);
  const previous = renderer.getRenderTarget();
  try {
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(el.object3D, camera);
    renderer.readRenderTargetPixels(target, 0, 0, 64, 64, pixels);
  } finally {
    renderer.setRenderTarget(previous);
    target.dispose();
  }
  let holes = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 1] < 180 || pixels[i] > 50 || pixels[i + 2] > 50) holes++;
  }
  expect(holes).toBe(0);
}

it('keeps the map filled when zooming past the local ArcGIS ceiling', async () => {
  const zooms = [];
  vi.spyOn(window, 'fetch').mockImplementation(async (url) => {
    const path = new URL(url).pathname;
    const [kind, z, row, col] = path.split('/MapServer/')[1].split('/');
    if (kind === 'tilemap') {
      return Response.json({
        location: { top: +row, left: +col, width: 32, height: 32 },
        data: Array(1024).fill(+z <= 20 ? 1 : 0)
      });
    }
    zooms.push(+z);
    return +z > 20 ? new Response(null, { status: 404 }) : new Response(green);
  });
  change({ ...place, ...satellite('arcgis') });
  for (const distance of [50, 2, 100, 1]) {
    camera.position.z = distance;
    camera.updateMatrixWorld();
    layer().tick();
    await vi.waitFor(
      () => {
        expect(zooms.length).toBeGreaterThan(0);
        if (distance < 5) expect(zooms).toContain(20);
        expectCoverage();
      },
      { timeout: 4000 }
    );
  }
  expect(Math.max(...zooms)).toBe(20);
}, 20000);

it('ignores a late Google session after hiding or switching the map', async () => {
  const pending = [];
  vi.spyOn(window, 'fetch').mockImplementation((url, opts) => {
    if (url.includes('createSession')) {
      return new Promise((resolve) =>
        pending.push({ resolve, signal: opts.signal })
      );
    }
    if (url.includes('viewport')) {
      return Promise.resolve(Response.json({ copyright: 'stale' }));
    }
    return Promise.resolve(new Response(green));
  });
  change({ ...place, ...satellite('google') });
  change({ opacity: 0 });
  expect(pending[0].signal.aborted).toBe(true);
  change({ opacity: 1 });
  change(satellite('mapbox'));
  const current = layer().tiles;
  expect(current).toBeTruthy();
  expect(pending).toHaveLength(2);
  for (const req of pending.reverse()) {
    expect(req.signal.aborted).toBe(true);
    req.resolve(Response.json({ session: 'old' }));
  }
  await new Promise((resolve) => requestAnimationFrame(resolve));
  expect(layer().tiles).toBe(current);
  expect(credit.textContent).toBe(satellite('mapbox').attribution);
});

it('keeps imagery visible if a provider returns a missing tile at high zoom', async () => {
  let failures = 0;
  vi.spyOn(window, 'fetch').mockImplementation(async (url) => {
    const zoom = Number(url.match(/\/(\d+)\/\d+\/\d+/)[1]);
    if (zoom > 19) {
      failures++;
      return new Response(null, { status: 404 });
    }
    return new Response(green);
  });
  // TilesRenderer logs decode errors before emitting load-error.
  vi.spyOn(console, 'error').mockImplementation(() => {});
  camera.position.z = 16;
  camera.updateMatrixWorld();
  change({ ...place, ...satellite('mapbox'), maxLevel: 20 });
  await vi.waitFor(
    () => {
      expect(failures).toBeGreaterThan(0);
      expect(layer().limitedParents.size).toBeGreaterThan(0);
      expect(layer().tiles.isLoading).toBe(false);
      expectCoverage();
    },
    { timeout: 6000 }
  );
}, 10000);

it('survives seeded changes of provider, visibility, zoom and location', async () => {
  let seed = 823;
  function pick(values) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return values[Math.floor((seed / 4294967296) * values.length)];
  }
  const providers = ['mapbox', 'google', 'maptiler', 'arcgis'];
  let active = false;
  el.addEventListener('stream-active', () => {
    active = true;
  });
  el.addEventListener('stream-idle', () => {
    active = false;
  });
  vi.spyOn(window, 'fetch').mockImplementation(async (url) => {
    if (url.includes('createSession')) {
      return Response.json({ session: 'test' });
    }
    if (url.includes('viewport')) {
      return Response.json({ copyright: 'Mock Google' });
    }
    if (url.includes('tilemap')) return Response.json({ error: { code: 503 } });
    return new Response(green);
  });
  for (let i = 0; i < 60; i++) {
    const provider = pick(providers);
    camera.position.z = pick([4, 25, 200, 1000]);
    camera.updateMatrixWorld();
    change({
      ...satellite(provider),
      latitude: pick([-34, 0, 37, 62]),
      longitude: pick([-122, 0, 135]),
      opacity: pick([0, 0.5, 1])
    });
    if (i % 4 === 0) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    expect(el.object3D.children.length).toBeLessThanOrEqual(1);
  }
  change({ ...satellite('google'), ...place, opacity: 1 });
  // Coverage passes on the first coarse parent; idle waits for every finer
  // level, which takes several seconds while the whole suite shares a runner.
  await vi.waitFor(
    () => {
      expect(credit.textContent).toContain('Mock Google');
      expect(el.object3D.children.length).toBe(1);
      expectCoverage();
      expect(active).toBe(false);
    },
    { timeout: 20000 }
  );
  el.removeAttribute('tiled-basemap');
  expect(el.object3D.children).toHaveLength(0);
  expect(active).toBe(false);
}, 30000);

it('places a 1 km raster offset in the Google 3D scene frame within 10 cm in SF', async () => {
  vi.spyOn(window, 'fetch').mockImplementation(async () => new Response(green));
  el.setAttribute('rotation', '-90 -90 0');
  change({ ...place, ...satellite('mapbox') });
  await vi.waitFor(() => expect(layer().rootLoaded).toBe(true));
  const { surface, group } = layer().tiles;
  const frame = createSceneFrame(place);
  const rad = Math.PI / 180;
  for (const [lat, lon] of [
    [place.latitude, place.longitude],
    [place.latitude + 0.009, place.longitude],
    [place.latitude, place.longitude - 0.01135]
  ]) {
    const p = new window.AFRAME.THREE.Vector3();
    surface.getCartographicToPosition(lat * rad, lon * rad, 0, p);
    group.localToWorld(p);
    const [x, , z] = frame.toScene(lon, lat);
    expect(Math.hypot(p.x - x, p.z - z)).toBeLessThan(0.1);
  }
});

it('reuses the previous rendered map, evicts a third, and clears on relocation', async () => {
  let googleRequests = 0;
  vi.spyOn(window, 'fetch').mockImplementation(async (url) => {
    if (url.includes('tile.googleapis.com')) googleRequests++;
    if (url.includes('createSession')) {
      return Response.json({
        session: 'first',
        expiry: Date.now() / 1000 + 86400
      });
    }
    if (url.includes('viewport')) {
      return Response.json({ copyright: 'Google test credit' });
    }
    return new Response(green);
  });
  const settled = () =>
    vi.waitFor(
      () => {
        expect(layer().tiles?.stats.loaded).toBeGreaterThan(0);
        expect(layer().tiles.isLoading).toBe(false);
        expectCoverage();
      },
      { timeout: 6000 }
    );
  change({ ...place, ...satellite('google') });
  await settled();
  const first = layer().tiles;
  const count = googleRequests;
  expect(count).toBeGreaterThan(2);
  change(satellite('mapbox'));
  await settled();
  const second = layer().tiles;
  const disposeSecond = vi.spyOn(second, 'dispose');
  expect(first.group.parent).toBeNull();
  expect(googleRequests).toBe(count);
  change(satellite('google'));
  expect(layer().tiles).toBe(first);
  expect(credit.textContent).toContain('Google test credit');
  expectCoverage();
  await settled();
  expect(googleRequests).toBe(count);
  const disposeFirst = vi.spyOn(first, 'dispose');
  change(satellite('maptiler'));
  expect(disposeSecond).toHaveBeenCalledOnce();
  await settled();
  const third = layer().tiles;
  change({ latitude: place.latitude + 1 });
  expect(disposeFirst).toHaveBeenCalledOnce();
  expect(layer().tiles).not.toBe(third);
  expect(layer().previous).toBeNull();
}, 25000);

const visibleDepth = () =>
  Math.max(...[...layer().tiles.visibleTiles].map((t) => t.internal.depth));

it('sharpens again on its own after one tile fails briefly', async () => {
  const tries = new Map();
  let failing = null;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(window, 'fetch').mockImplementation(async (url) => {
    const zoom = Number(url.match(/\/(\d+)\/\d+\/\d+/)[1]);
    tries.set(url, (tries.get(url) || 0) + 1);
    if (zoom === 12 && (!failing || failing === url) && tries.get(url) === 1) {
      failing = url;
      return new Response(null, { status: 503 });
    }
    return new Response(green);
  });
  change({ ...place, ...satellite('mapbox') });
  await vi.waitFor(() => expect(layer().limitedParents.size).toBe(1), {
    timeout: 8000
  });
  await vi.waitFor(
    () => {
      expect(tries.get(failing)).toBe(2);
      expect(layer().limitedParents.size).toBe(0);
      expect(layer().tiles.isLoading).toBe(false);
      expect(visibleDepth()).toBeGreaterThanOrEqual(19);
      expectCoverage();
    },
    { timeout: 15000 }
  );
}, 30000);

it('asks for a missing tile again only when the tab is shown', async () => {
  let missing = true;
  let requests = 0;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(window, 'fetch').mockImplementation(async (url) => {
    const zoom = Number(url.match(/\/(\d+)\/\d+\/\d+/)[1]);
    if (zoom !== 12) return new Response(green);
    requests++;
    return missing ? new Response(null, { status: 404 }) : new Response(green);
  });
  change({ ...place, ...satellite('mapbox') });
  await vi.waitFor(
    () => {
      expect(layer().failedTiles.size).toBeGreaterThan(0);
      expect(layer().tiles.isLoading).toBe(false);
    },
    { timeout: 10000 }
  );
  expect(layer().retryTimer).toBeFalsy();
  const before = requests;
  missing = false;
  document.dispatchEvent(new Event('visibilitychange'));
  await vi.waitFor(
    () => {
      expect(requests).toBeGreaterThan(before);
      expect(layer().failedTiles.size).toBe(0);
      expect(visibleDepth()).toBeGreaterThanOrEqual(19);
    },
    { timeout: 15000 }
  );
}, 30000);

it('refines ArcGIS again after a coverage lookup fails', async () => {
  let down = true;
  let deepest = 0;
  vi.spyOn(window, 'fetch').mockImplementation(async (url) => {
    const [kind, z, row, col] = new URL(url).pathname
      .split('/MapServer/')[1]
      .split('/');
    if (kind === 'tilemap') {
      if (down) throw new TypeError('offline');
      return Response.json({
        location: { top: +row, left: +col, width: 32, height: 32 },
        data: Array(1024).fill(1)
      });
    }
    deepest = Math.max(deepest, +z);
    return new Response(green);
  });
  change({ ...place, ...satellite('arcgis') });
  await vi.waitFor(() => expect(deepest).toBe(13), { timeout: 8000 });
  down = false;
  await vi.waitFor(() => expect(deepest).toBeGreaterThanOrEqual(18), {
    timeout: 15000
  });
}, 30000);

it('recovers a failed Google session and keeps the map while renewing', async () => {
  let down = true;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(window, 'fetch').mockImplementation(async (url) => {
    if (url.includes('createSession')) {
      if (down) throw new TypeError('offline');
      return Response.json({
        session: 'ok',
        expiry: Date.now() / 1000 + 86400
      });
    }
    if (url.includes('viewport')) return Response.json({ copyright: 'Mock' });
    return new Response(green);
  });
  change({ ...place, ...satellite('google') });
  await vi.waitFor(() =>
    expect(credit.textContent).toContain('Imagery unavailable')
  );
  expect(layer().retryTimer).toBeTruthy();
  down = false;
  window.dispatchEvent(new Event('online'));
  await vi.waitFor(() => expectCoverage(), { timeout: 15000 });
  expect(credit.textContent).toBe('Google Maps · Mock');

  const first = layer().tiles;
  down = true;
  layer().openSession();
  await vi.waitFor(() => expect(layer().sessionFailed).toBe(true));
  expect(layer().tiles).toBe(first);
  expectCoverage();
  down = false;
  window.dispatchEvent(new Event('online'));
  await vi.waitFor(() => expect(layer().tiles).not.toBe(first));
  await vi.waitFor(() => expectCoverage(), { timeout: 15000 });
}, 40000);

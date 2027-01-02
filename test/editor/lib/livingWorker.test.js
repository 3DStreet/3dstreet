import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { cityPin } from '@/living/elevation.js';

describe('Living Cities decoder lifecycle', () => {
  let layer, plugin, workers;

  beforeEach(async () => {
    workers = [];
    vi.stubGlobal('AFRAME', { THREE });
    vi.stubGlobal(
      'Worker',
      class {
        constructor() {
          workers.push(this);
        }
        postMessage = vi.fn();
        terminate = vi.fn();
      }
    );
    const { buildLiving } = await import('@/living/layer.js');
    layer = buildLiving(
      {
        baseUrl: '/living-cities/boston/test/',
        city: { name: 'Boston', timeZone: 'America/New_York' },
        coverage: { west: -71.1, east: -71, south: 42.3, north: 42.4 }
      },
      { longitude: -71.0605, latitude: 42.3554, ellipsoidalHeight: 0 },
      { opacity: 100 },
      { onDraw: vi.fn(), onStreaming: vi.fn() }
    );
    plugin = layer.tiles.getPluginByName('LBT2');
  });

  afterEach(() => {
    layer?.dispose();
    vi.unstubAllGlobals();
  });

  it('tracks a distant aerial target in the grid of an off-center pin', () => {
    plugin.city = { dispose: vi.fn() };
    layer.tiles.group.position.set(-3100, -8, 12500);
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 6000, 9000);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    plugin.updateView(camera);
    expect(plugin.city.view).toEqual({ east: -12000, north: 4000 });
  });

  it('keeps nearby ground loaded when looking toward the horizon', () => {
    const view = { east: 0, north: 0 };
    plugin.city = { view, dispose: vi.fn() };
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 100, 800);
    camera.lookAt(0, 0, -5000);
    camera.updateMatrixWorld();
    plugin.updateView(camera);
    expect(plugin.city.view).toBe(view);
  });

  it.each([
    ['parent first', ['coarse', 'detail'], 6],
    ['detail first', ['detail', 'coarse'], 6],
    ['failed detail first', ['error', 'coarse'], 8],
    ['failed detail last', ['coarse', 'error'], 8]
  ])('fixes the terrain datum once with %s', (_, order, height) => {
    const origin = plugin.geo;
    const pin = cityPin(
      {
        lat0: origin.latitude,
        lon0: origin.longitude,
        mLon: 82388,
        mLat: 111080
      },
      { ...origin, longitude: -71.06 }
    );
    plugin.pin = pin;
    const { coarse, detail } = pin;
    const sample = (kind) => {
      if (kind === 'error') return plugin.samplePin(detail);
      const parent = kind === 'coarse';
      const offset = parent ? 2000 : 500;
      const scene = new THREE.Group();
      scene.position.set(offset, 0, offset);
      const w = offset * 16;
      const y = (parent ? 8 : 6) * 16;
      plugin.samplePin(parent ? coarse : detail, scene, {
        bp: new Int16Array([-w, y, w, 0, -w, y, -w, 0, w, y, w, 0]),
        bi: new Uint16Array([0, 1, 2])
      });
    };
    for (const kind of order) sample(kind);
    expect(plugin.pin).toBeNull();
    expect(layer.tiles.group.position.y).toBe(-height);
    sample('coarse');
    sample('detail');
    expect(layer.tiles.group.position.y).toBe(-height);
  });

  it('never starts a worker for an unavailable index or cancelled tile', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
    await expect(plugin.loadRootTileset()).rejects.toThrow('index unavailable');
    const cancelled = AbortSignal.abort();
    await expect(
      plugin.workerJob(new ArrayBuffer(1), cancelled)
    ).rejects.toMatchObject({
      name: 'AbortError'
    });
    expect(workers).toHaveLength(0);
  });

  it('shares one decoder, cancels pending work and rejects late tiles after removal', async () => {
    const run = () =>
      plugin.workerJob(new ArrayBuffer(1), new AbortController().signal);
    const first = run();
    const second = run();
    expect(workers).toHaveLength(1);
    const [worker] = workers;
    const { id } = worker.postMessage.mock.calls[0][0];
    worker.onmessage({ data: { id } });
    await expect(first).resolves.toEqual({ id });
    layer.dispose();
    layer = null;
    await expect(second).rejects.toThrow('Layer removed');
    expect(worker.terminate).toHaveBeenCalledOnce();
    await expect(run()).rejects.toMatchObject({ name: 'AbortError' });
    expect(worker.postMessage).toHaveBeenCalledTimes(2);
  });

  it('reports a worker startup error through the pending tile requests', async () => {
    const job = plugin.workerJob(
      new ArrayBuffer(1),
      new AbortController().signal
    );
    const error = new ErrorEvent('error', {
      message: 'Import failed',
      cancelable: true
    });
    workers[0].onerror(error);
    expect(error.defaultPrevented).toBe(true);
    await expect(job).rejects.toThrow('Import failed');
    expect(plugin.pending.size).toBe(0);
  });

  it('reports a city whose index cannot load, and stops waiting for it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const error = new Error('index unavailable');
    expect(layer.preparing).toBe(true);
    layer.tiles.dispatchEvent({ type: 'load-error', tile: null, error });
    await expect(layer.ready).rejects.toBe(error);
    expect(layer.preparing).toBe(false);
  });

  it('asks again for a tile that failed, only so many times', () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    layer.ready.catch(() => {});
    const remove = vi.spyOn(layer.tiles.lruCache, 'remove');
    const tile = { internal: { loadingState: -1 }, content: { uri: 'f/0_0' } };
    const fail = () => {
      layer.tiles.dispatchEvent({
        type: 'load-error',
        tile,
        error: new Error('503')
      });
      vi.advanceTimersByTime(60000);
    };
    for (let i = 0; i < 4; i++) fail();
    expect(remove).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
});

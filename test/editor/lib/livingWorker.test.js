import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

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
        dataUrl: '/living-city/meta.json',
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
});

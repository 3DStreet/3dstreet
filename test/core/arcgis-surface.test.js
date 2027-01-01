/* global describe, it, beforeEach, afterEach */
import assert from 'node:assert/strict';
import { XYZTilesOverlay } from '3d-tiles-renderer/plugins';
import { ArcGISSurface } from '../../src/tested/arcgis-surface.js';

describe('ArcGIS World Imagery refinement', () => {
  const template = 'https://example.com/MapServer/tile/{z}/{y}/{x}?token=test';
  let surface, originalFetch;
  beforeEach(async () => {
    originalFetch = globalThis.fetch;
    const overlay = new XYZTilesOverlay({ url: template, levels: 24 });
    surface = new ArcGISSurface({ projection: 'source', overlay }, template);
    surface.init({
      preprocessTileset() {},
      dispatchEvent() {},
      forEachLoadedModel() {}
    });
    await surface.loadRootTileset();
  });
  afterEach(() => {
    globalThis.fetch = originalFetch;
    surface.dispose();
  });

  it('only replaces a parent when all four child images exist', async () => {
    const urls = [];
    const data = Array(32 * 32).fill(1);
    data[32 + 3] = 0;
    globalThis.fetch = async (url) => {
      urls.push(url);
      return {
        ok: true,
        json: async () => ({
          location: { left: 64, top: 128, width: 32, height: 32 },
          data
        })
      };
    };
    const full = surface.createChild(32, 64, 20);
    const partial = surface.createChild(33, 64, 20);
    await Promise.all([
      surface.expandChildren(full),
      surface.expandChildren(partial)
    ]);
    assert.equal(full.children.length, 4);
    assert.equal(partial.children.length, 0);
    assert.deepEqual(urls, [
      'https://example.com/MapServer/tilemap/21/128/64/32/32?token=test&f=json'
    ]);
  });

  it('keeps the parent visible when coverage is unavailable', async () => {
    const tile = surface.createChild(32, 64, 20);
    globalThis.fetch = async () => ({ ok: false, status: 503 });
    await surface.expandChildren(tile);
    assert.equal(tile.children.length, 0);
  });

  it('checks 1000 seeded pans, zooms, block boundaries and coverage gaps', async () => {
    let seed = 1242;
    const random = (n) => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return Math.floor((seed / 4294967296) * n);
    };
    for (let i = 0; i < 1000; i++) {
      const level = 13 + random(10);
      const x = random(2 ** level);
      const y = random(2 ** level);
      const mask = random(16);
      const left = 2 * x - ((2 * x) % 32);
      const top = 2 * y - ((2 * y) % 32);
      const data = Array(1024).fill(1);
      for (let quadrant = 0; quadrant < 4; quadrant++) {
        const offset =
          (2 * y - top + Math.floor(quadrant / 2)) * 32 +
          2 * x -
          left +
          (quadrant % 2);
        data[offset] = (mask >> quadrant) & 1;
      }
      globalThis.fetch = async () =>
        Response.json({ location: { left, top, width: 32, height: 32 }, data });
      const tile = surface.createChild(x, y, level);
      await surface.expandChildren(tile);
      assert.equal(tile.children.length, mask === 15 ? 4 : 0, 'case ' + i);
      assert.ok(surface.blocks.size <= 128);
    }
  });
});

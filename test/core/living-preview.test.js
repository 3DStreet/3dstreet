/* global describe, it */
import assert from 'node:assert/strict';
import {
  livingPreviewOrigin,
  sourceCovers
} from '../../src/tested/geo-data-sources.js';
import { cityCoverage } from '../../src/living/coverage.js';
import {
  previousLivingPin,
  rememberLivingPin
} from '../../src/aframe-components/geo-origin.js';

const source = {
  coverage: { west: -71.1, east: -71, south: 42.3, north: 42.4 }
};
const saved = {
  maps: 'living',
  longitude: -71.0605,
  latitude: 42.3554,
  ellipsoidalHeight: NaN
};

describe('local Living Cities preview after scene reload', () => {
  it('includes distant cells but excludes holes and missing parent tiles before requesting a map', () => {
    const coverage = cityCoverage({
      lon0: -71,
      lat0: 42,
      mLon: 80000,
      mLat: 110000,
      tile: 1000,
      tiles: {
        g: [
          [-19, -7],
          [-20, -7],
          [-17, -7],
          [12, 18],
          [20, 20]
        ],
        f: [
          [-5, -2],
          [3, 4]
        ]
      }
    });
    assert.deepEqual(coverage.grid.rows[-7], [
      [-20, -18],
      [-17, -16]
    ]);
    const at = (x, y) =>
      sourceCovers({ coverage }, -71 + (x + 0.5) / 80, 42 + (y + 0.5) / 110);
    assert(at(-20, -7));
    assert(at(12, 18));
    assert(!at(-18, -7));
    assert(!at(-19, -6));
    assert(!at(20, 20));
    assert(!at(0, 0));
  });

  it('retains each manually chosen pin across No Map undo and redo for its own entity', () => {
    const entity = {};
    const second = { longitude: -71.119, latitude: 42.3736 };
    const first = { longitude: saved.longitude, latitude: saved.latitude };
    rememberLivingPin(entity, first);
    rememberLivingPin(entity, second);
    assert.equal(previousLivingPin(entity, first), first);
    assert.equal(previousLivingPin(entity, second), second);
    assert.equal(previousLivingPin({}, second), undefined);
    assert.equal(
      previousLivingPin(entity, { ...first, latitude: 0 }),
      undefined
    );
  });

  it('reopens only an explicit configured city and preserves missing elevation', () => {
    assert.equal(livingPreviewOrigin(saved, null, null), null);
    const preview = livingPreviewOrigin(saved, null, source);
    assert.deepEqual(preview, {
      longitude: saved.longitude,
      latitude: saved.latitude
    });
    assert(Number.isNaN(saved.ellipsoidalHeight));
    assert.equal(
      livingPreviewOrigin({ ...saved, longitude: 0 }, preview, source),
      null
    );
    assert.equal(
      livingPreviewOrigin({ ...saved, ellipsoidalHeight: 0 }, preview, source),
      null
    );
  });
  it('retains No Map only at the same origin and never grants access to another map', () => {
    const preview = livingPreviewOrigin(saved, null, source);
    const hidden = { ...saved, maps: 'none' };
    assert.equal(livingPreviewOrigin(hidden, preview, source), preview);
    assert.equal(livingPreviewOrigin(hidden, null, source), null);
    assert.equal(
      livingPreviewOrigin({ ...hidden, latitude: 42.34 }, preview, source),
      null
    );
    for (const maps of ['google3d', 'mapbox2d', 'tiles2d', 'osm3d']) {
      assert.equal(
        livingPreviewOrigin({ ...saved, maps }, preview, source),
        null
      );
    }
  });
});

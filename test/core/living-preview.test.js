/* global describe, it */
import assert from 'node:assert/strict';
import { livingPreviewOrigin } from '../../src/tested/geo-data-sources.js';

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

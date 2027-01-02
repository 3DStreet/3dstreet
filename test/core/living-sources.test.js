/* global describe, it */
import assert from 'node:assert/strict';
import {
  GEO_DATA_SOURCES,
  GEO_LAYER_KINDS,
  livingCitySource,
  sourceCovers,
  sourcesForLocation,
  validateDataSource
} from '../../src/tested/geo-data-sources.js';
import { cityCoverage } from '../../src/living/coverage.js';
import { LIVING_CITIES } from '../../src/living/cities.js';

const hosted = LIVING_CITIES.map((city) =>
  livingCitySource(city, 'https://cities.example/')
);

describe('Living Cities data sources', () => {
  it('knows every city of the catalog, and where its version is', () => {
    assert.equal(hosted.length, 9);
    assert.deepEqual(hosted.flatMap(validateDataSource), []);
    for (const city of LIVING_CITIES) {
      assert.match(city.sha256, /^[0-9a-f]{64}$/);
      assert(city.archive.includes(city.version), city.slug);
      // Both throw when invalid.
      assert(new Intl.DateTimeFormat('en', { timeZone: city.timeZone }));
      assert(new RegExp(city.squares ?? ''));
    }
    assert.equal(
      hosted[0].baseUrl,
      `https://cities.example/boston/${LIVING_CITIES[0].version}/`
    );
  });

  it('offers a city only where it has ground, and only when it is published', () => {
    const at = (latitude, longitude, registry) =>
      sourcesForLocation(longitude, latitude, registry).map((s) => s.id);
    assert.deepEqual(at(42.3554, -71.0605, hosted), ['living-boston']);
    assert.deepEqual(at(50.0865, 14.4115, hosted), ['living-prague']);
    assert.deepEqual(at(43.6455, -79.3855, hosted), ['living-toronto']);
    assert.deepEqual(at(37.7949, -122.3965, hosted), ['living-bay-area']);
    assert.deepEqual(at(49.886, -119.497, hosted), ['living-kelowna']);
    assert.deepEqual(at(48.8566, 2.3522, hosted), []);
    // This build has no address for them: known, so saved layers keep their
    // name and credit, but not offered.
    const known = GEO_DATA_SOURCES.filter(
      (s) => s.kind === GEO_LAYER_KINDS.LIVING
    );
    assert.equal(known.length, 9);
    assert.deepEqual(at(42.3554, -71.0605, known), []);
  });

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
});

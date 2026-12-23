/* global describe, it */

import assert from 'assert';
import {
  buildBikeLanes,
  getBikeLaneFormat,
  joinLines
} from '../../src/tested/bike-lanes.js';
import { LANE_CLASSES } from '../../src/tested/street-layer-settings.js';
import { drapeChain, groundPoints } from '../../src/tested/street-strips.js';

const adapter = getBikeLaneFormat('bike-bureau-lanes-geojson@1');
const feature = (c, ...coordinates) => ({
  type: 'Feature',
  properties: { c },
  geometry: { type: 'LineString', coordinates }
});
const CITY = {
  type: 'FeatureCollection',
  features: [
    // One street in two ways, the second drawn backwards.
    feature('painted', [0, 0], [50, 0]),
    feature('painted', [100, 0], [50, 0]),
    feature('separated', [0, 30], [0, 60]),
    feature('shared', [0, 0], [0, 10]),
    feature('protected', [9000, 0], [9050, 0])
  ]
};
// Treat lon/lat as metres east/north: scene x is north, z is east.
const flat = (lon, lat) => [lat, 0, lon];
const tier = (id) => LANE_CLASSES.findIndex((c) => c.id === id);

describe('bike-lanes', () => {
  it('reads the lane classes and leaves out sharrows', () => {
    const lanes = adapter.parse(CITY);
    assert.deepStrictEqual(
      lanes.map((l) => LANE_CLASSES[l.lane].id),
      ['painted', 'painted', 'separated', 'protected']
    );
    assert.deepStrictEqual([...lanes[1].points], [100, 0, 50, 0]);
    assert.throws(() => getBikeLaneFormat('nope'), /unknown/);
  });

  it('picks the cities within reach of the scene', () => {
    const index = [
      { file: 'boston.geojson', bbox: [-71.2, 42.2, -70.9, 42.4] },
      { file: 'denver.geojson', bbox: [-105.2, 39.5, -104.6, 39.9] }
    ];
    const near = (lon, lat, r) => adapter.filesNear(index, lon, lat, r);
    assert.deepStrictEqual(near(-71.06, 42.36, 250), ['boston.geojson']);
    // 0.1 degrees north of the box: about 11 km.
    assert.deepStrictEqual(near(-71.06, 42.5, 5000), []);
    assert.deepStrictEqual(near(-71.06, 42.5, 20000), ['boston.geojson']);
  });

  it('joins lines where exactly two meet', () => {
    const joined = joinLines([
      [
        [0, 0],
        [0, 5]
      ],
      [
        [0, 9],
        [0, 5]
      ],
      [
        [0, 9],
        [0, 12]
      ]
    ]);
    assert.strictEqual(joined.length, 1);
    assert.deepStrictEqual(
      joined[0].map((p) => p[1]).sort((a, b) => a - b),
      [0, 5, 9, 12]
    );
    // A fork stays three lines, and a loop ends.
    const fork = [
      [
        [0, 0],
        [0, 5]
      ],
      [
        [0, 5],
        [5, 9]
      ],
      [
        [0, 5],
        [-5, 9]
      ]
    ];
    assert.strictEqual(joinLines(fork).length, 3);
    const loop = [
      [
        [0, 0],
        [0, 5]
      ],
      [
        [0, 5],
        [5, 5],
        [0, 0]
      ]
    ];
    assert.strictEqual(joinLines(loop).length, 1);
    assert.strictEqual(
      joinLines([
        [
          [0, 0],
          [1, 1],
          [0, 0]
        ]
      ]).length,
      1
    );
  });

  it('draws nearby lanes by class, as strips that can be draped', () => {
    const { tiers, chains, lanes } = buildBikeLanes(
      { lanes: adapter.parse(CITY) },
      flat,
      { radius: 1000, widthM: 14, stepM: 10 }
    );
    assert.strictEqual(lanes, 3);
    assert.strictEqual(tiers[tier('protected')].indices.length, 0);
    // 100 m in steps of 10: one strip of 11 points.
    assert.strictEqual(tiers[tier('painted')].positions.length, 11 * 2 * 3);
    assert.strictEqual(chains.length, 2);
    for (const chain of chains) {
      const heights = new Array(groundPoints(chain).length / 2).fill(7);
      assert.ok(drapeChain(tiers, chain, heights));
    }
    for (const { positions: p } of tiers) {
      for (let i = 1; i < p.length; i += 3) assert.strictEqual(p[i], 7);
    }
  });
});

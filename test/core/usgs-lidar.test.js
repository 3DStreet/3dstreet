/* global describe, it */
import assert from 'assert';
import { readFileSync } from 'fs';
import {
  areaContains,
  decodeRing,
  simplifyRing,
  surveyId,
  surveySource,
  surveyTitle,
  surveyYear
} from '../../src/tested/usgs-lidar.js';
import {
  getDataSource,
  sourceCovers,
  validateDataSource
} from '../../src/tested/geo-data-sources.js';

const index = JSON.parse(
  readFileSync(new URL('../../src/usgs-lidar-index.json', import.meta.url))
);
const shared = {
  ...getDataSource('usgs-lidar-sf-2023'),
  baseUrl: 'https://example.com/'
};
const sources = index.map((survey) => surveySource(survey, shared));
const covering = (lon, lat) =>
  sources.filter((s) => sourceCovers(s, lon, lat)).map((s) => s.version);

describe('usgs-lidar', () => {
  it('reads the year and a title from a survey name', () => {
    for (const [name, year, title] of [
      ['CA_AlamedaCo_2_2021', 2021, 'Alameda County 2, CA lidar 2021'],
      [
        'USGS_LPC_CA_LosAngeles_2016_LAS_2018',
        2016,
        'Los Angeles, CA lidar 2016'
      ],
      ['CA_LosAngeles_1_B23', 2023, 'Los Angeles 1, CA lidar 2023'],
      ['ARRA-CA_GoldenGate_2010', 2010, 'Golden Gate, CA lidar 2010'],
      ['MN_FullState', null, 'Full State, MN lidar'],
      ['NY_NewYorkCity', null, 'New York City, NY lidar']
    ]) {
      assert.strictEqual(surveyYear(name), year, name);
      assert.strictEqual(surveyTitle(name), title);
    }
  });

  it('keeps an outline through simplifying and encoding', () => {
    const ring = [
      [-122, 37],
      [-121.5, 37.0004],
      [-121, 37],
      [-121, 38],
      [-122, 38],
      [-122, 37]
    ];
    const area = [decodeRing(simplifyRing(ring))];
    assert.strictEqual(area[0].length, 4, 'the point on the edge is dropped');
    assert.ok(areaContains(area, -121.5, 37.5));
    assert.ok(!areaContains(area, -120.9, 37.5));
    const hole = simplifyRing(
      ring.map(([x, y]) => [x / 2 - 60.75, y / 2 + 18.75])
    );
    assert.ok(!areaContains([...area, decodeRing(hole)], -121.5, 37.5));
    assert.deepStrictEqual(simplifyRing(ring.map(() => [-122, 37])), []);
  });

  it('makes a valid source, with its own id, of every survey', () => {
    assert.ok(sources.length > 2000);
    assert.deepStrictEqual(sources.flatMap(validateDataSource), []);
    assert.strictEqual(new Set(sources.map((s) => s.id)).size, sources.length);
  });

  it('finds the surveys of a place by outline, not only by box', () => {
    assert.ok(covering(-122.27, 37.804).includes('CA_AlamedaCo_2_2021'));
    assert.ok(covering(-73.985, 40.758).includes('NY_NewYorkCity'));
    assert.deepStrictEqual(covering(2.35, 48.85), []);
  });

  it('marks ellipsoidal heights and leaves out feet and misplaced surveys', () => {
    const salt = sources.find(
      (s) => s.version === 'USGS_LPC_UT_Wasatch_L4_2013_LAS_2016'
    );
    assert.strictEqual(salt.ellipsoidalHeights, true);
    const names = new Set(index.map((s) => s.name));
    assert.ok(!names.has('USGS_LPC_CA_Sonoma_A3_2013_LAS_2017'), 'feet');
    assert.ok(!names.has('UT_Ogden-FEMA_2011'), 'misplaced');
    assert.strictEqual(surveyId('A_b-C_1'), 'usgs-lidar-a-b-c-1');
  });
});

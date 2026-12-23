/* global describe, it */

import assert from 'assert';
import {
  HEAT_TIERS,
  heatTier,
  parseCsv,
  parseWktPoints,
  getStreetHeatFormat,
  buildStreetHeat
} from '../../src/tested/street-heat.js';

const HEADER =
  'city,street_id,piece_id,matched,lat,lon,wkt,reports_all,reports_year,reports_month,reports_week,class,color';
const CSV = [
  HEADER,
  // Two pieces that meet on one street, then one with a different count.
  'b,b/1,b/1/0,true,0,0,"LINESTRING(0 0, 25 0)",3,3,0,0,2,#f03b20',
  'b,b/1,b/1/1,true,0,0,"LINESTRING(25 0, 25 25)",2,1,1,0,2,#f03b20',
  'b,b/1,b/1/2,true,0,0,"LINESTRING(25 25, 25 50)",12,12,6,1,4,#67000d',
  // Far away, and one with no street.
  'b,b/2,b/2/0,true,0,0,"LINESTRING(9000 0, 9025 0)",1,1,1,1,1,#fd8d3c',
  ',,unmatched-1,false,0,0,POINT(-50 0),1,1,0,0,1,#fd8d3c',
  ''
].join('\n');

const adapter = getStreetHeatFormat('bike-bureau-heat-csv@1');
// Treat lon/lat as metres east/north: scene x is north, z is east.
const flat = (lon, lat) => [lat, 0, lon];
const build = (options) =>
  buildStreetHeat(adapter.parse(CSV), flat, {
    radius: 1000,
    period: 'all',
    widthM: 8,
    ...options
  });

describe('street-heat', () => {
  it('puts counts in tiers', () => {
    assert.deepStrictEqual(
      [0, 1, 2, 4, 5, 9, 10, 500].map(heatTier),
      [-1, 0, 1, 1, 2, 2, 3, 3]
    );
  });

  it('parses quoted CSV fields', () => {
    assert.deepStrictEqual(parseCsv('\ufeffa,"b, ""c"""\r\n1,\n'), [
      ['a', 'b, "c"'],
      ['1', '']
    ]);
  });

  it('parses WKT points and lines, and nothing else', () => {
    assert.deepStrictEqual(
      [...parseWktPoints('LINESTRING(-71.05 42.4, -71 42.5)')],
      [-71.05, 42.4, -71, 42.5]
    );
    assert.deepStrictEqual([...parseWktPoints('POINT(1 2)')], [1, 2]);
    for (const bad of [
      '',
      undefined,
      'POINT(1)',
      'LINESTRING(1 2)',
      'POINT(a b)'
    ]) {
      assert.strictEqual(parseWktPoints(bad), null, String(bad));
    }
  });

  it('reads Bike Bureau rows and rejects a file without its columns', () => {
    const { pieces } = adapter.parse(CSV);
    assert.strictEqual(pieces.length, 5);
    assert.strictEqual(pieces[2].streetId, 'b/1');
    assert.strictEqual(pieces[2].index, 2);
    assert.deepStrictEqual(pieces[2].counts, {
      all: 12,
      year: 12,
      month: 6,
      week: 1
    });
    assert.throws(() => adapter.parse('<!DOCTYPE html>'), /missing column/);
    assert.throws(() => getStreetHeatFormat('nope'), /unknown/);
  });

  it('draws nearby pieces by tier and leaves out the rest', () => {
    const { tiers, pieces, reports } = build();
    assert.strictEqual(tiers.length, HEAT_TIERS.length);
    assert.strictEqual(pieces, 4);
    assert.strictEqual(reports, 18);
    // The unmatched report is a dot; the far piece is not drawn.
    assert.strictEqual(tiers[0].indices.length, 12 * 3);
    // Two touching pieces of one tier share their joint: 3 points, 2 quads.
    assert.strictEqual(tiers[1].positions.length, 3 * 2 * 3);
    assert.strictEqual(tiers[1].indices.length, 12);
    assert.strictEqual(tiers[3].indices.length, 6);
  });

  it('keeps the strip width through a bend and lies flat', () => {
    const p = build().tiers[1].positions;
    // The start is square to a line running east: 8 m across, north to south.
    assert.deepStrictEqual(
      [p[0], p[2], p[3], p[5]].map(Math.abs),
      [4, 0, 4, 0]
    );
    // The 90 degree corner is mitred, so both arms stay 8 m wide.
    const corner = Math.hypot(p[6] - p[9], p[8] - p[11]);
    assert.ok(Math.abs(corner - 8 * Math.SQRT2) < 1e-4);
    for (let i = 1; i < p.length; i += 3) assert.strictEqual(p[i], 0);
  });

  it('faces up', () => {
    for (const { positions: p, indices } of build().tiers) {
      for (let i = 0; i < indices.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => indices[i + k] * 3);
        const up =
          (p[b + 2] - p[a + 2]) * (p[c] - p[a]) -
          (p[b] - p[a]) * (p[c + 2] - p[a + 2]);
        assert.ok(up > 0);
      }
    }
  });

  it('counts only the chosen period', () => {
    const { pieces, reports, tiers } = build({ period: 'month' });
    assert.strictEqual(pieces, 2);
    assert.strictEqual(reports, 7);
    assert.ok(tiers[0].indices.length && tiers[2].indices.length);
    assert.strictEqual(build({ period: 'week', radius: 10 }).pieces, 0);
  });
});

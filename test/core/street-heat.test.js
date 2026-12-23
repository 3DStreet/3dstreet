/* global describe, it */

import assert from 'assert';
import {
  HEAT_TIERS,
  heatTier,
  parseCsv,
  parseWktPoints,
  getStreetHeatFormat,
  buildStreetHeat,
  tierMin
} from '../../src/tested/street-heat.js';
import {
  createSurfaceSampler,
  drapeChain,
  flattenChain,
  groundPoints,
  roadProfile
} from '../../src/tested/street-strips.js';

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
      [0, 1, 2, 4, 5, 9, 10, 500].map((n) => heatTier(n)),
      [-1, 0, 1, 1, 2, 2, 3, 3]
    );
  });

  it('asks more reports of longer pieces for the same tier', () => {
    const mins = (m) => HEAT_TIERS.map((_, tier) => tierMin(tier, m));
    assert.deepStrictEqual(mins(25), [1, 2, 5, 10]);
    assert.deepStrictEqual(mins(100), [1, 4, 10, 20]);
    assert.deepStrictEqual(mins(400), [1, 8, 20, 40]);
    assert.strictEqual(heatTier(12, 100), 2);
    // 12 reports: the top tier on 25 m of street, the one below on 100 m.
    assert.strictEqual(build({ lengthM: 100 }).tiers[3].indices.length, 0);
    assert.strictEqual(adapter.file(25), 'bike-bureau-heat.csv');
    assert.strictEqual(adapter.file(100), 'bike-bureau-heat-100m.csv');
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

  it('keeps hills and cuts bumps out of a road profile', () => {
    const along = Array.from({ length: 21 }, (_, i) => i * 6);
    // Up a 15% grade and down again.
    const hill = along.map((s) => 0.15 * Math.min(s, 120 - s));
    const same = hill.slice();
    assert.ok(roadProfile(same, along));
    assert.deepStrictEqual(same, hill);
    // A 10 m tree over two points, and a gap in the surface.
    const surface = hill.slice();
    surface[4] += 10;
    surface[5] += 10;
    surface[15] = NaN;
    roadProfile(surface, along);
    surface.forEach((h, i) =>
      assert.ok(Math.abs(h - hill[i]) < 1.3, String(i))
    );
    // Nothing measured, and gaps at the ends.
    assert.strictEqual(roadProfile([NaN, NaN], [0, 6]), false);
    const ends = [NaN, 5, 5, NaN];
    roadProfile(ends, [0, 6, 12, 18]);
    assert.deepStrictEqual(ends, [5, 5, 5, 5]);
  });

  it('puts every vertex of a street on the ground', () => {
    const { tiers, chains } = build({ stepM: 5 });
    // The three touching pieces are one chain of two strips, plus the dot.
    assert.deepStrictEqual(
      chains.map((c) => c.map((s) => s.tier)),
      [[1, 3], [0]]
    );
    const ground = (x) => 20 + x * 0.1;
    for (const chain of chains) {
      const points = groundPoints(chain);
      const heights = points.filter((_, i) => i % 2 === 0).map(ground);
      assert.ok(drapeChain(tiers, chain, heights));
    }
    for (const { positions: p } of tiers) {
      for (let i = 0; i < p.length; i += 3) {
        // Level across the strip, and the lowest of the road's width.
        assert.ok(Math.abs(p[i + 1] - ground(p[i])) < 1, String(p[i + 1]));
      }
    }
    assert.strictEqual(drapeChain(tiers, chains[0], []), false);
  });

  it('raises busier streets higher, and stays closed on a slope', () => {
    const { tiers, chains } = build({ heightM: 8, stepM: 5 });
    const top = ({ positions: p }) =>
      Math.max(...p.filter((_, i) => i % 3 === 1));
    assert.deepStrictEqual(
      [0, 1, 3].map((t) => top(tiers[t])),
      [2, 4, 8]
    );
    const level = tiers.map(({ positions }) => positions.slice());
    for (const chain of chains) {
      const heights = groundPoints(chain).filter((_, i) => i % 2 === 0);
      assert.ok(
        drapeChain(
          tiers,
          chain,
          heights.map(() => 30)
        )
      );
    }
    assert.strictEqual(top(tiers[3]), 38);
    for (const chain of chains) flattenChain(tiers, chain);
    tiers.forEach(({ positions }, t) => {
      assert.deepStrictEqual(positions, level[t]);
    });
    // Sides are darker than tops, and every vertex has a shade.
    for (const { positions, shades } of tiers) {
      assert.strictEqual(shades.length, positions.length / 3);
      if (shades.length) assert.strictEqual(new Set(shades).size, 2);
    }
  });

  it('finds the topmost surface over each point', () => {
    const { heights, addTriangle } = createSurfaceSampler([1, 1, -9, -9, 2, 2]);
    // A slope, wound either way, and a roof over one of the points.
    addTriangle(0, 0, 0, 100, 100, 0, 0, 0, 100);
    addTriangle(1.5, 30, 1.5, 1.5, 30, 9, 9, 30, 1.5);
    addTriangle(0, -5, 0, 0, -5, 100, 100, -5, 0);
    assert.ok(Math.abs(heights[0] - 1) < 1e-9);
    assert.ok(Number.isNaN(heights[1]));
    assert.ok(Math.abs(heights[2] - 30) < 1e-9);
  });

  it('counts only the chosen period', () => {
    const { pieces, reports, tiers } = build({ period: 'month' });
    assert.strictEqual(pieces, 2);
    assert.strictEqual(reports, 7);
    assert.ok(tiers[0].indices.length && tiers[2].indices.length);
    assert.strictEqual(build({ period: 'week', radius: 10 }).pieces, 0);
  });
});

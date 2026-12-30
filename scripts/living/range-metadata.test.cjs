const { test } = require('node:test');
const assert = require('node:assert/strict');
const { packRanges, unpackRanges } = require('./range-metadata.js');
test('losslessly preserves IDs, missing fields, null and nested provenance', () => {
  const rows = [{ id: 'osm:way/1', version: 0, fragment: null, source: { license: 'ODbL' } }, { id: 'osm:way/1', version: 2, firstVertex: 9 }, { id: 'overture:building/a', firstVertex: 0 }];
  assert.deepEqual(unpackRanges(JSON.parse(JSON.stringify(packRanges(rows)))), rows);
  assert.deepEqual(unpackRanges(packRanges([])), []);
});
test('rejects corrupt indices and duplicate columns', () => {
  const p = packRanges([{ id: 'a' }]);
  p.columns[0].indices[0] = 2;
  assert.throws(() => unpackRanges(p), /index/);
  p.columns[0].indices[0] = 0;
  p.columns.push(p.columns[0]);
  assert.throws(() => unpackRanges(p), /column/);
});

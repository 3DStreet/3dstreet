const { test } = require('node:test');
const assert = require('node:assert/strict');
const { packRanges, packRowRanges, unpackRanges } = require('./range-metadata.js');
test('row layout preserves sparse properties, null, nested provenance and special keys', () => {
  const rows = [JSON.parse('{"__proto__":null,"id":"osm:way/1","source":{"license":"ODbL"}}'), { id: 'overture:building/a', firstVertex: 0 }, { source: null }];
  assert.deepEqual(unpackRanges(JSON.parse(JSON.stringify(packRowRanges(rows)))), rows);
  assert.deepEqual(unpackRanges(packRowRanges([])), []);
});
test('row layout rejects malformed widths, duplicate keys and missing cells', () => {
  for (const mutate of [p => p.keys.push(p.keys[0]), p => p.values[0].pop(), p => p.missing.push([9, 0]), p => p.missing.push([0, 0]), p => p.missing.push(...p.missing)]) {
    const p = packRowRanges([{ id: 'a' }, { other: null }]);
    mutate(p);
    assert.throws(() => unpackRanges(p), /Invalid/);
  }
});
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

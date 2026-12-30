const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { decodeGlb } = require('./glb-payload.js');
const { decodeLbt2 } = require('./lbt2-payload.js');
const load = (extension) => {
  const b = fs.readFileSync(
    `.local-living/fixtures/boston-surface.${extension}`
  );
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
};
test('lossless LBT2 preserves all GLB positions, materials, groups and typed ranges', () => {
  const actual = decodeLbt2(load('lbt2'));
  const expected = decodeGlb(load('glb'));
  assert.deepEqual(actual, expected);
  assert.equal(actual.ranges.length, 4029);
});
test('LBT2 rejects truncated and unsupported payloads', () => {
  const payload = load('lbt2');
  assert.throws(() => decodeLbt2(payload.slice(0, -1)));
  assert.throws(() => decodeLbt2(payload.slice(0, 7)));
  new Uint8Array(payload)[0] = 0;
  assert.throws(() => decodeLbt2(payload));
});

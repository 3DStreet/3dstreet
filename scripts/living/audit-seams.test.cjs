const { test } = require('node:test');
const assert = require('node:assert/strict');
const { compareShared, audit } = require('./audit-seams.cjs');
test('shared-position audit distinguishes gaps, identical and unmatched vertices', () => {
  const a = new Map([
    ['0,0,0', [0, 0, 0]],
    ['1,0,0', [1, 0, 0]],
    ['2,0,0', [2, 0, 0]]
  ]);
  const b = new Map([
    ['0,0,0', [0, 0.03125, 0]],
    ['1,0,0', [1, 0, 0]]
  ]);
  const result = compareShared(a, b);
  assert.equal(result.sharedVertices, 2);
  assert.equal(result.mismatchedVertices, 1);
  assert.equal(result.maxGapM, 0.03125);
});
test('real fixture audit has shared vertices on every adjacent pair', () => {
  for (const pair of audit().pairs) {
    assert.ok(pair.sharedVertices > 0);
    assert.ok(Number.isFinite(pair.maxGapM));
  }
});

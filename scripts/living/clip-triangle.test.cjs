const { test } = require('node:test');
const assert = require('node:assert/strict');
const { clipTriangle } = require('./clip-triangle.cjs');
const cells = [
  [-1, -1, 0, 0],
  [-1, 0, 0, 1],
  [0, -1, 1, 0],
  [0, 0, 1, 1]
];
const area = (t) =>
  Math.hypot(
    (t[4] - t[1]) * (t[8] - t[2]) - (t[5] - t[2]) * (t[7] - t[1]),
    (t[5] - t[2]) * (t[6] - t[0]) - (t[3] - t[0]) * (t[8] - t[2]),
    (t[3] - t[0]) * (t[7] - t[1]) - (t[4] - t[1]) * (t[6] - t[0])
  ) / 2;
test('children conserve sloped triangle area and interpolate elevations within bounds', () => {
  const triangle = [-1, 0, -1, 1, 2, -1, 0, 1, 1];
  let sum = 0;
  for (const b of cells) {
    for (const t of clipTriangle(triangle, b)) {
      sum += area(t);
      for (let i = 0; i < 9; i += 3) {
        assert.ok(t[i] >= b[0] && t[i] <= b[2]);
        assert.ok(t[i + 2] >= b[1] && t[i + 2] <= b[3]);
        assert.ok(Math.abs(t[i + 1] - t[i] - 1) < 1e-12);
      }
    }
  }
  assert.ok(Math.abs(sum - area(triangle)) < 1e-12);
});
test('wall exactly on internal edge has one owner', () => {
  const wall = [0, 0, -1, 0, 4, -1, 0, 0, 0];
  const pieces = cells.flatMap((b) => clipTriangle(wall, b));
  assert.equal(
    pieces.reduce((n, t) => n + area(t), 0),
    area(wall)
  );
});
test('outside triangle produces no geometry', () => {
  assert.deepEqual(
    clipTriangle([2, 0, 2, 3, 0, 2, 2, 0, 3], [-1, -1, 1, 1]),
    []
  );
});

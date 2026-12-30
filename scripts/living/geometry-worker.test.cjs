const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const THREE = require('three');
const { prepare } = require('./geometry-worker.js');
test('worker normals exactly match installed Three on pinned real geometry', () => {
  const bytes = fs.readFileSync(
    '.local-living/fixtures/boston-surface-positions.bin'
  );
  const positions = new Float32Array(
    bytes.buffer,
    bytes.byteOffset,
    bytes.length / 4
  );
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  assert.deepEqual(prepare(positions), geometry.attributes.normal.array);
  geometry.dispose();
});
test('rejects partial triangles and non-Float32 input', () => {
  assert.throws(() => prepare(new Float32Array(8)));
  assert.throws(() => prepare([0, 0, 0]));
});

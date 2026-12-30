const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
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
test('bundled GLB worker decodes real fixture without a blocking import', () => {
  const bytes = fs.readFileSync('.local-living/fixtures/boston-surface.glb');
  let result;
  const scope = {
    Float32Array,
    Uint8Array,
    DataView,
    TextDecoder,
    performance,
    importScripts() {
      assert.fail('Bundled decoder must not request another script');
    },
    self: {
      postMessage(data) {
        result = data;
      }
    }
  };
  vm.runInNewContext(
    fs.readFileSync('scripts/living/glb-payload.js', 'utf8') +
      '\n' +
      fs.readFileSync('scripts/living/geometry-worker.js', 'utf8'),
    scope
  );
  scope.self.onmessage({
    data: {
      format: 'glb',
      buffer: bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.length
      )
    }
  });
  assert.equal(result.error, undefined);
  assert.equal(result.featureRanges, 4029);
  assert.deepEqual(
    Buffer.from(result.positions),
    fs.readFileSync('.local-living/fixtures/boston-surface-positions.bin')
  );
});

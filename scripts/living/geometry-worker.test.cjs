const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const THREE = require('three');
const { prepare, bounds } = require('./geometry-worker.js');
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
      workerBounds: true,
      buffer: bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.length
      )
    }
  });
  assert.equal(result.error, undefined);
  assert.equal(result.featureRanges, 4029);
  assert.deepEqual(JSON.parse(JSON.stringify(result.bounds)),
    bounds(new Float32Array(result.positions)));
  assert.deepEqual(
    Buffer.from(result.positions),
    fs.readFileSync('.local-living/fixtures/boston-surface-positions.bin')
  );
});

test('worker bounds match Three and preserve sampled ray hits for all 68 tiles', () => {
  const { decodeGlb } = require('./glb-payload.js');
  const dir = '.local-living/fixtures/8km-restored';
  const files = fs.readdirSync(dir).filter((f) => /^boston-replacement-(parent-[0-3]|[0-9]+)\.glb$/.test(f));
  assert.equal(files.length, 68);
  for (const file of files) {
    const bytes = fs.readFileSync(dir + '/' + file);
    const decoded = decodeGlb(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
    const positions = new Float32Array(decoded.positions);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
    assert.deepEqual(bounds(positions), {
      center: geometry.boundingSphere.center.toArray(),
      radius: geometry.boundingSphere.radius,
      min: geometry.boundingBox.min.toArray(),
      max: geometry.boundingBox.max.toArray()
    }, file);
    const box = geometry.boundingBox.clone();
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(17, -3, 29);
    mesh.updateMatrixWorld(true);
    const center = box.getCenter(new THREE.Vector3());
    const origins = [center.clone(), box.min.clone(), box.max.clone(),
      center.clone().add(new THREE.Vector3(10000, 0, 10000))];
    for (const origin of origins) {
      origin.y = box.max.y + 1000;
      origin.applyMatrix4(mesh.matrixWorld);
      const ray = new THREE.Raycaster(origin, new THREE.Vector3(0, -1, 0));
      geometry.boundingBox = null;
      const plain = ray.intersectObject(mesh).map((h) => [h.distance, h.faceIndex, h.point.toArray()]);
      geometry.boundingBox = box;
      const boxed = ray.intersectObject(mesh).map((h) => [h.distance, h.faceIndex, h.point.toArray()]);
      assert.deepEqual(boxed, plain, file);
    }
    material.dispose();
    geometry.dispose();
  }
});

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { decodeGlb } = require('./glb-payload.js');
const bytes = fs.readFileSync('.local-living/fixtures/boston-surface.glb');
const buffer = () =>
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length);
const report = JSON.parse(
  fs.readFileSync('.local-living/fixtures/boston-surface-mesh.json')
);
test('GLB worker payload preserves every position, range and material group', () => {
  const decoded = decodeGlb(buffer());
  assert.deepEqual(
    Buffer.from(decoded.positions),
    fs.readFileSync('.local-living/fixtures/boston-surface-positions.bin')
  );
  assert.deepEqual(decoded.ranges, report.ranges);
  assert.deepEqual(decoded.groups, report.groups);
});
test('installed standard GLTFLoader independently reads identical primitives and IDs', async () => {
  const { GLTFLoader } =
    await import('three/examples/jsm/loaders/GLTFLoader.js');
  const gltf = await new GLTFLoader().parseAsync(buffer(), '');
  const primitives = [];
  gltf.scene.traverse((o) => {
    if (o.isMesh) primitives.push(o);
  });
  assert.equal(primitives.length, report.groups.length);
  assert.deepEqual(gltf.userData.ranges, report.ranges);
  const expected = decodeGlb(buffer());
  const positions = Buffer.concat(
    primitives.map((m) =>
      Buffer.from(
        m.geometry.attributes.position.array.buffer,
        m.geometry.attributes.position.array.byteOffset,
        m.geometry.attributes.position.array.byteLength
      )
    )
  );
  assert.deepEqual(positions, Buffer.from(expected.positions));
  primitives.forEach((m, i) => {
    assert.deepEqual(m.material.color.toArray(), expected.materials[i]);
    assert.equal(m.material.roughness, 1);
    assert.equal(m.material.metalness, 0);
    m.geometry.dispose();
    m.material.dispose();
  });
});
test('corrupt/truncated GLBs fail before geometry allocation', () => {
  const b = buffer();
  new DataView(b).setUint32(8, 1, true);
  assert.throws(() => decodeGlb(b));
  assert.throws(() => decodeGlb(buffer().slice(0, 24)));
});

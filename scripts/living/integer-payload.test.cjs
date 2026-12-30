const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { decodeGlb } = require('./glb-payload.js');
const { decodeLbt2 } = require('./lbt2-payload.js');
const { encodeInteger, zeroArea } = require('./integer-payload.cjs');
const arrayBuffer = (b) =>
  b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
test('integer replacement pairs match independent standard loader world positions', async () => {
  const { GLTFLoader } =
    await import('three/examples/jsm/loaders/GLTFLoader.js');
  const { Vector3 } = await import('three');
  for (const tile of ['parent', 0, 1, 2, 3]) {
    const base = `.local-living/fixtures/boston-replacement-${tile}`;
    const buffer = arrayBuffer(fs.readFileSync(base + '.glb'));
    const expected = decodeGlb(buffer);
    assert.deepEqual(
      expected,
      decodeLbt2(arrayBuffer(fs.readFileSync(base + '.lbt2')))
    );
    const gltf = await new GLTFLoader().parseAsync(buffer, '');
    gltf.scene.updateMatrixWorld(true);
    const values = [];
    gltf.scene.traverse((mesh) => {
      if (!mesh.isMesh) return;
      const attribute = mesh.geometry.attributes.position;
      assert.equal(
        attribute.array instanceof Int16Array ||
          attribute.data?.array instanceof Int16Array,
        true
      );
      for (let v = 0; v < attribute.count; v++) {
        const point = new Vector3()
          .fromBufferAttribute(attribute, v)
          .applyMatrix4(mesh.matrixWorld);
        values.push(point.x, point.y, point.z);
      }
      mesh.geometry.dispose();
      mesh.material.dispose();
    });
    assert.deepEqual(
      new Float32Array(values),
      new Float32Array(expected.positions)
    );
    const report = JSON.parse(fs.readFileSync(base + '-mesh.json'));
    assert.equal(report.ranges.length, 4029);
    assert.equal(expected.ranges.length,
      expected.ranges[0].sourceRangeIndex === undefined ? 4029 :
        report.ranges.filter((r) => r.vertexCount).length);
  }
});
test('integer transport rejects overflow and truncated payloads', () => {
  assert.throws(
    () =>
      encodeInteger(new Float32Array([-5000, 0, 0, 5000, 0, 0, 0, 1, 0]), {}),
    /range/
  );
  for (const [format, decode] of [
    ['glb', decodeGlb],
    ['lbt2', decodeLbt2]
  ]) {
    const b = arrayBuffer(
      fs.readFileSync(
        `.local-living/fixtures/boston-replacement-parent.${format}`
      )
    );
    assert.throws(() => decode(b.slice(0, -1)));
  }
});

test('real fixture preserves all nonzero triangle areas and exact feature ranges', () => {
  for (const tile of ['parent', 0, 1, 2, 3]) {
    const base = `.local-living/fixtures/boston-replacement-${tile}`;
    const raw = fs.readFileSync(base + '-positions.bin');
    const source = new Float32Array(arrayBuffer(raw));
    const report = JSON.parse(fs.readFileSync(base + '-mesh.json'));
    const result = decodeGlb(arrayBuffer(fs.readFileSync(base + '.glb')));
    const decoded = new Float32Array(result.positions);
    assert.equal(decoded.length, source.length);
    if (result.ranges[0].sourceRangeIndex !== undefined) {
      const expected = report.ranges.flatMap((r, sourceRangeIndex) =>
        r.vertexCount ? [{ ...r, sourceRangeIndex }] : []
      );
      assert.deepEqual(result.ranges, expected);
      assert.equal(new Set(result.ranges.map((r) => r.sourceRangeIndex)).size,
        result.ranges.length);
    } else {
      assert.deepEqual(result.ranges, report.ranges);
    }
    assert.deepEqual(result.groups, report.groups);
    for (let i = 0; i < source.length; i += 9) {
      assert.equal(zeroArea(source, i), false);
      assert.equal(zeroArea(decoded, i), false, `${tile} triangle ${i / 9}`);
    }
  }
});

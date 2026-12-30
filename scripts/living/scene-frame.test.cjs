const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
test('Boston fixture frame agrees with independent TilesRenderer ellipsoid and ENU matrix', async () => {
  const { inverseBoston, toScene, origin } = await import('./scene-frame.mjs');
  const { WGS84_ELLIPSOID } = await import('3d-tiles-renderer/three');
  const { Matrix4, Vector3 } = require('three');
  const rad = Math.PI / 180;
  const inverse = WGS84_ELLIPSOID.getEastNorthUpFrame(
    origin.latitude * rad,
    origin.longitude * rad,
    0,
    new Matrix4()
  ).invert();
  const bytes = fs.readFileSync(
    '.local-living/fixtures/boston-surface-positions.bin'
  );
  const values = new Float32Array(
    bytes.buffer,
    bytes.byteOffset,
    bytes.length / 4
  );
  // Stratified real vertices, plus fixed 8 km corners. This tests math, not survey accuracy.
  const points = [
    [0, 0, 0],
    [-4000, 0, -4000],
    [4000, 300, 4000]
  ];
  for (let i = 0; i < values.length; i += 3003) {
    points.push(Array.from(values.slice(i, i + 3)));
  }
  for (const point of points) {
    const [lon, lat, height] = inverseBoston(...point);
    const enu = WGS84_ELLIPSOID.getCartographicToPosition(
      lat * rad,
      lon * rad,
      height,
      new Vector3()
    ).applyMatrix4(inverse);
    const expected = [enu.y, enu.z, enu.x];
    toScene(...point).forEach((v, i) =>
      assert(Math.abs(v - expected[i]) < 1e-7)
    );
  }
  assert.throws(() => toScene(NaN, 0, 0));
});
test('common frame preserves every feature range and both candidate positions', () => {
  const read = (name) => fs.readFileSync('.local-living/fixtures/' + name);
  const source = JSON.parse(read('boston-surface-mesh.json'));
  const target = JSON.parse(read('boston-scene-surface-mesh.json'));
  assert.deepEqual(target.ranges, source.ranges);
  assert.deepEqual(target.groups, source.groups);
  const { decodeGlb } = require('./glb-payload.js');
  const { decodeLbt2 } = require('./lbt2-payload.js');
  for (const [ext, decode] of [
    ['glb', decodeGlb],
    ['lbt2', decodeLbt2]
  ]) {
    const b = read('boston-scene-surface.' + ext);
    const decoded = decode(
      b.buffer.slice(b.byteOffset, b.byteOffset + b.length)
    );
    assert.deepEqual(
      Buffer.from(decoded.positions),
      read('boston-scene-surface-positions.bin')
    );
    assert.deepEqual(decoded.ranges, source.ranges);
  }
});

test('standard GLTFLoader reads the common-frame payload and frame policy', async () => {
  const { GLTFLoader } =
    await import('three/examples/jsm/loaders/GLTFLoader.js');
  const b = fs.readFileSync('.local-living/fixtures/boston-scene-surface.glb');
  const gltf = await new GLTFLoader().parseAsync(
    b.buffer.slice(b.byteOffset, b.byteOffset + b.length),
    ''
  );
  const positions = [];
  gltf.scene.traverse((object) => {
    if (!object.isMesh) return;
    const array = object.geometry.attributes.position.array;
    positions.push(
      Buffer.from(array.buffer, array.byteOffset, array.byteLength)
    );
    object.geometry.dispose();
    object.material.dispose();
  });
  assert.deepEqual(
    Buffer.concat(positions),
    fs.readFileSync('.local-living/fixtures/boston-scene-surface-positions.bin')
  );
  assert.equal(gltf.userData.frame.axes, 'north,up,east');
  assert.equal(gltf.userData.frame.verticalDatumResolved, false);
});

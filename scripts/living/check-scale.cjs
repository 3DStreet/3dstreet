// Offline scale audit: equivalent Float32 controls, never a city accuracy gate.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { decodeGlb } = require('./glb-payload.js');
const { decodeLbt2 } = require('./lbt2-payload.js');
const dir = '.local-living/fixtures/8km';
const read = (p) => JSON.parse(fs.readFileSync(p));
const decode = (format, fn) => {
  const b = fs.readFileSync(`${dir}/boston-scene-surface.${format}`);
  return fn(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
};
const glb = decode('glb', decodeGlb);
const lbt2 = decode('lbt2', decodeLbt2);
assert.deepEqual(glb, lbt2);
const mesh = read(`${dir}/boston-scene-surface-mesh.json`);
const bytes = Buffer.from(glb.positions);
assert.equal(
  crypto.createHash('sha256').update(bytes).digest('hex'),
  mesh.geometrySha256
);
assert.deepEqual(glb.ranges, mesh.ranges);
let end = 0;
for (const r of mesh.ranges) {
  assert.equal(r.firstVertex, end);
  assert.equal(r.vertexCount % 3, 0);
  end += r.vertexCount;
}
assert.equal(end, bytes.length / 12);
const nested = [];
for (const name of ['boston-canonical.json', 'boston-ground-canonical.json']) {
  const small = read(`.local-living/fixtures/${name}`);
  const large = read(`${dir}/${name}`);
  const largeById = new Map(large.features.map((f) => [f.id, f]));
  for (const f of small.features) {
    const other = largeById.get(f.id);
    assert.ok(other, `Missing nested source ID ${f.id}`);
    for (const key of ['version', 'height', 'heightBasis', 'sources']) {
      assert.deepEqual(f[key], other[key], `Changed nested ${key} for ${f.id}`);
    }
  }
  nested.push({
    name,
    smallFragments: small.features.length,
    largeFragments: large.features.length,
    nestedIdsVersionsHeightsSourcesMatch: true
  });
}
console.log(
  JSON.stringify(
    {
      fixture: dir,
      triangles: mesh.triangles,
      featureRanges: mesh.ranges.length,
      decodedGeometrySha256: mesh.geometrySha256,
      equivalentGeometryMaterialsRanges: true,
      contiguousRanges: true,
      nested,
      caveat:
        'Whole-mesh Float32 controls only; not nested LOD, selectable identity, surveyed accuracy, terrain or coverage completeness.'
    },
    null,
    2
  )
);

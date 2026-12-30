// Offline fixture contract, not a geometric topology or accuracy certificate.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const dir = process.argv[2] || '.local-living/fixtures/8km';
const manifest = JSON.parse(
  fs.readFileSync(path.join(dir, 'boston-replacement.json'))
);
assert.equal(manifest.extentKm, 8);
const parents = manifest.tiles.filter((t) => t.coarse);
const children = manifest.tiles.filter((t) => !t.coarse);
assert.equal(parents.length, 4);
assert.equal(children.length, 64);
for (const tiles of [parents, children]) {
  const size = tiles === parents ? 4000 : 1000;
  const expected = new Set();
  for (let x = -4000; x < 4000; x += size) {
    for (let z = -4000; z < 4000; z += size) {
      expected.add(JSON.stringify([x, z, x + size, z + size]));
    }
  }
  for (const tile of tiles) {
    assert.ok(expected.delete(JSON.stringify(tile.boundsEastSouthM)));
    assert.equal(tile.integerTransport.newlyCollapsedTriangles, 0);
    assert.equal(tile.ranges, tile.sparseIdentity.sourceRangeCount);
    assert.equal(
      tile.ranges,
      tile.sparseIdentity.residentRangeCount + tile.emptyRanges
    );
    for (const format of ['glb', 'lbt2']) {
      const bytes = fs.readFileSync(path.join(dir, tile.name + '.' + format));
      assert.equal(
        crypto.createHash('sha256').update(bytes).digest('hex'),
        tile.payloadSha256[format]
      );
    }
  }
  assert.equal(expected.size, 0);
}
const hierarchy = parents.map((parent) => {
  const [x, z, xx, zz] = parent.boundsEastSouthM;
  const nested = children.filter((child) => {
    const [a, b, c, d] = child.boundsEastSouthM;
    return a >= x && b >= z && c <= xx && d <= zz;
  });
  assert.equal(nested.length, 16);
  return { parent: parent.name, children: nested.map((t) => t.name) };
});
console.log(
  JSON.stringify(
    {
      hierarchy,
      parentTriangles: parents.reduce((n, t) => n + t.triangles, 0),
      childTriangles: children.reduce((n, t) => n + t.triangles, 0),
      gzipBytes: Object.fromEntries(
        ['glb', 'lbt2'].map((f) => [
          f,
          {
            parents: parents.reduce((n, t) => n + t.gzipBytes[f], 0),
            children: children.reduce((n, t) => n + t.gzipBytes[f], 0)
          }
        ])
      ),
      caveat:
        'Exact partition bounds and payload hashes verified. Bake asserts equal decoded geometry/materials/ranges and source metadata preservation. Not surveyed alignment, seam/topology proof or a runtime scheduler.'
    },
    null,
    2
  )
);

// Offline coarser-grid experiment audit; no topology or recognition claim.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const [before, after] = process.argv.slice(2);
const read = (dir, file) => JSON.parse(fs.readFileSync(path.join(dir, file)));
const a = read(before, 'boston-replacement.json');
const b = read(after, 'boston-replacement.json');
assert.equal(a.sourceHash, b.sourceHash);
assert.equal(a.extentKm, b.extentKm);
assert.equal(a.tiles.length, b.tiles.length);
const changes = b.tiles.map((tile, i) => {
  const old = a.tiles[i];
  assert.equal(tile.name, old.name);
  assert.deepEqual(tile.boundsEastSouthM, old.boundsEastSouthM);
  if (!tile.coarse) {
    assert.deepEqual(tile, old, 'Fine payloads must remain unchanged');
    return null;
  }
  assert.equal(tile.stepXZ, 8);
  assert.equal(tile.stepY, old.stepY);
  assert.ok(tile.maxCoordinateErrorM <= 4);
  const x = read(before, tile.name + '-mesh.json');
  const y = read(after, tile.name + '-mesh.json');
  assert.deepEqual(x.materials, y.materials);
  assert.equal(x.ranges.length, y.ranges.length);
  let lostRanges = 0;
  y.ranges.forEach((r, j) => {
    const previous = x.ranges[j];
    for (const key of Object.keys(previous)) {
      if (!['firstVertex', 'vertexCount', 'representation'].includes(key)) {
        assert.deepEqual(r[key], previous[key]);
      }
    }
    if (previous.vertexCount && !r.vertexCount) lostRanges++;
  });
  return {
    name: tile.name,
    trianglesBefore: old.triangles,
    trianglesAfter: tile.triangles,
    lostNonemptySourceRanges: lostRanges,
    gzipBefore: old.gzipBytes,
    gzipAfter: tile.gzipBytes,
    maxCoordinateErrorM: tile.maxCoordinateErrorM
  };
}).filter(Boolean);
console.log(JSON.stringify({
  before, after, changes,
  caveat: 'Coarser vertex clustering removes collapsed triangles and can erase features. Not topology-preserving simplification, surveyed accuracy or recognizable coverage.'
}, null, 2));

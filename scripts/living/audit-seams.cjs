// Offline diagnostic: shared pre-transport vertices, not a topology proof.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { decodeGlb } = require('./glb-payload.js');
const { decodeLbt2 } = require('./lbt2-payload.js');
function compareShared(a, b) {
  const shared = [];
  for (const [key, point] of a) {
    if (!b.has(key)) continue;
    const other = b.get(key);
    const distance = Math.hypot(...point.map((v, i) => v - other[i]));
    shared.push({
      input: key.split(',').map(Number),
      a: point,
      b: other,
      distance
    });
  }
  return {
    sharedVertices: shared.length,
    mismatchedVertices: shared.filter((v) => v.distance > 0).length,
    maxGapM: Math.max(0, ...shared.map((v) => v.distance)),
    vertices: shared
  };
}
function audit() {
  const manifest = JSON.parse(
    fs.readFileSync('.local-living/fixtures/boston-replacement.json')
  );
  const maps = [];
  for (let tile = 0; tile < 4; tile++) {
    const base = `.local-living/fixtures/boston-replacement-${tile}`;
    const buffer = (file) => {
      const b = fs.readFileSync(file);
      return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
    };
    const input = new Float32Array(buffer(base + '-positions.bin'));
    const glb = decodeGlb(buffer(base + '.glb'));
    assert.deepEqual(glb, decodeLbt2(buffer(base + '.lbt2')));
    const output = new Float32Array(glb.positions);
    assert.equal(input.length, output.length);
    const map = new Map();
    for (let i = 0; i < input.length; i += 3) {
      map.set(
        Array.from(input.subarray(i, i + 3)).join(','),
        Array.from(output.subarray(i, i + 3))
      );
    }
    maps.push(map);
  }
  return {
    policy:
      'Exact shared Float32 input positions across adjacent children, deduplicated per tile. Both codecs verified equivalent. Detects transport-induced separation only; unmatched boundary tessellation, source snapping, T-junctions, topology and parent-child transitions are not validated.',
    payloadHashes: manifest.tiles.map((t) => ({
      name: t.name,
      hashes: t.payloadSha256
    })),
    pairs: [
      [0, 1],
      [0, 2],
      [1, 3],
      [2, 3]
    ].map(([a, b]) => ({ a, b, ...compareShared(maps[a], maps[b]) }))
  };
}
if (require.main === module) {
  const report = audit();
  const out = process.argv[2] || '.local-living/evidence/seam-audit.json';
  fs.writeFileSync(out, JSON.stringify(report, null, 2));
  console.log(
    JSON.stringify(report.pairs.map(({ vertices, ...summary }) => summary))
  );
}
module.exports = { compareShared, audit };

// Offline experiment: restore only features erased by coarse quantization.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { gzipSync } = require('node:zlib');
const { encodeInteger } = require('./integer-payload.cjs');
const { decodeGlb } = require('./glb-payload.js');
const { decodeLbt2 } = require('./lbt2-payload.js');
const [baseline, coarse, out] = process.argv.slice(2);
assert.ok(baseline && coarse && out, 'Provide baseline, coarse and new output directories');
assert.ok(!fs.existsSync(out), 'Output must be new; preserve existing fixtures');
const read = (dir, file) => JSON.parse(fs.readFileSync(path.join(dir, file)));
const hash = (b) => crypto.createHash('sha256').update(b).digest('hex');
const manifest = read(coarse, 'boston-replacement.json');
const original = read(baseline, 'boston-replacement.json');
assert.equal(manifest.sourceHash, original.sourceHash);
fs.cpSync(coarse, out, { recursive: true });
const restored = [];
for (const tile of manifest.tiles) {
  if (!tile.coarse) continue;
  const name = tile.name;
  const oldTile = original.tiles.find((t) => t.name === name);
  assert.deepEqual(tile.boundsEastSouthM, oldTile.boundsEastSouthM);
  const old = read(baseline, name + '-mesh.json');
  const mesh = read(coarse, name + '-mesh.json');
  assert.deepEqual(mesh.materials, old.materials);
  const load = (dir, report) => {
    const bytes = fs.readFileSync(path.join(dir, name + '-positions.bin'));
    assert.equal(hash(bytes), report.geometrySha256);
    return new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
  };
  const oldPositions = load(baseline, old);
  const coarsePositions = load(coarse, mesh);
  const positions = [];
  const groups = [];
  const ranges = mesh.ranges.map((range, i) => {
    const previous = old.ranges[i];
    for (const key of Object.keys(previous)) {
      if (!['firstVertex', 'vertexCount', 'representation'].includes(key)) {
        assert.deepEqual(previous[key], range[key]);
      }
    }
    const restore = previous.vertexCount > 0 && range.vertexCount === 0;
    const selected = restore ? previous : range;
    const report = restore ? old : mesh;
    const buffer = restore ? oldPositions : coarsePositions;
    const firstVertex = positions.length / 3;
    if (restore) restored.push({ tile: name, sourceRangeIndex: i, source: previous, triangles: previous.vertexCount / 3 });
    if (selected.vertexCount) {
      const materialIndex = report.groups.find((g) => selected.firstVertex >= g.start && selected.firstVertex < g.start + g.count).materialIndex;
      for (let k = selected.firstVertex * 3; k < (selected.firstVertex + selected.vertexCount) * 3; k++) {
        positions.push(buffer[k]);
      }
      const last = groups.at(-1);
      if (last?.materialIndex === materialIndex) last.count += selected.vertexCount;
      else groups.push({ start: firstVertex, count: selected.vertexCount, materialIndex });
    }
    return { ...range, firstVertex, vertexCount: selected.vertexCount, representation: selected.representation };
  });
  const floats = new Float32Array(positions);
  const bytes = Buffer.from(floats.buffer);
  const report = { ...mesh, ranges, groups, geometrySha256: hash(bytes), triangles: positions.length / 9 };
  const encoded = encodeInteger(floats, { ...report, ranges: ranges.flatMap((r, sourceRangeIndex) => r.vertexCount ? [{ ...r, sourceRangeIndex }] : []) }, 1 / 16);
  const decode = (b, fn) => fn(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  assert.deepEqual(decode(encoded.glb, decodeGlb), decode(encoded.lbt2, decodeLbt2));
  assert.deepEqual(Buffer.from(decode(encoded.glb, decodeGlb).positions), Buffer.from(encoded.decoded.buffer));
  fs.writeFileSync(path.join(out, name + '-positions.bin'), bytes);
  fs.writeFileSync(path.join(out, name + '-mesh.json'), JSON.stringify(report));
  for (const format of ['glb', 'lbt2']) {
    fs.writeFileSync(path.join(out, name + '.' + format), encoded[format]);
    tile.payloadSha256[format] = hash(encoded[format]);
    tile.gzipBytes[format] = gzipSync(encoded[format], { level: 6 }).length;
  }
  tile.triangles = report.triangles;
  tile.geometrySha256 = report.geometrySha256;
  tile.emptyRanges = ranges.filter((r) => !r.vertexCount).length;
  tile.sparseIdentity.residentRangeCount = ranges.length - tile.emptyRanges;
  tile.sparseIdentity.absentSourceRangeIndices = ranges.flatMap((r, i) => r.vertexCount ? [] : [i]);
  tile.integerTransport = { translation: encoded.translation, scale: encoded.scale, additionalMaxSceneErrorM: encoded.maxError, newlyCollapsedTriangles: encoded.newlyCollapsedTriangles, decodedSha256: hash(Buffer.from(encoded.decoded.buffer)) };
  tile.restoredSourceRangeIndices = restored.filter((r) => r.tile === name).map((r) => r.sourceRangeIndex);
}
manifest.restorationPolicy = 'Restore only ranges nonempty at 2 m and empty at 8 m, using original 2 m scene vertices; other coarse triangles and all fine payloads retained. No topology or recognition guarantee.';
fs.writeFileSync(path.join(out, 'boston-replacement.json'), JSON.stringify(manifest, null, 2));
console.log(JSON.stringify({ baseline, coarse, out, restored, manifest }, null, 2));

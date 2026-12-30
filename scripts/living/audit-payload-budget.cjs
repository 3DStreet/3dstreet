// Offline step 0 accounting. Does not rewrite fixtures or remove feature IDs.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const [fixture, ...runs] = process.argv.slice(2);
assert.ok(fixture && runs.length, 'Supply fixture directory and production run directories');
const read = (file) => JSON.parse(fs.readFileSync(file));
const manifest = read(path.join(fixture, 'boston-replacement.json'));
const gzipBytes = (b) => zlib.gzipSync(b, { level: 6 }).length;
const rows = [];
for (const tile of manifest.tiles.filter((t) => t.coarse)) {
  let ranges;
  for (const format of ['glb', 'lbt2']) {
    const b = fs.readFileSync(path.join(fixture, tile.name + '.' + format));
    const glb = format === 'glb';
    assert.equal(b.toString('ascii', 0, 4), glb ? 'glTF' : 'LBT2');
    const length = b.readUInt32LE(glb ? 12 : 4);
    const offset = glb ? 20 : 8;
    const metadata = b.subarray(offset, offset + length);
    const doc = JSON.parse(metadata);
    const ids = glb ? doc.extras.ranges : doc.ranges;
    if (ranges) assert.deepEqual(ids, ranges, 'Equivalent feature ranges required');
    ranges = ids;
    const geometry = b.subarray(offset + length + (glb ? 8 : 0));
    assert.equal(b.length, metadata.length + geometry.length + (glb ? 28 : 8));
    rows.push({ name: tile.name, format, triangles: tile.triangles,
      featureRanges: ids.length,
      sha256: crypto.createHash('sha256').update(b).digest('hex'),
      rawBytes: b.length, gzipBytes: gzipBytes(b),
      metadataRawBytes: metadata.length, geometryRawBytes: geometry.length,
      metadataStandaloneGzipBytes: gzipBytes(metadata),
      geometryStandaloneGzipBytes: gzipBytes(geometry),
      rangesStandaloneGzipBytes: gzipBytes(Buffer.from(JSON.stringify(ids))) });
  }
}
const observations = [];
for (const dir of runs) {
  for (const profile of ['desktop', 'phone-sized']) {
    const r = read(path.join(dir, profile + '.json'));
    assert.equal(r.errors, 0);
    const p = r.replacement;
    const parents = rows.filter((t) => t.format === r.format);
    assert.equal(parents.length, p.parentCount);
    const resources = parents.map((tile) => {
      const entries = r.resources.filter((e) => e.path === '/bench/' + tile.name + '.' + r.format);
      assert.equal(entries.length, 1, 'Exactly one observed response per parent');
      assert.equal(entries[0].encodedBodySize, tile.gzipBytes, 'Observed body must match local gzip');
      assert.equal(entries[0].decodedBodySize, tile.rawBytes);
      const t = p.tiles.find((e) => e.name === tile.name);
      return { name: tile.name, ...entries[0],
        fetchToReceivedMs: t.received - t.fetchStart,
        workerComputeMs: t.workerComputeMs,
        receivedToPreparedMs: t.prepared - t.received,
        preparedToDrawMs: t.firstDraw - t.prepared };
    });
    const bodyBytes = parents.reduce((sum, t) => sum + t.gzipBytes, 0);
    observations.push({ dir, profile, format: r.format, resources,
      parentBodyBytes: bodyBytes,
      idealSerializationMsAt20Mbps: bodyBytes * 8 / 20000,
      parentCallbackMs: p.parentDraw - p.layerOn,
      caveat: 'Serialization calculation assumes one shared 20 Mbps link, excludes latency/headers/decode/render; not a browser onset measurement or guarantee of CDP aggregate shaping.' });
  }
}
console.log(JSON.stringify({ fixture, sourceHash: manifest.sourceHash, rows, observations,
  caveat: 'Standalone gzip components are diagnostic and not additive attribution of the full gzip stream. Ranges remain in both payloads. No bytes-to-recognition, accuracy, topology or gate pass inferred.' }, null, 2));

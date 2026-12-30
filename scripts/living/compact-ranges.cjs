// Offline experiment; new private fixture only, no scene/product format changes.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { gzipSync } = require('node:zlib');
const { createHash } = require('node:crypto');
const { packRanges, packRowRanges, unpackRanges } = require('./range-metadata.js');
const { decodeGlb } = require('./glb-payload.js');
const { decodeLbt2 } = require('./lbt2-payload.js');
const [source, out, representation = 'dictionary'] = process.argv.slice(2);
assert.ok(['dictionary', 'rows'].includes(representation), 'Unknown representation');
assert.ok(source && out && !fs.existsSync(out), 'Supply existing source and new output');
const manifest = JSON.parse(fs.readFileSync(path.join(source, 'boston-replacement.json')));
fs.cpSync(source, out, { recursive: true });
const hash = (b) => createHash('sha256').update(b).digest('hex');
const rows = [];
for (const tile of manifest.tiles) {
  let equivalent;
  for (const format of ['glb', 'lbt2']) {
    const glb = format === 'glb';
    const b = fs.readFileSync(path.join(source, tile.name + '.' + format));
    assert.equal(hash(b), tile.payloadSha256[format]);
    const start = glb ? 20 : 8;
    const length = b.readUInt32LE(glb ? 12 : 4);
    const doc = JSON.parse(b.subarray(start, start + length));
    const metadata = glb ? doc.extras : doc;
    metadata.packedRanges = (representation === 'rows' ? packRowRanges : packRanges)(metadata.ranges);
    assert.deepEqual(unpackRanges(metadata.packedRanges), metadata.ranges);
    delete metadata.ranges;
    const json = Buffer.from(JSON.stringify(doc));
    const padded = Buffer.alloc(Math.ceil(json.length / 4) * 4, 32);
    json.copy(padded);
    const head = Buffer.from(b.subarray(0, start));
    head.writeUInt32LE(padded.length, glb ? 12 : 4);
    const result = Buffer.concat([head, padded, b.subarray(start + length)]);
    if (glb) result.writeUInt32LE(result.length, 8);
    const decode = (bytes) => (glb ? decodeGlb : decodeLbt2)(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
    const decoded = decode(result);
    assert.deepEqual(decoded, decode(b), 'All decoded geometry, materials, IDs and ranges unchanged');
    if (equivalent) assert.deepEqual(decoded, equivalent);
    equivalent = decoded;
    fs.writeFileSync(path.join(out, tile.name + '.' + format), result);
    const gzipBytes = gzipSync(result, { level: 6 }).length;
    rows.push({ name: tile.name, coarse: tile.coarse, format, oldBytes: b.length, newBytes: result.length,
      oldGzipBytes: gzipSync(b, { level: 6 }).length, gzipBytes, ranges: decoded.ranges.length,
      geometrySha256: hash(Buffer.from(decoded.positions)), sha256: hash(result) });
    tile.payloadSha256[format] = hash(result);
    tile.gzipBytes[format] = gzipBytes;
  }
}
manifest.metadataExperiment = `Lossless ${representation}; full ranges reconstructed in worker; all decoded fields/geometry compared exactly. Benchmark only.`;
fs.writeFileSync(path.join(out, 'boston-replacement.json'), JSON.stringify(manifest, null, 2));
console.log(JSON.stringify({ source, out, representation, rows }, null, 2));

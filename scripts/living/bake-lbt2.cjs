// Step 0 only. LBT2 u1 byte deltas adapted from Living Boston (MIT).
// See LIVING-BOSTON-LICENSE.txt. Preserve Float32 bytes, without quantization.
const fs = require('node:fs');
const fixtureDirectory =
  process.env.LIVING_FIXTURE_DIR || '.local-living/fixtures';
const fixture =
  process.env.LIVING_FIXTURE ||
  (process.env.LIVING_SCENE_FRAME === '1'
    ? 'boston-scene-surface'
    : 'boston-surface');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const { decodeGlb } = require('./glb-payload.js');
const glb = fs.readFileSync(`${fixtureDirectory}/${fixture}.glb`);
const decoded = decodeGlb(
  glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.length)
);
const bytes = new Uint8Array(decoded.positions);
const body = Buffer.alloc(bytes.length);
// u1 width 4 stores byte lanes independently, exactly supported by upstream.
for (let lane = 0; lane < 4; lane++) {
  let previous = 0;
  for (let i = lane; i < bytes.length; i += 4) {
    body[lane * (bytes.length / 4) + (i - lane) / 4] = bytes[i] - previous;
    previous = bytes[i];
  }
}
const meshReport = JSON.parse(
  fs.readFileSync(`${fixtureDirectory}/${fixture}-mesh.json`)
);
const metadata = {
  layout: 'float32-le-bytes',
  geometrySha256: meshReport.geometrySha256,
  frame:
    meshReport.framePolicy ||
    'Approximate Boston east/up/south; flat diagnostic only; no resolved elevation datum',
  groups: decoded.groups,
  materials: decoded.materials,
  ranges: decoded.ranges,
  attribution:
    'Overture Maps Foundation; OpenStreetMap contributors; Microsoft; Esri Community Maps; USGS. ODbL 1.0; see pinned source locks.',
  s: { positions: [0, bytes.length, 'u1', 4] }
};
const json = Buffer.from(JSON.stringify(metadata));
const header = Buffer.alloc(8 + Math.ceil(json.length / 4) * 4, 32);
header.write('LBT2');
header.writeUInt32LE(header.length - 8, 4);
json.copy(header, 8);
const payload = Buffer.concat([header, body]);
fs.writeFileSync(`${fixtureDirectory}/${fixture}.lbt2`, payload);
const report = {
  bytes: payload.length,
  gzip6Bytes: zlib.gzipSync(payload, { level: 6 }).length,
  sha256: crypto.createHash('sha256').update(payload).digest('hex'),
  featureRanges: decoded.ranges.length,
  triangles: bytes.length / 36,
  caveat:
    'LBT2 lossless Float32 byte layout; not upstream quantized mesh layout or TilesRenderer plugin'
};
fs.writeFileSync(
  `${process.env.LIVING_BAKE_EVIDENCE_DIR || '.local-living/evidence'}/${process.env.LIVING_FIXTURE ? fixture + '-' : process.env.LIVING_SCENE_FRAME === '1' ? 'scene-frame-' : ''}lbt2-bake.json`,
  JSON.stringify(report, null, 2)
);
console.log(JSON.stringify(report));

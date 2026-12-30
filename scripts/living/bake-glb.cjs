// Offline step 0 payload experiment; optional common frame, no product integration.
const fs = require('node:fs');
const fixtureDirectory =
  process.env.LIVING_FIXTURE_DIR || '.local-living/fixtures';
const fixture =
  process.env.LIVING_FIXTURE ||
  (process.env.LIVING_SCENE_FRAME === '1'
    ? 'boston-scene-surface'
    : 'boston-surface');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const THREE = require('three');
const report = JSON.parse(
  fs.readFileSync(`${fixtureDirectory}/${fixture}-mesh.json`)
);
const binary = fs.readFileSync(`${fixtureDirectory}/${fixture}-positions.bin`);
const positions = new Float32Array(
  binary.buffer,
  binary.byteOffset,
  binary.length / 4
);
const accessors = report.groups.map((group, i) => {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let v = group.start; v < group.start + group.count; v++) {
    for (let axis = 0; axis < 3; axis++) {
      const value = positions[v * 3 + axis];
      min[axis] = Math.min(min[axis], value);
      max[axis] = Math.max(max[axis], value);
    }
  }
  return {
    bufferView: i,
    componentType: 5126,
    count: group.count,
    type: 'VEC3',
    min,
    max
  };
});
const document = {
  asset: {
    version: '2.0',
    generator: '3DStreet step 0 local experiment',
    copyright:
      'Overture Maps Foundation; OpenStreetMap contributors; Microsoft; Esri Community Maps; USGS. ODbL 1.0; see pinned source locks.'
  },
  scene: 0,
  scenes: [{ nodes: [0] }],
  nodes: [{ mesh: 0 }],
  buffers: [{ byteLength: binary.length }],
  bufferViews: report.groups.map((g) => ({
    buffer: 0,
    byteOffset: g.start * 12,
    byteLength: g.count * 12,
    target: 34962
  })),
  accessors,
  materials: report.materials.map((value) => ({
    pbrMetallicRoughness: {
      baseColorFactor: [...new THREE.Color(value).toArray(), 1],
      metallicFactor: 0,
      roughnessFactor: 1
    }
  })),
  meshes: [
    {
      primitives: report.groups.map((g, i) => ({
        attributes: { POSITION: i },
        material: g.materialIndex,
        mode: 4
      }))
    }
  ],
  extras: {
    frame:
      report.framePolicy ||
      'Approximate Boston east/up/south; flat diagnostic only; no resolved elevation datum',
    ranges: report.ranges,
    geometrySha256: report.geometrySha256
  }
};
const json = Buffer.from(JSON.stringify(document));
const padded = Buffer.alloc(Math.ceil(json.length / 4) * 4, 32);
json.copy(padded);
const header = Buffer.alloc(20);
header.writeUInt32LE(0x46546c67, 0);
header.writeUInt32LE(2, 4);
header.writeUInt32LE(28 + padded.length + binary.length, 8);
header.writeUInt32LE(padded.length, 12);
header.writeUInt32LE(0x4e4f534a, 16);
const binHeader = Buffer.alloc(8);
binHeader.writeUInt32LE(binary.length, 0);
binHeader.writeUInt32LE(0x004e4942, 4);
const glb = Buffer.concat([header, padded, binHeader, binary]);
fs.writeFileSync(`${fixtureDirectory}/${fixture}.glb`, glb);
const evidence = {
  bytes: glb.length,
  gzip6Bytes: zlib.gzipSync(glb, { level: 6 }).length,
  rawPositionBytes: binary.length,
  sha256: crypto.createHash('sha256').update(glb).digest('hex'),
  triangles: report.triangles,
  featureRanges: report.ranges.length,
  compressionUsedInBrowser: 'none',
  caveat: 'GLB payload only, not 3D Tiles, terrain, LOD or LBT2 comparison'
};
fs.writeFileSync(
  `${process.env.LIVING_BAKE_EVIDENCE_DIR || '.local-living/evidence'}/${process.env.LIVING_FIXTURE ? fixture + '-' : process.env.LIVING_SCENE_FRAME === '1' ? 'scene-frame-' : ''}glb-bake.json`,
  JSON.stringify(evidence, null, 2)
);
console.log(JSON.stringify(evidence));

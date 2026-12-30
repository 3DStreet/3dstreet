// Benchmark only. LBT2 i2 delta/zigzag byte planes adapted from Living Boston
// tools/bake/codec.py (MIT); see LIVING-BOSTON-LICENSE.txt.
const assert = require('node:assert/strict');
const THREE = require('three');
function zeroArea(positions, i) {
  const a = [
    positions[i + 3] - positions[i],
    positions[i + 4] - positions[i + 1],
    positions[i + 5] - positions[i + 2]
  ];
  const b = [
    positions[i + 6] - positions[i],
    positions[i + 7] - positions[i + 1],
    positions[i + 8] - positions[i + 2]
  ];
  return (
    Math.hypot(
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0]
    ) === 0
  );
}
function encodeInteger(positions, report, step = 1 / 16) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  positions.forEach((v, i) => {
    min[i % 3] = Math.min(min[i % 3], v);
    max[i % 3] = Math.max(max[i % 3], v);
  });
  const translation = min.map(
    (v, i) => Math.round((v + max[i]) / 2 / step) * step || 0
  );
  const scale = [step, step, step];
  const count = positions.length / 3;
  const packed = new Int16Array(count * 4);
  const decoded = new Float32Array(positions.length);
  let maxError = 0;
  for (let i = 0; i < positions.length; i++) {
    const axis = i % 3;
    const q = Math.round((positions[i] - translation[axis]) / step) || 0;
    assert.ok(q >= -32768 && q <= 32767, 'Tile exceeds signed integer range');
    packed[Math.floor(i / 3) * 4 + axis] = q;
    decoded[i] = q * step + translation[axis];
    maxError = Math.max(maxError, Math.abs(decoded[i] - positions[i]));
  }
  let newlyCollapsedTriangles = 0;
  for (let i = 0; i < positions.length; i += 9) {
    if (!zeroArea(positions, i) && zeroArea(decoded, i))
      {newlyCollapsedTriangles++;}
  }
  // Refine the whole tile, preserving vertex order and every feature range.
  // Reject when finer precision cannot fit int16; never silently remove faces.
  if (newlyCollapsedTriangles) {
    assert.ok(
      step > 1 / 1024,
      'Cannot preserve triangle area within precision limit'
    );
    return encodeInteger(positions, report, step / 2);
  }
  const materials = report.materials.map((m) => new THREE.Color(m).toArray());
  const doc = {
    asset: {
      version: '2.0',
      copyright:
        'Overture Maps Foundation; OpenStreetMap contributors; Microsoft; Esri Community Maps; USGS. See pinned source locks.'
    },
    extensionsUsed: ['KHR_mesh_quantization'],
    extensionsRequired: ['KHR_mesh_quantization'],
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, translation, scale }],
    buffers: [{ byteLength: packed.byteLength }],
    bufferViews: report.groups.map((g) => ({
      buffer: 0,
      byteOffset: g.start * 8,
      byteLength: g.count * 8,
      byteStride: 8,
      target: 34962
    })),
    accessors: report.groups.map((g, index) => {
      const lo = [32767, 32767, 32767];
      const hi = [-32768, -32768, -32768];
      for (let v = g.start; v < g.start + g.count; v++) {
        for (let a = 0; a < 3; a++) {
          lo[a] = Math.min(lo[a], packed[v * 4 + a]);
          hi[a] = Math.max(hi[a], packed[v * 4 + a]);
        }
      }
      return {
        bufferView: index,
        componentType: 5122,
        count: g.count,
        type: 'VEC3',
        min: lo,
        max: hi
      };
    }),
    materials: materials.map((m) => ({
      pbrMetallicRoughness: {
        baseColorFactor: [...m, 1],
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
    extras: { ranges: report.ranges, frame: report.framePolicy }
  };
  const pad = (value) => {
    const b = Buffer.from(JSON.stringify(value));
    const out = Buffer.alloc(Math.ceil(b.length / 4) * 4, 32);
    b.copy(out);
    return out;
  };
  const json = pad(doc);
  const header = Buffer.alloc(20);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(28 + json.length + packed.byteLength, 8);
  header.writeUInt32LE(json.length, 12);
  header.writeUInt32LE(0x4e4f534a, 16);
  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(packed.byteLength, 0);
  binHeader.writeUInt32LE(0x004e4942, 4);
  const glb = Buffer.concat([
    header,
    json,
    binHeader,
    Buffer.from(packed.buffer)
  ]);
  const body = Buffer.alloc(packed.byteLength);
  for (let lane = 0; lane < 4; lane++) {
    let previous = 0;
    for (let v = 0; v < count; v++) {
      const value = packed[v * 4 + lane];
      const delta = ((value - previous) << 16) >> 16;
      const zigzag = ((delta << 1) ^ (delta >> 31)) & 65535;
      body[lane * count * 2 + v] = zigzag & 255;
      body[lane * count * 2 + count + v] = zigzag >> 8;
      previous = value;
    }
  }
  const meta = pad({
    layout: 'int16-local',
    translation,
    scale,
    groups: report.groups,
    materials,
    ranges: report.ranges,
    attribution: doc.asset.copyright,
    s: { positions: [0, packed.length, 'i2', 4] }
  });
  const lhead = Buffer.alloc(8);
  lhead.write('LBT2');
  lhead.writeUInt32LE(meta.length, 4);
  return {
    glb,
    lbt2: Buffer.concat([lhead, meta, body]),
    decoded,
    maxError,
    newlyCollapsedTriangles,
    translation,
    scale
  };
}
module.exports = { encodeInteger, zeroArea };

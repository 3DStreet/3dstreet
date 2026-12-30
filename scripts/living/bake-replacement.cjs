// Offline bounded replacement experiment. Existing licensed fixture only.
const fs = require('node:fs');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { decodeGlb } = require('./glb-payload.js');
const { decodeLbt2 } = require('./lbt2-payload.js');
const assert = require('node:assert/strict');
const dir = '.local-living/fixtures/';
const source = JSON.parse(
  fs.readFileSync(dir + 'boston-scene-surface-mesh.json')
);
const raw = fs.readFileSync(dir + 'boston-scene-surface-positions.bin');
const input = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
const manifest = {
  sourceHash: source.geometrySha256,
  framePolicy: source.framePolicy,
  policy:
    '2 km parent; four triangle-centroid partitions with overlapping geometric bounds; atomic whole-parent replacement. Not the planned clipped 1 km tile grid. Coordinates quantized, Float32 transport retained.',
  tiles: []
};
for (let tile = -1; tile < 4; tile++) {
  const positions = [];
  const ranges = [];
  const groups = [];
  const step = tile === -1 ? 2 : 1 / 16;
  let removed = 0;
  let maxError = 0;
  for (const range of source.ranges) {
    const first = positions.length / 3;
    const materialIndex = source.groups.find(
      (g) =>
        range.firstVertex >= g.start && range.firstVertex < g.start + g.count
    ).materialIndex;
    for (
      let v = range.firstVertex;
      v < range.firstVertex + range.vertexCount;
      v += 3
    ) {
      const triangle = Array.from(input.subarray(v * 3, v * 3 + 9));
      const child =
        (triangle[0] + triangle[3] + triangle[6] >= 0 ? 2 : 0) +
        (triangle[2] + triangle[5] + triangle[8] >= 0 ? 1 : 0);
      if (tile !== -1 && child !== tile) continue;
      // Keep thin ground display offsets and roof elevations at fine precision.
      const q = triangle.map(
        (x, i) =>
          Math.round(x / (i % 3 === 1 ? 1 / 16 : step)) *
          (i % 3 === 1 ? 1 / 16 : step)
      );
      for (let i = 0; i < 9; i++) {
        maxError = Math.max(maxError, Math.abs(q[i] - triangle[i]));
      }
      const a = [q[3] - q[0], q[4] - q[1], q[5] - q[2]];
      const b = [q[6] - q[0], q[7] - q[1], q[8] - q[2]];
      if (
        Math.hypot(
          a[1] * b[2] - a[2] * b[1],
          a[2] * b[0] - a[0] * b[2],
          a[0] * b[1] - a[1] * b[0]
        ) === 0
      ) {
        removed++;
        continue;
      }
      positions.push(...q);
    }
    const count = positions.length / 3 - first;
    if (!count) continue;
    ranges.push({
      ...range,
      firstVertex: first,
      vertexCount: count,
      partition: tile
    });
    const last = groups.at(-1);
    if (last?.materialIndex === materialIndex) last.count += count;
    else groups.push({ start: first, count, materialIndex });
  }
  const binary = Buffer.from(new Float32Array(positions).buffer);
  const geometrySha256 = crypto
    .createHash('sha256')
    .update(binary)
    .digest('hex');
  const name = 'boston-replacement-' + (tile === -1 ? 'parent' : tile);
  const report = {
    materials: source.materials,
    groups,
    ranges,
    framePolicy: source.framePolicy,
    geometrySha256,
    triangles: positions.length / 9
  };
  fs.writeFileSync(dir + name + '-positions.bin', binary);
  fs.writeFileSync(dir + name + '-mesh.json', JSON.stringify(report));
  for (const format of ['glb', 'lbt2']) {
    execFileSync(process.execPath, ['scripts/living/bake-' + format + '.cjs'], {
      env: { ...process.env, LIVING_FIXTURE: name },
      stdio: 'pipe'
    });
  }
  const decode = (format, fn) => {
    const b = fs.readFileSync(dir + name + '.' + format);
    return fn(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  };
  const glb = decode('glb', decodeGlb);
  const lbt = decode('lbt2', decodeLbt2);
  assert.deepEqual(glb, lbt);
  assert.deepEqual(Buffer.from(glb.positions), binary);
  assert.equal(
    ranges.reduce((n, r) => n + r.vertexCount, 0),
    positions.length / 3
  );
  manifest.tiles.push({
    name,
    stepXZ: step,
    stepY: 1 / 16,
    triangles: report.triangles,
    ranges: ranges.length,
    removedDegenerateTriangles: removed,
    maxCoordinateErrorM: maxError,
    geometrySha256,
    gzipBytes: Object.fromEntries(
      ['glb', 'lbt2'].map((f) => [
        f,
        require('node:zlib').gzipSync(fs.readFileSync(dir + name + '.' + f), {
          level: 6
        }).length
      ])
    )
  });
}
fs.writeFileSync(
  dir + 'boston-replacement.json',
  JSON.stringify(manifest, null, 2)
);
fs.writeFileSync(
  '.local-living/evidence/replacement-bake.json',
  JSON.stringify(manifest, null, 2)
);
console.log(JSON.stringify(manifest, null, 2));

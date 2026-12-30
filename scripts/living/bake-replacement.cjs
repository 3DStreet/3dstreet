// Offline bounded replacement experiment. Existing licensed fixture only.
const fs = require('node:fs');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { decodeGlb } = require('./glb-payload.js');
const { decodeLbt2 } = require('./lbt2-payload.js');
const assert = require('node:assert/strict');
const { encodeInteger } = require('./integer-payload.cjs');
const { clipTriangle } = require('./clip-triangle.cjs');
async function main() {
  const { toScene, framePolicy } = await import('./scene-frame.mjs');
  const integer = process.env.LIVING_INTEGER === '1';
  const sparse = process.env.LIVING_SPARSE === '1';
  const coarseStep = Number(process.env.LIVING_COARSE_STEP || 2);
  assert.ok([2, 4, 8].includes(coarseStep), 'Coarse grid must be 2, 4 or 8 metres');
  assert.ok(!sparse || integer, 'Sparse experiment requires integer transport');
  const dir =
    (process.env.LIVING_FIXTURE_DIR || '.local-living/fixtures') + '/';
  const large = process.env.LIVING_CAMERA_SCALE === '4';
  const specs = large
    ? [4000, 1000].flatMap((size) =>
        Array.from({ length: (8000 / size) ** 2 }, (_, i) => {
          const width = 8000 / size;
          const x = -4000 + Math.floor(i / width) * size;
          const z = -4000 + (i % width) * size;
          return {
            tile: size === 4000 ? 'parent-' + i : i,
            coarse: size === 4000,
            bounds: [x, z, x + size, z + size]
          };
        })
      )
    : Array.from({ length: 5 }, (_, i) => {
        const tile = i - 1;
        return {
          tile,
          coarse: tile === -1,
          bounds:
            tile === -1
              ? [-1000, -1000, 1000, 1000]
              : [
                  tile >= 2 ? 0 : -1000,
                  tile % 2 ? 0 : -1000,
                  tile >= 2 ? 1000 : 0,
                  tile % 2 ? 1000 : 0
                ]
        };
      });
  const source = JSON.parse(fs.readFileSync(dir + 'boston-surface-mesh.json'));
  const raw = fs.readFileSync(dir + 'boston-surface-positions.bin');
  assert.equal(
    crypto.createHash('sha256').update(raw).digest('hex'),
    source.geometrySha256
  );
  const input = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
  const manifest = {
    sourceHash: source.geometrySha256,
    framePolicy,
    extentKm: large ? 8 : 2,
    policy:
      'Pinned Boston nested parents and clipped 1 km children; quantize in source frame then transform through WGS84/ECEF to scene. Optional signed int16 tile-local transport applies an additional adaptive scene grid starting at 6.25 cm; see each tile integerTransport. Zero-vertex identity ranges preserved.',
    tiles: []
  };
  for (const { tile, coarse, bounds } of specs) {
    const positions = [];
    const ranges = [];
    const groups = [];
    const step = coarse ? coarseStep : 1 / 16;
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
        for (const clipped of clipTriangle(triangle, bounds)) {
          // Keep thin ground display offsets and roof elevations at fine precision.
          const q = clipped.map(
            (x, i) =>
              Math.round(x / (i % 3 === 1 ? 1 / 16 : step)) *
              (i % 3 === 1 ? 1 / 16 : step)
          );
          for (let i = 0; i < 9; i++) {
            maxError = Math.max(maxError, Math.abs(q[i] - clipped[i]));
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
          for (let i = 0; i < 9; i += 3) {
            assert.ok(q[i] >= bounds[0] && q[i] <= bounds[2]);
            assert.ok(q[i + 2] >= bounds[1] && q[i + 2] <= bounds[3]);
            positions.push(...toScene(q[i], q[i + 1], q[i + 2]));
          }
        }
      }
      const count = positions.length / 3 - first;
      ranges.push({
        ...range,
        firstVertex: first,
        vertexCount: count,
        partition: tile,
        representation: count
          ? 'geometry'
          : 'empty-after-clipping-or-quantization'
      });
      if (!count) continue;
      const last = groups.at(-1);
      if (last?.materialIndex === materialIndex) last.count += count;
      else groups.push({ start: first, count, materialIndex });
    }
    assert.equal(ranges.length, source.ranges.length);
    for (let i = 0; i < ranges.length; i++) {
      for (const key of Object.keys(source.ranges[i])) {
        if (!['firstVertex', 'vertexCount'].includes(key)) {
          assert.deepEqual(ranges[i][key], source.ranges[i][key]);
        }
      }
    }
    let binary = Buffer.from(new Float32Array(positions).buffer);
    const geometrySha256 = crypto
      .createHash('sha256')
      .update(binary)
      .digest('hex');
    const name = 'boston-replacement-' + (tile === -1 ? 'parent' : tile);
    const report = {
      materials: source.materials,
      groups,
      ranges,
      framePolicy,
      geometrySha256,
      triangles: positions.length / 9
    };
    fs.writeFileSync(dir + name + '-positions.bin', binary);
    fs.writeFileSync(dir + name + '-mesh.json', JSON.stringify(report));
    const encoded = integer
      ? encodeInteger(
          new Float32Array(positions),
          sparse
            ? {
                ...report,
                ranges: ranges.flatMap((r, sourceRangeIndex) =>
                  r.vertexCount ? [{ ...r, sourceRangeIndex }] : []
                )
              }
            : report,
          process.env.LIVING_SHARED_GRID === '1' && !coarse ? 1 / 32 : 1 / 16
        )
      : null;
    if (encoded) {
      binary = Buffer.from(encoded.decoded.buffer);
      for (const format of ['glb', 'lbt2']) {
        fs.writeFileSync(dir + name + '.' + format, encoded[format]);
      }
    }
    for (const format of integer ? [] : ['glb', 'lbt2']) {
      execFileSync(
        process.execPath,
        ['scripts/living/bake-' + format + '.cjs'],
        {
          env: { ...process.env, LIVING_FIXTURE: name },
          stdio: 'pipe'
        }
      );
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
      coarse,
      sparseIdentity: sparse
        ? {
            sourceRangeCount: ranges.length,
            residentRangeCount: glb.ranges.length,
            absentSourceRangeIndices: ranges.flatMap((r, i) =>
              r.vertexCount ? [] : [i]
            ),
            policy:
              'Payload carries nonempty typed ranges with sourceRangeIndex into the pinned offline tile report; absent records stay in that report. Not a selectable runtime identity implementation.'
          }
        : null,
      integerTransport: encoded
        ? {
            translation: encoded.translation,
            scale: encoded.scale,
            additionalMaxSceneErrorM: encoded.maxError,
            newlyCollapsedTriangles: encoded.newlyCollapsedTriangles,
            decodedSha256: crypto
              .createHash('sha256')
              .update(binary)
              .digest('hex')
          }
        : null,
      boundsEastSouthM: bounds,
      emptyRanges: ranges.filter((r) => !r.vertexCount).length,
      stepXZ: step,
      stepY: 1 / 16,
      triangles: report.triangles,
      ranges: ranges.length,
      removedDegenerateTriangles: removed,
      maxCoordinateErrorM: maxError,
      geometrySha256,
      payloadSha256: Object.fromEntries(
        ['glb', 'lbt2'].map((format) => [
          format,
          crypto
            .createHash('sha256')
            .update(fs.readFileSync(dir + name + '.' + format))
            .digest('hex')
        ])
      ),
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
  if (process.env.LIVING_SHARED_GRID === '1' && !large) {
    for (const pair of require('./audit-seams.cjs').audit().pairs) {
      assert.ok(pair.sharedVertices > 0);
      assert.equal(pair.mismatchedVertices, 0, 'Shared boundary transport gap');
    }
  }
  fs.writeFileSync(
    process.env.LIVING_REPLACEMENT_EVIDENCE ||
      '.local-living/evidence/replacement-bake.json',
    JSON.stringify(manifest, null, 2)
  );
  console.log(JSON.stringify(manifest, null, 2));
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});

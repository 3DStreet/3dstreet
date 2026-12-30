/* Offline diagnostic only. Boston frame adapted under LIVING-BOSTON-LICENSE.txt. */
const fs = require('node:fs');
const fixtureDirectory =
  process.env.LIVING_FIXTURE_DIR || '.local-living/fixtures';
const crypto = require('node:crypto');
const THREE = require('three');
const source = JSON.parse(
  fs.readFileSync(`${fixtureDirectory}/boston-ground-canonical.json`)
);
const buildings = JSON.parse(
  fs.readFileSync(`${fixtureDirectory}/boston-mesh.json`)
);
const p = (42.3554 * Math.PI) / 180;
const mLat = 111132.954 - 559.822 * Math.cos(2 * p) + 1.175 * Math.cos(4 * p);
const mLon =
  111412.84 * Math.cos(p) - 93.5 * Math.cos(3 * p) + 0.118 * Math.cos(5 * p);
const parts = [fs.readFileSync(`${fixtureDirectory}/boston-positions.bin`)];
const ranges = [...buildings.ranges];
const materials = [0xc5b9a4, 0x73786b, 0x709065, 0x477e9c];
const groups = [{ start: 0, count: buildings.vertices, materialIndex: 0 }];
let vertices = buildings.vertices;
let windingCorrections = 0;
for (const [kind, y, materialIndex] of [
  ['land', -0.1, 1],
  ['land_use', -0.05, 2],
  ['water', -0.02, 3]
]) {
  const start = vertices;
  for (const f of source.features.filter((f) => f.kind === kind)) {
    const rings = f.geometry.coordinates.map((r) =>
      r
        .slice(0, -1)
        .map(
          ([lon, lat]) =>
            new THREE.Vector2((lon + 71.0605) * mLon, (lat - 42.3554) * mLat)
        )
    );
    const shape = new THREE.Shape(rings[0]);
    shape.holes = rings.slice(1).map((r) => new THREE.Path(r));
    const indexed = new THREE.ShapeGeometry(shape);
    const g = indexed.toNonIndexed();
    g.rotateX(-Math.PI / 2);
    g.translate(0, y, 0);
    const a = g.attributes.position.array;
    // Float32 rounding can reverse sub-millimetre slivers; orient the final buffer.
    for (let i = 0; i < a.length; i += 9) {
      const up =
        (a[i + 5] - a[i + 2]) * (a[i + 6] - a[i]) -
        (a[i + 3] - a[i]) * (a[i + 8] - a[i + 2]);
      if (up < 0) {
        for (let j = 0; j < 3; j++) {
          const value = a[i + 3 + j];
          a[i + 3 + j] = a[i + 6 + j];
          a[i + 6 + j] = value;
        }
        windingCorrections++;
      }
    }
    if (![...a].every(Number.isFinite)) throw Error('Nonfinite geometry');
    parts.push(Buffer.from(a.buffer, a.byteOffset, a.byteLength));
    ranges.push({
      id: f.id,
      version: f.version,
      fragment: f.fragment,
      firstVertex: vertices,
      vertexCount: a.length / 3,
      kind
    });
    vertices += a.length / 3;
    indexed.dispose();
    g.dispose();
  }
  groups.push({ start, count: vertices - start, materialIndex });
}
const bytes = Buffer.concat(parts);
const report = {
  buildings,
  ground: source.report,
  windingCorrections,
  vertices,
  triangles: vertices / 3,
  groundTriangles: (vertices - buildings.vertices) / 3,
  geometryBytes: bytes.length,
  geometrySha256: crypto.createHash('sha256').update(bytes).digest('hex'),
  groups,
  materials,
  ranges
};
fs.writeFileSync(`${fixtureDirectory}/boston-surface-positions.bin`, bytes);
fs.writeFileSync(
  `${fixtureDirectory}/boston-surface-mesh.json`,
  JSON.stringify(report)
);
console.log(
  JSON.stringify({
    vertices,
    triangles: report.triangles,
    groundTriangles: report.groundTriangles,
    bytes: bytes.length
  })
);

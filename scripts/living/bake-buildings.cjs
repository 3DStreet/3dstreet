/* Offline intermediate fixture only. Frame formula adapted from Living Boston;
 * see LIVING-BOSTON-LICENSE.txt. No upstream acquisition code is executed. */
const fs = require('node:fs');
const fixtureDirectory =
  process.env.LIVING_FIXTURE_DIR || '.local-living/fixtures';
const crypto = require('node:crypto');
const THREE = require('three');
const source = JSON.parse(
  fs.readFileSync(`${fixtureDirectory}/boston-canonical.json`)
);
const p = (42.3554 * Math.PI) / 180;
const mLat = 111132.954 - 559.822 * Math.cos(2 * p) + 1.175 * Math.cos(4 * p);
const mLon =
  111412.84 * Math.cos(p) - 93.5 * Math.cos(3 * p) + 0.118 * Math.cos(5 * p);
const parts = [];
const ranges = [];
let vertices = 0;
for (const f of source.features) {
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
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: f.height,
    bevelEnabled: false,
    steps: 1
  });
  g.rotateX(-Math.PI / 2);
  const a = g.attributes.position.array;
  if (![...a].every(Number.isFinite)) throw Error('Nonfinite geometry');
  parts.push(Buffer.from(a.buffer, a.byteOffset, a.byteLength));
  ranges.push({
    id: f.id,
    version: f.version,
    fragment: f.fragment,
    firstVertex: vertices,
    vertexCount: a.length / 3,
    heightBasis: f.heightBasis
  });
  vertices += a.length / 3;
  g.dispose();
}
const bytes = Buffer.concat(parts);
fs.writeFileSync(`${fixtureDirectory}/boston-positions.bin`, bytes);
const report = {
  ...source.report,
  vertices,
  triangles: vertices / 3,
  geometryBytes: bytes.length,
  geometrySha256: crypto.createHash('sha256').update(bytes).digest('hex'),
  frame: 'east/up/south, Boston approximate bake frame; zero base elevation',
  ranges
};
fs.writeFileSync(
  `${fixtureDirectory}/boston-mesh.json`,
  JSON.stringify(report)
);
console.log(
  JSON.stringify({
    fragments: ranges.length,
    vertices,
    triangles: vertices / 3,
    bytes: bytes.length
  })
);

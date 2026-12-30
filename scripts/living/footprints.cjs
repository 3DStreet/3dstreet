/* Offline experiment bounds only. No downloads, geometry generation or city metrics.
 * Inverse frame formula adapted from Living Boston tools/bake/geo.py (MIT).
 * See LIVING-BOSTON-LICENSE.txt. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const planPath = path.join(__dirname, 'boston-footprints.json');
const bytes = fs.readFileSync(planPath);
const plan = JSON.parse(bytes);
const lock = require('./boston-source-lock.json');
assert.equal(plan.sourceCommit, lock.commit);
const { originLongitude: lon, originLatitude: lat } = plan.frame;
const radians = lat * Math.PI / 180;
const northScale = 111132.954 - 559.822 * Math.cos(2 * radians) + 1.175 * Math.cos(4 * radians);
const eastScale = 111412.84 * Math.cos(radians) - 93.5 * Math.cos(3 * radians) + 0.118 * Math.cos(5 * radians);
const inverse = (east, north) => [lon + east / eastScale, lat + north / northScale];
function tiles(bounds, size) {
  const result = [];
  for (let north = Math.floor(bounds[1] / size); north < Math.ceil(bounds[3] / size); north++) {
    for (let east = Math.floor(bounds[0] / size); east < Math.ceil(bounds[2] / size); east++) {
      result.push([east, north]);
    }
  }
  return result;
}
const footprints = plan.footprints.map(({ id, boundsEastNorthM: bounds }) => {
  assert.equal(bounds.length, 4);
  assert(bounds.every(Number.isFinite));
  assert(bounds[0] < bounds[2] && bounds[1] < bounds[3]);
  assert(bounds.every((value) => value % plan.fineTileM === 0));
  const westSouth = inverse(bounds[0], bounds[1]);
  const eastNorth = inverse(bounds[2], bounds[3]);
  return {
    id,
    boundsEastNorthM: bounds,
    boundsLongitudeLatitude: [...westSouth, ...eastNorth],
    areaInBakeFrameKm2: (bounds[2] - bounds[0]) * (bounds[3] - bounds[1]) / 1e6,
    fineCells: tiles(bounds, plan.fineTileM),
    coarseParentsRequiringClipping: tiles(bounds, plan.coarseTileM)
  };
});
const [small, large] = footprints.map((footprint) => footprint.boundsEastNorthM);
assert(small[0] >= large[0] && small[1] >= large[1] && small[2] <= large[2] && small[3] <= large[3]);
const output = path.resolve('.local-living/evidence', `footprints-${Date.now()}`);
fs.mkdirSync(output, { recursive: true });
fs.writeFileSync(path.join(output, 'footprints.json'), JSON.stringify({
  kind: 'experiment-bounds-not-bake-or-benchmark',
  planSha256: crypto.createHash('sha256').update(bytes).digest('hex'),
  plan,
  footprints,
  networkRequests: 0,
  caveats: [
    'Bounds use the upstream approximate local projection; they are not surveyed distances.',
    'WGS84 boxes are acquisition windows, not verified source coverage.',
    'No vertical conversion or sub-metre control-point check has been performed.',
    'No source geometry is present; no performance gate can be evaluated.'
  ]
}, null, 2) + '\n');
console.log(path.relative(process.cwd(), output));

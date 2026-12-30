/* Step 0: verify cached research bytes. Never executes or fetches upstream code. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const lock = require('./boston-source-lock.json');

const input = path.resolve(process.argv[2] || '.local-living/evidence/research/boston');
const output = path.resolve('.local-living/evidence', `inventory-${Date.now()}`);
const digest = (algorithm, bytes) => crypto.createHash(algorithm).update(bytes).digest('hex');
const files = lock.files.map(({ path: name, sha }) => {
  const file = path.join(input, name);
  if (!fs.existsSync(file)) return { path: name, expectedGitBlob: sha, status: 'missing' };
  const bytes = fs.readFileSync(file);
  const actual = digest('sha1', Buffer.concat([Buffer.from(`blob ${bytes.length}\0`), bytes]));
  return {
    path: name,
    bytes: bytes.length,
    sha256: digest('sha256', bytes),
    expectedGitBlob: sha,
    actualGitBlob: actual,
    status: actual === sha ? 'verified' : 'mismatch'
  };
});
const verified = files.every((file) => file.status === 'verified');
const report = {
  kind: 'source-inventory-not-benchmark',
  repository: lock.repository,
  commit: lock.commit,
  verified,
  files,
  release: lock.release,
  geometryFixture: lock.geometryFixture,
  bakeReady: false,
  blockers: [
    'No bounded local ground and building geometry fixture has been acquired.',
    'Municipal OBJECTID and Struct_ID are downloaded but omitted by i3s_split.py.',
    'Overture id survives extraction but is omitted by the building SELECT.',
    'OSM road, area and building-part tuples omit typed way/relation IDs.',
    'Raster vertical datum and source versions need metadata verification.',
    'Original Boston and Google production city baselines remain unmeasured.'
  ],
  networkRequests: 0
};
fs.mkdirSync(output, { recursive: true });
fs.writeFileSync(path.join(output, 'inventory.json'), JSON.stringify(report, null, 2) + '\n');
console.log(`${path.relative(process.cwd(), output)}: ${files.filter((file) => file.status === 'verified').length}/${files.length} source files verified; bake blocked`);
if (!verified) process.exitCode = 1;

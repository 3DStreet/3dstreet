/* Offline publisher index verification, not a geometry or performance test. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const lock = require('./boston-products-lock.json');
const directory = process.argv[2] || '.local-living/evidence/publisher-products';
const snapshots = {};
for (const file of lock.files) {
  const bytes = fs.readFileSync(path.join(directory, file.path));
  assert.equal(bytes.length, file.bytes);
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), file.sha256);
  snapshots[file.path] = JSON.parse(bytes);
  assert.ok(!snapshots[file.path].error);
}
const windows = {};
for (const [id, count] of Object.entries(lock.candidateTileCounts)) {
  const index = snapshots[`${id}-index.json`];
  assert.ok(!index.exceededTransferLimit);
  const ids = index.features.map((feature) => feature.attributes.tile_id);
  assert.equal(ids.length, count);
  assert.equal(new Set(ids).size, count);
  assert.ok(ids.every((id) => /^BOS_[A-Z]+_\d+$/.test(id)));
  windows[id] = ids;
}
assert.ok(windows['boston-2km'].every((id) => windows['boston-8km'].includes(id)));
const out = path.join('.local-living/evidence', `products-audit-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'audit.json'), JSON.stringify({
  kind: lock.kind,
  lock,
  windows,
  networkRequests: 0,
  coverageVerified: false,
  geometryAcquired: false
}, null, 2) + '\n');
console.log(out);

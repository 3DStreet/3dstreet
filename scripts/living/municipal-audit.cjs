/* Offline metadata audit only: never requests or licenses geometry. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const lock = require('./boston-municipal-lock.json');
const directory = process.argv[2] || '.local-living/evidence/municipal-metadata';
const data = {};
for (const [file, expected] of Object.entries(lock.files)) {
  const bytes = fs.readFileSync(path.join(directory, file));
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), expected, file);
  data[file] = JSON.parse(bytes);
}
const layer = data['layer.json'];
const storage = Object.fromEntries(layer.attributeStorageInfo.map(({ name, key }) => [name, key]));
assert.equal(storage.OBJECTID, 'f_0');
assert.equal(storage.Struct_ID, 'f_41');
assert.equal(storage.Struct_Lnk, 'f_42');
assert.equal(layer.heightModelInfo.vertCRS, 'EGM96_height');
assert.equal(layer.heightModelInfo.heightUnit, 'meter');
assert.equal(data['service.json'].serviceItemId, data['item.json'].id);
assert.equal(data['item.json'].url, lock.source);
const output = path.resolve('.local-living/evidence', `municipal-audit-${Date.now()}`);
fs.mkdirSync(output, { recursive: true });
fs.writeFileSync(path.join(output, 'audit.json'), JSON.stringify({
  kind: 'metadata-only-not-geometry-or-benchmark',
  lock,
  lastUpdate: layer.serviceUpdateTimeStamp,
  spatialReference: layer.spatialReference,
  heightModelInfo: layer.heightModelInfo,
  identity: { OBJECTID: storage.OBJECTID, Struct_ID: storage.Struct_ID, Struct_Lnk: storage.Struct_Lnk },
  sourceExtent: layer.fullExtent,
  licenseInfo: data['item.json'].licenseInfo,
  networkRequests: 0,
  caveats: [
    'Upstream fetch_i3s.py labels f_42 as Struct_ID, but this snapshot maps it to Struct_Lnk.',
    'Resolve field names from each pinned schema; do not rely on ordinal field keys.',
    'Metadata declares EGM96 metres; geometry heights and control points remain unverified.',
    'Source extent is not a coverage polygon. ID uniqueness and cross-LOD identity remain unverified.',
    'Catalog terms were inaccessible. No geometry acquired or approved by this audit.'
  ]
}, null, 2) + '\n');
console.log(path.relative(process.cwd(), output));

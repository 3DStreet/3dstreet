const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const [baseline, coarse, restored] = process.argv.slice(2);
const json = (d, n) => JSON.parse(fs.readFileSync(path.join(d, n)));
const manifest = json(restored, 'boston-replacement.json');
const classification = {};
let count = 0;
for (const tile of manifest.tiles) {
  const name = tile.name;
  if (!tile.coarse) {
    for (const ext of ['glb', 'lbt2']) {
      assert.deepEqual(fs.readFileSync(path.join(restored, name + '.' + ext)), fs.readFileSync(path.join(baseline, name + '.' + ext)));
    }
    continue;
  }
  const reports = [baseline, coarse, restored].map((d) => json(d, name + '-mesh.json'));
  const buffers = [baseline, coarse, restored].map((d) => fs.readFileSync(path.join(d, name + '-positions.bin')));
  reports[2].ranges.forEach((range, i) => {
    const restore = reports[0].ranges[i].vertexCount && !reports[1].ranges[i].vertexCount;
    const source = restore ? 0 : 1;
    const expected = reports[source].ranges[i];
    assert.equal(range.vertexCount, expected.vertexCount, 'Restored range count mismatch');
    const slice = (buffer, r) => buffer.subarray(r.firstVertex * 12, (r.firstVertex + r.vertexCount) * 12);
    assert.deepEqual(slice(buffers[2], range), slice(buffers[source], expected), 'Range geometry changed');
    if (restore) {
      count++;
      const key = range.source || range.kind || (range.id?.startsWith('overture:building:') ? 'building' : 'unspecified');
      classification[key] = (classification[key] || 0) + 1;
    }
  });
}
assert.ok(count > 0);
console.log(JSON.stringify({ restoredRangeCount: count, classification, finePayloadsByteIdentical: true, allParentRangesMatchSelectedInput: true, caveat: 'Retention relative to 2 m controls only; preexisting lost or partially collapsed geometry is not repaired.' }, null, 2));

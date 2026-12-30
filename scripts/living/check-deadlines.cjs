// Offline capture integrity only. Recognition requires visual review.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const rows = [];
assert(process.argv.length > 2, 'Supply production evidence directories');
for (const dir of process.argv.slice(2)) {
  const host = JSON.parse(fs.readFileSync(path.join(dir, 'host.json')));
  const targets = host.captureTargets || [1500, 5000];
  assert.deepEqual(targets, host.onsetCaptures ? [1500, 3000, 4000, 4700, 5000] : [1500, 5000]);
  for (const profile of ['desktop', 'phone-sized']) {
    const raw = JSON.parse(fs.readFileSync(path.join(dir, profile + '.json')));
    for (const target of targets) {
      const stem = `${profile}-layer-${target}`;
      const capture = JSON.parse(fs.readFileSync(path.join(dir, stem + '-capture.json')));
      assert.equal(capture.targetMs, target);
      assert.equal(capture.before.layerOn, raw.replacement.layerOn);
      assert.equal(capture.after.layerOn, raw.replacement.layerOn);
      assert.equal(capture.beforeLayerMs, capture.before.time - capture.before.layerOn);
      assert.equal(capture.afterLayerMs, capture.after.time - capture.after.layerOn);
      assert(capture.beforeLayerMs >= target);
      assert(capture.afterLayerMs >= capture.beforeLayerMs);
      assert(capture.after.time < raw.replacement.unloaded);
      const file = path.join(dir, stem + '.png');
      const png = fs.readFileSync(file);
      assert.equal(png.subarray(1, 4).toString(), 'PNG');
      const dimensions = [png.readUInt32BE(16), png.readUInt32BE(20)];
      assert.deepEqual(dimensions, profile === 'desktop' ? [1280, 800] : [780, 1688]);
      rows.push({ file, dimensions, sha256: crypto.createHash('sha256').update(png).digest('hex'),
        targetMs: target, beforeLayerMs: capture.beforeLayerMs, afterLayerMs: capture.afterLayerMs,
        recognized: null, usefulDetail: null });
    }
  }
}
console.log(JSON.stringify(rows, null, 2));

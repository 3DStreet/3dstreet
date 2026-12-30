// Offline check of actual sampled camera matrices, not just declared policy.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const dirs = process.argv.slice(2);
assert.equal(
  dirs.length,
  4,
  'Provide replacement GLB/LBT2 then whole GLB/LBT2'
);
const read = (dir, name) => JSON.parse(fs.readFileSync(path.join(dir, name)));
const rows = [];
for (const profile of ['desktop', 'phone-sized']) {
  let reference;
  for (const [index, dir] of dirs.entries()) {
    const host = read(dir, 'host.json');
    const r = read(dir, profile + '.json');
    assert.equal(host.legacyOrbit, false);
    assert.equal(host.replacementMode, index < 2);
    assert.equal(r.format, index % 2 ? 'lbt2' : 'glb');
    assert.equal(r.errors, 0);
    const start = r.replacement?.parentDraw ?? r.geometry.firstDraw;
    const end = r.replacement?.unloaded ?? r.observedUntilMs;
    const samples = r.samples.filter((s) => s.time > start && s.time < end);
    assert.ok(
      samples.length >= 40,
      'Require at least 4 seconds of pose samples'
    );
    for (const sample of samples) {
      assert.deepEqual(sample.cameraPosition, host.camera.position);
      const pose = {
        position: sample.cameraPosition,
        quaternion: sample.cameraQuaternion,
        projection: sample.cameraProjection
      };
      assert.equal(pose.projection.length, 16);
      reference ??= pose;
      assert.deepEqual(
        pose,
        reference,
        'Actual poses/projections must match within profile'
      );
    }
    const capture = read(
      dir,
      profile + (index < 2 ? '-parent' : '-geometry') + '-capture.json'
    );
    rows.push({
      dir,
      profile,
      format: r.format,
      replacement: index < 2,
      verifiedCameraSamples: samples.length,
      pose: reference,
      firstDrawFromLayerOnMs:
        start - (r.replacement?.layerOn ?? r.geometry.fetchStart),
      screenshot: profile + (index < 2 ? '-parent.png' : '-geometry.png'),
      captureFromLayerOnMs: {
        before:
          capture.before - (r.replacement?.layerOn ?? r.geometry.fetchStart),
        after: capture.after - (r.replacement?.layerOn ?? r.geometry.fetchStart)
      },
      firstVisibleGeometryMs: null,
      recognizableCoverageMs: null,
      caveat:
        'Capture bounds are not first-pixel times. Inspect screenshots separately; no recognition or parity inference.'
    });
  }
}
console.log(JSON.stringify(rows, null, 2));

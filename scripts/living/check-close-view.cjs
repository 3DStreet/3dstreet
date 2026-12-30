// Offline supplemental camera/capture evidence; never an automatic quality gate.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { PNG } = require('pngjs');
const dirs = process.argv.slice(2);
assert.equal(dirs.length, 2, 'Supply close-view GLB and LBT2 runs');
const read = (dir, name) => JSON.parse(fs.readFileSync(`${dir}/${name}.json`));
const rows = [];
for (const profile of ['desktop', 'phone-sized']) {
  let reference;
  for (const [index, dir] of dirs.entries()) {
    const host = read(dir, 'host');
    const r = read(dir, profile);
    const p = r.replacement;
    const c = p.closeView;
    assert.equal(host.closeView, true);
    assert.equal(host.skipFixtureRaycasts, false);
    assert.equal(r.format, index ? 'lbt2' : 'glb');
    assert.equal(r.errors, 0);
    assert.ok(c.started >= p.swap + 2500);
    assert.ok(c.ended >= c.started + 2500);
    assert.deepEqual(c.position, [-600, 800, 600]);
    assert.deepEqual(c.target, [0, 0, 0]);
    const samples = r.samples.filter(
      (s) => s.time > c.started + 100 && s.time < c.ended - 100
    );
    assert.ok(samples.length >= 20);
    for (const s of samples) {
      assert.deepEqual(s.cameraPosition, c.position);
      const pose = [s.cameraPosition, s.cameraQuaternion, s.cameraProjection];
      reference ??= pose;
      assert.deepEqual(
        pose,
        reference,
        'Same actual close pose/projection per profile'
      );
    }
    const overview = r.samples.filter(
      (s) => s.time > p.parentDraw && s.time < c.started - 100
    );
    assert.ok(overview.length >= 40);
    for (const s of overview)
      {assert.deepEqual(s.cameraPosition, host.camera.position);}
    const capture = read(dir, profile + '-close-capture');
    assert.ok(capture.before >= c.started && capture.after < c.ended);
    const bytes = fs.readFileSync(`${dir}/${profile}-close.png`);
    const png = PNG.sync.read(bytes);
    assert.deepEqual(
      [png.width, png.height],
      profile === 'desktop' ? [1280, 800] : [780, 1688]
    );
    rows.push({
      dir,
      profile,
      format: r.format,
      closeCamera: reference,
      overviewSamples: overview.length,
      closeSamples: samples.length,
      captureFromLayerOnMs: {
        before: capture.before - p.layerOn,
        after: capture.after - p.layerOn
      },
      sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
      dimensions: [png.width, png.height],
      closeTasks: r.tasks.filter(
        (t) => t.start < c.ended && t.start + t.duration > c.started
      ),
      usefulDetailMs: null,
      caveat:
        'Post-load supplemental view of a subset, not full-footprint coverage, detail onset or a five-second gate. Visually inspect PNG separately.'
    });
  }
}
console.log(JSON.stringify(rows, null, 2));

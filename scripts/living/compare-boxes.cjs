// Offline comparison of worker box diagnostics against retained controls.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const dirs = process.argv.slice(2);
assert.equal(dirs.length, 4, 'Supply worker GLB/LBT2, control GLB/LBT2');
const read = (dir, file) => JSON.parse(fs.readFileSync(dir + '/' + file));
const rows = [];
for (let i = 0; i < 2; i++) {
  const wh = read(dirs[i], 'host.json');
  const ch = read(dirs[i + 2], 'host.json');
  assert.equal(wh.workerBoxes, true);
  assert.equal(ch.workerBoxes || false, false);
  for (const field of ['camera', 'cpuProfile', 'skipFixtureRaycasts', 'fixtureDirectory', 'workerBounds', 'deadlineCaptures']) {
    assert.deepEqual(wh[field], ch[field], field);
  }
  // Older overview controls predate these default-off camera options.
  for (const field of ['closeStart', 'closeView']) {
    assert.equal(wh[field] || false, false);
    assert.equal(ch[field] || false, false);
  }
  for (const profile of ['desktop', 'phone-sized']) {
    const w = read(dirs[i], profile + '.json');
    const c = read(dirs[i + 2], profile + '.json');
    assert.equal(w.errors + c.errors, 0);
    assert.equal(wh.skipFixtureRaycasts, false);
    const poses = (r) => r.samples.filter((s) => s.time > r.replacement.parentDraw && s.time < r.replacement.unloaded);
    const reference = poses(c)[0];
    assert.ok(reference);
    assert.ok(poses(w).length > 30);
    for (const sample of poses(w)) {
      for (const field of ['cameraPosition', 'cameraQuaternion', 'cameraProjection']) {
        assert.deepEqual(sample[field], reference[field], field);
      }
    }
    assert.equal(w.format, c.format);
    assert.equal(w.replacement.workerBoxes, true);
    const payloads = (r) => r.resources.filter((e) => e.path.includes('/boston-replacement-'))
      .map((e) => [e.path, e.transferSize]).sort((a, b) => a[0].localeCompare(b[0]));
    assert.deepEqual(payloads(w), payloads(c));
    const metrics = (r) => {
      const p = r.replacement;
      return { parentMs: p.parentDraw - p.layerOn,
        tasks: r.tasks.filter((t) => t.start >= p.layerOn && t.start < p.unloaded),
        workerMs: p.tiles.map((t) => t.workerComputeMs) };
    };
    rows.push({ profile, format: w.format, worker: metrics(w), control: metrics(c) });
  }
}
console.log(JSON.stringify({ dirs, rows,
  caveat: 'Single sequential observations with CPU profiling; retained controls are separate runs. Not causal timing, recognition or production parity proof.' }, null, 2));

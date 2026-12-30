// Offline comparison: same geometry/camera, changed metadata transport only.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const [auditFile, ...dirs] = process.argv.slice(2);
assert.equal(dirs.length, 4, 'Supply audit, compact GLB/LBT2, control GLB/LBT2');
const read = (file) => JSON.parse(fs.readFileSync(file));
const audit = read(auditFile);
const rows = [];
for (let i = 0; i < 2; i++) {
  const host = read(dirs[i] + '/host.json');
  const controlHost = read(dirs[i + 2] + '/host.json');
  for (const field of ['camera', 'cpuProfile', 'skipFixtureRaycasts', 'workerBounds', 'workerBoxes', 'deadlineCaptures', 'closeStart', 'closeView']) {
    assert.deepEqual(host[field], controlHost[field], field);
  }
  for (const profile of ['desktop', 'phone-sized']) {
    const r = read(dirs[i] + '/' + profile + '.json');
    const c = read(dirs[i + 2] + '/' + profile + '.json');
    assert.equal(r.errors + c.errors, 0);
    assert.equal(r.format, c.format);
    const poses = (v) => v.samples.filter((s) => s.time > v.replacement.parentDraw && s.time < v.replacement.unloaded);
    const reference = poses(c)[0];
    assert.ok(reference && poses(r).length > 30);
    for (const pose of poses(r)) {
      for (const key of ['cameraPosition', 'cameraQuaternion', 'cameraProjection']) assert.deepEqual(pose[key], reference[key]);
    }
    const expected = audit.rows.filter((v) => v.format === r.format);
    for (const [run, field] of [[r, 'gzipBytes'], [c, 'oldGzipBytes']]) {
      const resources = run.resources.filter((v) => v.path.includes('/boston-replacement-'));
      assert.equal(resources.length, expected.length);
      for (const tile of expected) {
        const matches = resources.filter((v) => v.path === '/bench/' + tile.name + '.' + r.format);
        assert.equal(matches.length, 1);
        assert.equal(matches[0].encodedBodySize, tile[field]);
      }
    }
    rows.push({ profile, format: r.format,
      parentMs: r.replacement.parentDraw - r.replacement.layerOn,
      controlParentMs: c.replacement.parentDraw - c.replacement.layerOn,
      deltaParentMs: (r.replacement.parentDraw - r.replacement.layerOn) - (c.replacement.parentDraw - c.replacement.layerOn) });
  }
}
console.log(JSON.stringify({ dirs, rows, caveat: 'Single sequential profiled observations; no causal or parity claim.' }, null, 2));

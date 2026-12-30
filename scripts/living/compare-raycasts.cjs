// Offline paired diagnostic. Removing hit testing is not a production solution.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const dirs = process.argv.slice(2);
assert.equal(dirs.length, 4, 'Supply diagnostic GLB/LBT2, normal GLB/LBT2');
const read = (dir, file) => JSON.parse(fs.readFileSync(path.join(dir, file)));
const rows = [];
for (const profile of ['desktop', 'phone-sized']) {
  for (let i = 0; i < 2; i++) {
    const diagnostic = read(dirs[i], profile + '.json');
    const normal = read(dirs[i + 2], profile + '.json');
    const dh = read(dirs[i], 'host.json');
    const nh = read(dirs[i + 2], 'host.json');
    assert.equal(dh.skipFixtureRaycasts, true);
    assert.equal(nh.skipFixtureRaycasts, false);
    assert.equal(dh.cpuProfile, nh.cpuProfile);
    assert.deepEqual(dh.camera, nh.camera);
    assert.equal(diagnostic.format, normal.format);
    assert.equal(diagnostic.errors + normal.errors, 0);
    assert(diagnostic.replacement.raycastDiagnostic.calls > 0);
    assert.equal(normal.replacement.raycastDiagnostic.calls, 0);
    const payloads = (r) => r.resources.filter((e) => e.path.includes('/boston-replacement-'))
      .map((e) => [e.path, e.transferSize]).sort((a, b) => a[0].localeCompare(b[0]));
    assert.deepEqual(payloads(diagnostic), payloads(normal));
    const metrics = (r) => {
      const p = r.replacement;
      const tasks = r.tasks.filter((t) => t.start + t.duration > p.layerOn && t.start < p.unloaded);
      return {
        parentCallbackMs: p.parentDraw - p.layerOn,
        tasks: tasks.map((t) => ({ startLayerMs: t.start - p.layerOn, durationMs: t.duration })),
        skippedCalls: p.raycastDiagnostic.calls
      };
    };
    rows.push({ profile, format: diagnostic.format, diagnostic: metrics(diagnostic), normal: metrics(normal) });
  }
}
console.log(JSON.stringify({ caveat: 'Single sequential observations with profiler overhead. Diagnostic omits fixture hit testing; never a navigation, production-task or parity pass.', dirs, rows }, null, 2));

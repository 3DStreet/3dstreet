// Offline comparison of worker sphere diagnostics against retained controls.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const dirs = process.argv.slice(2);
assert.equal(dirs.length, 4, 'Supply worker GLB/LBT2, control GLB/LBT2');
const read = (dir, file) => JSON.parse(fs.readFileSync(dir + '/' + file));
const rows = [];
for (let i = 0; i < 2; i++) {
  const wh = read(dirs[i], 'host.json');
  const ch = read(dirs[i + 2], 'host.json');
  assert.equal(wh.workerBounds, true);
  assert.equal(ch.workerBounds || false, false);
  for (const field of ['camera', 'cpuProfile', 'skipFixtureRaycasts', 'fixtureDirectory']) {
    assert.deepEqual(wh[field], ch[field], field);
  }
  for (const profile of ['desktop', 'phone-sized']) {
    const w = read(dirs[i], profile + '.json');
    const c = read(dirs[i + 2], profile + '.json');
    assert.equal(w.errors + c.errors, 0);
    assert.equal(w.format, c.format);
    assert.equal(w.replacement.workerBounds, true);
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

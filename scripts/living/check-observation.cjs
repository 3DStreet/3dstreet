// Compare fixed post-draw windows offline; callbacks are not presented pixels.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const dirs = process.argv.slice(2);
assert.equal(dirs.length, 2, 'Provide extended whole GLB then LBT2 runs');
const read = (dir, name) => JSON.parse(fs.readFileSync(path.join(dir, name)));
const rows = [];
const hosts = dirs.map((dir) => read(dir, 'host.json'));
for (const key of ['fixture', 'camera', 'cpu', 'memoryBytes', 'browser']) {
  assert.deepEqual(hosts[0][key], hosts[1][key], `Different ${key}`);
}
for (const profile of ['desktop', 'phone-sized']) {
  const paired = dirs.map((dir) => read(dir, profile + '.json'));
  for (const key of ['profile', 'renderer']) {
    assert.deepEqual(paired[0][key], paired[1][key]);
  }
  for (const r of paired) {
    assert.equal(r.network.mbps, 20);
    assert.equal(r.network.latencyMs, 40);
    assert.equal(r.network.coldCache, true);
  }
  for (const [index, dir] of dirs.entries()) {
    const host = read(dir, 'host.json');
    const r = read(dir, profile + '.json');
    assert.equal(host.postDrawObservationMs, 6000);
    assert.equal(host.replacementMode, false);
    assert.equal(r.format, index ? 'lbt2' : 'glb');
    assert.equal(r.errors, 0);
    const start = r.geometry.firstDraw;
    const end = start + 5000;
    assert.ok(r.observedUntilMs >= start + 6000);
    const frames = r.geometry.renderedFrames.filter(
      (f) => f.time >= start && f.time <= end
    );
    assert.ok(frames.length > 1);
    const intervals = frames.slice(1).map((f, i) => f.time - frames[i].time);
    const sorted = [...intervals].sort((a, b) => a - b);
    const samples = r.samples.filter((s) => s.time >= start && s.time <= end);
    assert.ok(samples.length >= 40);
    const tasks = r.tasks.filter(
      (t) => t.start < end && t.start + t.duration > start
    );
    rows.push({
      dir,
      profile,
      format: r.format,
      windowFromFirstDrawMs: [0, 5000],
      actualFrameWindowMs: [frames[0].time, frames.at(-1).time],
      renderedFps:
        ((frames.length - 1) * 1000) /
        (frames.at(-1).time - frames[0].time),
      frameIntervalsMs: intervals,
      p95IntervalMs: sorted[Math.ceil(sorted.length * 0.95) - 1],
      maxIntervalMs: Math.max(...intervals),
      overlappingTasks: tasks,
      peakSampledPerformanceHeapBytes: Math.max(...samples.map((s) => s.heap)),
      cameraSamples: samples.length,
      caveat:
        'One observation per format/profile; fixed callback-relative window, not causal parity. Tasks are not attributed. No pixel, recognition, memory-bound or unload inference.'
    });
  }
}
console.log(JSON.stringify(rows, null, 2));

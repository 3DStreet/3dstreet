// Offline CPU samples inside observed main-thread long tasks; not causal proof.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
function attribute(raw, events, cpu) {
  const marks = events.filter((e) => e.name === 'living-layer-on');
  assert.equal(marks.length, 1, 'One layer clock anchor required');
  const mark = marks[0];
  assert(Math.abs(mark.args.data.startTime - raw.replacement.layerOn) < 0.01,
    'Layer clock mismatch');
  assert.equal(cpu.samples.length, cpu.timeDeltas.length);
  assert(cpu.startTime < mark.ts && cpu.endTime > mark.ts,
    'CPU profile must bracket the trace anchor');
  const nodes = new Map(cpu.nodes.map((n) => [n.id, n]));
  const parents = new Map();
  for (const node of cpu.nodes) {
    for (const child of node.children || []) parents.set(child, node.id);
  }
  let timestamp = cpu.startTime;
  const samples = cpu.samples.map((id, i) => {
    timestamp += cpu.timeDeltas[i];
    return { id, timestamp };
  });
  const tasks = raw.tasks.filter((t) => t.duration > 50 &&
    t.start >= raw.replacement.layerOn && t.start < raw.replacement.unloaded);
  return tasks.map((task) => {
    const start = mark.ts + (task.start - raw.replacement.layerOn) * 1000;
    const end = start + task.duration * 1000;
    const selected = samples.filter((s) => s.timestamp >= start && s.timestamp < end);
    const self = new Map();
    const inclusive = new Map();
    for (const sample of selected) {
      self.set(sample.id, (self.get(sample.id) || 0) + 1);
      let id = sample.id;
      const visited = new Set();
      while (id !== undefined) {
        assert(!visited.has(id), 'Cyclic CPU stack');
        visited.add(id);
        inclusive.set(id, (inclusive.get(id) || 0) + 1);
        id = parents.get(id);
      }
    }
    const rank = (counts, limit = 12) => [...counts].sort((a, b) => b[1] - a[1]).slice(0, limit)
      .map(([id, count]) => ({ count, callFrame: nodes.get(id).callFrame }));
    const calls = events.filter((e) => e.pid === mark.pid && e.tid === mark.tid &&
      e.ph === 'X' && e.dur > 50000 && e.ts < end && e.ts + e.dur > start)
      .map((e) => ({ name: e.name, startLayerMs: (e.ts - mark.ts) / 1000,
        durationMs: e.dur / 1000 }));
    return { startLayerMs: task.start - raw.replacement.layerOn,
      durationMs: task.duration, sampleCount: selected.length,
      traceEvents: calls, selfSamples: rank(self), inclusiveSamples: rank(inclusive, Infinity),
      hottestStack: (() => {
        let id = rank(self)[0] && [...self].sort((a, b) => b[1] - a[1])[0][0];
        const stack = [];
        while (id !== undefined) {
          stack.push(nodes.get(id).callFrame);
          id = parents.get(id);
        }
        return stack;
      })() };
  });
}
module.exports = { attribute };
if (require.main === module) {
  const directory = process.argv[2];
  assert(directory, 'Supply local production evidence directory');
  const read = (file) => JSON.parse(fs.readFileSync(path.join(directory, file)));
  const results = ['desktop', 'phone-sized'].map((profile) => ({
    profile,
    tasks: attribute(read(profile + '.json'), read(profile + '-trace.json').traceEvents,
      read(profile + '-cpu.json'))
  }));
  const report = { caveat: '1 ms statistical CPU samples, inclusive counts overlap. Profiler overhead included. Samples and trace association are not causal attribution or task-gate approval.', results };
  fs.writeFileSync(path.join(directory, 'task-attribution.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(results.map((r) => ({ profile: r.profile,
    tasks: r.tasks.map((t) => ({ startLayerMs: t.startLayerMs, durationMs: t.durationMs,
      sampleCount: t.sampleCount, topSelf: t.selfSamples.slice(0, 3) })) })), null, 2));
}

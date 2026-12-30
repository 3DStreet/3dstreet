const { test } = require('node:test');
const assert = require('node:assert/strict');
const { attribute } = require('./attribute-tasks.cjs');
const raw = { replacement: { layerOn: 100, unloaded: 500 }, tasks: [
  { start: 50, duration: 60 }, { start: 120, duration: 60 },
  { start: 510, duration: 70 }
] };
const events = [
  { name: 'living-layer-on', ts: 1000000, pid: 1, tid: 2,
    args: { data: { startTime: 100 } } },
  { name: 'FunctionCall', ph: 'X', ts: 1020000, dur: 60000, pid: 1, tid: 2 },
  { name: 'worker', ph: 'X', ts: 1020000, dur: 60000, pid: 1, tid: 3 }
];
const cpu = { startTime: 900000, endTime: 1500000,
  nodes: [{ id: 1, callFrame: { functionName: 'root' }, children: [2] },
    { id: 2, callFrame: { functionName: 'work' } }],
  samples: [2, 2, 1], timeDeltas: [120000, 1000, 100000] };
test('aligns clocks, excludes inactive tasks and other threads, separates self/inclusive', () => {
  const result = attribute(raw, events, cpu);
  assert.equal(result.length, 1);
  assert.equal(result[0].startLayerMs, 20);
  assert.equal(result[0].sampleCount, 2);
  assert.equal(result[0].traceEvents.length, 1);
  assert.equal(result[0].selfSamples[0].callFrame.functionName, 'work');
  assert.equal(result[0].inclusiveSamples.length, 2);
});
test('rejects absent/ambiguous anchors, mismatched clocks and unaligned profiles', () => {
  assert.throws(() => attribute(raw, [], cpu));
  assert.throws(() => attribute(raw, [...events, events[0]], cpu));
  assert.throws(() => attribute({ ...raw, replacement: { layerOn: 101 } }, events, cpu));
  assert.throws(() => attribute(raw, events, { ...cpu, startTime: 1000001 }));
});

// Offline trace screenshots: visual evidence, never automatic recognition.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const directory = process.argv[2];
assert(directory, 'Supply a local production-startup evidence directory');
const results = [];
for (const profile of ['desktop', 'phone-sized']) {
  const raw = JSON.parse(fs.readFileSync(path.join(directory, profile + '.json')));
  const events = JSON.parse(
    fs.readFileSync(path.join(directory, profile + '-trace.json'))
  ).traceEvents;
  const marks = events.filter((e) => e.name === 'living-layer-on');
  assert.equal(marks.length, 1, 'Exactly one explicit layer-on clock anchor required');
  const anchor = marks[0].ts;
  const frames = events
    .filter((e) => e.name === 'Screenshot' && e.args?.snapshot)
    .map((e) => ({ event: e, layerMs: (e.ts - anchor) / 1000 }))
    .filter((e) => e.layerMs >= 0);
  assert(frames.length > 0, 'Trace must contain compositor screenshots');
  const callback = raw.replacement.firstGeometryDraw - raw.replacement.layerOn;
  const nearest = frames.findIndex((e) => e.layerMs >= callback);
  assert(nearest >= 1 && nearest + 2 < frames.length, 'Need frames around draw callback');
  const selected = frames.slice(nearest - 1, nearest + 3).map((frame, index) => {
    const file = profile + '-presented-' + index + '.jpg';
    fs.writeFileSync(path.join(directory, file), Buffer.from(frame.event.args.snapshot, 'base64'));
    return {
      file,
      traceTimestampUs: frame.event.ts,
      layerMs: frame.layerMs,
      expectedDisplayTime: frame.event.args.expected_display_time,
      frameSequence: frame.event.args.frame_sequence
    };
  });
  results.push({
    profile, callbackMs: callback, anchorTraceUs: anchor, selected,
    firstCityPixelsMs: null, recognizableCoverageMs: null,
    caveat: 'Trace captures are compositor observations, not physical display timestamps. Inspect images; callback does not classify visibility. No recognition threshold inferred.'
  });
}
fs.writeFileSync(path.join(directory, 'presented-frames.json'), JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));

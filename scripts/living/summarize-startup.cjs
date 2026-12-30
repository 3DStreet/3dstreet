// Offline raw production-control summary; never infers recognition or parity.
const fs = require('node:fs');
const path = require('node:path');
const directory = process.argv[2];
if (!directory) throw Error('Provide a production-startup evidence directory');
const rows = ['desktop', 'phone-sized'].map((profile) => {
  const r = JSON.parse(
    fs.readFileSync(path.join(directory, profile + '.json'))
  );
  const frames = r.geometry?.renderedFrames || [];
  const spans = JSON.parse(
    fs.readFileSync(path.join(directory, profile + '-trace.json'))
  ).traceEvents;
  const longSpans = spans
    .filter((e) => e.ph === 'X' && e.dur > 50000)
    .map((e) => ({
      name: e.name,
      pid: e.pid,
      tid: e.tid,
      startUs: e.ts,
      durationMs: e.dur / 1000
    }));
  return {
    profile,
    kind: r.kind,
    renderer: r.renderer,
    firstContentfulPaintMs:
      r.paints.find((e) => e.name === 'first-contentful-paint')?.startTime ??
      null,
    firstGeometryDrawMs: r.geometry?.firstDraw ?? null,
    fixtureFetchToFirstDrawMs: r.geometry
      ? r.geometry.firstDraw - r.geometry.fetchStart
      : null,
    workerComputeMs: r.geometry?.workerComputeMs ?? null,
    triangles: r.geometry?.triangles ?? null,
    featureRanges: r.geometry?.featureRanges ?? null,
    renderedFrames: frames.length,
    renderedFps:
      frames.length > 1
        ? ((frames.length - 1) * 1000) / (frames.at(-1).time - frames[0].time)
        : null,
    localResourceTransferBytes: r.resources
      .filter((e) => r.responses.some((response) => response.path === e.path))
      .reduce((sum, e) => sum + e.transferSize, 0),
    navigationTransferBytes: r.navigation[0]?.transferSize ?? null,
    tasks: r.tasks,
    longTraceSpans: longSpans,
    blockedExternalAttempts: Object.values(r.network.blocked).reduce(
      (a, b) => a + b,
      0
    ),
    errors: r.errors,
    heapAtEnd: r.heap,
    screenshots: [1500, 5000, 15000].map((t) =>
      JSON.parse(
        fs.readFileSync(path.join(directory, `${profile}-screenshot-${t}.json`))
      )
    ),
    caveat:
      'Static camera, normal app loop. Draw callbacks are not presented pixels or recognition. Trace spans may nest or be background work; no automatic task attribution. Transfer excludes blocked services; shell is locally served uncompressed.'
  };
});
fs.writeFileSync(
  path.join(directory, 'summary.json'),
  JSON.stringify(rows, null, 2)
);
console.log(path.join(directory, 'summary.json'));

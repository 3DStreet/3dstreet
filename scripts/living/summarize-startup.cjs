// Offline raw production-control summary; never infers recognition or parity.
const fs = require('node:fs');
const path = require('node:path');
const directory = process.argv[2];
if (!directory) throw Error('Provide a production-startup evidence directory');
const host = JSON.parse(fs.readFileSync(path.join(directory, 'host.json')));
const rows = ['desktop', 'phone-sized'].map((profile) => {
  const r = JSON.parse(
    fs.readFileSync(path.join(directory, profile + '.json'))
  );
  const frames = r.geometry?.renderedFrames || [];
  const movingFrames = frames.filter((f) => f.time >= 6000 && f.time <= 11000);
  const spans = JSON.parse(
    fs.readFileSync(path.join(directory, profile + '-trace.json'))
  ).traceEvents;
  const navigation = spans.find(
    (e) =>
      e.name === 'navigationStart' &&
      /^http:\/\/127\.0\.0\.1:\d+\/$/.test(
        e.args?.data?.documentLoaderURL || ''
      )
  );
  const filmstrip = spans
    .filter((e) => e.name === 'Screenshot' && e.args?.snapshot)
    .map((e) => ({
      timeMs: navigation ? (e.ts - navigation.ts) / 1000 : null,
      snapshot: e.args.snapshot
    }));
  const filmstripBrackets = [1500, 5000].map((targetMs) => {
    const before = filmstrip
      .filter((e) => e.timeMs !== null && e.timeMs <= targetMs)
      .at(-1);
    const after = filmstrip.find(
      (e) => e.timeMs !== null && e.timeMs >= targetMs
    );
    const result = { targetMs };
    for (const [side, frame] of Object.entries({ before, after })) {
      if (!frame) {
        result[side] = null;
        continue;
      }
      const filename = `${profile}-filmstrip-${targetMs}-${side}.jpg`;
      fs.writeFileSync(
        path.join(directory, filename),
        Buffer.from(frame.snapshot, 'base64')
      );
      result[side] = { timeMs: frame.timeMs, filename };
    }
    return result;
  });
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
    filmstripBrackets,
    kind: r.kind,
    format: r.format ?? null,
    payloadContentEncoding: r.payloadContentEncoding ?? null,
    fixtureResource:
      r.resources.find((e) => /^\/bench\/surface\./.test(e.path)) ?? null,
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
    movingCamera: {
      actuallyMoving: host.legacyOrbit ?? !host.replacementMode,
      startMs: 6000,
      endMs: 11000,
      renderedFrames: movingFrames.length,
      renderedFps:
        movingFrames.length > 1
          ? ((movingFrames.length - 1) * 1000) /
            (movingFrames.at(-1).time - movingFrames[0].time)
          : null,
      poses: r.samples
        .filter((s) => s.time >= 5900 && s.time <= 11200)
        .map((s) => ({
          time: s.time,
          position: s.cameraPosition,
          quaternion: s.cameraQuaternion
        }))
    },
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
      'Normal app loop; moving-camera interval is navigation 6000–11000 ms when the harness supplies a path. Draw callbacks are not presented pixels or recognition. Trace spans may nest or be background work; no automatic task attribution. Transfer excludes blocked services; shell is locally served uncompressed.'
  };
});
fs.writeFileSync(
  path.join(directory, 'summary.json'),
  JSON.stringify(rows, null, 2)
);
console.log(path.join(directory, 'summary.json'));

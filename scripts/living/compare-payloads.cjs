// Offline comparison of two local geometry runs; never infers recognition.
const fs = require('node:fs');
const path = require('node:path');
const { PNG } = require('pngjs');
const [candidate, control] = process.argv.slice(2);
if (!candidate || !control) {
  throw Error('Provide LBT2 and GLB gzip run directories');
}
const read = (dir, file) => JSON.parse(fs.readFileSync(path.join(dir, file)));
const rows = ['desktop', 'phone-sized'].map((profile) => {
  const a = read(candidate, `${profile}.json`);
  const b = read(control, `${profile}.json`);
  if (
    a.payloadContentEncoding !== 'gzip' ||
    b.payloadContentEncoding !== 'gzip' ||
    a.format !== 'lbt2' ||
    b.format !== 'glb'
  ) {
    throw Error('Expected gzip LBT2 then gzip GLB');
  }
  const image = (dir) =>
    PNG.sync.read(
      fs.readFileSync(path.join(dir, `${profile}-first-geometry.png`))
    );
  const ai = image(candidate);
  const bi = image(control);
  const summarize = (r) => ({
    drawSubmissionMs: r.drawSubmitted - r.fetchStart,
    fetchMs: r.received - r.fetchStart,
    workerComputeMs: r.workerComputeMs,
    firstRenderCpuWallMs: r.firstRenderCpuWallMs,
    fps: ((r.frames.length - 1) * 1000) / (r.frames.at(-1) - r.frames[0]),
    tasks: r.tasks,
    resources: r.resources,
    triangles: r.triangles,
    errors: r.errors,
    heapLoaded: r.heapLoaded,
    heapAfterDispose: r.heapAfterDispose,
    memoryLoaded: r.memoryLoaded,
    memoryAfterDispose: r.memoryAfterDispose,
    blockedExternal: r.network.blockedExternal
  });
  return {
    profile,
    lbt2: summarize(a),
    glb: summarize(b),
    drawDeltaMs:
      a.drawSubmitted - a.fetchStart - (b.drawSubmitted - b.fetchStart),
    firstScreenshotPixelsIdentical:
      ai.width === bi.width &&
      ai.height === bi.height &&
      ai.data.equals(bi.data)
  };
});
const report = {
  candidate,
  control,
  rows,
  caveat:
    'Single paired samples; no repeatability, recognition, baseline parity or format decision'
};
fs.writeFileSync(
  '.local-living/evidence/payload-comparison.json',
  JSON.stringify(report, null, 2)
);
console.log(JSON.stringify(report, null, 2));

// Offline comparison of two local geometry runs; never infers recognition.
const fs = require('node:fs');
const path = require('node:path');
const { PNG } = require('pngjs');
const [compressed, identity] = process.argv.slice(2);
if (!compressed || !identity)
  {throw Error('Provide gzip and identity run directories');}
const read = (dir, file) => JSON.parse(fs.readFileSync(path.join(dir, file)));
const rows = ['desktop', 'phone-sized'].map((profile) => {
  const a = read(compressed, `${profile}.json`);
  const b = read(identity, `${profile}.json`);
  if (
    a.payloadContentEncoding !== 'gzip' ||
    b.payloadContentEncoding !== 'identity'
  ) {
    throw Error('Expected gzip then identity');
  }
  const image = (dir) =>
    PNG.sync.read(
      fs.readFileSync(path.join(dir, `${profile}-first-geometry.png`))
    );
  const ai = image(compressed);
  const bi = image(identity);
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
    gzip: summarize(a),
    identity: summarize(b),
    drawDeltaMs:
      a.drawSubmitted - a.fetchStart - (b.drawSubmitted - b.fetchStart),
    firstScreenshotPixelsIdentical:
      ai.width === bi.width &&
      ai.height === bi.height &&
      ai.data.equals(bi.data)
  };
});
const report = {
  compressed,
  identity,
  rows,
  caveat:
    'Single paired samples; no repeatability, recognition, baseline parity or format decision'
};
fs.writeFileSync(
  '.local-living/evidence/transport-comparison.json',
  JSON.stringify(report, null, 2)
);
console.log(JSON.stringify(report, null, 2));

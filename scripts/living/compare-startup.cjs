// Offline paired normal-application controls; not a tiled format decision.
const fs = require('node:fs');
const path = require('node:path');
const { PNG } = require('pngjs');
const [candidate, control, output] = process.argv.slice(2);
if (!candidate || !control || !output) {
  throw Error('Provide LBT2 directory, GLB directory and output JSON path');
}
const read = (dir, file) => JSON.parse(fs.readFileSync(path.join(dir, file)));
const hosts = [candidate, control].map((dir) => read(dir, 'host.json'));
for (const key of [
  'fixture',
  'cameraPolicy',
  'onboarding',
  'browser',
  'cpu',
  'memoryBytes'
]) {
  if (JSON.stringify(hosts[0][key]) !== JSON.stringify(hosts[1][key])) {
    throw Error(`Non-equivalent control: ${key}`);
  }
}
const summaries = [candidate, control].map((dir) => read(dir, 'summary.json'));
const rows = ['desktop', 'phone-sized'].map((profile) => {
  const a = read(candidate, `${profile}.json`);
  const b = read(control, `${profile}.json`);
  if (
    a.format !== 'lbt2' ||
    b.format !== 'glb' ||
    a.payloadContentEncoding !== 'gzip' ||
    b.payloadContentEncoding !== 'gzip'
  ) {
    throw Error('Expected gzip LBT2 and gzip GLB');
  }
  for (const key of ['profile', 'renderer']) {
    if (JSON.stringify(a[key]) !== JSON.stringify(b[key])) {
      throw Error(`Non-equivalent profile: ${key}`);
    }
  }
  for (const key of ['mbps', 'latencyMs', 'coldCache']) {
    if (a.network[key] !== b.network[key])
      {throw Error(`Network differs: ${key}`);}
  }
  for (const key of ['triangles', 'featureRanges']) {
    if (a.geometry[key] !== b.geometry[key])
      {throw Error(`Geometry differs: ${key}`);}
  }
  const [sa, sb] = summaries.map((s) => s.find((r) => r.profile === profile));
  const delta = {};
  for (const key of [
    'firstContentfulPaintMs',
    'firstGeometryDrawMs',
    'fixtureFetchToFirstDrawMs',
    'workerComputeMs',
    'localResourceTransferBytes'
  ]) {
    delta[key] = sa[key] - sb[key];
  }
  delta.movingRenderedFps =
    sa.movingCamera.renderedFps - sb.movingCamera.renderedFps;
  const screenshots = [5000, 15000].map((time) => {
    const images = [candidate, control].map((dir) =>
      PNG.sync.read(fs.readFileSync(path.join(dir, `${profile}-${time}.png`)))
    );
    return {
      targetMs: time,
      pixelsIdentical:
        images[0].width === images[1].width &&
        images[0].height === images[1].height &&
        images[0].data.equals(images[1].data),
      caveat:
        'Normal app animation and actual screenshot times differ; equality is observational.'
    };
  });
  return { profile, lbt2: sa, glb: sb, delta, screenshots };
});
fs.writeFileSync(
  output,
  JSON.stringify(
    {
      candidate,
      control,
      rows,
      caveat:
        'Paired local controls only. Draw is not recognition; no baseline parity, fixed-memory, quantized LOD or format verdict.'
    },
    null,
    2
  )
);
console.log(output);

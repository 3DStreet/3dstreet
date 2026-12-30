// Offline common-frame fixture, consumed unchanged by both payload bakes.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { toScene, framePolicy } from './scene-frame.mjs';
const directory =
  (process.env.LIVING_FIXTURE_DIR || '.local-living/fixtures') + '/';
const input = fs.readFileSync(directory + 'boston-surface-positions.bin');
const source = new Float32Array(
  input.buffer,
  input.byteOffset,
  input.length / 4
);
const positions = new Float32Array(source.length);
const maxAxisDeltaM = [0, 0, 0];
let maxFloat32RoundingM = 0;
for (let i = 0; i < source.length; i += 3) {
  const transformed = toScene(source[i], source[i + 1], source[i + 2]);
  const rotated = [-source[i + 2], source[i + 1], source[i]];
  for (let axis = 0; axis < 3; axis++) {
    positions[i + axis] = transformed[axis];
    maxAxisDeltaM[axis] = Math.max(
      maxAxisDeltaM[axis],
      Math.abs(transformed[axis] - rotated[axis])
    );
    maxFloat32RoundingM = Math.max(
      maxFloat32RoundingM,
      Math.abs(positions[i + axis] - transformed[axis])
    );
  }
}
const binary = Buffer.from(positions.buffer);
const digest = (data) => crypto.createHash('sha256').update(data).digest('hex');
const report = JSON.parse(
  fs.readFileSync(directory + 'boston-surface-mesh.json')
);
if (digest(input) !== report.geometrySha256) {
  throw Error('Source mesh hash mismatch');
}
const audit = {
  framePolicy,
  inputSha256: digest(input),
  geometrySha256: digest(binary),
  vertices: source.length / 3,
  triangles: source.length / 9,
  featureRanges: report.ranges.length,
  maxAxisDeltaFromRotatedApproximationM: maxAxisDeltaM,
  maxFloat32RoundingM
};
fs.writeFileSync(directory + 'boston-scene-surface-positions.bin', binary);
fs.writeFileSync(
  directory + 'boston-scene-surface-mesh.json',
  JSON.stringify(
    { ...report, geometrySha256: digest(binary), framePolicy },
    null,
    2
  )
);
fs.writeFileSync(
  process.env.LIVING_FRAME_EVIDENCE ||
    '.local-living/evidence/scene-frame-bake.json',
  JSON.stringify(audit, null, 2)
);
console.log(JSON.stringify(audit));

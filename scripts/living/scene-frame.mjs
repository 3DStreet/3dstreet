// Benchmark only. Inverse Boston frame adapted from geo.py (MIT);
// see LIVING-BOSTON-LICENSE.txt. No elevation source is inferred here.
import { createSceneFrame } from '../../src/tested/geo-reference.js';
import fs from 'node:fs';
const plan = JSON.parse(
  fs.readFileSync(new URL('./boston-footprints.json', import.meta.url))
);
export const origin = {
  longitude: plan.frame.originLongitude,
  latitude: plan.frame.originLatitude,
  ellipsoidalHeight: 0
};
const p = (origin.latitude * Math.PI) / 180;
const northScale =
  111132.954 - 559.822 * Math.cos(2 * p) + 1.175 * Math.cos(4 * p);
const eastScale =
  111412.84 * Math.cos(p) - 93.5 * Math.cos(3 * p) + 0.118 * Math.cos(5 * p);
const frame = createSceneFrame(origin);
export function inverseBoston(east, up, south) {
  if (![east, up, south].every(Number.isFinite))
    {throw Error('Nonfinite position');}
  return [
    origin.longitude + east / eastScale,
    origin.latitude - south / northScale,
    up
  ];
}
export function toScene(east, up, south) {
  return frame.toScene(...inverseBoston(east, up, south));
}
export const framePolicy = {
  axes: 'north,up,east',
  path: 'inverse pinned Boston approximation → WGS84 → geo-reference.js ECEF → scene',
  origin,
  elevation:
    'ASSUMED ellipsoidal zero plus existing relative heights/display offsets; not measured terrain',
  verticalDatumResolved: false,
  surveyedControlPointsVerified: false,
  inputPrecision:
    'Inverse of existing Float32 mesh; original canonical source retained'
};

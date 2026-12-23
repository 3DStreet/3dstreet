/**
 * `bike-lanes` layer kind for `geo-layer`: bike lanes as wide flat strips
 * coloured by how well they are protected, under the street-heat layer. The
 * model, its format adapters and the geometry are in src/tested/bike-lanes.js.
 */
import { createSceneFrame } from '../tested/geo-reference.js';
import { getBikeLaneFormat, buildBikeLanes } from '../tested/bike-lanes.js';
import { LANE_CLASSES } from '../tested/street-layer-settings.js';
import {
  buildStripMeshes,
  createDrape,
  DRAPE_STEP_M
} from './street-strip-meshes.js';

// Wider than the street-heat strips, so a lane shows on both sides of them.
const STRIP_WIDTH_M = 20;
// A curb, so lanes stand out from the ground but stay under the reports.
const STRIP_HEIGHT_M = 1;
// Metres above the ground: every class stays under the street-heat strips.
const LIFT_M = { flat: 0.1, draped: 0.4 };

// One fetch per file, shared by every layer instance and rebuild.
const files = new Map();

function fetchFile(source, file, parse) {
  const url = new URL(file, source.baseUrl).href;
  if (!files.has(url)) {
    const promise = fetch(url)
      .then((response) => {
        if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
        return response.json();
      })
      .then(parse)
      .catch((err) => {
        // Let a later rebuild retry instead of caching the failure.
        files.delete(url);
        throw err;
      });
    files.set(url, promise);
  }
  return files.get(url);
}

/** Only the cities around the scene are fetched. */
export async function loadBikeLanes(source, options, geo) {
  const adapter = getBikeLaneFormat(source.format);
  const index = await fetchFile(source, adapter.index, (json) => json);
  const cities = await Promise.all(
    adapter
      .filesNear(index, geo.longitude, geo.latitude, options.radius)
      .map((file) => fetchFile(source, file, adapter.parse))
  );
  return { lanes: cities.flat() };
}

/**
 * Build the layer's meshes for one street-geo origin.
 *
 * @returns {{ object: THREE.Group | null, info: object, drape?: object }}
 *   `info.status` is 'ok' or 'empty' (no lanes within the radius).
 */
export function buildBikeLanesLayer(model, geo, options) {
  const frame = createSceneFrame(geo);
  const { tiers, chains, lanes } = buildBikeLanes(
    model,
    (lon, lat) => frame.toScene(lon, lat),
    {
      radius: options.radius,
      widthM: STRIP_WIDTH_M,
      heightM: STRIP_HEIGHT_M,
      stepM: DRAPE_STEP_M
    }
  );
  if (!lanes) return { object: null, info: { status: 'empty' } };
  const { group, meshes } = buildStripMeshes(
    tiers,
    LANE_CLASSES.map(({ color, label }) => ({ color, name: label })),
    LIFT_M.flat
  );
  group.name = 'geo-layer bike-lanes';
  return {
    object: group,
    info: { status: 'ok', lanes },
    drape: createDrape(tiers, chains, meshes, LIFT_M)
  };
}

export const bikeLanesKind = {
  load: loadBikeLanes,
  build: buildBikeLanesLayer
};

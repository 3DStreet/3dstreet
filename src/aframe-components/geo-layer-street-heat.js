/**
 * `street-heat` layer kind for `geo-layer` (#2266): report counts along
 * streets, drawn as flat strips coloured by how many reports each piece of
 * street has. The model, its format adapters and the geometry are in
 * src/tested/street-heat.js.
 */
import { createSceneFrame } from '../tested/geo-reference.js';
import {
  getStreetHeatFormat,
  buildStreetHeat,
  tierMin,
  HEAT_TIERS
} from '../tested/street-heat.js';
import {
  buildStripMeshes,
  createDrape,
  DRAPE_STEP_M
} from './street-strip-meshes.js';

const STRIP_WIDTH_M = 8;
// Metres above the ground: over the bike-lanes layer, and higher on 3D Tiles,
// whose ground is bumpy.
const LIFT_M = { flat: 0.3, draped: 1.5 };

// One fetch per file, shared by every layer instance and rebuild.
const modelCache = new Map();

async function fetchModel(source, lengthM) {
  const adapter = getStreetHeatFormat(source.format);
  const file = adapter.file(lengthM);
  const response = await fetch(new URL(file, source.baseUrl));
  if (!response.ok) {
    throw new Error(`${file}: HTTP ${response.status}`);
  }
  return adapter.parse(await response.text());
}

export function loadStreetHeat(source, options) {
  const lengthM = Number(options.pieceLength);
  const key = `${source.id}@${source.version}/${lengthM}`;
  if (!modelCache.has(key)) {
    const promise = fetchModel(source, lengthM).catch((err) => {
      // Let a later rebuild retry instead of caching the failure.
      modelCache.delete(key);
      throw err;
    });
    modelCache.set(key, promise);
  }
  return modelCache.get(key);
}

/**
 * Build the layer's meshes for one street-geo origin.
 *
 * @returns {{ object: THREE.Group | null, info: object, drape?: object }}
 *   `info.status` is 'ok' or 'empty' (nothing reported within the radius).
 *   `drape` puts the strips on a 3D base map: see geo-layer.js.
 */
export function buildStreetHeatLayer(model, geo, options) {
  const frame = createSceneFrame(geo);
  const lengthM = Number(options.pieceLength);
  const { tiers, chains, pieces, reports } = buildStreetHeat(
    model,
    (lon, lat) => frame.toScene(lon, lat),
    {
      radius: options.radius,
      period: options.period,
      widthM: STRIP_WIDTH_M,
      lengthM,
      heightM: options.height,
      stepM: DRAPE_STEP_M
    }
  );
  if (!pieces) return { object: null, info: { status: 'empty' } };

  const { group, meshes } = buildStripMeshes(
    tiers,
    HEAT_TIERS.map(({ color }, tier) => ({
      color,
      name: `${tierMin(tier, lengthM)}+ reports`
    })),
    LIFT_M.flat
  );
  group.name = 'geo-layer street-heat';
  return {
    object: group,
    info: { status: 'ok', pieces, reports },
    drape: createDrape(tiers, chains, meshes, LIFT_M)
  };
}

export const streetHeatKind = {
  load: loadStreetHeat,
  build: buildStreetHeatLayer
};

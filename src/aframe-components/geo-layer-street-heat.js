/* global AFRAME */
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
  HEAT_TIERS
} from '../tested/street-heat.js';
import { receiveShadowsOnUnlit } from './flat-shadow.js';

const THREE = AFRAME.THREE;

const STRIP_WIDTH_M = 8;
// Above the road surface, and a step per tier so that where two streets cross
// the hotter one is on top.
const LIFT_M = 0.3;
const TIER_STEP_M = 0.05;

// One fetch per source, shared by every layer instance and rebuild.
const modelCache = new Map();

async function fetchModel(source) {
  const adapter = getStreetHeatFormat(source.format);
  const response = await fetch(new URL(adapter.file, source.baseUrl));
  if (!response.ok) {
    throw new Error(`${adapter.file}: HTTP ${response.status}`);
  }
  return adapter.parse(await response.text());
}

export function loadStreetHeat(source) {
  const key = `${source.id}@${source.version}`;
  if (!modelCache.has(key)) {
    const promise = fetchModel(source).catch((err) => {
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
 * @returns {{ object: THREE.Group | null, info: object }}
 *   `info.status` is 'ok' or 'empty' (nothing reported within the radius).
 */
export function buildStreetHeatLayer(model, geo, options) {
  const frame = createSceneFrame(geo);
  const { tiers, pieces, reports } = buildStreetHeat(
    model,
    (lon, lat) => frame.toScene(lon, lat),
    {
      radius: options.radius,
      period: options.period,
      widthM: STRIP_WIDTH_M
    }
  );
  if (!pieces) return { object: null, info: { status: 'empty' } };

  const group = new THREE.Group();
  group.name = 'geo-layer street-heat';
  tiers.forEach(({ positions, indices }, tier) => {
    if (!indices.length) return;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(HEAT_TIERS[tier].color),
        side: THREE.DoubleSide
      })
    );
    mesh.name = `${HEAT_TIERS[tier].min}+ reports`;
    mesh.position.y = LIFT_M + tier * TIER_STEP_M;
    group.add(mesh);
  });
  receiveShadowsOnUnlit(group);
  return { object: group, info: { status: 'ok', pieces, reports } };
}

export const streetHeatKind = {
  load: loadStreetHeat,
  build: buildStreetHeatLayer
};

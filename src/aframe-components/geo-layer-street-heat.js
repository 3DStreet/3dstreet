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
  createSurfaceSampler,
  drapeChain,
  groundPoints,
  tierMin,
  HEAT_TIERS
} from '../tested/street-heat.js';
import { receiveShadowsOnUnlit } from './flat-shadow.js';

const THREE = AFRAME.THREE;
const _point = new THREE.Vector3();
const _box = new THREE.Box3();

const STRIP_WIDTH_M = 8;
// Above the road surface, and a step per tier so that where two streets cross
// the hotter one is on top.
const LIFT_M = 0.3;
const TIER_STEP_M = 0.05;
// Photogrammetry ground is bumpy, so draped strips ride higher.
const DRAPED_LIFT_M = 0.8;
// Spacing of the points that are put on the ground.
const DRAPE_STEP_M = 6;
// Streets farther than this from the camera keep the heights they have.
const DRAPE_RANGE_M = 4000;
// While they stream in, 3D Tiles start from a very coarse globe. A mesh with
// triangles this big says nothing about streets.
const MAX_TRIANGLE_M = 150;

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
      stepM: DRAPE_STEP_M
    }
  );
  if (!pieces) return { object: null, info: { status: 'empty' } };

  const group = new THREE.Group();
  group.name = 'geo-layer street-heat';
  const meshes = tiers.map(({ positions, indices }, tier) => {
    if (!indices.length) return null;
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
    mesh.name = `${tierMin(tier, lengthM)}+ reports`;
    mesh.position.y = LIFT_M + tier * TIER_STEP_M;
    group.add(mesh);
    return mesh;
  });
  receiveShadowsOnUnlit(group);
  return {
    object: group,
    info: { status: 'ok', pieces, reports },
    drape: createDrape(tiers, chains, meshes)
  };
}

// Feed a mesh's triangles to the sampler, if it is over any of the points.
function sampleMesh(sampler, mesh, bounds) {
  const { geometry } = mesh;
  const position = geometry.attributes.position;
  if (!position) return;
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  if (
    !_box
      .copy(geometry.boundingBox)
      .applyMatrix4(mesh.matrixWorld)
      .intersectsBox(bounds)
  ) {
    return;
  }
  const world = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    _point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
    _point.toArray(world, i * 3);
  }
  const { index } = geometry;
  const count = index ? index.count : position.count;
  for (let i = 0; i + 2 < count; i += 3) {
    const p = (index ? index.getX(i) : i) * 3;
    const q = (index ? index.getX(i + 1) : i + 1) * 3;
    const r = (index ? index.getX(i + 2) : i + 2) * 3;
    if (
      Math.abs(world[p] - world[q]) > MAX_TRIANGLE_M ||
      Math.abs(world[p + 2] - world[q + 2]) > MAX_TRIANGLE_M ||
      Math.abs(world[p] - world[r]) > MAX_TRIANGLE_M ||
      Math.abs(world[p + 2] - world[r + 2]) > MAX_TRIANGLE_M
    ) {
      continue;
    }
    sampler.addTriangle(
      world[p],
      world[p + 1],
      world[p + 2],
      world[q],
      world[q + 1],
      world[q + 2],
      world[r],
      world[r + 1],
      world[r + 2]
    );
  }
}

function createDrape(tiers, chains, meshes) {
  const update = (liftM) => {
    meshes.forEach((mesh, tier) => {
      if (!mesh) return;
      mesh.position.y = liftM + tier * TIER_STEP_M;
      mesh.geometry.attributes.position.needsUpdate = true;
      mesh.geometry.computeBoundingSphere();
    });
  };
  return {
    /** Back to the flat strips the 2D base maps need. */
    flatten() {
      for (const { positions } of tiers) {
        for (let i = 1; i < positions.length; i += 3) positions[i] = 0;
      }
      update(LIFT_M);
    },
    /**
     * Put the strips near `viewer` on the surface that `surface` (meshes)
     * makes. A generator that yields after each mesh, so the caller can spread
     * it over frames; nothing moves until the end.
     */
    *follow(surface, viewer) {
      const near = chains.filter((chain) =>
        chain.some(({ pts }) =>
          pts.some(
            ([x, z]) => Math.hypot(x - viewer.x, z - viewer.z) <= DRAPE_RANGE_M
          )
        )
      );
      const perChain = near.map(groundPoints);
      const points = perChain.flat();
      if (!points.length) return;
      const bounds = new THREE.Box3();
      for (let i = 0; i < points.length; i += 2) {
        bounds.expandByPoint(_point.set(points[i], 0, points[i + 1]));
      }
      bounds.min.y = -Infinity;
      bounds.max.y = Infinity;
      const sampler = createSurfaceSampler(points);
      yield;
      for (const mesh of surface) {
        // Tiles can be unloaded between frames.
        if (mesh.parent) sampleMesh(sampler, mesh, bounds);
        yield;
      }
      let at = 0;
      near.forEach((chain, i) => {
        const end = at + perChain[i].length / 2;
        drapeChain(tiers, chain, sampler.heights.subarray(at, end));
        at = end;
      });
      update(DRAPED_LIFT_M);
    }
  };
}

export const streetHeatKind = {
  load: loadStreetHeat,
  build: buildStreetHeatLayer
};

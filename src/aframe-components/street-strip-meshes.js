/* global AFRAME */
/**
 * Meshes for the strips of src/tested/street-strips.js, and their `drape`:
 * following the ground of Google 3D Tiles (see geo-layer.js). Shared by the
 * street-heat and bike-lanes layer kinds.
 */
import {
  createSurfaceSampler,
  drapeChain,
  flattenChain,
  groundPoints
} from '../tested/street-strips.js';
import { receiveShadowsOnUnlit } from './flat-shadow.js';

const THREE = AFRAME.THREE;
const _point = new THREE.Vector3();
const _box = new THREE.Box3();

// Each tier sits this much above the one before, so that where strips cross the
// later tier is on top.
export const STRIP_STEP_M = 0.05;
// Spacing of the points that are put on the ground.
export const DRAPE_STEP_M = 6;
// Streets farther than this from the camera keep the heights they have.
const DRAPE_RANGE_M = 4000;
// While they stream in, 3D Tiles start from a very coarse globe. A mesh with
// triangles this big says nothing about streets.
const MAX_TRIANGLE_M = 150;

/**
 * One unlit mesh per tier, in a group.
 *
 * @param {Array<{ color: string, name: string }>} styles one per tier
 * @returns {{ group: THREE.Group, meshes: Array<THREE.Mesh | null> }}
 */
export function buildStripMeshes(tiers, styles, liftM) {
  const group = new THREE.Group();
  const meshes = tiers.map(({ positions, indices, shades }, tier) => {
    if (!indices.length) return null;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const colors = new Float32Array(shades.length * 3);
    shades.forEach((shade, i) => colors.fill(shade, i * 3, i * 3 + 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(styles[tier].color),
        vertexColors: true,
        side: THREE.DoubleSide
      })
    );
    mesh.name = styles[tier].name;
    mesh.position.y = liftM + tier * STRIP_STEP_M;
    group.add(mesh);
    return mesh;
  });
  receiveShadowsOnUnlit(group);
  return { group, meshes };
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

/**
 * The `drape` of a layer (see geo-layer.js) for the meshes of buildStripMeshes().
 *
 * @param {{ flat: number, draped: number }} lift metres above the ground
 * @param {number} [range] metres from the camera within which strips follow it
 */
export function createDrape(
  tiers,
  chains,
  meshes,
  lift,
  range = DRAPE_RANGE_M
) {
  const update = (liftM) => {
    meshes.forEach((mesh, tier) => {
      if (!mesh) return;
      mesh.position.y = liftM + tier * STRIP_STEP_M;
      mesh.geometry.attributes.position.needsUpdate = true;
      mesh.geometry.computeBoundingSphere();
    });
  };
  return {
    /** Back to the flat strips the 2D base maps need. */
    flatten() {
      for (const chain of chains) flattenChain(tiers, chain);
      update(lift.flat);
    },
    /**
     * Put the strips near `viewer` on the surface that `surface` (meshes)
     * makes. A generator that yields after each mesh, so the caller can spread
     * it over frames; nothing moves until the end.
     */
    *follow(surface, viewer) {
      const near = chains.filter((chain) =>
        chain.some(({ pts }) =>
          pts.some(([x, z]) => Math.hypot(x - viewer.x, z - viewer.z) <= range)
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
      update(lift.draped);
    }
  };
}

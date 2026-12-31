import * as T from 'three';

const inverse = new T.Matrix4();
const ray = new T.Ray();
const box = new T.Box3();
const point = new T.Vector3();
const a = new T.Vector3();
const b = new T.Vector3();
const c = new T.Vector3();

// Inverting the tile's quarter turn can put a ray through a shared vertex
// a few ulps outside every adjoining tile. Remove sub-nanometre drift only.
function alignVertex(value) {
  const nearest = Math.round(value);
  return Math.abs(nearest - value) < 1e-8 ? nearest : value;
}

// pos4 is a normalized signed short. Work in the worker's integer units,
// applying the same model transform as the shader (including a moved origin).
function castMesh(mesh, blocks, raycaster, hits, entry) {
  const geometry = mesh.geometry;
  const positions = geometry.attributes.pos4.array;
  const indices = geometry.index.array;
  ray.copy(raycaster.ray).applyMatrix4(inverse.copy(mesh.matrixWorld).invert());
  if (!ray.intersectsSphere(geometry.boundingSphere)) return;
  // A selected street must see the original ground under its own cut,
  // including at pointer-down before the next render has restored it.
  const exclude = raycaster.excludeGroundOwner;
  const natural = exclude && entry?.pads.some((p) => p.owner === exclude);
  if (entry && !natural) {
    const start = hits.length;
    entry.patch.raycast(raycaster, hits);
    for (let i = start; i < hits.length; i++) hits[i].livingGround = true;
  }
  ray.origin.multiplyScalar(32767);
  ray.origin.x = alignVertex(ray.origin.x);
  ray.origin.z = alignVertex(ray.origin.z);
  for (let i = 0; i < blocks.length; ) {
    box.min.fromArray(blocks, i);
    box.max.fromArray(blocks, i + 3);
    const end = i + 7 + blocks[i + 6];
    if (ray.intersectsBox(box)) {
      for (let j = i + 7; j < end; j++) {
        const k = blocks[j];
        a.fromArray(positions, 4 * indices[k]);
        const second = natural
          ? (entry.removed.get(k) ?? indices[k + 1])
          : indices[k + 1];
        b.fromArray(positions, 4 * second);
        c.fromArray(positions, 4 * indices[k + 2]);
        // Only the top of a deck supports placement, never its underside.
        if (!ray.intersectTriangle(a, b, c, true, point)) continue;
        const normal = T.Triangle.getNormal(a, b, c, new T.Vector3());
        if (normal.y <= 0) continue;
        point.divideScalar(32767).applyMatrix4(mesh.matrixWorld);
        const distance = point.distanceTo(raycaster.ray.origin);
        if (distance < raycaster.near || distance > raycaster.far) continue;
        hits.push({
          object: mesh,
          point: point.clone(),
          distance,
          face: { normal },
          faceIndex: k / 3,
          livingGround: true
        });
      }
    }
    i = end;
  }
}

// The tileset owns recursion. Restrict it to the current rendered LOD, never
// to cached tiles, buildings, foliage, lamp sprites or water.
export function castGround(tiles, raycaster, hits, patches) {
  for (let node = tiles.group; node; node = node.parent) {
    if (!node.visible) return false;
  }
  for (const tile of tiles.visibleTiles) {
    const group = tile.engineData.scene;
    if (!group?.visible) continue;
    for (const mesh of group.children) {
      const blocks = mesh.geometry?.userData.groundIndex;
      if (
        blocks &&
        mesh.visible &&
        mesh.material.visible &&
        mesh.layers.test(raycaster.layers)
      ) {
        castMesh(mesh, blocks, raycaster, hits, patches?.get(mesh));
      }
    }
  }
  return false;
}

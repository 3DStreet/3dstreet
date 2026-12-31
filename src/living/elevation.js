import { Ray, Vector3 } from 'three';
import { createSceneFrame } from '../tested/geo-reference.js';
import { resolveVerticalAnchor } from '../tested/terrain-grid.js';

// Living's local Y is a terrain height above its water datum. street-geo
// supplies the elevation of the scene origin, which can be below WGS84
// ellipsoid zero even when the pin is on land. Never subtract an ellipsoid
// height directly from a city vertex.
export function sceneGroundHeight(geo) {
  const { ellipsoidalHeight, geoidHeight, orthometricHeight } = geo;
  if (Number.isFinite(ellipsoidalHeight) && Number.isFinite(geoidHeight)) {
    const anchor = resolveVerticalAnchor(geo);
    return anchor.frameEllipsoidalHeight - anchor.geoidHeight;
  }
  return Number.isFinite(orthometricHeight) ? orthometricHeight : null;
}

// Native terrain tiles use east/up/south relative to their centre. Sample
// only the unmodified base terrain, before road overlays or editor cuts.
export function terrainHeight(sections, east, south) {
  const ray = new Ray(
    new Vector3(east * 16, 32768, south * 16),
    new Vector3(0, -1, 0)
  );
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const hit = new Vector3();
  for (const key of ['b', 'w']) {
    const positions = sections[key + 'p'];
    const indices = sections[key + 'i'];
    if (!indices) continue;
    for (let i = 0; i < indices.length; i += 3) {
      a.fromArray(positions, 4 * indices[i]);
      b.fromArray(positions, 4 * indices[i + 1]);
      c.fromArray(positions, 4 * indices[i + 2]);
      if (ray.intersectTriangle(a, b, c, false, hit)) return hit.y / 16;
    }
  }
  // Open ocean is drawn separately from the ground tiles.
  return 0;
}

// Express the pin in the city's local metre grid. Re-centre the native
// plane at the pin, so changing the camera or the active LOD can never
// change the vertical reference of an already visible map.
export function cityPin(origin, geo) {
  const [north, , east] = createSceneFrame(origin).toScene(
    geo.longitude,
    geo.latitude,
    0
  );
  const tile = (kind, size) =>
    `${kind}/${Math.floor(east / size)}_${Math.floor(north / size)}.bin`;
  return {
    north,
    east,
    coarse: tile('f', 4000),
    // Both resolutions share the vertex at the native city origin. At
    // other pins the coarse triangles can miss the terrain by metres.
    detail: north === 0 && east === 0 ? null : tile('g', 1000)
  };
}

export function anchorCity(group, pin, height) {
  group.position
    .set(pin.north, height, pin.east)
    .applyQuaternion(group.quaternion)
    .negate();
  group.updateMatrixWorld(true);
}

/* global AFRAME, STREET, THREE */
// The surface a NEW item is placed on (#2331): what the pointer (or the view
// centre) shows, by the easy gizmo's definition of ground (#2128), so an added
// item lands where the gizmo would rest it and is not offered a correction the
// moment it is selected. The shape tools' `pickSurface.js` answers a different
// question (where a vertex may be drawn) with different surfaces.

import { BLOCK_SLOPE_MIN_DEGREES } from './nav-experimental/constants.js';
import { worldHitNormal } from './nav-experimental/cursorAnchor.js';
import {
  isGizmoGroundHit,
  isLevelImportedImageHit
} from './gizmos/easyGizmoGround.js';
import { BASE_SURFACE_DEPTH } from '../../tested/street-segment-utils.js';
import { isCityShown, livingCityEntities } from './geo/dataLayers.js';
import { EasyGizmoProbe } from './gizmos/easyGizmoProbe.js';

// Steeper than this is a wall: look past it, as the shape tools do.
const MIN_FLOOR_NORMAL_Y = Math.cos((BLOCK_SLOPE_MIN_DEGREES * Math.PI) / 180);

// One probe per scene: it caches the raycast targets, which leave out the map
// layers (merged OSM buildings are a full triangle scan per ray).
let probe = null;
function probeFor(sceneEl) {
  if (probe?.sceneEl !== sceneEl) {
    probe?.dispose();
    probe = new EasyGizmoProbe(sceneEl);
  }
  return probe;
}

const isShown = (object) => {
  for (let node = object; node; node = node.parent) {
    if (node.visible === false) return false;
  }
  return true;
};

function livingTerrain(sceneEl) {
  const geoEl = sceneEl?.querySelector?.('[street-geo]');
  return livingCityEntities(geoEl).find(isCityShown)?.getObject3D('mesh');
}

// The catalog cursor and the easy gizmo both mark the top of the roadway.
// Move only the street's dirt origin down, and only on an actual terrain hit.
// A miss, a URL import without a cursor, and other base maps keep their pose.
export function managedStreetOrigin(position) {
  if (!position?.isVector3 || typeof AFRAME === 'undefined') return position;
  const terrain = livingTerrain(AFRAME.scenes?.[0]);
  if (!terrain) return position;
  const start = position.clone();
  start.y += 0.01;
  const raycaster = new THREE.Raycaster(
    start,
    new THREE.Vector3(0, -1, 0),
    0,
    0.02
  );
  if (
    !raycaster.intersectObject(terrain, true).some((hit) => hit.livingGround)
  ) {
    return position;
  }
  const origin = position.clone();
  origin.y -= BASE_SURFACE_DEPTH;
  return origin;
}

/** Placement kind of a catalog mixin: buildings do not rest on buildings. */
export function placementKindOfMixin(mixinId) {
  const entry =
    typeof STREET !== 'undefined' &&
    STREET.catalog?.find((item) => item.id === mixinId);
  return entry && entry.category === 'buildings' ? 'building' : 'furniture';
}

/**
 * The point on the surface along `raycaster`'s ray that an item of `kind`
 * (easyGizmoGround's placement kinds) is placed at, or null when there is
 * none and the caller's ground plane applies.
 *
 * A street can start on Living Cities' bare ground or bridge decks. Keep
 * the ground plane elsewhere, including under photogrammetry and roofs.
 */
export function pickPlacementSurface(raycaster, kind = 'furniture') {
  const sceneEl = typeof AFRAME !== 'undefined' && AFRAME.scenes?.[0];
  if (!sceneEl) return null;
  if (kind === 'street') {
    const terrain = livingTerrain(sceneEl);
    if (!terrain) return null;
    const ground = raycaster
      .intersectObject(terrain, true)
      .find(
        (hit) => hit.livingGround && worldHitNormal(hit).y > MIN_FLOOR_NORMAL_Y
      );
    return ground?.point ?? null;
  }
  const surfaces = probeFor(sceneEl);
  const hits = surfaces.intersect(raycaster);
  const seen = hits.find(
    (hit) =>
      isGizmoGroundHit(hit, kind) &&
      isShown(hit.object) &&
      // An image is a floor from either face; its own check covers its tilt.
      (isLevelImportedImageHit(hit) ||
        worldHitNormal(hit).y > MIN_FLOOR_NORMAL_Y)
  );
  if (!seen) return null;
  // The gizmo's own answer for this column: the road under the 3D Tiles
  // draped over it, not the drape the ray met first.
  const point = seen.point.clone();
  surfaces.selectedKind = kind;
  const { below } = surfaces.probeColumn(point.x, point.z, point.y);
  if (below) point.y = below.y;
  return point;
}

/* global AFRAME, THREE */
import { BLOCK_SLOPE_MIN_DEGREES } from './nav-experimental/constants.js';
import {
  isSolidFloorHit,
  owningEntity,
  worldHitNormal
} from './nav-experimental/cursorAnchor.js';
import { getEntityAssetType } from './asset-upload/swapCloudAsset.js';
import { isTransformLocked } from './transformLock.js';

// A hit steeper than this reads as a wall / façade / cliff — not a drawable
// floor. Same threshold (TH-47) the WASD controls use to decide walkable floor
// vs a blocking wall, so "where you can draw" matches "where you can walk":
// sloping roads / textured terrain draw fine, vertical building faces don't.
const WALL_SLOPE_RAD = (BLOCK_SLOPE_MIN_DEGREES * Math.PI) / 180;

// Surface pick: cast the cursor ray at the real scene geometry and return the
// nearest SOLID-FLOOR hit — reusing the nav floor-probe machinery rather than
// rolling our own. Placing vertices on the true surface (not the y=0 plane) is
// what makes the line visible: 3DStreet road/sidewalk surfaces sit 0.1–0.2 m
// above y=0, so a y=0 vertex is buried under them and the normal-depth line is
// occluded.
//
// `isSolidFloorHit` (cursorAnchor.js) accepts a street-segment / building /
// tiles surface and rejects **scatter** (trees, signs, people, vehicles,
// fences) AND **editor chrome** (camera, gizmos, grid, the inspector cursor —
// they carry no owning `.el`, so they reject for free). That chrome rejection
// is the fix for the regression where a naive whole-scene raycast planted the
// vertex at the camera. `ProbeTargets` is the curated, cached target list
// (the #1855 perf work — excludes map layers, keeps Google tiles). Same
// classification the nav floor probe and double-click teleport use.
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const pickRaycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();

// A plan pinned to the map, or an image locked in place, is a surface too:
// tracing over it must not put the shape underneath it (#2278).
const isLockedImageHit = (hit) => {
  const el = owningEntity(hit.object);
  return isTransformLocked(el) && getEntityAssetType(el) === 'image';
};

const isShown = (object) => {
  for (let node = object; node; node = node.parent) {
    if (!node.visible) return false;
  }
  return true;
};

export function pickSurfaceOrNull(clientX, clientY, probeTargets) {
  const canvas = AFRAME.scenes[0]?.canvas;
  const camera = AFRAME.INSPECTOR?.camera;
  const sceneObj = AFRAME.scenes[0]?.object3D;
  if (!canvas || !camera || !sceneObj) return null;
  const rect = canvas.getBoundingClientRect();
  ndc.set(
    (2 * (clientX - rect.left)) / rect.width - 1,
    -((2 * (clientY - rect.top)) / rect.height - 1)
  );
  pickRaycaster.setFromCamera(ndc, camera);
  const targets = probeTargets ? probeTargets.targets() : [sceneObj];
  const hits = pickRaycaster.intersectObjects(targets, true);
  for (let i = 0; i < hits.length; i++) {
    const hit = hits[i];
    // scatter / editor chrome
    if (
      !isSolidFloorHit(hit) &&
      !(isLockedImageHit(hit) && isShown(hit.object))
    ) {
      continue;
    }
    // Reject walls (near-vertical façades/cliffs) the same way WASD does, and
    // KEEP WALKING the ray past them: pointing at a building wall falls
    // through to the ground behind it rather than snapping to the wall or
    // refusing. Roofs and sloping roads (slope < 45°) stay drawable. This also
    // guarantees every vertex sits on a nearly-flat surface, so the x/z
    // plan-view area is always faithful — no wall-drawn degenerate area.
    const ny = worldHitNormal(hit).y;
    const slopeRad = Math.acos(Math.max(-1, Math.min(1, ny)));
    if (slopeRad >= WALL_SLOPE_RAD) continue; // wall — fall through to the floor behind
    return hit.point.clone();
  }
  // No drawable floor under the cursor — fall back to the y=0 ground plane
  // (empty ground / the environment sit at y=0), or null on a full miss (the
  // ray points at/above the horizon).
  const hit = new THREE.Vector3();
  return pickRaycaster.ray.intersectPlane(groundPlane, hit) ? hit : null;
}

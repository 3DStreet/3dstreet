/* global THREE */

import { classifyHitEntity, owningEntity } from './cursorAnchor.js';
import {
  BUILDING_PASS_MIN_ANCHOR_DIST_METRES,
  ROOF_MIN_DROP_METRES,
  VIEW_TARGET_CURSOR_ANGLE_DEGREES
} from './constants.js';

// A surface this much nearer than the target counts as being in front of it.
const IN_FRONT_MARGIN_METRES = 3;
// How far from the screen centre (NDC) a pivot may be and still be what the
// camera is looking at: an orbit leaves its pivot exactly there.
const CENTRED_NDC = 0.02;
// Surfaces flatter than this (world normal y) may be the ground.
const FLAT_NORMAL_Y = 0.7;

// Is this hit a building the camera may pass through? Google 3D Tiles are one
// mesh with no labels, so all of it answers yes here; `throughAnchor` tells its
// ground from its buildings.
function isBuildingHit(hit) {
  const kind = classifyHitEntity(hit);
  if (kind === 'tiles' || kind === 'building') return true;
  const el = owningEntity(hit.object);
  return !!(el && el.hasAttribute && el.hasAttribute('osm-buildings'));
}

// What the user is looking at, remembered so that a building in between does
// not take its place (#2345, KD-39): the selected entity when it is in view,
// else the last orbit pivot.
export class ViewTarget {
  constructor(ctx) {
    this._ctx = ctx;
    this._pivot = null; // null, or _pivotPoint
    this._pivotPoint = new THREE.Vector3();
    this._tmpDir = new THREE.Vector3();
    this._tmpTo = new THREE.Vector3();
    this._tmpNdc = new THREE.Vector3();
  }

  rememberPivot(point) {
    this._pivot = this._pivotPoint.copy(point);
  }

  forget() {
    this._pivot = null;
  }

  // The last pivot, when the next orbit should reuse it: a building blocks the
  // view of it, and the camera is inside one or still looking straight at it.
  // Costs up to two raycasts; call it at gesture start only.
  heldPivot() {
    const p = this._pivot;
    if (!p) return null;
    const camera = this._ctx.camera;
    camera.updateMatrixWorld();
    const ndc = this._tmpNdc.copy(p).project(camera);
    if (!(ndc.z > -1 && ndc.z < 1)) return null; // behind the camera
    const centred =
      Math.abs(ndc.x) < CENTRED_NDC && Math.abs(ndc.y) < CENTRED_NDC;
    if (!centred && !this._ctx.sensor.enclosureProbe().enclosed) return null;
    const blocker = this._ctx.cursorAnchor.firstHitToward(p);
    const blocked =
      blocker &&
      blocker.distance <
        camera.position.distanceTo(p) - IN_FRONT_MARGIN_METRES &&
      isBuildingHit(blocker);
    return blocked ? p.clone() : null;
  }

  // Zoom and pan speeds follow the distance to the point under the cursor, so
  // against a wall they fall to nothing. When that point (`hit`, from the
  // latest `worldPointAt`) is on a building, return a point farther along the
  // same ray instead: at the target's distance when the cursor is on it or the
  // camera is inside a building, and never nearer than a minimum, so zooming
  // in always comes out the far side. Anything else, the ground included, is
  // returned as is. Adds no raycast: it reads the hits already found.
  throughAnchor(hit) {
    if (hit.source !== 'mesh' || !isBuildingHit(hit.raw)) return hit;
    const last = this._ctx.cursorAnchor.lastHit();
    const flat = hit.normal.y > FLAT_NORMAL_Y;
    // A roof has something well below it; the ground does not.
    if (flat && hit.y - last.point.y < ROOF_MIN_DROP_METRES) return hit;

    const camPos = this._ctx.camera.position;
    const dir = this._tmpDir
      .set(hit.x, hit.y, hit.z)
      .sub(camPos)
      .divideScalar(hit.distance);
    let dist = Math.max(hit.distance, BUILDING_PASS_MIN_ANCHOR_DIST_METRES);
    const target =
      this._ctx.drag.selectionPivot(this._ctx.camera).center || this._pivot;
    if (target) {
      const to = this._tmpTo.subVectors(target, camPos);
      const along = to.dot(dir);
      const angle = THREE.MathUtils.radToDeg(to.angleTo(dir));
      if (
        along > 0 &&
        (angle < VIEW_TARGET_CURSOR_ANGLE_DEGREES ||
          this._ctx.sensor.contextSnapshot.enclosed)
      ) {
        dist = Math.max(dist, to.length());
      }
    }
    // Not past the last thing on the ray, usually the ground behind.
    if (last.distance > hit.distance) dist = Math.min(dist, last.distance);
    if (dist <= hit.distance) return hit;
    return {
      x: camPos.x + dir.x * dist,
      y: camPos.y + dir.y * dist,
      z: camPos.z + dir.z * dist,
      source: 'mesh',
      normal: hit.normal,
      distance: dist,
      raw: hit.raw
    };
  }
}

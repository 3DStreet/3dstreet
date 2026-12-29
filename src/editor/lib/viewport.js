import { TransformControls } from './TransformControls.js';
import { ShapeVertexControls } from './ShapeVertexControls.js';
import { StreetNodeControls } from './gizmos/StreetNodeControls.js';
import { SegmentWidthControls } from './gizmos/SegmentWidthControls.js';
import { EasyGizmoControls } from './gizmos/EasyGizmoControls.js';
import { installEasyGizmoOutline } from './gizmos/easyGizmoOutline.js';
import { easyGizmoCommandName } from './gizmos/easyGizmoMessages.js';
import {
  FRAME_ORDER,
  PER_ITEM_PASS_MAX_THROWS,
  installEditorFrame
} from './editorFrame.js';
import {
  getGroupBounds,
  getGroupCenter,
  groupFocusFrame,
  holdGroupBounds,
  releaseGroupBounds,
  trackLiveGroupBounds
} from './groups/groupBounds.js';
import {
  isHiddenInHierarchy,
  isUserGroup,
  userGroupAncestors
} from './groups/groupModel.js';
import { positionForRotationAboutCenter } from './groups/groupTransformMath.js';
import { isSelectedClosedGroup } from './groups/groupScope.js';
import { installGroupScope } from './groups/groupScopeController.js';
import { createGroupStockGesture } from './groups/groupStockGesture.js';
import { DEFAULT_TRANSFORM_MODE } from './transformModes.js';
import { computeRibbonOutline } from '@/tested/street-path-utils.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import InfiniteGridHelper from './InfiniteGridHelper.js';
import {
  ExperimentalControls,
  isStreetLevelNav
} from './nav-experimental/index.js';

import { copyCameraPosition } from './cameras';
import { initRaycaster } from './raycaster';
import { isManagedStreetSegment } from './entity';
import { isDetachableClone, poseFromObject3D } from './detachClone.js';
import { captureNavDiscovery } from './navAnalytics.js';
import { captureObjectTransformed } from './transformAnalytics.js';
import Events from './Events';
import { isBackdrop, isDataLayer } from './geo/dataLayers.js';
import { isTransformLocked } from './transformLock.js';
import { TRANSFORM_REFUSED } from './transformGuard.js';
import { isBatched, syncBatchedSubtree } from '../../batch-models';
import useStore from '@/store';
import { pickLoadCameraState } from '@/tested/scene-camera-pose.js';
// variables used by OrientedBoxHelper
const auxEuler = new THREE.Euler();
const auxPosition = new THREE.Vector3();
const auxLocalPosition = new THREE.Vector3();
const origin = new THREE.Vector3();
const auxScale = new THREE.Vector3();
const auxQuaternion = new THREE.Quaternion();
const identityQuaternion = new THREE.Quaternion();
const auxMatrix = new THREE.Matrix4();
const tempBox3 = new THREE.Box3();
const auxLocalBbox = new THREE.Box3();
const tempVector3Size = new THREE.Vector3();
const tempVector3Center = new THREE.Vector3();
const auxCorner = new THREE.Vector3();

// Selection / hover lines are drawn with three's screen-space "fat" lines:
// WebGL ignores LineBasicMaterial.linewidth (always 1px), so the helper
// keeps its stock 1px LineSegments only as the data source and renders a
// LineSegments2 twin at HIGHLIGHT_LINE_PX. LineMaterial needs the viewport
// size to convert pixels to clip space; every material is registered so
// the resize handler can refresh them.
const HIGHLIGHT_LINE_PX = 2;
const fatLineMaterials = new Set();
function createFatLineMaterial(color) {
  const material = new LineMaterial({
    color,
    linewidth: HIGHLIGHT_LINE_PX,
    transparent: true,
    depthTest: false
  });
  fatLineMaterials.add(material);
  return material;
}
// CSS pixels, deliberately: the renderer draws at devicePixelRatio, so
// HIGHLIGHT_LINE_PX comes out as CSS pixels, not device pixels. Guarded
// against a not-yet-laid-out container (0 would divide by zero in the
// shader and hide the lines until the first resize).
function setFatLineResolution(width, height) {
  const w = Math.max(1, width || 0);
  const h = Math.max(1, height || 0);
  fatLineMaterials.forEach((m) => m.resolution.set(w, h));
}
// Set a LineSegments2's segments from flat xyz pairs. When the segment
// count is unchanged the existing interleaved instance buffer is written in
// place (the box case: 12 segments, updated on every drag frame); otherwise
// the geometry is rebuilt.
function setFatLinePositions(lines, positions) {
  const buffer = lines.geometry.attributes.instanceStart?.data;
  if (buffer && buffer.array.length === positions.length) {
    buffer.array.set(positions);
    buffer.needsUpdate = true;
    lines.geometry.computeBoundingBox();
    lines.geometry.computeBoundingSphere();
    return;
  }
  lines.geometry.dispose();
  lines.geometry = new LineSegmentsGeometry().setPositions(positions);
}
// Expand an indexed LineSegments geometry (BoxHelper's 8 verts / 12 edges)
// into flat segment pairs, into `out` (sized idx.length * 3).
function indexedLinePairs(geometry, out) {
  const pos = geometry.attributes.position.array;
  const idx = geometry.index.array;
  for (let i = 0; i < idx.length; i++) {
    out[i * 3] = pos[idx[i] * 3];
    out[i * 3 + 1] = pos[idx[i] * 3 + 1];
    out[i * 3 + 2] = pos[idx[i] * 3 + 2];
  }
  return out;
}
const boxPairsScratch = new Float32Array(24 * 3);

// Edge-angle threshold for a curved ribbon's selection outline: high enough
// that the small bends between ring stations on the side walls don't draw as
// tick marks, low enough that the top/side corners (90°) always do.
const RIBBON_OUTLINE_THRESHOLD_DEG = 30;

// A SkinnedMesh (rigged vehicles) caches its own boundingBox/boundingSphere
// the first time either is asked for, computed from bindMatrixInverse, which
// only SkinnedMesh.updateMatrixWorld refreshes (updateWorldMatrix does not).
// A model measured right after it loads, before its first render, caches
// bounds offset by its world placement: the selection box and click
// hit-test then miss the model until a reload (#2117). Recompute both once
// from a consistent pose; they are mesh-local, so they stay valid wherever
// the entity moves, and recomputing them per frame (every vertex through the
// skeleton) makes dragging a bus lag. The bind inverse is put back after: it
// was taken at the parked measuring pose, and a click's per-triangle test
// before the next render would read it.
const skinnedBoundsRefreshed = new WeakSet();
const savedBindMatrixInverse = new THREE.Matrix4();
function refreshSkinnedBounds(object) {
  object.traverse((node) => {
    if (!node.isSkinnedMesh || skinnedBoundsRefreshed.has(node)) return;
    savedBindMatrixInverse.copy(node.bindMatrixInverse);
    node.updateMatrixWorld();
    node.computeBoundingBox();
    node.computeBoundingSphere();
    node.bindMatrixInverse.copy(savedBindMatrixInverse);
    skinnedBoundsRefreshed.add(node);
  });
}

// Note on structure: the inherited BoxHelper (a 1px LineSegments) is kept
// purely as the box's DATA source — its constructor, setFromObject and
// update() write the 8 corner positions we then copy into the fat-line
// twin (`fatBox`) that actually renders. Its own material is invisible for
// the helper's whole life; that is intentional, not a bug.
export class OrientedBoxHelper extends THREE.BoxHelper {
  constructor(object, color = 0xffff00, fill = false) {
    super(object, color);
    this.helperColor = color;
    this.material.visible = false;
    this.fatMaterial = createFatLineMaterial(color);
    this.fatBox = new LineSegments2(
      new LineSegmentsGeometry(),
      this.fatMaterial
    );
    this.fatBox.raycast = function () {};
    // In the editor-overlay band (100+): at the default 0 the box drew before
    // the transparent shape fills (renderOrder 1-3), which painted over it.
    this.fatBox.renderOrder = 100;
    this.add(this.fatBox);
    if (fill) {
      // Mesh with BoxGeometry and Semi-transparent Material
      const boxFillGeometry = new THREE.BoxGeometry(1, 1, 1);
      const boxFillMaterial = new THREE.MeshBasicMaterial({
        color: color,
        transparent: true,
        opacity: 0.3,
        depthTest: false
      });
      const boxFill = new THREE.Mesh(boxFillGeometry, boxFillMaterial);
      boxFill.renderOrder = 100;
      this.boxFill = boxFill;
      this.add(boxFill);
    }
  }

  // --- Curved-lane conforming highlight -------------------------------
  // A curved street segment's AABB covers the whole sweep of the curve, so
  // the box hover/selection highlight reads as a giant unrelated rectangle.
  // When the tracked entity carries a `street-ribbon` geometry (a curved
  // lane surface) — or is a path-following managed street, whose segments
  // do — render translucent overlays of the actual ribbon meshes instead of
  // the box. Straight entities keep the box exactly as before.

  getConformingSourceMeshes() {
    const el = this.object?.el;
    // A ribbon whose street has no curve (yet) is an empty BufferGeometry
    // with no position attribute (see street-path.js): nothing to outline,
    // and EdgesGeometry throws on it.
    const ribbonMesh = (ribbonEl) => {
      const mesh = ribbonEl.getObject3D('mesh');
      return mesh?.geometry?.attributes.position?.count > 0 ? mesh : null;
    };
    if (!el || typeof el.getAttribute !== 'function') return null;
    if (el.getAttribute('geometry')?.primitive === 'street-ribbon') {
      const mesh = ribbonMesh(el);
      return mesh ? [mesh] : null;
    }
    if (el.components?.['managed-street']?.streetCurve) {
      const meshes = [];
      el.querySelectorAll(':scope > [street-segment]').forEach((segEl) => {
        if (segEl.getAttribute('geometry')?.primitive === 'street-ribbon') {
          const mesh = ribbonMesh(segEl);
          if (mesh) meshes.push(mesh);
        }
      });
      return meshes.length > 0 ? meshes : null;
    }
    return null;
  }

  // A selected path-following street draws one silhouette of its outer
  // edges along the curve — not every segment's outline (#1218 follow-up).
  // Returns { street, sampler, lateralCenter, width, y, sEnd, closed, rev }
  // or null when the tracked entity isn't a curved street.
  getStreetOutlineSpec() {
    const el = this.object?.el;
    const street = el?.components?.['managed-street'];
    const curve = street?.streetCurve;
    if (!curve) return null;
    let min = Infinity;
    let max = -Infinity;
    let y = 0;
    el.querySelectorAll(':scope > [street-segment]').forEach((segEl) => {
      const w = segEl.components['street-segment']?.data.width || 0;
      const pos = segEl.object3D.position;
      min = Math.min(min, pos.x - w / 2);
      max = Math.max(max, pos.x + w / 2);
      y = Math.max(y, pos.y);
    });
    if (!(max > min)) return null;
    return {
      sampler: curve.sampler,
      lateralCenter: (min + max) / 2,
      width: max - min,
      y,
      sEnd: street.data.length,
      closed: !!curve.closed,
      rev: curve.rev
    };
  }

  updateStreetOutline(spec) {
    if (!this.outlineLines) {
      this.outlineLines = new LineSegments2(
        new LineSegmentsGeometry(),
        this.fatMaterial
      );
      this.outlineLines.raycast = function () {};
      this.add(this.outlineLines);
    }
    this.outlineLines.visible = true;
    const key = [spec.rev, spec.lateralCenter, spec.width, spec.y, spec.sEnd]
      .map((v) => (typeof v === 'number' ? v.toFixed(3) : v))
      .join('|');
    if (this.outlineLines.userData.key === key) return;
    this.outlineLines.userData.key = key;
    const { left, right } = computeRibbonOutline(spec.sampler, {
      lateralCenter: spec.lateralCenter,
      width: spec.width,
      sEnd: spec.sEnd
    });
    const pts = [];
    const push = (a, b) =>
      pts.push(a.x, a.y + spec.y, a.z, b.x, b.y + spec.y, b.z);
    const n = left.length;
    for (let i = 0; i + 1 < n; i++) {
      push(left[i], left[i + 1]);
      push(right[i], right[i + 1]);
    }
    if (spec.closed) {
      push(left[n - 1], left[0]);
      push(right[n - 1], right[0]);
    } else {
      push(left[0], right[0]);
      push(left[n - 1], right[n - 1]);
    }
    setFatLinePositions(this.outlineLines, pts);
  }

  updateConformingHighlight() {
    const streetSpec = this.boxFill ? null : this.getStreetOutlineSpec();
    const sources = streetSpec ? null : this.getConformingSourceMeshes();
    const showBox = !sources && !streetSpec;
    // BoxHelper's constructor runs update() before our fields exist
    if (!this.fatBox) return;
    this.fatBox.visible = showBox;
    if (this.boxFill) this.boxFill.visible = showBox;
    if (this.outlineLines) this.outlineLines.visible = false;
    if (streetSpec) {
      if (this.conformGroup) this.conformGroup.visible = false;
      this.updateStreetOutline(streetSpec);
      return;
    }
    if (!sources) {
      if (this.conformGroup) this.conformGroup.visible = false;
      return;
    }
    if (!this.conformGroup) {
      this.conformGroup = new THREE.Group();
      this.add(this.conformGroup);
      // The hover helper fills its box, so its conforming overlay is a
      // translucent fill of the ribbon. The selection helper draws lines
      // only, so its overlay is the ribbon's outline: a tinted fill reads as
      // a surface-colour change rather than a selection.
      this.conformMaterial = this.boxFill
        ? new THREE.MeshBasicMaterial({
            color: this.helperColor,
            transparent: true,
            opacity: 0.3,
            depthTest: false
          })
        : this.fatMaterial;
      this.conformInverse = new THREE.Matrix4();
    }
    this.conformGroup.visible = true;
    while (this.conformGroup.children.length < sources.length) {
      const overlay = this.boxFill
        ? new THREE.Mesh(undefined, this.conformMaterial)
        : new LineSegments2(new LineSegmentsGeometry(), this.conformMaterial);
      overlay.matrixAutoUpdate = false;
      overlay.raycast = function () {}; // never pickable
      this.conformGroup.add(overlay);
    }
    while (this.conformGroup.children.length > sources.length) {
      const overlay = this.conformGroup.children.pop();
      this.conformGroup.remove(overlay);
      if (overlay.isLineSegments2) overlay.geometry?.dispose();
    }
    // The helper's own matrix was just set to the tracked object's world
    // pose (see update()); overlays borrow each source mesh's geometry and
    // compensate so they land exactly on the mesh in world space.
    this.conformInverse.copy(this.matrix).invert();
    sources.forEach((source, i) => {
      const overlay = this.conformGroup.children[i];
      if (overlay.isLineSegments2) {
        // Outline edges are derived per source geometry and cached on the
        // overlay; the ribbon re-meshes (new geometry object) on every
        // curve/width change, which is what invalidates the cache.
        if (overlay.userData.sourceGeometry !== source.geometry) {
          const edges = new THREE.EdgesGeometry(
            source.geometry,
            RIBBON_OUTLINE_THRESHOLD_DEG
          );
          setFatLinePositions(overlay, edges.attributes.position.array);
          edges.dispose();
          overlay.userData.sourceGeometry = source.geometry;
        }
      } else {
        overlay.geometry = source.geometry;
      }
      source.updateWorldMatrix(true, false);
      overlay.matrix.multiplyMatrices(this.conformInverse, source.matrixWorld);
    });
  }

  update() {
    // Bounding box is created axis-aligned AABB.
    // If there's any rotation the box will have the wrong size.
    // It undoes the local entity rotation and then restores so box has the expected size.
    // We also undo the parent world rotation.

    // tempBox3 is module-level and shared across all helper instances; reset it so
    // that if we skip both bbox branches below (e.g. a detached object with no
    // parent) we don't reuse the previous helper's box left over in it.
    tempBox3.makeEmpty();

    // Skip the position/rotation zeroing for splat entities as it interferes with
    // how Spark's SplatMesh handles matrix updates
    const isSplatEntity = this.object?.el?.hasAttribute('splat');

    // this.object.parent is null when the tracked object has left the scene
    // graph (deleted, undone, or a generated clone removed by the detach its
    // own drag committed) while still hovered or selected. The parent-relative
    // rezeroing below would throw on matrixWorld, and there is nothing to draw
    // for it: the previous geometry would be kept and placed at the object's
    // LOCAL position read as world, a ghost box somewhere else in the scene
    // (#2054). Draw nothing until it is parented again. `this.visible` stays
    // the caller's (objectselect and the hover path own it); only the parts
    // this helper draws are hidden, and the next measured update shows them.
    if (this.object !== undefined && this.object.parent == null) {
      this.setPartsVisible(false);
      return;
    }

    // A user group has no geometry of its own: its box is its members' bounds
    // in its own axes, never its origin, and is read from the bounds store
    // rather than measured here (see groups/groupBounds.js).
    if (this.object !== undefined && isUserGroup(this.object.el)) {
      this.updateForGroup();
      return;
    }

    // The bounds are measured at a temporary pose: the entity is parked at
    // its parent's origin with no rotation, and the parent's world matrix is
    // replaced by its scale alone. Everything from here to the restore runs
    // under try/finally, because a throw while measuring (a skinned vehicle
    // rig mid-load, a geometry stripped by batching between two frames) used
    // to leave the ENTITY parked there for good: its object3D at 0 0 0 while
    // its batched instance still drew where the user dropped it, the box and
    // the click hit-test both wrong until a reload rebuilt the scene (#2054).
    let zeroed = false;
    try {
      if (this.object !== undefined && !isSplatEntity) {
        auxEuler.copy(this.object.rotation);
        auxLocalPosition.copy(this.object.position);
        this.object.rotation.set(0, 0, 0);
        this.object.position.set(0, 0, 0);
        zeroed = true;

        this.object.parent.matrixWorld.decompose(
          auxPosition,
          auxQuaternion,
          auxScale
        );
        auxMatrix.compose(origin, identityQuaternion, auxScale);
        this.object.parent.matrixWorld.copy(auxMatrix);
        this.object.updateWorldMatrix(false, true);
        refreshSkinnedBounds(this.object);
        tempBox3.setFromObject(this.object);

        // Batched entities have their original mesh tree stripped at batch time, so
        // setFromObject finds no geometry under them. batch-models stashes a per-entity-local
        // AABB — apply the entity's now-zeroed-rotation matrixWorld and union it in. A model
        // still downloading has no mesh either; model-placeholder mirrors its ghost box's
        // local bounds the same way (#2009).
        const cachedBbox =
          this.object._batchLocalBbox || this.object._placeholderBbox;
        if (cachedBbox) {
          this.object.updateWorldMatrix(false, false);
          auxLocalBbox.copy(cachedBbox).applyMatrix4(this.object.matrixWorld);
          tempBox3.union(auxLocalBbox);
        }

        if (!this.object.el?.getObject3D('mesh') && !cachedBbox) {
          // For a group of several models to include the group origin.
          tempBox3.expandByPoint(this.object.position);
        }

        this.fitBoxFill();
      } else if (this.object !== undefined && isSplatEntity) {
        const splatComponent = this.object.el.components['splat'];
        const splatBox = splatComponent?.getBoundingBox?.(true, tempBox3);
        if (splatBox) {
          // Entity-local, and this helper already carries the entity's world
          // position and rotation (below), so only its scale is applied here.
          this.object.getWorldScale(auxScale);
          tempBox3.applyMatrix4(
            auxMatrix.makeScale(auxScale.x, auxScale.y, auxScale.z)
          );
        } else {
          // Still loading: a world box, brought into this helper's frame.
          tempBox3.setFromObject(this.object);
          this.object.getWorldPosition(auxPosition);
          tempBox3.translate(auxPosition.negate());
        }
        this.fitBoxFill();
      }

      if (!tempBox3.isEmpty()) {
        this.setBoxCorners(tempBox3);
      }
    } catch (error) {
      console.error(
        '[viewport] selection box measurement failed for',
        this.object?.el?.id ||
          this.object?.el?.getAttribute?.('data-layer-name') ||
          this.object,
        error
      );
    } finally {
      // Restore the pose (skipped for splat entities, which were not modified).
      if (zeroed) {
        this.object.parent.matrixWorld.compose(
          auxPosition,
          auxQuaternion,
          auxScale
        );
        this.object.rotation.copy(auxEuler);
        this.object.position.copy(auxLocalPosition);
        // Bounds were measured at a temporary pose. Restore descendant render
        // matrices too: this helper can run after the scene's matrix traversal.
        this.object.updateWorldMatrix(true, true);
      }
    }

    // Update helper position for all objects
    if (this.object !== undefined) {
      this.object.getWorldQuaternion(this.quaternion);
      this.object.getWorldPosition(this.position);
      this.updateMatrix();
    }

    // After the box (and this helper's own world pose) are settled, swap in
    // the conforming overlay for curved street surfaces.
    this.updateConformingHighlight();
  }

  fitBoxFill() {
    if (!this.boxFill) return;
    tempBox3.getSize(tempVector3Size);
    tempBox3.getCenter(tempVector3Center);
    this.boxFill.position.copy(tempVector3Center);
    this.boxFill.scale.copy(tempVector3Size);
  }

  // The drawn box, in this helper's local frame (the tracked object's world
  // position and rotation, without its scale).
  setBoxCorners(box) {
    const min = box.min;
    const max = box.max;

    const position = this.geometry.attributes.position;
    const array = position.array;

    array[0] = max.x;
    array[1] = max.y;
    array[2] = max.z;
    array[3] = min.x;
    array[4] = max.y;
    array[5] = max.z;
    array[6] = min.x;
    array[7] = min.y;
    array[8] = max.z;
    array[9] = max.x;
    array[10] = min.y;
    array[11] = max.z;
    array[12] = max.x;
    array[13] = max.y;
    array[14] = min.z;
    array[15] = min.x;
    array[16] = max.y;
    array[17] = min.z;
    array[18] = min.x;
    array[19] = min.y;
    array[20] = min.z;
    array[21] = max.x;
    array[22] = min.y;
    array[23] = min.z;

    position.needsUpdate = true;

    this.geometry.computeBoundingSphere();
    if (this.fatBox) {
      setFatLinePositions(
        this.fatBox,
        indexedLinePairs(this.geometry, boxPairsScratch)
      );
    }
  }

  // A user group's box: its members' bounds in the group's own axes, scaled
  // by the group's world scale because this helper takes only the group's
  // world position and rotation. No bounds (an empty group, or members with
  // no geometry yet) draws nothing; the group's center marker stands in.
  updateForGroup() {
    const box = getGroupBounds(this.object.el);
    if (!box) {
      this.setPartsVisible(false);
      this.recordGroupPose();
      return;
    }
    this.object.getWorldScale(auxScale);
    tempBox3.makeEmpty();
    tempBox3.expandByPoint(auxCorner.copy(box.min).multiply(auxScale));
    tempBox3.expandByPoint(auxCorner.copy(box.max).multiply(auxScale));
    this.setBoxCorners(tempBox3);
    this.fitBoxFill();
    this.object.getWorldQuaternion(this.quaternion);
    this.object.getWorldPosition(this.position);
    this.updateMatrix();
    this.updateConformingHighlight();
    this.recordGroupPose();
  }

  // The group's world matrix this box was last drawn for. Recorded only once
  // an update has finished, so an update that throws is tried again.
  recordGroupPose() {
    this.groupPose ??= new THREE.Matrix4();
    this.groupPose.copy(this.object.matrixWorld);
  }

  // Has the group this box is drawn for moved or turned since it was drawn?
  // Its bounds are in its own axes, so a whole-group move leaves them as they
  // were and only its world matrix tells.
  groupPoseChanged() {
    return !this.groupPose || !this.groupPose.equals(this.object.matrixWorld);
  }

  // Everything this helper draws: the box, its fill, and the curved-street
  // overlays. updateConformingHighlight() re-derives which of them show on
  // every measured update; this only turns them all off, for an object with
  // nothing to draw.
  setPartsVisible(visible) {
    // BoxHelper's constructor runs update() before our fields exist
    if (!this.fatBox) return;
    this.fatBox.visible = visible;
    if (this.boxFill) this.boxFill.visible = visible;
    if (this.outlineLines) this.outlineLines.visible = visible;
    if (this.conformGroup) this.conformGroup.visible = visible;
  }

  dispose() {
    super.dispose();
    if (this.boxFill) {
      this.boxFill.geometry.dispose();
      this.boxFill.material.dispose();
    }
    if (this.conformMaterial && this.conformMaterial !== this.fatMaterial) {
      // hover overlay geometries are borrowed from the live meshes — only
      // the shared material is ours to dispose
      this.conformMaterial.dispose();
    }
    this.fatBox.geometry.dispose();
    this.outlineLines?.geometry.dispose();
    this.conformGroup?.children.forEach((o) => {
      if (o.isLineSegments2) o.geometry.dispose();
    });
    fatLineMaterials.delete(this.fatMaterial);
    this.fatMaterial.dispose();
  }
}

/**
 * Transform controls stuff mostly.
 */
export function Viewport(inspector) {
  // Initialize raycaster and picking in differentpmodule.
  const mouseCursor = initRaycaster(inspector);
  const sceneEl = inspector.sceneEl;

  sceneEl.addEventListener('camera-set-active', (event) => {
    // If we're in edit mode, save the newly active camera and activate when exiting.
    if (inspector.opened) {
      inspector.cameras.original = event.detail.cameraEl;
    }
  });

  // Helpers.
  const sceneHelpers = inspector.sceneHelpers;
  const grid = new InfiniteGridHelper(1, 10, new THREE.Color(0xffffff), 500);
  grid.visible = true;
  sceneHelpers.add(grid);

  // Origin indicator with RGB axis cylinders
  const originIndicator = new THREE.Group();

  // Create cylinder geometry for axes (1m length, thin radius)
  const axisGeometry = new THREE.CylinderGeometry(0.01, 0.01, 1, 8);

  // X-axis (red) - points in +X direction
  const xAxisMaterial = new THREE.MeshBasicMaterial({
    color: 0xff0000,
    transparent: true,
    opacity: 0.8,
    depthTest: false
  });
  const xAxis = new THREE.Mesh(axisGeometry, xAxisMaterial);
  xAxis.rotation.z = -Math.PI / 2; // Rotate to point along X axis
  xAxis.position.x = 0.5; // Move half length to start at origin
  originIndicator.add(xAxis);

  // Y-axis (green) - points in +Y direction
  const yAxisMaterial = new THREE.MeshBasicMaterial({
    color: 0x00ff00,
    transparent: true,
    opacity: 0.8,
    depthTest: false
  });
  const yAxis = new THREE.Mesh(axisGeometry, yAxisMaterial);
  yAxis.position.y = 0.5; // Move half length to start at origin
  originIndicator.add(yAxis);

  // Z-axis (blue) - points in +Z direction
  const zAxisMaterial = new THREE.MeshBasicMaterial({
    color: 0x0000ff,
    transparent: true,
    opacity: 0.8,
    depthTest: false
  });
  const zAxis = new THREE.Mesh(axisGeometry, zAxisMaterial);
  zAxis.rotation.x = Math.PI / 2; // Rotate to point along Z axis
  zAxis.position.z = 0.5; // Move half length to start at origin
  originIndicator.add(zAxis);

  originIndicator.visible = true;
  sceneHelpers.add(originIndicator);

  const selectionBox = new OrientedBoxHelper(undefined, 0x1faaf2);
  selectionBox.visible = false;
  sceneHelpers.add(selectionBox);

  // hoverBox BoxHelper version
  const hoverBox = new OrientedBoxHelper(undefined, 0xff0000, true);
  hoverBox.visible = false;
  sceneHelpers.add(hoverBox);

  // The selected, closed group's hover: a dark magenta (#808) box saying
  // "click to open", distinct from the red hover that previews a selection.
  // It is not a scene surface, so nothing raycasting the scene can land on it.
  const groupHoverBox = new OrientedBoxHelper(undefined, 0x880088, true);
  groupHoverBox.visible = false;
  groupHoverBox.raycast = function () {};
  groupHoverBox.boxFill.raycast = function () {};
  sceneHelpers.add(groupHoverBox);

  // A street bending along / straightening off its path re-meshes segments
  // in place — no mouseenter or entityupdate fires, so a helper snapshotted
  // before the change keeps showing the stale (box vs conforming) highlight.
  // The event bubbles from the street; refresh whichever helpers are live.
  sceneEl.addEventListener('street-curve-changed', () => {
    if (hoverBox.visible && hoverBox.object) hoverBox.update();
    if (selectionBox.visible && selectionBox.object) selectionBox.update();
  });

  // The scene's own hover highlight, extracted so the easy gizmo's controls or
  // the group's stock control's handles can suppress it while the cursor is
  // on one of them — a landing square often sits out on open ground, and
  // lighting up the street segment beneath it while the user aims at it is
  // exactly wrong.
  // On a group's stock handle, a click is the control's and never selects
  // what lies beneath, so a red preview of that would be false.
  let lastHoveredEl = null;
  // The cursor is on one of the easy gizmo's controls, or on a handle of the
  // group's stock control (their axisHoverChange). The router never attaches
  // both.
  let gizmoControlHovered = false;
  // A gesture control's gesture has just committed and the pointer has not
  // moved since. A drag-to-detach commit (#2011) removes the dragged clone and
  // selects the entity created in its place, which re-attaches the gizmo to
  // it; until the next pointer move the new gizmo does not know the cursor is
  // still on the control the user released, so a raycaster poll in that gap
  // would draw the hover box for whatever sits under the handle, usually the
  // segment (#2054). The move that ends the hold is what resolves hover for
  // real: the gizmo picks its control first (window capture), then the
  // canvas listener below re-applies the last raycaster target if it did not.
  let hoverHeldForPointerMove = false;
  const hoverSuppressed = () => gizmoControlHovered || hoverHeldForPointerMove;

  function applyHoverHighlight(el) {
    // update hoverBox to match el.object3D bounding box
    //
    // Hover-highlight parity (KD-27). Street-level OFF: the hover box is
    // driven from the same getIntersectedEl() result a single-click selects
    // (the `el` payload), so hover already matches selection — there is NO
    // divergence to fix.
    // Street-level ON: "what a click does" IS navigate (teleport), so the
    // hover box must preview the Phase-4 TELEPORT category — driven from the
    // SAME raw cursor intersection navigateDoubleClick classifies off (NOT
    // the segment-remapped getIntersectedEl). So hovering a car-in-lane shows
    // the car (Category C) and a pixel aside shows the lane (Category A),
    // matching WE-7 by construction. The teleport ships with ?streetview=on
    // (raycaster.js gates the dblclick reroute the same way), so the preview
    // follows the same flag — at parity, hover matches plain selection.
    let target = el;
    if (isStreetLevelNav()) {
      const cursorComp =
        inspector.cursor && inspector.cursor.components
          ? inspector.cursor.components.cursor
          : null;
      const raw = cursorComp ? cursorComp.intersectedEl : null;
      // Inside a closed group, or anywhere while a group is open, a click
      // selects by the group rules rather than teleporting, so hover shows
      // what the click selects.
      if (raw && !groupOpenOrHitInGroup(raw)) target = raw;
    }
    if (!target || target === inspector.selectedEntity) return;
    // The hovered entity can leave the DOM under the cursor: a generated
    // clone is removed by the detach its own drag committed while the
    // raycaster still names it. Nothing sensible can be drawn for it (#2054).
    if (!target.isConnected || !target.object3D?.parent) {
      hoverBox.visible = false;
      return;
    }
    hoverBox.visible = true;
    hoverBox.setFromObject(target.object3D);
  }

  // Is a group open, or is `rawEl` inside a user group? Then a click on it in
  // street-level navigation selects by the group rules instead of teleporting.
  function groupOpenOrHitInGroup(rawEl) {
    return (
      inspector.groupScope.openStack.length > 0 ||
      userGroupAncestors(rawEl).length > 0
    );
  }

  // Shown while a click at the hovered spot would open the selected closed
  // group (its box or marker is the nearest target). Independent of the red
  // hover and of the gizmo's control hover: over a handle on the box, both
  // show.
  function applyGroupHover(el) {
    if (pressedGroup) return;
    const show =
      el === inspector.groupScope.hoverOpens &&
      isSelectedClosedGroup(
        el,
        inspector.selectedEntity,
        inspector.groupScope.openElements()
      );
    if (!show) {
      groupHoverBox.visible = false;
      return;
    }
    groupHoverBox.visible = true;
    groupHoverBox.setFromObject(el.object3D);
  }

  // A press held on a group's handle over the selected closed group's box:
  // releasing it without moving opens the group, so the magenta box shows,
  // a little stronger, until the press ends, for touch as much as for mouse.
  const GROUP_HOVER_FILL = groupHoverBox.boxFill.material.opacity;
  const GROUP_PRESSED_FILL = 0.4;
  let pressedGroup = null;
  function showPressedGroup(groupEl) {
    pressedGroup = groupEl;
    groupHoverBox.boxFill.material.opacity = GROUP_PRESSED_FILL;
    groupHoverBox.visible = true;
    groupHoverBox.setFromObject(groupEl.object3D);
  }
  function clearPressedGroup() {
    if (!pressedGroup) return;
    pressedGroup = null;
    groupHoverBox.boxFill.material.opacity = GROUP_HOVER_FILL;
    if (lastHoveredEl) applyGroupHover(lastHoveredEl);
    else groupHoverBox.visible = false;
  }

  Events.on('raycastermouseenter', (el) => {
    lastHoveredEl = el;
    applyGroupHover(el);
    if (hoverSuppressed()) return;
    applyHoverHighlight(el);
  });

  function holdHoverUntilPointerMove() {
    hoverHeldForPointerMove = true;
    noteGizmoHandle();
    // Registered once per hold: a second add of the same listener is a no-op.
    inspector.container.addEventListener('pointermove', endHoverHold, {
      once: true
    });
  }
  function endHoverHold() {
    if (!hoverHeldForPointerMove) return;
    hoverHeldForPointerMove = false;
    noteGizmoHandle();
    if (!hoverSuppressed() && lastHoveredEl) applyHoverHighlight(lastHoveredEl);
  }

  // Deliberately not gated: entry is blocked while a gizmo control is hovered,
  // exit never is. A stale highlight can always be cleared; what must not
  // happen is one being re-armed under the gizmo.
  Events.on('raycastermouseleave', (el) => {
    lastHoveredEl = null;
    hoverBox.visible = false;
    if (!pressedGroup) groupHoverBox.visible = false;
  });
  // What the magenta box stood for is gone: the group opened or closed.
  Events.on('groupscopechanged', () => {
    clearPressedGroup();
    groupHoverBox.visible = false;
  });

  function updateHelpers(object) {
    object.traverse((node) => {
      if (inspector.helpers[node.uuid] && inspector.helpers[node.uuid].update) {
        inspector.helpers[node.uuid].update();
      }
    });
  }

  const camera = inspector.camera;
  const transformControls = new TransformControls(camera, inspector.container);
  // A second stock control, for user groups in the Advanced move and rotate
  // modes. It has no canvas listeners of its own: groupStockGesture owns its
  // presses and drives it (see there). Every setting the item control takes
  // is given to both.
  const groupTransformControls = new TransformControls(camera, null);
  const stockControls = [transformControls, groupTransformControls];
  stockControls.forEach((stock) => (stock.size = 0.75));

  // A second helper, alongside the transform controls: vertex handles for the selected
  // shape. It reads the inspector camera fresh each frame rather than being
  // handed one, so it needs no entry in the cameratoggle handler below.
  const shapeVertexControls = new ShapeVertexControls();
  // Hung on the inspector for the same reason `inspector.controls` is (see the
  // assignment further down this file): a second editor surface — the shape
  // properties panel — needs to know which vertex is sub-selected and which
  // side has an insert button open, so that it can keep the right length
  // captions on screen and mark the right one. It reads the live values through
  // getActiveVertex() and getRevealedSide(), and only through them, the way
  // `inspector.controls` is consumed through methods rather than fields.
  //
  // Ownership, stated exactly: this object is the only owner of both, and the
  // only writer of the active vertex. The revealed side is written from outside
  // through exactly one entry, activateSide(), which the panel calls because
  // only it can resolve a clicked caption back to the two vertices it runs
  // between — it built the caption. It delegates internally to revealSide() when
  // the press has no hover behind it. Both validate against this layer's own
  // vertex list and refuse a pair they cannot resolve, so there is still no
  // state here that this layer would have to defend, no copy to keep in step and
  // nothing to invalidate.
  inspector.shapeVertexControls = shapeVertexControls;

  // --- Street gizmos (#1096 #1218) --------------------------------------
  // Additive handles for managed streets and their segments, always on.
  // attachControlsForSelection() below is the single routing table deciding
  // which controls attach to the current selection.
  const streetNodeControls = new StreetNodeControls(
    camera,
    inspector.container
  );
  const segmentWidthControls = new SegmentWidthControls(
    camera,
    inspector.container
  );
  // Published for the same reason shapeVertexControls is: the easy gizmo has to
  // ask, positively, whether one of these handles is under a press before it
  // claims one, and a rule naming a control it cannot reach is not a rule. Read
  // only — nothing outside this closure writes them.
  inspector.streetNodeControls = streetNodeControls;
  inspector.segmentWidthControls = segmentWidthControls;

  // The app's transform mode, tracked here because `'easy'` deliberately never
  // reaches TransformControls.setMode() — see the transformmodechange handler.
  // Published read-only so a toolbar mounted later starts from the live mode.
  let transformMode = DEFAULT_TRANSFORM_MODE;
  inspector.transformMode = transformMode;

  // Pose snapshot taken on the gizmo's mouseDown, BEFORE TransformControls
  // mutates the object. The undo command can't capture this itself:
  // getAttribute('position') returns the live object3D values, which are
  // already post-mutation by the time objectChange fires (#1663).
  let transformPreDragValues = null;

  // Drag-to-detach (#2011): a generated clone under the gizmo is moved live
  // like any object, but no per-frame entityupdate is recorded against it —
  // the generator would regenerate it anyway. The drag is committed once on
  // mouseUp as a single `detachclone` command (skip the slot + create a plain
  // entity at the dragged pose), so one undo puts the clone back in its slot.
  let detachDragPending = false;
  // The pose at the press, so a click on a handle isn't counted as a move.
  let preDragMatrix = null;

  transformControls.addEventListener('objectChange', () => {
    const object = transformControls.object;
    if (object === undefined) {
      return;
    }

    const mode = transformControls.mode;

    // Trim to 3 decimals.
    if (mode === 'translate') {
      object.position.set(
        parseFloat(object.position.x.toFixed(3)),
        parseFloat(object.position.y.toFixed(3)),
        parseFloat(object.position.z.toFixed(3))
      );
    } else if (mode === 'rotate') {
      object.rotation.set(
        parseFloat(object.rotation.x.toFixed(3)),
        parseFloat(object.rotation.y.toFixed(3)),
        parseFloat(object.rotation.z.toFixed(3))
      );
    } else if (mode === 'scale') {
      object.scale.set(
        parseFloat(object.scale.x.toFixed(3)),
        parseFloat(object.scale.y.toFixed(3)),
        parseFloat(object.scale.z.toFixed(3))
      );
    }

    // The entityupdate command below fires componentchanged, which the scene-level
    // batch-models listener catches — but A-Frame throttles componentchanged to 200ms,
    // so during a continuous drag a batched-descendant slot would only catch up at
    // ~5Hz. Push the slot directly here for smooth per-frame updates.
    syncBatchedSubtree(object.el);

    selectionBox.setFromObject(object);

    updateHelpers(object);

    if (isDetachableClone(object.el)) {
      detachDragPending = true;
      return;
    }

    // Emit update event for watcher.
    let component;
    let value;
    if (mode === 'translate') {
      component = 'position';
      value = `${object.position.x} ${object.position.y} ${object.position.z}`;
    } else if (mode === 'rotate') {
      component = 'rotation';
      const d = THREE.MathUtils.radToDeg;
      value = `${d(object.rotation.x)} ${d(object.rotation.y)} ${d(
        object.rotation.z
      )}`;
    } else if (mode === 'scale') {
      component = 'scale';
      value = `${object.scale.x} ${object.scale.y} ${object.scale.z}`;
    }

    inspector.execute('entityupdate', {
      component: component,
      entity: transformControls.object.el,
      value: value,
      oldValue: transformPreDragValues?.[component]
    });
  });

  // Each gizmo dispatches 'mouseDown' only when a press actually grabs one
  // of its handles. Record that on the inspector so the raycaster's
  // empty-space-click deselection (raycaster.js, #1992) doesn't mistake a
  // zero-movement click on a handle — invisible to the entity raycaster —
  // for a click on nothing. The raycaster clears the flag on mouseup.
  const markGizmoPress = () => {
    inspector.gizmoCapturedPress = true;
  };
  [
    transformControls,
    shapeVertexControls,
    streetNodeControls,
    segmentWidthControls
  ].forEach((gizmo) => gizmo.addEventListener('mouseDown', markGizmoPress));

  transformControls.addEventListener('mouseDown', () => {
    const object = transformControls.object;
    if (object) {
      const d = THREE.MathUtils.radToDeg;
      transformPreDragValues = {
        position: `${object.position.x} ${object.position.y} ${object.position.z}`,
        rotation: `${d(object.rotation.x)} ${d(object.rotation.y)} ${d(
          object.rotation.z
        )}`,
        scale: `${object.scale.x} ${object.scale.y} ${object.scale.z}`
      };
      preDragMatrix = new THREE.Matrix4().compose(
        object.position,
        object.quaternion,
        object.scale
      );
    }
    controls.enabled = false;
    hoverBox.visible = false; // if we start to move a group with a child hovered at the same time
  });

  transformControls.addEventListener('mouseUp', () => {
    controls.enabled = true;
    // It forgets its handle on release, with the pointer still on it.
    holdHoverUntilPointerMove();
    const object = transformControls.object;
    const el = object?.el;
    // Before a detach below replaces the element.
    if (el && preDragMatrix) {
      const pose = new THREE.Matrix4().compose(
        object.position,
        object.quaternion,
        object.scale
      );
      if (!pose.equals(preDragMatrix)) {
        const { mode } = transformControls;
        captureObjectTransformed(el, {
          action: mode === 'translate' ? 'move' : mode,
          gizmo: 'advanced'
        });
      }
    }
    preDragMatrix = null;
    if (!detachDragPending) return;
    detachDragPending = false;
    if (!el || !isDetachableClone(el)) return;
    // Pose first: the command's generator update removes this clone element.
    // The detached entity is selected on create, which re-routes the gizmo.
    const pose = poseFromObject3D(object);
    inspector.execute('detachclone', { entity: el, pose });
  });

  shapeVertexControls.addEventListener('mouseDown', () => {
    controls.enabled = false;
  });

  shapeVertexControls.addEventListener('mouseUp', () => {
    controls.enabled = true;
  });

  // What the mouse has of a gizmo's handles, for the status bar: null, 'hover'
  // or 'drag'. The raycaster can't see handles, so while the cursor is on one
  // it goes on naming the entity underneath, which a click won't select.
  let gizmoHandle = null;
  // The controls without a flag of their own for a drag in progress.
  const heldControls = new Set();
  const flaggedControls = [
    transformControls,
    streetNodeControls,
    segmentWidthControls
  ];
  function noteGizmoHandle() {
    const isDrag =
      heldControls.size > 0 ||
      flaggedControls.some((c) => c.dragging || c.isDragging);
    const isHover =
      hoverSuppressed() ||
      !!shapeVertexControls.hoveredHandle ||
      flaggedControls.some((c) => c.object && c.axis);
    const next = isDrag ? 'drag' : isHover ? 'hover' : null;
    if (next === gizmoHandle) return;
    gizmoHandle = next;
    Events.emit('gizmohandlechange', next);
  }
  function noteHeld(emitter) {
    emitter.addEventListener('mouseDown', () => {
      heldControls.add(emitter);
      noteGizmoHandle();
    });
    emitter.addEventListener('mouseUp', () => {
      heldControls.delete(emitter);
      noteGizmoHandle();
    });
  }
  noteHeld(shapeVertexControls);
  flaggedControls.forEach((control) => {
    control.addEventListener('mouseDown', noteGizmoHandle);
    control.addEventListener('change', noteGizmoHandle);
  });
  // A control detached by a new selection says nothing.
  inspector.container.addEventListener('pointermove', noteGizmoHandle);

  // The street gizmos report the whole drag once on mouseUp via 'commitDrag'
  // — turned into a single undo step here. Width bars mutate attributes live
  // during the drag; endpoint nodes preview with an outline and apply on
  // release (#1942).
  [streetNodeControls, segmentWidthControls].forEach((streetControls) => {
    streetControls.addEventListener('mouseDown', () => {
      controls.enabled = false;
      hoverBox.visible = false;
    });
    streetControls.addEventListener('mouseUp', () => {
      controls.enabled = true;
    });
    streetControls.addEventListener('objectChange', () => {
      const object = streetControls.object;
      if (!object) return;
      selectionBox.setFromObject(object);
      updateHelpers(object);
    });
    streetControls.addEventListener('commitDrag', (evt) => {
      const changed = evt.changes.filter((c) => c.value !== c.oldValue);
      if (changed.length === 0) return;
      const commands = changed.map((c) => [
        'entityupdate',
        { entity: evt.entity, ...c }
      ]);
      if (commands.length === 1) {
        inspector.execute('entityupdate', commands[0][1]);
      } else {
        inspector.execute('multi', commands);
      }
    });
  });

  // The wiring for a control that owns its gestures and commits each one
  // whole: the easy gizmo, and a group's stock control (groupStockGesture).
  // Both speak the same events.
  function wireGestureControl(emitter, commandName, gizmo) {
    // A group's box is held for the length of a gesture on it: the handles
    // and the center stay where the gesture started, and nothing re-measures
    // the members while they move together.
    let heldGroup = null;
    noteHeld(emitter);
    emitter.addEventListener('mouseDown', () => {
      controls.enabled = false;
      hoverBox.visible = false;
      if (isUserGroup(emitter.el)) {
        heldGroup = emitter.el;
        holdGroupBounds(heldGroup);
      }
    });
    emitter.addEventListener('mouseUp', () => {
      controls.enabled = true;
      if (heldGroup) {
        releaseGroupBounds(heldGroup);
        heldGroup = null;
      }
    });
    // A press held on a group's handle: the magenta box while it would open
    // the group, and the click it turns out to be.
    emitter.addEventListener('handlePress', (evt) => {
      const hits = mouseCursor.groupHitsAt(evt.clientX, evt.clientY);
      const opens = inspector.groupScope.handleClickOpens(hits);
      if (opens) showPressedGroup(opens);
    });
    emitter.addEventListener('handlePressEnd', clearPressedGroup);
    emitter.addEventListener('handleClick', (evt) => {
      inspector.groupScope.applyHandleClick(
        mouseCursor.groupHitsAt(evt.clientX, evt.clientY),
        evt.detail
      );
    });
    emitter.addEventListener('objectChange', () => {
      const object = emitter.object;
      // A-Frame nulls object3D.el when its entity leaves the DOM (removed,
      // regenerated by its parent, or replaced by a reparent) and never
      // restores it, so a gesture still holding that object has no entity.
      if (!object || !object.el) return;
      // Batched models and descendants render outside the entity hierarchy.
      syncBatchedSubtree(object.el);
      selectionBox.setFromObject(object);
      updateHelpers(object);
      // Keeps the properties panel in step with the drag. An event rather than
      // a command: the whole gesture is committed once, as one undo step, on
      // release. Only for the selected entity, because a detach caused by a
      // new selection restores the old one after the selection has moved on,
      // and its panel is being replaced.
      if (emitter.el !== inspector.selectedEntity) return;
      const rotating = emitter.axis === 'rotate';
      const d = THREE.MathUtils.radToDeg;
      Events.emit('entityupdate', {
        entity: object.el,
        component: rotating ? 'rotation' : 'position',
        value: rotating
          ? `${d(object.rotation.x)} ${d(object.rotation.y)} ${d(
              object.rotation.z
            )}`
          : `${object.position.x} ${object.position.y} ${object.position.z}`
      });
      // A group turns about its center, so its origin moves as it turns.
      if (rotating && isUserGroup(object.el)) {
        Events.emit('entityupdate', {
          entity: object.el,
          component: 'position',
          value: `${object.position.x} ${object.position.y} ${object.position.z}`
        });
      }
    });
    // The scene's hover box tracks the gizmo's own hover state rather than
    // being cleared once on mouseDown: hovering a control and moving away
    // without pressing is the commonest interaction with it, and the selection
    // raycaster re-arms the box on its next poll.
    emitter.addEventListener('axisHoverChange', (evt) => {
      gizmoControlHovered = !!evt.axis;
      noteGizmoHandle();
      if (gizmoControlHovered) {
        hoverBox.visible = false;
        return;
      }
      if (hoverHeldForPointerMove) return;
      // detach() dispatches this lift with no object: the gizmo is leaving
      // its entity because the selection is changing, not because the cursor
      // left a control. Re-applying here drew the last raycaster target (the
      // segment under the handle) at the moment a detach selected the entity
      // it created (#2054); the next pointer move or raycaster poll re-arms.
      if (!emitter.el) return;
      if (lastHoveredEl) applyHoverHighlight(lastHoveredEl);
    });
    // Dispatched as 'multi' even for a single change, and always with a name.
    // History coalesces updatable commands on entity + component within half a
    // second with no notion of a gesture, so a bare entityupdate would merge
    // two separate drags of the same object into one undo entry; a multi
    // command opts out of that. It also defaults its own label to "Multiple
    // changes", so every gesture supplies its own.
    emitter.addEventListener('commitDrag', (evt) => {
      holdHoverUntilPointerMove();
      const changed = evt.changes.filter((c) => c.value !== c.oldValue);
      if (changed.length === 0) return;
      const commands = changed.map((c) => [
        'entityupdate',
        { entity: evt.entity, ...c }
      ]);
      const result = inspector.execute(
        'multi',
        commands,
        commandName(evt.name)
      );
      if (result !== TRANSFORM_REFUSED) {
        captureObjectTransformed(evt.entity, { action: evt.name, gizmo });
      }
      // Visitor build session: an object dragged out of its build area snaps
      // back (build-area system, docs/visitor-build.md).
      if (useStore.getState().buildSessionActive) {
        const position = evt.changes.find((c) => c.component === 'position');
        sceneEl.systems['build-area']?.onGizmoRelease(evt.entity, {
          position: position?.oldValue
        });
      }
    });
  }

  sceneHelpers.add(transformControls.getHelper());
  // Added once, here — attach()/detach() only arm and disarm it, they do not
  // re-add it.
  sceneHelpers.add(shapeVertexControls);
  sceneHelpers.add(streetNodeControls);
  sceneHelpers.add(segmentWidthControls);
  // The easy gizmo is the default transform control, so it is constructed with
  // the viewport. It is one combined move/rotate handle that follows the
  // ground: the stock gizmo's alternative for a transform mode, not an
  // additive handle.
  const easyGizmoControls = new EasyGizmoControls(
    inspector.camera,
    inspector.container,
    sceneEl
  );
  easyGizmoControls.registry.add(
    installEasyGizmoOutline(sceneEl, easyGizmoControls)
  );
  wireGestureControl(easyGizmoControls, easyGizmoCommandName, 'easy');
  sceneHelpers.add(easyGizmoControls);
  inspector.easyGizmoControls = easyGizmoControls;

  // A group's stock control. Its drawing is added to the helper scene when it
  // attaches (so after the item control's, added above) and removed when it
  // detaches.
  const groupStockGesture = createGroupStockGesture({
    controls: groupTransformControls,
    canvas: inspector.container,
    sceneHelpers,
    isEditorOpen: () => !!inspector.opened
  });
  wireGestureControl(groupStockGesture, easyGizmoCommandName, 'advanced');
  inspector.groupStockGesture = groupStockGesture;

  // How the easy gizmo handles a user group (see EasyGizmoControls.attach).
  // A group has no base of its own: its handles stand at its center on the
  // bottom of its members' box, a move keeps its height, and it turns about
  // the center. A click on a handle can mean "open the group", so presses are
  // held until they are known to be drags. The group's center is what the
  // gizmo calls its pivot.
  const groupGizmoPolicy = {
    pivotLocal: getGroupCenter,
    localBox: getGroupBounds,
    positionForRotation: positionForRotationAboutCenter,
    followsGround: false,
    endsGestureOnDescendantGeometry: false,
    deferPress: true
  };

  // Work that must see each frame's final transforms before it is drawn runs
  // in this window; the selected group's bounds are kept current there.
  const editorFrame = installEditorFrame(sceneEl);
  trackLiveGroupBounds(editorFrame, sceneEl);
  // Installed before the selection handlers below, so the open groups follow
  // a selection before the controls are routed for it.
  installGroupScope(inspector, editorFrame, {
    lines: {
      createLineMaterial: createFatLineMaterial,
      setLinePositions: setFatLinePositions
    }
  });

  // A drawn group's box moved or resized this frame (emitted from the frame
  // window, after the scene's matrix update, so each redrawn helper updates
  // its own world matrix too).
  Events.on('groupboundschanged', (groupEl) => {
    [selectionBox, hoverBox, groupHoverBox].forEach((helper) => {
      if (!helper.visible || helper.object?.el !== groupEl) return;
      helper.update();
      helper.updateMatrixWorld(true);
    });
    // The gizmo was laid out earlier in this frame from the old box; lay it
    // out again so its handles are drawn under the members this frame.
    if (easyGizmoControls.el === groupEl) {
      easyGizmoControls.updateMatrixWorld(true);
    }
    if (groupStockGesture.el === groupEl) {
      groupTransformControls.getHelper().updateMatrixWorld(true);
    }
  });

  // A group moved or turned as a whole keeps its bounds, so the handler above
  // never hears of it, and no hover event comes either while the cursor stays
  // on the same group. Each box drawn for a group follows the group's world
  // matrix instead, in the frame it changes. After the bounds pass, so a
  // resize and a move in one frame are drawn together.
  const groupBoxHelpers = [selectionBox, hoverBox, groupHoverBox];
  const failingGroupBoxHelpers = new Set();
  editorFrame.register(
    () => {
      for (const helper of groupBoxHelpers) {
        if (!helper.visible || !isUserGroup(helper.object?.el)) continue;
        if (!helper.groupPoseChanged()) continue;
        try {
          helper.update();
          helper.updateMatrixWorld(true);
          failingGroupBoxHelpers.delete(helper);
        } catch (error) {
          // Keep its last pose this frame and try again next frame.
          if (!failingGroupBoxHelpers.has(helper)) {
            failingGroupBoxHelpers.add(helper);
            console.error('[viewport] re-posing a group box failed', error);
          }
        }
      }
    },
    {
      order: FRAME_ORDER.groupHelpers,
      maxConsecutiveThrows: PER_ITEM_PASS_MAX_THROWS
    }
  );

  const remeasureSelection = (detail) => {
    const object = detail.entity?.object3D;
    if (!object) return;
    // Map and data layers get no box: measuring every loaded tile is slow.
    if (inspector.selected === object && !isBackdrop(object.el)) {
      selectionBox.setFromObject(inspector.selected);
      hoverBox.visible = false;
    }
  };
  Events.on('entityupdate', remeasureSelection);
  // A component can move the mesh inside its entity (base-anchor).
  Events.on('componentadd', remeasureSelection);
  Events.on('componentremove', remeasureSelection);

  // Controls need to be added *after* main logic.
  // ExperimentalControls is the only viewport control class since the legacy
  // THREE.EditorControls (`?nav=classic`) was retired in #1956.
  const controls = new ExperimentalControls(camera, inspector.container);
  inspector.controls = controls; // used by ActionBar zoom/reset buttons
  // Attach the tilt-threshold tuning component (T = TH-03, exposed via the
  // nav-experimental-tuning A-Frame component — KD-32) so T is
  // live-tweakable during feel-testing.
  sceneEl.setAttribute('nav-experimental-tuning', '');
  controls.center.set(0, 1.6, 0);
  controls.rotationSpeed = 0.0035;
  controls.zoomSpeed = 0.05;
  controls.setAspectRatio(sceneEl.canvas.width / sceneEl.canvas.height);
  controls.addEventListener('change', () => {
    Events.emit('camerachanged');
  });

  // Load fly-in target: the Starting View entity if the scene has one,
  // else the autosaved editor pose, else the default overview; a ?camera=
  // deep link beats all (src/tested/scene-camera-pose.js). Same rule for
  // owners and visitors, so nothing here depends on auth.
  const onNewScene = (detail) => {
    const {
      editorCameraState = null,
      urlCameraState = null,
      skipFlyIn = false
    } = detail || {};
    // A blank scene (createBlankScene) has already snapped the camera to the
    // default view; there is nothing to fly to.
    if (skipFlyIn) return;
    const viewerStart = sceneEl.systems['viewer-start'];
    const flyIn = () =>
      controls.newSceneCameraZoom(
        pickLoadCameraState({
          urlCameraState,
          startCameraState: viewerStart?.getStartCameraState() || null,
          editorCameraState
        })
      );
    // The Starting View entity's transform is only real once it has
    // loaded (a frame after newScene at most); reading it earlier yields
    // the origin.
    if (viewerStart) viewerStart.whenReady(flyIn);
    else flyIn();
  };
  sceneEl.addEventListener('newScene', (event) => onNewScene(event.detail));
  // A cloud scene can finish loading before this viewport exists (fast
  // response, slow editor boot), in which case its newScene event was
  // emitted with nobody listening and the scene sat at the default
  // overview. The loader parks the last payload on the scene element;
  // replay it once, here.
  if (sceneEl.lastNewSceneDetail) {
    const detail = sceneEl.lastNewSceneDetail;
    delete sceneEl.lastNewSceneDetail;
    onNewScene(detail);
  }

  Events.on('cameratoggle', (data) => {
    // Plan View intercept (KD-26): when
    // experimental nav is on and the user triggered Plan View (which
    // cameras.js dispatched as `orthotop`), revert the camera swap and
    // delegate to the experimental controls' animated tween instead. The
    // brief revert happens before any frame renders, so there is no
    // visual flicker. Other ortho-toggle paths (left/right/etc.) are
    // unaffected by the intercept.
    if (
      data.value === 'orthotop' &&
      typeof controls.handlePlanViewRequest === 'function'
    ) {
      const perspective = inspector.cameras && inspector.cameras.perspective;
      if (perspective) {
        sceneEl.camera = perspective;
        inspector.camera = perspective;
        stockControls.forEach((stock) => (stock.camera = perspective));
        streetNodeControls.camera = perspective;
        segmentWidthControls.camera = perspective;
        easyGizmoControls.camera = perspective;
        controls.setCamera(perspective);
        updateAspectRatio();
        controls.handlePlanViewRequest();
        return;
      }
    }
    controls.setCamera(data.camera);
    stockControls.forEach((stock) => (stock.camera = data.camera));
    streetNodeControls.camera = data.camera;
    segmentWidthControls.camera = data.camera;
    easyGizmoControls.camera = data.camera;
    updateAspectRatio();
  });

  function enableControls() {
    mouseCursor.enable();
    stockControls.forEach((stock) => (stock.enabled = true));
    streetNodeControls.enabled = true;
    segmentWidthControls.enabled = true;
    easyGizmoControls.enabled = true;
    controls.enabled = true;
  }
  enableControls();

  Events.on('inspectorcleared', () => {
    controls.center.set(0, 0, 0);
  });

  function detachAllTransformControls() {
    transformControls.detach();
    streetNodeControls.detach();
    segmentWidthControls.detach();
    // Called on EVERY selection, including ones the easy gizmo never attached
    // to, so its detach is idempotent; so are the group's.
    easyGizmoControls.detach();
    groupStockGesture.detach();
  }

  // Which handles the stock gizmo offers for the current mode and selection.
  // Advanced rotate shows all three rings: yaw-only rotation is the easy
  // gizmo's job now, so the stock gizmo is where pitch and roll live. The one
  // exception is an entity carrying `data-transform-yaw-only` (shapes, whose
  // vertex editing assumes a horizontal plane): it keeps its Y ring alone, so
  // the gizmo never offers a drag the transform guard would refuse on commit.
  function applyStockGizmoAxes(el) {
    const yawOnly =
      transformControls.mode === 'rotate' &&
      !!el?.hasAttribute?.('data-transform-yaw-only');
    transformControls.showX = !yawOnly;
    transformControls.showY = true;
    transformControls.showZ = !yawOnly;
  }

  function attachStockGizmo(el, forceMode) {
    transformControls.attach(el.object3D);
    if (forceMode) {
      if (transformControls.mode !== forceMode) {
        transformControls.setMode(forceMode);
      }
      applyStockGizmoAxes(el);
      return;
    }
    // Selecting a no-scale entity while in scale mode: fall back to
    // translate so the gizmo never scales it. A user group is left out on
    // purpose: its handles are a separate control, so the shared item control
    // stays in Scale for the next item selected.
    if (
      transformControls.mode === 'scale' &&
      el.hasAttribute('data-transform-no-scale')
    ) {
      transformControls.setMode('translate');
    }
    applyStockGizmoAxes(el);
  }

  function attachStreetHandles(el) {
    if (el.components['managed-street']) {
      streetNodeControls.attach(el);
    } else if (
      el.components['street-segment'] &&
      el.parentElement?.components?.['managed-street']
    ) {
      segmentWidthControls.attach(el);
    }
  }

  // Single routing table for which controls attach to the current selection.
  // The stock TransformControls gizmo attaches to every transformable entity,
  // and the managed-street endpoint nodes (#1096) are ADDITIVE handles layered
  // on top of it. The one exception is a managed street's segments (#1806):
  // they get ONLY their width bars (#1218), no stock gizmo, because
  // street-align owns segment transforms.
  function attachControlsForSelection() {
    detachAllTransformControls();
    const el = inspector.selectedEntity;
    // (A generated street clone carries no no-transform marker: it gets
    // the stock gizmo and a drag detaches it, #2011 — see objectChange.)
    if (
      !el ||
      !inspector.cursor.isPlaying ||
      el.hasAttribute('data-no-transform') ||
      isTransformLocked(el)
    ) {
      return;
    }
    // Visitor build session: only a visitor object is ever selectable (see
    // the session guard below), and it always gets the easy gizmo, held to
    // its build area's shape: move along it and, when the area allows it,
    // yaw. Never the stock gizmo, and never the editor's transform mode.
    if (useStore.getState().buildSessionActive) {
      if (!el.hasAttribute('data-viewer-added')) return;
      easyGizmoControls.rotateEnabled =
        el.parentEl?.components?.['build-area']?.data?.allowRotate !== false;
      easyGizmoControls.attach(el);
      return;
    }
    easyGizmoControls.rotateEnabled = true;
    // street-align owns managed-segment transforms; only width bars apply.
    if (isManagedStreetSegment(el)) {
      segmentWidthControls.attach(el);
      return;
    }
    // A user group gets no handles while it is hidden. Otherwise: the easy
    // gizmo in easy mode; in Advanced, its own stock control at its center,
    // rotating about Y only. A group is never scaled, so scale mode gives it
    // the move control, as it does a managed street.
    if (isUserGroup(el)) {
      if (isHiddenInHierarchy(el)) return;
      if (transformMode === 'easy') {
        easyGizmoControls.attach(el, groupGizmoPolicy);
      } else {
        groupStockGesture.attach(
          el,
          transformMode === 'scale' ? 'translate' : transformMode
        );
      }
      return;
    }
    if (transformMode === 'easy') {
      if (easyGizmoControls.accepts(el)) {
        easyGizmoControls.attach(el);
      } else {
        // Other unsupported entities retain the stock translate control.
        attachStockGizmo(el, 'translate');
      }
    } else {
      attachStockGizmo(el);
    }
    attachStreetHandles(el);
  }

  // Hiding or showing the selected group, or a group around it, takes its
  // handles away or gives them back. The layer panel's eye is a command, so
  // the history change after it (or its undo or redo) announces it.
  function followSelectedGroupVisibility() {
    const el = inspector.selectedEntity;
    if (!isUserGroup(el)) return;
    // The handles belong on a shown group and not on a hidden one.
    const attached = easyGizmoControls.el === el || groupStockGesture.el === el;
    const hidden = isHiddenInHierarchy(el);
    if (attached ? hidden : !hidden) attachControlsForSelection();
  }
  Events.on('historychanged', followSelectedGroupVisibility);

  // Locking the selected item takes its handles away; unlocking returns them.
  const followLock = ({ entity, component }) => {
    if (component === 'transform-lock' && entity === inspector.selectedEntity) {
      attachControlsForSelection();
    }
  };
  Events.on('componentadd', followLock);
  Events.on('componentremove', followLock);

  Events.on('transformmodechange', (mode) => {
    transformMode = mode;
    inspector.transformMode = mode;
    // `'easy'` MUST NOT REACH setMode. TransformControls stores the mode
    // verbatim and its gizmo then indexes a picker table by it on every matrix
    // update, with no guard and regardless of visibility — so an unknown mode
    // is a TypeError on every frame from then on, which detaching does not
    // avoid.
    if (mode === 'easy') {
      if (inspector.selectedEntity) attachControlsForSelection();
      return;
    }
    // Some entities opt out of scale (`data-transform-no-scale`) — shapes and
    // managed streets, whose size is owned by their own editing affordances
    // (vertex handles; segment widths). Fall back to translate for those.
    // A user group is left out on purpose: its handles are a separate
    // control, so the shared item control stays in Scale for the next item
    // selected.
    if (
      mode === 'scale' &&
      inspector.selectedEntity?.hasAttribute?.('data-transform-no-scale')
    ) {
      mode = 'translate';
    }
    stockControls.forEach((stock) => stock.setMode(mode));
    applyStockGizmoAxes(inspector.selectedEntity);

    // If there's a selected entity, reattach the appropriate controls
    if (inspector.selectedEntity) {
      attachControlsForSelection();
    }
  });

  Events.on('translationsnapchanged', (dist) => {
    stockControls.forEach((stock) => stock.setTranslationSnap(dist));
  });

  Events.on('rotationsnapchanged', (dist) => {
    stockControls.forEach((stock) => stock.setRotationSnap(dist));
  });

  Events.on('transformspacechanged', (space) => {
    stockControls.forEach((stock) => stock.setSpace(space));
  });

  // Torn down and re-armed on every selection change, so the listener never
  // outlives the selection that installed it or doubles up on reselect.
  let detachShapeRederiveListener = null;

  Events.on('objectselect', (object) => {
    hoverBox.visible = false;
    groupHoverBox.visible = false;
    selectionBox.visible = false;
    detachAllTransformControls();
    // Not part of detachAllTransformControls(): the router calls that at the
    // top of attachControlsForSelection(), which runs AFTER the shape branch
    // below has armed the vertex handles — folding this in would disarm them.
    shapeVertexControls.detach();

    if (detachShapeRederiveListener) {
      detachShapeRederiveListener();
      detachShapeRederiveListener = null;
    }

    if (object && object.el) {
      // Must precede the getObject3D('mesh') branch: a shape HAS a `mesh` slot,
      // so it would otherwise take the generic immediate-sizing path — which is
      // wrong while that slot is still empty.
      if (object.el.components && object.el.components.shape) {
        shapeVertexControls.attach(object.el);
        // A shape installs its (empty) mesh group at init and fills it a frame
        // later, so sizing the box now measures nothing — and an empty Box3
        // leaves OrientedBoxHelper holding its previous geometry, i.e. the last
        // selection's box parked at this shape's position. Re-size on the
        // shape's own re-derive instead, the same shape of fix as the
        // async-glTF branch below. Staying subscribed for the life of the
        // selection (rather than one-shot) also keeps the box honest when a
        // vertex moves underneath it.
        const el = object.el;
        const onRederived = () => {
          if (object.parent === null) return; // detached before the frame landed
          selectionBox.setFromObject(object);
          selectionBox.visible = true;
        };
        el.addEventListener('shape-geometry-changed', onRederived);
        detachShapeRederiveListener = () =>
          el.removeEventListener('shape-geometry-changed', onRederived);
        // Size now only if there IS geometry. On a freshly-created shape there
        // isn't, and sizing from an empty Box3 would leave the helper showing
        // the previous selection's box at this shape's transform for a frame —
        // the exact artefact this branch exists to prevent. The event covers it.
        const meshGroup = el.getObject3D('mesh');
        if (meshGroup && meshGroup.children.length > 0) {
          selectionBox.setFromObject(object);
          selectionBox.visible = true;
        }
      } else if (isBackdrop(object.el)) {
        // No box: see isBackdrop.
      } else if (object.el.getObject3D('mesh') || isBatched(object.el)) {
        // Batched entities have no mesh tree but OrientedBoxHelper falls back to the
        // cached _batchLocalBbox, so we can size the selection immediately.
        selectionBox.setFromObject(object);
        selectionBox.visible = true;
      } else if (object.el.hasAttribute('gltf-model')) {
        // A model still downloading may already have its ghost box bounds
        // (model-placeholder, #2009): size from those now, then again from
        // the real mesh below once it lands.
        if (object._placeholderBbox) {
          selectionBox.setFromObject(object);
          selectionBox.visible = true;
        }
        const listener = (event) => {
          if (event.target !== object.el) return; // we got an event for a child, ignore
          object.el.removeEventListener('model-loaded', listener);
          // Some models have a wrong bounding box if we don't wait a bit
          setTimeout(() => {
            if (object.parent === null) return; // entity was detached before timeout fired
            selectionBox.setFromObject(object);
            selectionBox.visible = true;
          }, 20);
        };
        object.el.addEventListener('model-loaded', listener);
      } else if (!object.el.isScene) {
        selectionBox.setFromObject(object);
        selectionBox.visible = true;
      }

      attachControlsForSelection();
    }
  });

  Events.on('objectfocus', (object) => {
    // The map, its data layers and the sky have no size of their own: there is
    // nothing to frame.
    if (
      ['reference-layers', 'environment'].includes(object?.el?.id) ||
      isDataLayer(object?.el)
    ) {
      return;
    }
    // Feature-discovery: count the first focus-on-entity (double-click,
    // F-key, or sidebar focus button all route through this event).
    captureNavDiscovery('focus');
    // A group is framed by its members around its center, not by its origin.
    if (isUserGroup(object?.el)) {
      controls.focus(object, groupFocusFrame(object.el));
    } else {
      controls.focus(object);
    }
  });

  // Cursor-aware double-click navigation (KD-23; street-level nav only —
  // raycaster.js only emits this with the street-level flag on).
  Events.on('nav-experimental:doubleclick', (payload) => {
    if (controls.navigateDoubleClick) {
      controls.navigateDoubleClick(payload);
    }
  });

  // Restore the camera to a snapshot's captured pose (#1605).
  Events.on('cameraposefocus', (cameraState) => {
    controls.focusCameraState(cameraState);
  });

  Events.on('geometrychanged', (object) => {
    if (object !== null) {
      selectionBox.setFromObject(object);
    }
  });

  Events.on('entityupdate', (detail) => {
    const object = detail.entity?.object3D;
    if (!object) return;
    if (object instanceof THREE.PerspectiveCamera) {
      object.updateProjectionMatrix();
    }

    updateHelpers(object);
  });

  function updateAspectRatio() {
    if (!inspector.opened) return;
    // Modifying aspect for perspective camera is done by aframe a-scene.resize function
    // when the perspective camera is the active camera, so we actually do it a second time here,
    // but we need to modify it ourself when we switch from ortho camera to perspective camera (updateAspectRatio() is called in cameratoggle handler).
    const camera = inspector.camera;
    const aspect =
      inspector.container.offsetWidth / inspector.container.offsetHeight;
    if (camera.isPerspectiveCamera) {
      camera.aspect = aspect;
    } else if (camera.isOrthographicCamera) {
      const frustumSize = camera.top - camera.bottom;
      camera.left = (-frustumSize * aspect) / 2;
      camera.right = (frustumSize * aspect) / 2;
      camera.top = frustumSize / 2;
      camera.bottom = -frustumSize / 2;
    }

    controls.setAspectRatio(aspect); // for zoom in/out to work correctly for orthographic camera
    camera.updateProjectionMatrix();

    const cameraHelper = inspector.helpers[camera.uuid];
    if (cameraHelper) cameraHelper.update();
    setFatLineResolution(
      inspector.container.offsetWidth,
      inspector.container.offsetHeight
    );
  }
  setFatLineResolution(
    inspector.container.offsetWidth,
    inspector.container.offsetHeight
  );

  inspector.sceneEl.addEventListener('rendererresize', updateAspectRatio);

  Events.on('gridvisibilitychanged', (showGrid) => {
    grid.visible = showGrid;
    originIndicator.visible = showGrid;
  });

  Events.on('togglegrid', () => {
    grid.visible = !grid.visible;
    originIndicator.visible = grid.visible;
  });

  useStore.subscribe(
    (state) => state.isInspectorEnabled,
    (isEnabled) => {
      const modeManager = AFRAME.scenes[0].systems['mode-manager'];
      if (isEnabled) {
        modeManager?.setMode('editor');
        enableControls();
        AFRAME.scenes[0].camera = inspector.camera;
        Array.prototype.slice
          .call(document.querySelectorAll('.a-enter-vr,.rs-base'))
          .forEach((element) => {
            element.style.display = 'none';
          });
        if (inspector.config.copyCameraPosition) {
          copyCameraPosition(
            inspector.cameras.original.object3D,
            inspector.cameras.perspective,
            controls
          );
        }
      } else {
        // The Viewer keeps the editor's camera and controls so
        // viewing feels identical to editing (#1848) — same pose, same
        // pan/orbit/zoom. Only selection and transform tools turn off.
        // Features that need a scene-driven camera (drive mode, WebXR)
        // borrow the rig via mode-manager and give it back.
        mouseCursor.disable();
        // A group drag in progress is put back: nothing is kept from a
        // gesture the editor closed under.
        groupStockGesture.cancel('editorclosed');
        stockControls.forEach((stock) => (stock.enabled = false));
        streetNodeControls.enabled = false;
        segmentWidthControls.enabled = false;
        controls.enabled = true;
        // The Viewer is always perspective — leave an ortho editing view.
        if (inspector.camera.isOrthographicCamera) {
          Events.emit('cameraperspectivetoggle');
        }
        Array.prototype.slice
          .call(document.querySelectorAll('.a-enter-vr,.rs-base'))
          .forEach((element) => {
            element.style.display = 'block';
          });
        modeManager?.setMode('viewer');
      }
    }
  );

  // Visitor build session (build-area, docs/visitor-build.md): while a
  // play session in the viewer has a buildable area, the selection
  // raycaster and the easy gizmo come back on for the visitor's own
  // objects (raycaster.js resolves clicks to `data-viewer-added` only).
  // Inspector.close() hid every helper and paused the cursor entity, so
  // both are re-armed here and put back when the session ends; the grid
  // stays hidden. The easy gizmo runs in its viewer-session mode (active
  // with the editor closed, height held so objects stay on the shape, no
  // vertical or landing handles); the editor's transform mode is never
  // touched, so a Stop into the editor finds its tools as it left them.
  let buildSessionRestore = null;
  // During a session only visitor objects may be selected, whatever set
  // the selection: the author's editor selection still standing at Start,
  // the nearest sibling the remove command picks after a delete (a shape
  // vertex, when the last visitor object goes), or an undo/redo. Any
  // other entity selected mid-session could be moved, and Stop trims that
  // move from the undo stack while the scene keeps it.
  const isVisitorObject = (el) => !!el?.hasAttribute?.('data-viewer-added');
  Events.on('entityselect', (entity) => {
    if (!useStore.getState().buildSessionActive) return;
    if (entity && !isVisitorObject(entity)) inspector.selectEntity(null);
  });
  useStore.subscribe(
    (state) => state.buildSessionActive,
    (active) => {
      if (active) {
        if (
          inspector.selectedEntity &&
          !isVisitorObject(inspector.selectedEntity)
        ) {
          inspector.selectEntity(null);
        }
        buildSessionRestore = {
          gridVisible: grid.visible,
          originVisible: originIndicator.visible
        };
        grid.visible = false;
        originIndicator.visible = false;
        inspector.sceneHelpers.visible = true;
        inspector.cursor.play();
        mouseCursor.enable();
        easyGizmoControls.viewerSession = true;
        easyGizmoControls.enabled = true;
        if (inspector.selectedEntity) attachControlsForSelection();
        return;
      }
      if (!buildSessionRestore) return;
      const restore = buildSessionRestore;
      buildSessionRestore = null;
      detachAllTransformControls();
      easyGizmoControls.viewerSession = false;
      easyGizmoControls.rotateEnabled = true;
      if (inspector.selectedEntity) inspector.selectEntity(null);
      grid.visible = restore.gridVisible;
      originIndicator.visible = restore.originVisible;
      // An editor reopen re-arms its own tools (the subscription above);
      // a session ending inside the viewer goes back to the static scene.
      if (!useStore.getState().isInspectorEnabled) {
        mouseCursor.disable();
        inspector.cursor.pause();
        transformControls.enabled = false;
        inspector.sceneHelpers.visible = false;
      }
    }
  );
}

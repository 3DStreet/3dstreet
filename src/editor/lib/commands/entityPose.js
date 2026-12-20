/* global THREE */
/**
 * Poses, parents and compact descriptions of scene entities for the AI tool
 * surface (#2235): what entityCreate / entityUpdate report, what the entity
 * batch tools validate and return, and what getEntities reads.
 *
 * Two coordinate spaces, named the same everywhere:
 *
 * - `world`: the scene's world frame (metres, +Y up), the frame shapes,
 *   getGeoContext and the camera tools use. At the top level of an
 *   untransformed scene it is the same as the entity's own position.
 * - `parent`: the entity's own position / rotation / scale attributes,
 *   relative to its parent (a user group, or the top level). A group's move
 *   or turn moves its members' world pose but not their `parent` pose.
 *
 * Rotations are degrees in A-Frame's order (YXZ: yaw, then pitch, then roll).
 *
 * Kept free of command imports so the command classes can use it without an
 * import cycle through commands/index.js.
 */
import {
  STREET_CONTAINER_ID,
  isUserGroup,
  userGroupAncestors
} from '../groups/groupModel.js';
import { localPoseUnder } from '../groups/groupPlacement.js';
import { parseVec3LikeAFrame } from '@/tested/group-pose.js';
import { lookupModelBounds, getEntityBounds } from '@/model-bounds.js';

export const COORDINATE_SPACES = Object.freeze(['world', 'parent']);
export const POSE_KEYS = Object.freeze(['position', 'rotation', 'scale']);

const DEFAULTS = Object.freeze({
  position: { x: 0, y: 0, z: 0 },
  rotation: { x: 0, y: 0, z: 0 },
  scale: { x: 1, y: 1, z: 1 }
});
// Further than this from the origin is a unit or a sign mistake, not a prop.
const MAX_COORDINATE = 1e6;
const MIN_SCALE = 1e-6;

const round = (n, places = 4) => {
  const f = 10 ** places;
  const r = Math.round(n * f) / f;
  return Object.is(r, -0) ? 0 : r;
};
const roundVec = (v, places) => ({
  x: round(v.x, places),
  y: round(v.y, places),
  z: round(v.z, places)
});

/** A pose, rounded for a tool result (0.1 mm, 1e-4 degrees and scale). */
export function roundPose(pose) {
  return {
    position: roundVec(pose.position),
    rotation: roundVec(pose.rotation),
    scale: roundVec(pose.scale)
  };
}

/**
 * One `position` / `rotation` / `scale` input, as a tool takes it: "x y z", an
 * [x, y, z] array or an {x, y, z} object. `{ value }` or `{ error }`.
 */
export function parseVec3Input(value, key) {
  let v = null;
  if (typeof value === 'string') {
    const parts = value
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean);
    if (parts.length === 3) {
      v = { x: Number(parts[0]), y: Number(parts[1]), z: Number(parts[2]) };
    }
  } else if (Array.isArray(value) && value.length === 3) {
    v = { x: Number(value[0]), y: Number(value[1]), z: Number(value[2]) };
  } else if (value && typeof value === 'object') {
    if (['x', 'y', 'z'].every((axis) => typeof value[axis] === 'number')) {
      v = { x: value.x, y: value.y, z: value.z };
    }
  }
  if (!v) {
    return {
      error: `${key}: expected "x y z", [x, y, z] or {x, y, z} (3 numbers), got ${JSON.stringify(value)}`
    };
  }
  if (![v.x, v.y, v.z].every(Number.isFinite)) {
    return { error: `${key}: every value must be a finite number` };
  }
  const name = key.split('.').pop();
  if (
    name === 'position' &&
    [v.x, v.y, v.z].some((n) => Math.abs(n) > MAX_COORDINATE)
  ) {
    return {
      error: `${key}: more than ${MAX_COORDINATE} m from the origin (positions are metres)`
    };
  }
  if (
    name === 'scale' &&
    [v.x, v.y, v.z].some((n) => Math.abs(n) < MIN_SCALE)
  ) {
    return { error: `${key}: a scale of 0 makes the entity vanish` };
  }
  return { value: v };
}

/** A pose as an A-Frame attribute string. */
export const vecString = (v) => `${v.x} ${v.y} ${v.z}`;

let scratch = null;
function tmp() {
  if (!scratch) {
    scratch = {
      matrix: new THREE.Matrix4(),
      parent: new THREE.Matrix4(),
      position: new THREE.Vector3(),
      quaternion: new THREE.Quaternion(),
      scale: new THREE.Vector3(),
      euler: new THREE.Euler(0, 0, 0, 'YXZ'),
      box: new THREE.Box3(),
      vector: new THREE.Vector3()
    };
  }
  return scratch;
}

/** The matrix of a pose (rotation in degrees, YXZ). Written into `out`. */
export function matrixFromPose(pose, out = new THREE.Matrix4()) {
  const t = tmp();
  const deg = THREE.MathUtils.degToRad;
  const r = pose.rotation || DEFAULTS.rotation;
  const p = pose.position || DEFAULTS.position;
  const s = pose.scale || DEFAULTS.scale;
  t.euler.set(deg(r.x), deg(r.y), deg(r.z), 'YXZ');
  t.quaternion.setFromEuler(t.euler);
  t.position.set(p.x, p.y, p.z);
  t.scale.set(s.x, s.y, s.z);
  return out.compose(t.position, t.quaternion, t.scale);
}

/** A matrix as a pose (rotation in degrees, YXZ). */
export function poseFromMatrix(matrix) {
  const t = tmp();
  matrix.decompose(t.position, t.quaternion, t.scale);
  t.euler.setFromQuaternion(t.quaternion, 'YXZ');
  const rad = THREE.MathUtils.radToDeg;
  return {
    position: { x: t.position.x, y: t.position.y, z: t.position.z },
    rotation: { x: rad(t.euler.x), y: rad(t.euler.y), z: rad(t.euler.z) },
    scale: { x: t.scale.x, y: t.scale.y, z: t.scale.z }
  };
}

/** A pose read from entity-definition components (strings or objects). */
export function poseFromComponents(components = {}) {
  return {
    position: parseVec3LikeAFrame(components.position, DEFAULTS.position),
    rotation: parseVec3LikeAFrame(components.rotation, DEFAULTS.rotation),
    scale: parseVec3LikeAFrame(components.scale, DEFAULTS.scale)
  };
}

/** The world matrix of `el`'s parent (identity when it has no object3D). */
export function parentWorldMatrix(parentEl, out = new THREE.Matrix4()) {
  const object3D = parentEl?.object3D;
  if (!object3D) return out.identity();
  object3D.updateWorldMatrix(true, false);
  return out.copy(object3D.matrixWorld);
}

/** The world pose an item would have with `localPose` under `parentEl`. */
export function worldPoseUnder(parentEl, localPose) {
  const t = tmp();
  const world = matrixFromPose(localPose, t.matrix).premultiply(
    parentWorldMatrix(parentEl, t.parent)
  );
  return poseFromMatrix(world);
}

/**
 * The `parent` pose that puts an item at `worldPose` under `parentEl`, or
 * null when that needs a shear (the parent is scaled unevenly).
 */
export function parentPoseFor(parentEl, worldPose) {
  return localPoseUnder(parentEl, matrixFromPose(worldPose, tmp().matrix));
}

/** `el`'s own (parent-relative) pose, from its object3D. */
export function localPoseOf(el) {
  const o = el.object3D;
  const rad = THREE.MathUtils.radToDeg;
  const r = o.rotation;
  return {
    position: { x: o.position.x, y: o.position.y, z: o.position.z },
    rotation: { x: rad(r.x), y: rad(r.y), z: rad(r.z) },
    scale: { x: o.scale.x, y: o.scale.y, z: o.scale.z }
  };
}

/** `el`'s world pose, from its object3D. */
export function worldPoseOf(el) {
  el.object3D.updateWorldMatrix(true, false);
  return poseFromMatrix(el.object3D.matrixWorld);
}

/**
 * The parent as a tool result names it: null for the top level (the street
 * container), else its id; plus the group path, outermost first.
 */
export function describeParent(el) {
  const parent = el.parentElement;
  const topLevel = !parent || parent.id === STREET_CONTAINER_ID;
  return {
    parentId: topLevel ? null : parent.id || null,
    parentName: topLevel ? null : parent.getAttribute('data-layer-name'),
    groupPath: userGroupAncestors(el).map((g) => g.id)
  };
}

function mixinIds(el) {
  return String(el.getAttribute?.('mixin') || '')
    .split(/\s+/)
    .filter(Boolean);
}

// The model src (and part) `el` points at, through its own components or its
// mixins, or null.
function modelSource(el) {
  const components = el.components || {};
  const gltf = components['gltf-model']?.data;
  if (typeof gltf === 'string' && gltf) return { src: gltf };
  const part = components['gltf-part']?.data;
  if (part?.src) return { src: part.src, part: part.part };
  for (const id of mixinIds(el)) {
    const mixin = document.getElementById(id);
    if (!mixin) continue;
    const src = mixin.getAttribute('gltf-model');
    if (src) return { src: typeof src === 'string' ? src : String(src) };
    const gltfPart = mixin.getAttribute('gltf-part');
    if (gltfPart) {
      const parsed =
        typeof gltfPart === 'string'
          ? Object.fromEntries(
              gltfPart
                .split(';')
                .map((kv) => kv.split(':').map((s) => s.trim()))
                .filter(([k]) => k)
            )
          : gltfPart;
      if (parsed.src) return { src: parsed.src, part: parsed.part };
    }
  }
  return null;
}

// The precomputed local bounds of the model `el` points at, or null.
function knownLocalBounds(el, source) {
  const registered = getEntityBounds(el);
  if (registered) return registered;
  if (!source) return null;
  const src = source.src.replace(/^url\((.*)\)$/, '$1');
  return lookupModelBounds(src, source.part) || null;
}

/**
 * What `el`'s geometry is doing: `loaded` (its mesh is in the scene),
 * `loading` (it points at a model that has not arrived; its placement is
 * accepted all the same), `group` or `none` (nothing of its own to draw).
 */
export function geometryState(el) {
  if (el.getObject3D?.('mesh')) return 'loaded';
  if (modelSource(el)) return 'loading';
  return isUserGroup(el) ? 'group' : 'none';
}

/**
 * World-space axis-aligned bounds of `el` and its children, when known:
 * measured from the meshes once loaded (`source: 'mesh'`), else the model's
 * precomputed box placed at the entity (`source: 'precomputed'`), else null.
 */
export function worldBoundsOf(el, geometry = geometryState(el)) {
  const t = tmp();
  if (geometry === 'loaded' || geometry === 'group') {
    el.object3D.updateWorldMatrix(true, true);
    t.box.makeEmpty();
    t.box.expandByObject(el.object3D, true);
    if (t.box.isEmpty()) return null;
    return {
      min: roundVec(t.box.min, 3),
      max: roundVec(t.box.max, 3),
      source: 'mesh'
    };
  }
  if (geometry !== 'loading') return null;
  const local = knownLocalBounds(el, modelSource(el));
  if (!local) return null;
  t.box.min.fromArray(local.min);
  t.box.max.fromArray(local.max);
  el.object3D.updateWorldMatrix(true, false);
  t.box.applyMatrix4(el.object3D.matrixWorld);
  return {
    min: roundVec(t.box.min, 3),
    max: roundVec(t.box.max, 3),
    source: 'precomputed'
  };
}

/**
 * The compact description getEntities returns per entity, and the readback
 * the entity tools return: id, name, mixin, parent, both poses, visibility,
 * geometry state and bounds when known. Reads only; selects nothing.
 */
export function describeEntity(el, { bounds = true } = {}) {
  const geometry = geometryState(el);
  return {
    entityId: el.id,
    name: el.getAttribute('data-layer-name') || null,
    mixin: el.getAttribute('mixin') || null,
    ...describeParent(el),
    isGroup: isUserGroup(el),
    visible: el.object3D?.visible !== false,
    local: roundPose(localPoseOf(el)),
    world: roundPose(worldPoseOf(el)),
    geometry,
    ...(bounds ? { bounds: worldBoundsOf(el, geometry) } : {})
  };
}

/**
 * The structured result of a single `entityCreate` (#2235): the new entity's
 * id, where it went, and the pose it was given in both spaces. `message`
 * keeps the old text ("entitycreate executed") for callers that read it.
 */
export function describeCreatedEntity(
  entityId,
  { message, components, warnings = [] }
) {
  const el = document.getElementById(entityId);
  if (!el) {
    // Accepted by the editor but not in the scene (yet): say so rather than
    // invent a placement.
    return {
      message,
      entityId,
      geometry: 'pending',
      warnings: [
        ...warnings,
        'The editor accepted the create but the entity is not in the scene yet; read it with getEntities before relying on its pose.'
      ]
    };
  }
  // The pose the create wrote, from its definition: A-Frame may not have
  // initialised the entity's components (and so its object3D) yet.
  const local = components ? poseFromComponents(components) : localPoseOf(el);
  return {
    message,
    entityId,
    ...describeParent(el),
    transform: { space: 'parent', ...roundPose(local) },
    world: roundPose(worldPoseUnder(el.parentElement, local)),
    geometry: geometryState(el),
    warnings
  };
}

/**
 * The structured result of a single `entityUpdate` (#2235): the entity, the
 * value now applied, and its pose in both spaces after the change.
 */
export function describeUpdatedEntity(
  entityId,
  { message, component, property, warnings = [] }
) {
  const el = document.getElementById(entityId);
  if (!el) {
    throw new Error(`entityupdate: entity ${entityId} is gone`);
  }
  let applied = el.getDOMAttribute?.(component) ?? el.getAttribute(component);
  if (property && applied && typeof applied === 'object') {
    applied = applied[property];
  }
  if (applied && typeof applied === 'object' && 'x' in applied) {
    applied = roundVec(applied);
  }
  return {
    message,
    entityId,
    ...describeParent(el),
    component,
    ...(property ? { property } : {}),
    applied: applied ?? null,
    transform: { space: 'parent', ...roundPose(localPoseOf(el)) },
    world: roundPose(worldPoseOf(el)),
    warnings
  };
}

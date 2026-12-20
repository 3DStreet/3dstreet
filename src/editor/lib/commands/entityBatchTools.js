/**
 * Entity batches for AI agents (#2235): `entityCreateBatch`,
 * `entityUpdateBatch` and the compact bulk read `getEntities`. See
 * docs/webmcp.md, "Entity batches".
 *
 * An agent placing and revising props (vehicles, signs, furniture) needs ids
 * it can rely on, not the editor selection, which the person at the keyboard
 * can change between two calls. So every entity is named by id; nothing
 * here reads or changes the selection; and every result is by input index,
 * echoing an optional caller `ref`.
 *
 * The edits are the editor's own commands, so they share its rules, undo and
 * autosave: a batch is one `multi` of `entitycreate`s or `entityupdate`s
 * through Inspector.execute (routing, transform guard, History), one undo
 * step. Before anything runs, every item is validated and its command is put
 * through `resolveCommand`, the routing and guard Inspector.execute applies,
 * so a refusal is reported against its index instead of failing the batch
 * half way. `atomic` (default true) changes nothing unless every item is
 * valid; `dryRun` validates and reports the poses without changing anything.
 *
 * Coordinate spaces (entityPose.js): `world` (default) is the scene's world
 * frame, whatever group an entity is in; `parent` is relative to the
 * entity's parent (its group, or the top level), the values its own
 * position / rotation / scale attributes hold.
 */
import {
  COORDINATE_SPACES,
  POSE_KEYS,
  describeEntity,
  localPoseOf,
  parentPoseFor,
  parseVec3Input,
  poseFromMatrix,
  roundPose,
  vecString,
  worldPoseUnder
} from './entityPose.js';
import {
  STREET_CONTAINER_ID,
  canAcceptChild,
  isUserGroup
} from '../groups/groupModel.js';
import { EDITABLE_ROOT_IDS, resolveEntityId } from './llmToolGuards.js';
import { resolveCommand } from '../resolveCommand.js';
import { isDetachableClone } from '../detachClone.js';
import { createUniqueId } from '../entity.jsx';
import {
  RefusedError,
  createAsOneUndoStep,
  runAsOneUndoStep
} from './oneUndoStep.js';
import { isGeospatialActive } from '../geo/geoFrame.js';

/** Practical limits, also in the tool copy and docs/webmcp.md. */
export const LIMITS = Object.freeze({
  createsPerBatch: 200,
  updatesPerBatch: 500,
  entitiesPerRead: 500,
  refLength: 64
});

const CREATE_TIMEOUT_MS = 15000;

const GEO_HINT =
  'Scene is geospatial: verify placement against the map with takeSnapshot { type: "plan" } before reporting done.';

// ---------------------------------------------------------------------------
// Shared validation

function parseSpace(value, where, fallback) {
  if (value === undefined || value === null) return { value: fallback };
  if (!COORDINATE_SPACES.includes(value)) {
    return {
      error: `${where}coordinateSpace: expected ${COORDINATE_SPACES.join(' or ')}, got ${JSON.stringify(value)}`
    };
  }
  return { value };
}

function parseRef(input, where, seen) {
  if (input.ref === undefined) return {};
  if (
    typeof input.ref !== 'string' ||
    !input.ref ||
    input.ref.length > LIMITS.refLength
  ) {
    return {
      error: `${where}ref: expected a string of 1 to ${LIMITS.refLength} characters`
    };
  }
  if (seen.has(input.ref)) {
    return { error: `${where}ref: "${input.ref}" is used twice in this batch` };
  }
  seen.add(input.ref);
  return { ref: input.ref };
}

function parseName(value, where) {
  if (value === undefined) return {};
  if (typeof value !== 'string' || !value.trim()) {
    return { error: `${where}name: expected a non-empty string` };
  }
  return { name: value.trim() };
}

/**
 * Why `mixin` cannot be placed, or null: every id (space-separated) must be a
 * loaded `<a-mixin>`.
 */
export function mixinError(mixin, where = '') {
  if (typeof mixin !== 'string' || !mixin.trim()) {
    return `${where}mixin: give a model id (listMixins lists them)`;
  }
  for (const id of mixin.trim().split(/\s+/)) {
    const el = document.getElementById(id);
    if (!el || el.tagName !== 'A-MIXIN') {
      return `${where}mixin: unknown model "${id}" (listMixins lists the ids)`;
    }
  }
  return null;
}

/** The pose keys an input gives, parsed: `{ pose, errors }`. */
function parsePoseInput(input, where) {
  const pose = {};
  const errors = [];
  for (const key of POSE_KEYS) {
    if (input[key] === undefined) continue;
    const parsed = parseVec3Input(input[key], `${where}${key}`);
    if (parsed.error) errors.push(parsed.error);
    else pose[key] = parsed.value;
  }
  return { pose, errors };
}

const DEFAULT_POSE = Object.freeze({
  position: { x: 0, y: 0, z: 0 },
  rotation: { x: 0, y: 0, z: 0 },
  scale: { x: 1, y: 1, z: 1 }
});

/**
 * The parent a new entity goes under: the top level (the street container)
 * when `parentId` is omitted, null or "street-container", else a user group.
 * `{ el }` or `{ error }`.
 */
export function resolveCreateParent(parentId, where = '') {
  if (
    parentId === undefined ||
    parentId === null ||
    parentId === STREET_CONTAINER_ID
  ) {
    const el = document.getElementById(STREET_CONTAINER_ID);
    return el
      ? { el }
      : { error: 'the scene has no top-level container to add entities to' };
  }
  if (typeof parentId !== 'string') {
    return { error: `${where}parentId: expected a group id` };
  }
  const el = document.getElementById(parentId);
  if (!el) {
    return {
      error: `${where}parentId: no entity "${parentId}" (listGroups lists the groups)`
    };
  }
  if (!isUserGroup(el)) {
    return {
      error: `${where}parentId: "${parentId}" is not a group (create one with groupCreate)`
    };
  }
  if (!canAcceptChild(el)) {
    return { error: `${where}parentId: "${parentId}" cannot take entities` };
  }
  return { el };
}

/**
 * Why an existing entity cannot be changed by entityUpdateBatch, or null.
 * Only scene content a person could move in the layer panel: top-level items
 * and members of user groups. Generated content, street internals and shape
 * vertices each have their own tool.
 */
export function updateTargetError(el) {
  const roots = EDITABLE_ROOT_IDS.map((id) => document.getElementById(id));
  if (roots.includes(el)) {
    return `"${el.id}" is a scene root and cannot be updated here`;
  }
  if (!roots.some((root) => root && root.contains(el))) {
    return `"${el.id}" is outside the editable scene`;
  }
  if (isDetachableClone(el)) {
    return `"${el.id}" is a generated street clone; detach it with detachClone first, then update the detached entity`;
  }
  if (el.closest('.autocreated')) {
    return `"${el.id}" is generated content its street rebuilds; change its generator or street instead`;
  }
  if (el.hasAttribute('shape-vertex')) {
    return `"${el.id}" is a shape vertex; change the shape with shapeUpdate`;
  }
  if (el.hasAttribute('street-segment')) {
    return `"${el.id}" is a street segment, laid out by its street; use managedStreetUpdate`;
  }
  if (!canAcceptChild(el.parentElement)) {
    return `"${el.id}" is part of another entity (a street, intersection or model); only top-level items and group members can be updated here`;
  }
  return null;
}

// What the editor's routing and guard would do with this command, without
// running it: null when it would run as asked, else why not.
function guardError(cmdName, payload) {
  const resolved = resolveCommand(cmdName, payload);
  if (!resolved.Cmd) return `the editor has no ${cmdName} command`;
  if (resolved.refusal) return `the editor refuses this: ${resolved.refusal}`;
  if (resolved.cmdName !== cmdName) {
    return `the editor would run this as ${resolved.cmdName}, not as a plain ${cmdName}`;
  }
  return null;
}

function checkBatch(items, key, max) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error(`${key}: give an array of 1 or more items`);
  }
  if (items.length > max) {
    throw new Error(
      `${key}: ${items.length} items; at most ${max} per call (split the batch)`
    );
  }
}

const loadingNote = (results) =>
  results.some((r) => r.ok && r.readBack?.geometry === 'loading')
    ? 'Placement is accepted and saved for every ok item; geometry "loading" means the model is still downloading (its bounds are the precomputed box when known). Poses and ids do not change when it arrives.'
    : null;

// ---------------------------------------------------------------------------
// entityCreateBatch

/**
 * One create input, checked: `{ index, ref, errors, warnings, definition,
 * parentEl, local, world }`. Nothing is created; no id is minted.
 */
export function prepareCreate(input, shared, index, seenRefs) {
  const where = `entities[${index}].`;
  const entry = { index, errors: [], warnings: [] };
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    entry.errors.push(`entities[${index}]: expected an object`);
    return entry;
  }
  const ref = parseRef(input, where, seenRefs);
  if (ref.error) entry.errors.push(ref.error);
  else entry.ref = ref.ref;

  const mixin = input.mixin ?? shared.mixin;
  const mixinProblem = mixinError(mixin, where);
  if (mixinProblem) entry.errors.push(mixinProblem);
  const name = parseName(input.name, where);
  if (name.error) entry.errors.push(name.error);
  const space = parseSpace(input.coordinateSpace, where, shared.space);
  if (space.error) entry.errors.push(space.error);
  const parent = resolveCreateParent(
    input.parentId !== undefined ? input.parentId : shared.parentId,
    input.parentId !== undefined ? where : ''
  );
  if (parent.error) entry.errors.push(parent.error);
  const { pose, errors } = parsePoseInput(input, where);
  entry.errors.push(...errors);
  if (entry.errors.length) return entry;

  const given = { ...DEFAULT_POSE, ...pose };
  let local;
  let world;
  if (space.value === 'world') {
    world = given;
    local = parentPoseFor(parent.el, world);
    if (!local) {
      entry.errors.push(
        `${where}parentId: the group is scaled unevenly, so this world pose cannot be kept inside it (pass coordinateSpace "parent", or use another group)`
      );
      return entry;
    }
  } else {
    local = given;
    world = worldPoseUnder(parent.el, local);
  }
  entry.space = space.value;
  entry.parentEl = parent.el;
  entry.local = local;
  entry.world = world;
  entry.definition = {
    mixin: mixin.trim(),
    ...(name.name ? { 'data-layer-name': name.name } : {}),
    components: {
      position: vecString(local.position),
      rotation: vecString(local.rotation),
      scale: vecString(local.scale)
    },
    parentEl: parent.el,
    // Always the parent asked for, never the group the user has open.
    requireParent: true,
    // The user's selection stays where it is.
    noSelectEntity: true
  };
  const refused = guardError('entitycreate', entry.definition);
  if (refused) entry.errors.push(`entities[${index}]: ${refused}`);
  return entry;
}

const parentIdOf = (parentEl) =>
  parentEl.id === STREET_CONTAINER_ID ? null : parentEl.id;

/** `entityCreateBatch` */
export async function entityCreateBatchHandler(args = {}) {
  checkBatch(args.entities, 'entities', LIMITS.createsPerBatch);
  const atomic = args.atomic ?? true;
  const dryRun = !!args.dryRun;
  const space = parseSpace(args.coordinateSpace, '', 'world');
  if (space.error) throw new Error(space.error);
  if (args.parentId !== undefined) {
    const parent = resolveCreateParent(args.parentId);
    if (parent.error) throw new Error(parent.error);
  }
  if (args.mixin !== undefined) {
    const problem = mixinError(args.mixin);
    if (problem) throw new Error(problem);
  }
  const shared = {
    space: space.value,
    parentId: args.parentId,
    mixin: args.mixin
  };
  const seenRefs = new Set();
  const entries = args.entities.map((input, i) =>
    prepareCreate(input, shared, i, seenRefs)
  );
  const valid = entries.filter((e) => !e.errors.length);
  const invalidCount = entries.length - valid.length;
  const blocked = atomic && invalidCount > 0;

  let ids = [];
  if (!dryRun && !blocked && valid.length) {
    const definitions = valid.map((e) => ({
      ...e.definition,
      id: createUniqueId()
    }));
    ids = await createAsOneUndoStep(definitions, {
      name: `Create ${definitions.length} entities`,
      noun: 'entities',
      timeoutMs: CREATE_TIMEOUT_MS
    });
  }
  const idByIndex = new Map(valid.map((e, i) => [e.index, ids[i]]));

  const results = entries.map((entry) => {
    const base = {
      index: entry.index,
      ...(entry.ref !== undefined ? { ref: entry.ref } : {})
    };
    if (entry.errors.length) {
      return { ...base, ok: false, errors: entry.errors };
    }
    const entityId = idByIndex.get(entry.index);
    const el = entityId ? document.getElementById(entityId) : null;
    return {
      ...base,
      ok: true,
      ...(entityId ? { entityId } : {}),
      parentId: parentIdOf(entry.parentEl),
      mixin: entry.definition.mixin,
      transform: {
        space: 'parent',
        ...roundPose(entry.local)
      },
      world: roundPose(entry.world),
      ...(el ? { readBack: describeEntity(el) } : {}),
      warnings: entry.warnings
    };
  });
  const created = ids.length;
  const note = created ? loadingNote(results) : null;
  return {
    message: dryRun
      ? `Dry run: ${valid.length} of ${entries.length} entities valid; nothing created`
      : blocked
        ? `Nothing created: ${invalidCount} of ${entries.length} entities are invalid (atomic). Fix them, or pass atomic: false to create the valid ones.`
        : `Created ${created} of ${entries.length} entities in one undo step (one undo call reverts them all; redo brings them back with the same ids)`,
    atomic,
    dryRun,
    coordinateSpace: shared.space,
    created,
    failed: invalidCount,
    results,
    ...(note ? { geometryNote: note } : {}),
    ...(created && isGeospatialActive() ? { nextStep: GEO_HINT } : {})
  };
}

// ---------------------------------------------------------------------------
// entityUpdateBatch

const UPDATE_FIELDS = [...POSE_KEYS, 'name', 'mixin', 'visible'];

/**
 * One update input, checked: `{ index, ref, el, errors, tuples, local,
 * world }`. Nothing changes.
 */
export function prepareUpdate(input, shared, index, seen) {
  const where = `updates[${index}].`;
  const entry = { index, errors: [], warnings: [], tuples: [] };
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    entry.errors.push(`updates[${index}]: expected an object`);
    return entry;
  }
  const ref = parseRef(input, where, seen.refs);
  if (ref.error) entry.errors.push(ref.error);
  else entry.ref = ref.ref;

  if (typeof input.entityId !== 'string' || !input.entityId) {
    entry.errors.push(
      `${where}entityId: required (the id entityCreateBatch or getEntities returned)`
    );
    return entry;
  }
  entry.entityId = input.entityId;
  const el = document.getElementById(input.entityId);
  if (!el || !el.isEntity) {
    entry.errors.push(`${where}entityId: no entity "${input.entityId}"`);
    return entry;
  }
  if (seen.ids.has(input.entityId)) {
    entry.errors.push(
      `${where}entityId: "${input.entityId}" is updated twice in this batch; merge the two`
    );
    return entry;
  }
  seen.ids.add(input.entityId);
  const targetProblem = updateTargetError(el);
  if (targetProblem) {
    entry.errors.push(`${where}entityId: ${targetProblem}`);
    return entry;
  }
  entry.el = el;

  const unknown = Object.keys(input).filter(
    (k) => ![...UPDATE_FIELDS, 'entityId', 'ref', 'coordinateSpace'].includes(k)
  );
  if (unknown.length) {
    entry.errors.push(
      `updates[${index}]: unknown field${unknown.length > 1 ? 's' : ''} ${unknown.join(', ')} (allowed: ${UPDATE_FIELDS.join(', ')})`
    );
  }
  if (!UPDATE_FIELDS.some((k) => input[k] !== undefined)) {
    entry.errors.push(
      `updates[${index}]: nothing to change (give one or more of ${UPDATE_FIELDS.join(', ')})`
    );
  }
  const space = parseSpace(input.coordinateSpace, where, shared.space);
  if (space.error) entry.errors.push(space.error);
  const { pose, errors } = parsePoseInput(input, where);
  entry.errors.push(...errors);
  const name = parseName(input.name, where);
  if (name.error) entry.errors.push(name.error);
  if (input.mixin !== undefined) {
    const problem = mixinError(input.mixin, where);
    if (problem) entry.errors.push(problem);
  }
  if (input.visible !== undefined && typeof input.visible !== 'boolean') {
    entry.errors.push(`${where}visible: expected true or false`);
  }
  if (entry.errors.length) return entry;

  // The pose the entity will have, in both spaces.
  const parentEl = el.parentElement;
  el.object3D.updateWorldMatrix(true, false);
  const worldBefore = poseFromMatrix(el.object3D.matrixWorld);
  const localBefore = localPoseOf(el);
  let local;
  if (space.value === 'world') {
    local = parentPoseFor(parentEl, { ...worldBefore, ...pose });
    if (!local) {
      entry.errors.push(
        `updates[${index}]: its group is scaled unevenly, so this world pose cannot be kept inside it (pass coordinateSpace "parent")`
      );
      return entry;
    }
  } else {
    local = { ...localBefore, ...pose };
  }
  entry.space = space.value;
  entry.local = local;
  entry.world = worldPoseUnder(parentEl, local);

  const update = (component, value) =>
    entry.tuples.push([
      'entityupdate',
      { entity: el, component, value, noSelectEntity: true }
    ]);
  // Only the parts asked for are written: in world space a new position
  // changes the parent-relative position alone.
  for (const key of POSE_KEYS) {
    if (pose[key]) update(key, { ...local[key] });
  }
  if (name.name !== undefined) update('data-layer-name', name.name);
  if (input.mixin !== undefined) update('mixin', input.mixin.trim());
  if (input.visible !== undefined) update('visible', input.visible);
  for (const [, payload] of entry.tuples) {
    const refused = guardError('entityupdate', payload);
    if (refused) {
      entry.errors.push(`updates[${index}] (${payload.component}): ${refused}`);
    }
  }
  return entry;
}

/** `entityUpdateBatch` */
export async function entityUpdateBatchHandler(args = {}) {
  checkBatch(args.updates, 'updates', LIMITS.updatesPerBatch);
  const atomic = args.atomic ?? true;
  const dryRun = !!args.dryRun;
  const space = parseSpace(args.coordinateSpace, '', 'world');
  if (space.error) throw new Error(space.error);
  const seen = { refs: new Set(), ids: new Set() };
  const entries = args.updates.map((input, i) =>
    prepareUpdate(input, { space: space.value }, i, seen)
  );
  const valid = entries.filter((e) => !e.errors.length);
  const invalidCount = entries.length - valid.length;
  const blocked = atomic && invalidCount > 0;
  const tuples = valid.flatMap((e) => e.tuples);

  const warnings = [];
  let applied = false;
  if (!dryRun && !blocked && tuples.length) {
    try {
      const outcome = await runAsOneUndoStep(tuples, {
        name: `Update ${valid.length} entities`
      });
      if (outcome === 'timeout') warnings.push('the batch is still applying');
      applied = true;
    } catch (error) {
      if (error instanceof RefusedError) {
        throw new Error(
          `entityUpdateBatch refused, nothing changed: ${error.message}`
        );
      }
      throw new Error(
        `entityUpdateBatch failed and was undone: ${error.message}`
      );
    }
  }

  const results = entries.map((entry) => {
    const base = {
      index: entry.index,
      ...(entry.ref !== undefined ? { ref: entry.ref } : {}),
      ...(entry.entityId ? { entityId: entry.entityId } : {})
    };
    if (entry.errors.length) {
      return { ...base, ok: false, errors: entry.errors };
    }
    return {
      ...base,
      ok: true,
      changes: entry.tuples.map(([, p]) => p.component),
      transform: { space: 'parent', ...roundPose(entry.local) },
      world: roundPose(entry.world),
      ...(applied && entry.el.isConnected
        ? { readBack: describeEntity(entry.el) }
        : {}),
      warnings: entry.warnings
    };
  });
  const updated = applied ? valid.length : 0;
  return {
    message: dryRun
      ? `Dry run: ${valid.length} of ${entries.length} updates valid; nothing changed`
      : blocked
        ? `Nothing changed: ${invalidCount} of ${entries.length} updates are invalid (atomic). Fix them, or pass atomic: false to apply the valid ones.`
        : `Updated ${updated} of ${entries.length} entities in one undo step`,
    atomic,
    dryRun,
    coordinateSpace: space.value,
    updated,
    failed: invalidCount,
    results,
    ...(warnings.length ? { warnings } : {}),
    ...(updated && isGeospatialActive() ? { nextStep: GEO_HINT } : {})
  };
}

// ---------------------------------------------------------------------------
// getEntities

// An item a user sees in the layer panel (not a shape's vertex, not editor
// internals).
const isItem = (el) =>
  el.isEntity !== false &&
  el.tagName?.toLowerCase().startsWith('a-') &&
  !el.classList.contains('hideFromSceneGraph') &&
  !el.hasAttribute('shape-vertex');

function itemsIn(container, recursive, out) {
  for (const child of container.children) {
    if (!isItem(child)) continue;
    out.push(child);
    if (recursive && isUserGroup(child)) itemsIn(child, true, out);
  }
  return out;
}

/** `getEntities` */
export function getEntitiesHandler(args = {}) {
  const hasIds = args.entityIds !== undefined;
  const hasGroup = args.groupId !== undefined;
  if (!hasIds && !hasGroup) {
    throw new Error(
      'give entityIds, groupId, or both ("street-container" lists the top level)'
    );
  }
  const found = [];
  const missing = [];
  if (hasIds) {
    if (!Array.isArray(args.entityIds)) {
      throw new Error('entityIds: expected an array of ids');
    }
    for (const id of args.entityIds) {
      try {
        found.push(resolveEntityId(id));
      } catch {
        missing.push(id);
      }
    }
  }
  if (hasGroup) {
    const group = document.getElementById(args.groupId);
    if (!group || (!isUserGroup(group) && group.id !== STREET_CONTAINER_ID)) {
      throw new Error(
        `groupId: "${args.groupId}" is not a group (listGroups lists them; "street-container" is the top level)`
      );
    }
    found.push(...itemsIn(group, args.recursive ?? true, []));
  }
  const unique = [...new Set(found)];
  const max = LIMITS.entitiesPerRead;
  const bounds = args.includeBounds ?? true;
  return {
    count: Math.min(unique.length, max),
    ...(unique.length > max ? { truncated: unique.length - max } : {}),
    entities: unique.slice(0, max).map((el) => describeEntity(el, { bounds })),
    ...(missing.length ? { missing } : {}),
    coordinateSpaces:
      'local: relative to the parent (parentId null = top level); world: the scene world frame. Rotations are degrees (YXZ). Bounds are world-space AABBs in metres.'
  };
}

// ---------------------------------------------------------------------------
// Tool definitions

const vec3Schema = (what) => ({
  description: `${what}: "x y z", [x, y, z] or {x, y, z}`,
  oneOf: [
    { type: 'string' },
    { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
    {
      type: 'object',
      properties: {
        x: { type: 'number' },
        y: { type: 'number' },
        z: { type: 'number' }
      },
      required: ['x', 'y', 'z']
    }
  ]
});

const spaceSchema = {
  type: 'string',
  enum: COORDINATE_SPACES,
  description:
    "world (default): scene world coordinates, whatever group the entity is in. parent: relative to the entity's parent group (or the top level), the values its own position/rotation/scale hold."
};

const refSchema = {
  type: 'string',
  description:
    'Optional caller key (unique in the batch), echoed in the result so you can match results to inputs.'
};

const atomicSchema = {
  type: 'boolean',
  description:
    'Default true: nothing changes unless every item is valid. false: apply the valid ones and report the rest.'
};

const dryRunSchema = {
  type: 'boolean',
  description: 'Validate and report the poses without changing anything.'
};

// MCP-only (WebMCP and the relay), like the scene tools: `mutating` puts them
// behind the read-only gate and gives their results the persistence line.
export const entityBatchTools = [
  {
    name: 'entityCreateBatch',
    mutating: true,
    description: `Create several entities (3D models / props from listMixins: vehicles, signs, furniture) in one call and ONE undo step, with deterministic ids independent of the editor selection (which this never reads or changes). Each item: mixin (required unless the batch gives one), optional name, parentId (a group from groupCreate / listGroups; omitted = top level, never the group the user has open), position / rotation (degrees, YXZ) / scale, coordinateSpace, ref. Positions are WORLD coordinates by default even inside a group (the entity is placed under the group at that world pose); coordinateSpace "parent" reads them relative to the group instead. atomic (default true): nothing is created unless every item is valid (unknown mixin, missing group, invalid transform...). dryRun: validate only. Returns results[] in input order: ok, entityId, ref, parentId, transform (parent space), world, readBack (geometry "loading" until the model arrives; placement is final regardless), errors. Up to ${LIMITS.createsPerBatch} per call. Example: {"parentId":"group-abc","entities":[{"ref":"car1","mixin":"sedan-rig","position":[3,0,-10],"rotation":[0,90,0]},{"ref":"sign1","mixin":"sign-stop","position":"6 0 -4"}]}.`,
    inputSchema: {
      type: 'object',
      properties: {
        entities: {
          type: 'array',
          description: 'The entities to create, in order.',
          items: {
            type: 'object',
            properties: {
              ref: refSchema,
              mixin: { type: 'string', description: 'Model id (listMixins)' },
              name: { type: 'string', description: 'Layer name' },
              parentId: {
                type: 'string',
                description:
                  'Group id to create into; overrides the batch parentId'
              },
              position: vec3Schema('Position, metres (default 0 0 0)'),
              rotation: vec3Schema('Rotation, degrees YXZ (default 0 0 0)'),
              scale: vec3Schema('Scale (default 1 1 1)'),
              coordinateSpace: spaceSchema
            }
          }
        },
        mixin: {
          type: 'string',
          description: 'Default model id for items that give none'
        },
        parentId: {
          type: 'string',
          description:
            "Default group for every item (omit for the top level). The user's open group is never used."
        },
        coordinateSpace: spaceSchema,
        atomic: atomicSchema,
        dryRun: dryRunSchema
      },
      required: ['entities']
    },
    handler: entityCreateBatchHandler
  },
  {
    name: 'entityUpdateBatch',
    mutating: true,
    description: `Move, turn, scale, rename, re-model or show/hide several existing entities by id in one call and ONE undo step, independent of the editor selection (which this never reads or changes). Each update: entityId (from entityCreateBatch, entityCreate or getEntities), any of position / rotation (degrees, YXZ) / scale / name / mixin / visible, coordinateSpace, ref. Only the fields given change. Poses are WORLD coordinates by default even for an entity in a group; coordinateSpace "parent" reads them relative to its group. Top-level items and group members only: generated street clones (detachClone first), street segments (managedStreetUpdate), shape vertices (shapeUpdate) and scene roots are refused. The editor's transform rules apply (groups and streets turn only about the vertical axis, never scale) and refusals are reported by index. atomic (default true): nothing changes unless every update is valid. dryRun: validate and report the resulting poses only. Returns results[] in input order with transform (parent space), world and readBack after the change. Up to ${LIMITS.updatesPerBatch} per call. Example: {"updates":[{"ref":"car1","entityId":"aB3x...","position":[3,0,-14]},{"entityId":"Qe9...","rotation":"0 180 0"}]}.`,
    inputSchema: {
      type: 'object',
      properties: {
        updates: {
          type: 'array',
          description: 'The updates, in order; one per entity.',
          items: {
            type: 'object',
            properties: {
              ref: refSchema,
              entityId: { type: 'string' },
              position: vec3Schema('Position, metres'),
              rotation: vec3Schema('Rotation, degrees YXZ'),
              scale: vec3Schema('Scale'),
              name: { type: 'string', description: 'New layer name' },
              mixin: { type: 'string', description: 'New model id' },
              visible: { type: 'boolean' },
              coordinateSpace: spaceSchema
            },
            required: ['entityId']
          }
        },
        coordinateSpace: spaceSchema,
        atomic: atomicSchema,
        dryRun: dryRunSchema
      },
      required: ['updates']
    },
    handler: entityUpdateBatchHandler
  }
];

export const entityReadTools = [
  {
    name: 'getEntities',
    description: `Compact read of many entities by id and/or every item in a group, without selecting anything or dumping the scene: entityId, name, mixin, parentId (null = top level), groupPath, isGroup, visible, local and world pose, geometry (loaded / loading / group / none) and world bounds when known (source mesh or precomputed). groupId "street-container" lists the top level; recursive (default true) includes items in nested groups. Ids not found are listed in missing. Up to ${LIMITS.entitiesPerRead} entities. Use getEntity for one entity's full saved data.`,
    inputSchema: {
      type: 'object',
      properties: {
        entityIds: { type: 'array', items: { type: 'string' } },
        groupId: { type: 'string' },
        recursive: { type: 'boolean' },
        includeBounds: {
          type: 'boolean',
          description: 'Default true'
        }
      },
      required: []
    },
    handler: getEntitiesHandler
  }
];

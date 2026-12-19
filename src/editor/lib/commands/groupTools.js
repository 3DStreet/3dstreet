/**
 * Named groups over WebMCP (#2212 P0.6): `groupCreate`, `groupUpdate`,
 * `groupAddEntities`, `listGroups`. They are the layer panel's own user
 * groups (docs/groups.md): `groupCreate` writes the definition its New group
 * button does, and `groupAddEntities` moves entities with `entityreparent`,
 * which keeps their world pose and is refused where the panel's drag would
 * be (canReparent). Each call is one undo step.
 */
import {
  STREET_CONTAINER_ID,
  USER_GROUP_CLASS,
  canReparent,
  isUserGroup
} from '../groups/groupModel.js';
import { RefusedError, runAsOneUndoStep } from './oneUndoStep.js';

const MAX_MOVES = 500;

let idCounter = 0;
const newGroupId = () =>
  `group-${Date.now().toString(36)}-${(idCounter++).toString(36)}`;

function groupEl(groupId, key = 'groupId') {
  if (typeof groupId !== 'string' || !groupId) {
    throw new Error(`${key}: expected a group id (listGroups lists them)`);
  }
  const el = document.getElementById(groupId);
  if (!el) throw new Error(`${key}: no entity "${groupId}"`);
  if (!isUserGroup(el)) throw new Error(`${key}: "${groupId}" is not a group`);
  return el;
}

const nameOf = (el) => el.getAttribute('data-layer-name') || null;
const isVisible = (el) => el.object3D?.visible !== false;
// An item a user sees in the layer panel (not a shape's vertex, not editor
// internals).
const isItem = (el) =>
  el.isEntity !== false &&
  el.tagName?.toLowerCase().startsWith('a-') &&
  !el.classList.contains('hideFromSceneGraph') &&
  !el.hasAttribute('shape-vertex');

async function run(tuples, what, name) {
  try {
    const outcome = await runAsOneUndoStep(tuples, { name });
    return outcome === 'timeout' ? [`${what} is still applying`] : [];
  } catch (error) {
    if (error instanceof RefusedError) {
      throw new Error(`${what} refused: ${error.message}`);
    }
    throw error;
  }
}

/** A group and the groups inside it, as listGroups returns them. */
export function describeGroup(el) {
  const items = Array.from(el.children).filter(isItem);
  const groups = items.filter(isUserGroup).map(describeGroup);
  return {
    groupId: el.id,
    name: nameOf(el),
    visible: isVisible(el),
    parentId: isUserGroup(el.parentElement) ? el.parentElement.id : null,
    childCount: items.length,
    entityCount:
      items.length -
      groups.length +
      groups.reduce((sum, g) => sum + g.entityCount, 0),
    groups
  };
}

/** `listGroups` */
export function listGroupsHandler() {
  const root = document.getElementById(STREET_CONTAINER_ID);
  if (!root) throw new Error('the scene has no top-level container');
  const top = Array.from(root.children).filter(isItem);
  const groups = top.filter(isUserGroup).map(describeGroup);
  return {
    groups,
    topLevelEntityCount: top.length - groups.length,
    groupCount: document.querySelectorAll(
      `#${STREET_CONTAINER_ID} .${USER_GROUP_CLASS}`
    ).length
  };
}

/** `groupCreate` */
export async function groupCreateHandler(args = {}) {
  const name = typeof args.name === 'string' ? args.name.trim() : '';
  if (!name) throw new Error('name: give the group a name');
  const parent = args.parentId ? groupEl(args.parentId, 'parentId') : null;
  if (args.visible !== undefined && typeof args.visible !== 'boolean') {
    throw new Error('visible: expected true or false');
  }
  const id = newGroupId();
  // The layer panel's New group definition (SceneGraph.createGroup): at the
  // parent's origin, last in it.
  const definition = {
    id,
    class: USER_GROUP_CLASS,
    'data-layer-name': name,
    components: {
      position: '0 0 0',
      ...(args.visible === false ? { visible: false } : {})
    },
    // Always the parent asked for (the top level when none): without
    // requireParent a top-level group made while the user had a group open
    // (selecting a shape in a group opens it) showed the user "added at the
    // top level, not inside the open group" for a placement the agent meant
    // (#2224).
    parentEl: parent || document.getElementById(STREET_CONTAINER_ID),
    requireParent: true
  };
  const warnings = await run(
    [['entitycreate', definition]],
    'groupCreate',
    'Create group'
  );
  const el = document.getElementById(id);
  if (!el) throw new Error('groupCreate: the group was not created');
  return { ...describeGroup(el), warnings };
}

/** `groupUpdate` */
export async function groupUpdateHandler(args = {}) {
  const el = groupEl(args.groupId);
  const tuples = [];
  if (args.name !== undefined) {
    const name = typeof args.name === 'string' ? args.name.trim() : '';
    if (!name) throw new Error('name: expected a non-empty string');
    if (name !== nameOf(el)) {
      tuples.push([
        'entityupdate',
        {
          entity: el,
          component: 'data-layer-name',
          value: name,
          noSelectEntity: true
        }
      ]);
    }
  }
  if (args.visible !== undefined) {
    if (typeof args.visible !== 'boolean') {
      throw new Error('visible: expected true or false');
    }
    if (args.visible !== isVisible(el)) {
      tuples.push([
        'entityupdate',
        {
          entity: el,
          component: 'visible',
          value: args.visible,
          noSelectEntity: true
        }
      ]);
    }
  }
  const warnings = await run(tuples, 'groupUpdate', 'Update group');
  return { ...describeGroup(el), changes: tuples.length, warnings };
}

/** `groupAddEntities` */
export async function groupAddEntitiesHandler(args = {}) {
  const group = groupEl(args.groupId);
  const ids = args.entityIds;
  if (!Array.isArray(ids) || ids.length === 0) {
    throw new Error('entityIds: give 1 or more entity ids');
  }
  if (ids.length > MAX_MOVES) {
    throw new Error(`entityIds: at most ${MAX_MOVES} per call`);
  }
  const refused = [];
  const already = [];
  const candidates = [];
  for (const id of new Set(ids)) {
    const el = typeof id === 'string' ? document.getElementById(id) : null;
    if (!el) refused.push({ entityId: id, reason: 'no such entity' });
    else if (el.parentElement === group) already.push(id);
    else if (!canReparent(el, group)) {
      refused.push({
        entityId: id,
        reason:
          el === group || el.contains(group)
            ? 'a group cannot go inside itself'
            : 'this entity keeps its parent (street parts, generated content and editor layers cannot be grouped)'
      });
    } else candidates.push(el);
  }
  // MultiCommand snapshots every EntityReparentCommand subtree upfront before
  // executing any move, so moving both an ancestor group and its descendant
  // would recreate the descendant twice with duplicate DOM IDs.
  const moving = [];
  for (const el of candidates) {
    const ancestor = candidates.find(
      (other) => other !== el && other.contains(el)
    );
    if (ancestor) {
      refused.push({
        entityId: el.id,
        reason: `an ancestor group ("${ancestor.id}") is also in entityIds; move either the group or its children, not both`
      });
    } else {
      moving.push(el);
    }
  }
  if (refused.length && args.atomic !== false) {
    return {
      groupId: group.id,
      moved: [],
      alreadyInGroup: already,
      refused,
      message: `Nothing moved: ${refused.length} entities cannot go into the group (atomic). Pass atomic: false to move the rest.`
    };
  }
  const prevSelectedId = AFRAME.INSPECTOR?.selectedEntity?.id || null;
  const baseIndex = group.children.length;
  const tuples = moving.map((el, i) => [
    'entityreparent',
    {
      entity: el,
      parentEl: group.id,
      indexInParent: baseIndex + i,
      // Keep the selection where it was (re-resolving by id if it moved).
      select: () =>
        prevSelectedId ? document.getElementById(prevSelectedId) : null
    }
  ]);
  const warnings = await run(
    tuples,
    'groupAddEntities',
    `Move ${tuples.length} into group`
  );
  const movedIds = moving
    .map((el) => el.id)
    .filter((id) => document.getElementById(id)?.parentElement === group);
  return {
    groupId: group.id,
    moved: movedIds,
    alreadyInGroup: already,
    refused,
    ...describeGroup(group),
    warnings: [
      ...warnings,
      ...(movedIds.length < moving.length
        ? [`${moving.length - movedIds.length} entities did not move`]
        : [])
    ]
  };
}

export const groupReadTools = [
  {
    name: 'listGroups',
    description:
      "List the scene's user groups as a tree: groupId, name, visible, parentId, childCount (direct items) and entityCount (all items inside), plus the number of top-level items outside any group.",
    inputSchema: { type: 'object', properties: {}, required: [] },
    handler: listGroupsHandler
  }
];

export const groupTools = [
  {
    name: 'groupCreate',
    description:
      'Create a named, empty user group (the layer panel\'s New group), at the top level or inside parentId, as one undo step. Returns its groupId: pass it as parentId to shapeCreate / shapeCreateBatch to create shapes straight into it, or to groupAddEntities to move existing items in. Example: {"name":"Pavement Markings"}. visible: false creates it hidden (e.g. reference geometry).',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Layer name' },
        parentId: {
          type: 'string',
          description: 'Optional group to create it inside'
        },
        visible: { type: 'boolean', description: 'Default true' }
      },
      required: ['name']
    },
    handler: groupCreateHandler
  },
  {
    name: 'groupUpdate',
    description:
      "Rename a group and/or show or hide it with everything inside (the layer panel's eye), as one undo step.",
    inputSchema: {
      type: 'object',
      properties: {
        groupId: { type: 'string' },
        name: { type: 'string' },
        visible: { type: 'boolean' }
      },
      required: ['groupId']
    },
    handler: groupUpdateHandler
  },
  {
    name: 'groupAddEntities',
    description: `Move existing entities (shapes, models, streets, other groups) into a group, keeping their world position, as one undo step; up to ${MAX_MOVES} per call. Refused the way the layer panel refuses a drag: street segments and generated content keep their parent, and a group cannot go inside itself. atomic (default true) moves nothing when any entity is refused.`,
    inputSchema: {
      type: 'object',
      properties: {
        groupId: { type: 'string' },
        entityIds: { type: 'array', items: { type: 'string' } },
        atomic: { type: 'boolean' }
      },
      required: ['groupId', 'entityIds']
    },
    handler: groupAddEntitiesHandler
  }
];

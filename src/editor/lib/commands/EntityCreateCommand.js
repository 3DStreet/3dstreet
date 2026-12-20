import Events from '../Events';
import { Command } from '../command.js';
import { createEntity, createUniqueId } from '../entity.jsx';
import { isGroupableItem, isSystemItem } from '../groups/groupModel.js';
import { conformToKindLimits } from '@/tested/group-pose.js';
import { readMixinPose } from '../groups/groupLevel.js';
import {
  beginPlacement,
  innermostOpenGroup,
  notePlacedOutsideOpenGroup,
  placeDefinition
} from '../groups/groupPlacement.js';
import { describeCreatedEntity } from './entityPose.js';
import { STREET_CONTAINER_ID, isUserGroup } from '../groups/groupModel.js';

/**
 * @param editor Editor
 * @param definition Entity definition
 * @param callback Optional callback to call after the entity is created,
 *                 get as argument the created entity.
 * @constructor
 */
export class EntityCreateCommand extends Command {
  static llmTool = {
    name: 'entityCreate',
    description:
      'Create a new entity in the A-Frame scene with specified components and transforms. Returns the new entityId, its parentId (null = top level), the transform it was given (space "parent": relative to its parent) and its world pose, its geometry state (loading until the model arrives) and warnings. Position, rotation and scale are world values. Without parentId the entity goes into the group the user has open in the editor, if any (a warning says so); pass parentId to choose the parent yourself. To place or move several props at once, as one undo step, use entityCreateBatch / entityUpdateBatch.',
    inputSchema: {
      type: 'object',
      properties: {
        parentId: {
          type: 'string',
          description:
            'Optional user group id (groupCreate / listGroups) to create the entity in, keeping the world pose given; "street-container" for the top level. Omit to follow the open group.'
        },
        name: {
          type: 'string',
          description: 'Optional layer name shown in the scene graph'
        },
        mixin: {
          type: 'string',
          description:
            'The mixin id value for the new entity (e.g., "box-truck-rig")'
        },
        position: {
          type: 'string',
          description:
            'Position as space-separated x y z values (e.g., "0 1.5 -3") default 0 0 0'
        },
        rotation: {
          type: 'string',
          description:
            'Rotation as space-separated x y z values in degrees (e.g., "0 45 0") default 0 0 0'
        },
        scale: {
          type: 'string',
          description:
            'Scale as space-separated x y z values (e.g., "2 2 2") default 1 1 1'
        }
      },
      required: []
    }
  };

  // Reshape flat LLM args into the {components: {...}, mixin?} payload the
  // command constructor expects. The command itself doesn't care about the
  // LLM-facing flat shape; this lives here so commands stay pure.
  static transformLLMArgs(args) {
    const payload = {
      components: {
        position: args.position || '0 0 0',
        rotation: args.rotation || '0 0 0',
        scale: args.scale || '1 1 1'
      }
    };
    if (args.mixin) payload.mixin = args.mixin;
    if (typeof args.name === 'string' && args.name.trim()) {
      payload['data-layer-name'] = args.name.trim();
    }
    // An id chosen here, so the result can name the entity (#2235) and a redo
    // recreates it under the same id.
    payload.id = createUniqueId();
    // The model gives world values. An explicit parentId places there; else,
    // with a group open, the entity goes into it, keeping them, as an entity
    // added from the panel would.
    let ticket;
    if (args.parentId !== undefined && args.parentId !== null) {
      const parentEl = document.getElementById(args.parentId);
      if (!parentEl) {
        throw new Error(
          `parentId: no entity "${args.parentId}" (listGroups lists the groups)`
        );
      }
      if (parentEl.id !== STREET_CONTAINER_ID && !isUserGroup(parentEl)) {
        throw new Error(
          `parentId: "${args.parentId}" is not a group (create one with groupCreate)`
        );
      }
      ticket = { parentId: parentEl.id };
    } else {
      ticket = beginPlacement({ groupable: isGroupableItem(payload) });
    }
    const placed = placeDefinition(payload, ticket);
    if (placed.refusal) throw new Error(placed.refusal);
    return placed.definition;
  }

  // What a tool call returns (registry): the created entity, not just
  // "executed", so the caller never has to read the selection to find it.
  static llmResult({ message, args, payload, note }) {
    const warnings = note ? [note] : [];
    const openGroup = innermostOpenGroup();
    const el = document.getElementById(payload.id);
    if (
      args.parentId == null &&
      openGroup &&
      el &&
      openGroup.contains(el) &&
      el.parentElement === openGroup
    ) {
      warnings.push(
        `No parentId was given, so the entity went into the group the user has open ("${openGroup.getAttribute('data-layer-name') || openGroup.id}", ${openGroup.id}). Pass parentId to choose the parent.`
      );
    }
    return describeCreatedEntity(payload.id, {
      message,
      components: payload.components,
      warnings
    });
  }

  constructor(editor, definition, callback = undefined) {
    super(editor);

    this.type = 'entitycreate';
    this.name = 'Create Entity';
    // A batch that creates many entities (detachallclones) keeps the
    // selection where it is and lands it once at the end, like the same
    // option on entityupdate; the flag is not part of the entity definition.
    const { noSelectEntity, ...entityDefinition } = definition;
    this.noSelectEntity = !!noSelectEntity;
    this.definition = entityDefinition;
    this.callback = callback;
    this.entityId = null;
    // If we have parentEl in the definition, be sure it has an id and store the definition with the id
    if (
      this.definition.parentEl &&
      typeof this.definition.parentEl !== 'string'
    ) {
      if (!this.definition.parentEl.id) {
        this.definition.parentEl.id = createUniqueId();
      }
      this.definition = {
        ...this.definition,
        parentEl: this.definition.parentEl.id
      };
    }
    // `beforeEl`, the sibling to insert before, is kept by id too, so a redo
    // puts the entity back in the same place.
    if (
      this.definition.beforeEl &&
      typeof this.definition.beforeEl !== 'string'
    ) {
      if (!this.definition.beforeEl.id) {
        this.definition.beforeEl.id = createUniqueId();
      }
      this.definition = {
        ...this.definition,
        beforeEl: this.definition.beforeEl.id
      };
    }
    // A constrained item is created within its kind's limits. Done once here,
    // so redo replays the same definition.
    this.definition = withOwnComponents(this.definition);
    conformToKindLimits(this.definition, { mixinPose: readMixinPose });
  }

  execute(nextCommandCallback) {
    let definition = this.definition;
    const callback = (entity) => {
      entity.pause();
      if (!this.noSelectEntity) this.editor.selectEntity(entity);
      this.callback?.(entity);
      nextCommandCallback?.(entity);
    };
    let parentEl;
    if (this.definition.parentEl) {
      parentEl = document.getElementById(this.definition.parentEl);
    }
    if (!parentEl) {
      parentEl = document.querySelector(this.editor.config.defaultParent);
    }
    // If we undo and redo, use the previous id so next redo actions (for example entityupdate to move the position) works correctly
    if (this.entityId) {
      definition = { ...this.definition, id: this.entityId };
    }

    const firstRun = !this.entityId;
    const entity = createEntity(definition, callback, parentEl);
    this.entityId = entity.id;
    if (firstRun) {
      notePlacedOutsideOpenGroup(entity, {
        requireParent: this.definition.requireParent,
        groupable: isGroupableItem(this.definition),
        system: isSystemItem(this.definition)
      });
    }
    return entity;
  }

  undo(nextCommandCallback) {
    const entity = document.getElementById(this.entityId);
    if (entity) {
      entity.parentNode.removeChild(entity);
      Events.emit('entityremoved', entity);
      // Never leave a removed element selected, even in a batch.
      if (!this.noSelectEntity || this.editor.selectedEntity === entity) {
        this.editor.selectEntity(null);
      }
    }
    // Always advance MultiCommand.undo even if this entity was never mounted.
    nextCommandCallback?.(entity || null);
  }
}

// A copy of an entity definition whose `components` (and its children's) can
// be changed without changing the caller's.
function withOwnComponents(definition) {
  return {
    ...definition,
    ...(definition.components && { components: { ...definition.components } }),
    ...(Array.isArray(definition.children) && {
      children: definition.children.map(withOwnComponents)
    })
  };
}

import Events from '../Events';
import { Command } from '../command.js';
import { createEntity, createUniqueId } from '../entity.jsx';
import { isGroupableItem, isSystemItem } from '../groups/groupModel.js';
import { conformToKindLimits } from '@/tested/group-pose.js';
import { readMixinPose } from '../groups/groupLevel.js';
import {
  beginPlacement,
  notePlacedOutsideOpenGroup,
  placeDefinition
} from '../groups/groupPlacement.js';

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
      'Create a new entity in the A-Frame scene with specified components and transforms',
    inputSchema: {
      type: 'object',
      properties: {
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
    // The model gives world values; with a group open the entity goes into
    // it, keeping them, as an entity added from the panel would.
    const placed = placeDefinition(
      payload,
      beginPlacement({ groupable: isGroupableItem(payload) })
    );
    if (placed.refusal) throw new Error(placed.refusal);
    return placed.definition;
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

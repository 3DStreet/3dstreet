import { Parser } from 'expr-eval';
import { Command } from '../command.js';
import { createUniqueId, updateEntity } from '../entity.jsx';
import { describeUpdatedEntity } from './entityPose.js';
import { checkCloneModelsWrite } from './cloneModelsCheck.js';
import { detachedReplacement } from '../detachClone.js';
import { assertKnownPrimitive } from '@/tested/geometry-primitives.js';

/**
 * @param editor Editor
 * @param payload: entity, component, property, value.
 * @constructor
 */
export class EntityUpdateCommand extends Command {
  static llmTool = {
    name: 'entityUpdate',
    description:
      'Update an entity in the A-Frame scene with new properties or components. position / rotation / scale are relative to the entity\'s parent (its group, or the top level). Returns the entityId, parentId, the value applied, its transform (space "parent") and world pose after the change, and warnings. To change several entities as one undo step, with world or parent coordinates, use entityUpdateBatch.',
    inputSchema: {
      type: 'object',
      properties: {
        entityId: {
          type: 'string',
          description: 'The ID of the entity to update'
        },
        component: {
          type: 'string',
          description:
            'The component to update (e.g., position, rotation, mixin)'
        },
        property: {
          type: 'string',
          description: 'The property to update within the component (optional)'
        },
        value: {
          type: 'string',
          description: 'The new value to set'
        },
        expressionForValue: {
          type: 'string',
          description:
            'Mathematical expression to evaluate for the value (e.g., "5 - 2"). Use this instead of value when calculation is needed.'
        }
      },
      required: ['entityId', 'component']
    }
  };

  // Scene roots are legitimate update targets (#environment presets, the
  // #reference-layers street-geo, #street-container transforms).
  static llmAllowRootTarget = true;

  // Resolve expressionForValue → numeric value before dispatch. The id→DOM
  // resolution (and the editable-subtree guard) is handled by the registry.
  static transformLLMArgs(args, { entity } = {}) {
    const out = { ...args };
    if (out.expressionForValue) {
      const expr = String(out.expressionForValue).trim();
      if (!/^[-+0-9\s()*/%.]*$/.test(expr)) {
        throw new Error('Invalid expression: contains forbidden characters');
      }
      out.value = new Parser().evaluate(expr);
      delete out.expressionForValue;
    }
    if (out.value === undefined) {
      throw new Error('Either value or expressionForValue must be provided');
    }
    EntityUpdateCommand.validateLLMTarget(out, entity);
    // The tool's value is a string, but an array property's stringify
    // expects an array ('a, b'.join throws): parse it first, as A-Frame
    // would from the attribute.
    const schemaProperty =
      out.property &&
      entity &&
      (
        entity.components?.[out.component] ??
        AFRAME.components[out.component] ??
        AFRAME.components[out.component.split('__')[0]]
      )?.schema?.[out.property];
    if (schemaProperty?.type === 'array' && typeof out.value === 'string') {
      out.value = out.value
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    }
    return out;
  }

  // LLM-path-only schema check. A hallucinated component or property would
  // otherwise be silently ignored by A-Frame's setAttribute while the tool
  // still reports "executed" — the model then tells the user it succeeded
  // (and the verification step rubber-stamps it, having no error to see).
  // Editor UI callers construct the command directly and skip this.
  // What a tool call returns (registry): the entity and what it now holds.
  // Read the id off the element the update targeted: an `id` update renames
  // it (value may be a number or come from expressionForValue).
  // An edit to a street clone detaches it (routeCloneEdit): the clone element
  // is gone and the result describes the entity it became.
  static llmResult({ message, args, entity, note }) {
    const replacement = entity?.isConnected
      ? null
      : detachedReplacement(entity);
    const entityId = replacement?.id || entity?.id || args.entityId;
    const warnings = note ? [note] : [];
    if (replacement) {
      warnings.push(
        `The clone ${args.entityId} was detached into a plain entity, ${entityId}; use that id from now on.`
      );
    }
    return describeUpdatedEntity(entityId, {
      message,
      component: args.component,
      property: args.property,
      warnings
    });
  }

  static validateLLMTarget(args, entity) {
    const componentName = args.component;
    if (typeof componentName !== 'string' || !componentName) {
      throw new Error("'component' is required and must be a string");
    }
    if (!entity) return; // missing entity throws in the registry

    if (['position', 'rotation', 'scale'].includes(componentName)) {
      if (args.property && !['x', 'y', 'z'].includes(args.property)) {
        throw new Error(
          `'${componentName}' only has properties x, y, z — got '${args.property}'`
        );
      }
      return;
    }

    // Multi-instance names (animation__spin, sound__horn) validate against
    // the base component's definition — the instance need not exist yet.
    const baseName = componentName.split('__')[0];
    const component =
      entity.components?.[componentName] ??
      AFRAME.components[componentName] ??
      AFRAME.components[baseName];

    // Plain attributes, attributes the entity already carries, and primitive
    // attribute mappings (color on <a-box>, src on <a-image>) pass through.
    if (
      !component &&
      !['id', 'class', 'mixin'].includes(componentName) &&
      !componentName.startsWith('data-') &&
      !entity.hasAttribute(componentName) &&
      !(entity.mappings && componentName in entity.mappings)
    ) {
      throw new Error(
        `Unknown component '${componentName}' — A-Frame would silently ignore this write. Check the entity's actual components in the scene state and use one of those (or the correct tool) instead.`
      );
    }
    if (component) {
      EntityUpdateCommand.validateProperty(componentName, component, args);
    }
    if (
      componentName === 'geometry' &&
      (!args.property || args.property === 'primitive')
    ) {
      assertKnownPrimitive(args.value, args.property);
    }
    checkCloneModelsWrite(componentName, args);
  }

  static validateProperty(componentName, component, args) {
    if (!args.property) return;
    if (component.isSingleProperty) {
      throw new Error(
        `Component '${componentName}' is single-property — omit 'property' and set 'value' directly`
      );
    }
    if (!component.schema?.[args.property]) {
      const valid = Object.keys(component.schema || {});
      throw new Error(
        `Component '${componentName}' has no property '${args.property}'. Valid properties: ${valid.slice(0, 40).join(', ') || '(none)'}`
      );
    }
  }

  constructor(editor, payload) {
    super(editor);

    this.type = 'entityupdate';
    this.name = 'Update Entity';
    this.updatable = true;

    const entity = payload.entity;
    if (!entity.id) {
      entity.id = createUniqueId();
    }
    this.entityId = entity.id;
    this.component = payload.component;
    this.property = payload.property ?? '';
    this.noSelectEntity = payload.noSelectEntity ?? false;
    this.onEntityUpdate = payload.onEntityUpdate;

    const component =
      entity.components[payload.component] ??
      AFRAME.components[payload.component];
    // First try to get `entity.components[payload.component]` to have the dynamic schema, and fallback to `AFRAME.components[payload.component]` if not found.
    // This is to properly stringify some properties that uses for example vec2 or vec3 on material component.
    // This is important to fallback to `AFRAME.components[payload.component]` for primitive components position rotation and scale
    // that may not have been created initially on the entity.
    if (component) {
      if (payload.property) {
        if (component.schema[payload.property]) {
          const schemaProperty = component.schema[payload.property];
          const isSelectorType =
            schemaProperty.type === 'selector' ||
            schemaProperty.type === 'selectorAll';
          this.newValue =
            payload.value === null
              ? null
              : isSelectorType
                ? payload.value
                : schemaProperty.stringify(payload.value);
          this.oldValue = isSelectorType
            ? (entity.getDOMAttribute(payload.component)?.[payload.property] ??
              '')
            : schemaProperty.stringify(
                entity.getAttribute(payload.component)[payload.property]
              );
        } else {
          // Just in case dynamic schema is not properly updated and we set an unknown property. I don't think this should happen.
          this.newValue = payload.value;
          this.oldValue = entity.getAttribute(payload.component)[
            payload.property
          ];
        }
        if (this.editor.config.debugUndoRedo) {
          console.log(
            'entityupdate property',
            this.component,
            this.property,
            this.oldValue,
            this.newValue
          );
        }
      } else {
        this.newValue =
          payload.value === null
            ? null
            : component.isSingleProperty
              ? component.schema.stringify(payload.value)
              : payload.value;
        this.oldValue = component.isSingleProperty
          ? component.schema.stringify(entity.getAttribute(payload.component))
          : structuredClone(entity.getDOMAttribute(payload.component));
        if (this.editor.config.debugUndoRedo) {
          console.log(
            'entityupdate component',
            this.component,
            this.oldValue,
            this.newValue
          );
        }
      }
    } else {
      // id, class, mixin, data attributes
      this.newValue = payload.value;
      this.oldValue = entity.getAttribute(this.component);
      if (this.editor.config.debugUndoRedo) {
        console.log(
          'entityupdate attribute',
          this.component,
          this.oldValue,
          this.newValue
        );
      }
    }

    // For position/rotation/scale, getAttribute returns the live object3D
    // values, so the oldValue captured above is wrong for callers that
    // mutate the object before executing the command (the transform gizmo).
    // Such callers pass the true pre-change value explicitly.
    if (payload.oldValue !== undefined) {
      this.oldValue = payload.oldValue;
    }
  }

  execute(nextCommandCallback) {
    const entity = document.getElementById(this.entityId);
    if (entity) {
      if (
        this.editor.selectedEntity &&
        this.editor.selectedEntity !== entity &&
        !this.noSelectEntity
      ) {
        // If the selected entity is not the entity we are undoing, select the entity.
        this.editor.selectEntity(entity);
      }

      if (this.editor.config.debugUndoRedo) {
        console.log(
          'execute',
          entity,
          this.component,
          this.property,
          this.newValue
        );
      }

      // If we set a single mixin, remove the current mixin first so that it removes the gltf-model
      // component, then set the new mixin that will load a new gltf model.
      // If we don't remove first, sometimes a newly selected model won't load.
      if (
        this.component === 'mixin' &&
        this.newValue &&
        this.newValue.indexOf(' ') === -1
      ) {
        entity.setAttribute('mixin', '');
      }
      updateEntity(entity, this.component, this.property, this.newValue);
      if (this.component === 'id') {
        this.entityId = this.newValue;
      }
      this.onEntityUpdate?.(entity);
      nextCommandCallback?.(entity);
    }
  }

  undo(nextCommandCallback) {
    const entity = document.getElementById(this.entityId);
    if (entity) {
      if (
        this.editor.selectedEntity &&
        this.editor.selectedEntity !== entity &&
        !this.noSelectEntity
      ) {
        // If the selected entity is not the entity we are undoing, select the entity.
        this.editor.selectEntity(entity);
      }
      if (
        this.component === 'mixin' &&
        this.oldValue &&
        this.oldValue.indexOf(' ') === -1
      ) {
        entity.setAttribute('mixin', '');
      }
      if (this.editor.config.debugUndoRedo) {
        console.log(
          'undo',
          entity,
          this.component,
          this.property,
          this.oldValue
        );
      }
      updateEntity(entity, this.component, this.property, this.oldValue);
      if (this.component === 'id') {
        this.entityId = this.oldValue;
      }
      this.onEntityUpdate?.(entity);
      nextCommandCallback?.(entity);
    }
  }

  update(command) {
    if (this.editor.config.debugUndoRedo) {
      console.log('update', command);
    }
    this.newValue = command.newValue;
  }
}

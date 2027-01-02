import { parseStory } from './tested/story-model.js';
import useStore from './store';
import { registerEntityBounds } from './model-bounds.js';
import {
  resolveSavedCameraStates,
  hasViewerStart,
  DEFAULT_FOV_DEGREES
} from './tested/scene-camera-pose';
import { createUniqueId } from './editor/lib/entity';
import { beginBatching, BATCHING_ENABLED } from './batch-models';
import { decodeCameraStateFromParam } from './editor/lib/cameraUtils';
import JSONCrush from 'jsoncrush';
import {
  DEFLATE_HASH_PREFIX,
  decodeSceneHash
} from './tested/scene-hash-codec.js';
import {
  migrateSegmentLevelToElevation,
  migrateSegmentBuildingType,
  migrateSegmentHatchedSurface,
  migratePedestriansDirection,
  migrateShowBuildingsFlag
} from './tested/street-segment-utils';
import { isStreetmixURL } from './tested/streetmix-utils.js';
import { wrapDataUris } from './tested/wrap-data-uris.js';
import { unknownSavedGeometry } from './tested/geometry-primitives.js';
import { migrateMeasureLinesToShapes } from './tested/migrate-measure-lines';
import { migrateImplicitStreetAlign } from './tested/migrate-street-align';
import { migrateLegacyStreetmixLoader } from './tested/migrate-legacy-streetmix-loader';
import {
  describeConformedItems,
  conformToKindLimits
} from './tested/group-pose';
import { readMixinPose } from './editor/lib/groups/groupLevel.js';
import { isProjectPassHash, isRedeemHash } from './tested/project-pass-link.js';
import { isInviteHash } from './tested/org-invite-link.js';
import {
  getSceneIdFromPathname,
  getSceneIdFromHash,
  scenePath,
  upgradedSceneUrlFromHash
} from './tested/scene-url-utils';
import { sceneJsonBaseURL } from './shared/utils/emulators.js';
import { formatSharedMessage } from './shared/i18n/sharedMessages.js';

/* global AFRAME, Node */
// Components removed alongside the legacy viewer mode. Stripped from
// saved-scene data on load so old scenes still open; re-save drops them.
const LEGACY_STRIPPED_COMPONENTS = [
  'viewer-mode',
  'cursor-teleport',
  'movement-controls',
  'look-controls',
  'hand-controls',
  'blink-controls'
];
window.STREET = {};
var assetsUrl;
STREET.utils = {};
STREET.store = useStore;
function getSceneUuidFromURL() {
  // Path form (/scenes/UUID) is canonical; legacy hash form (#/scenes/UUID)
  // is still honored forever (#1970).
  return (
    getSceneIdFromPathname(window.location.pathname) ||
    getSceneIdFromHash(window.location.hash)
  );
}

function getCurrentSceneId() {
  // AFRAME.scenes[0] can be undefined when this runs before the scene attaches
  // or after it's torn down (e.g. the beforeunload handler on fast nav-away).
  const scene = AFRAME.scenes[0];
  let currentSceneId = scene?.getAttribute('metadata')?.sceneId;
  // console.log('currentSceneId from scene metadata', currentSceneId);
  const urlSceneId = getSceneUuidFromURL();
  // console.log('urlSceneId', urlSceneId);
  if (!currentSceneId) {
    // console.log('no currentSceneId from state');
    if (urlSceneId) {
      currentSceneId = urlSceneId;
      // console.log('setting currentSceneId to urlSceneId');
    }
  }
  return currentSceneId;
}
STREET.utils.getCurrentSceneId = getCurrentSceneId;

function getAuthorId() {
  // Same guard as getCurrentSceneId: AFRAME.scenes[0] can be undefined during
  // teardown/before attach, and this runs right after it in the beforeunload handler.
  return AFRAME.scenes[0]?.getAttribute('metadata')?.authorId;
}
STREET.utils.getAuthorId = getAuthorId;

/*
Takes one or more elements (from a DOM queryselector call)
and returns a Javascript object
*/
function convertDOMElToObject(entity) {
  const data = [];
  const environmentElement = document.querySelector('#environment');
  const referenceEntities = document.querySelector('#reference-layers');
  const sceneEntities = [entity, environmentElement, referenceEntities];

  // get assets url address
  assetsUrl = document.querySelector('street-assets').getAttribute('url');

  // First process the main entities
  for (const entry of sceneEntities) {
    const entityData = getElementData(entry);
    if (entityData) {
      // visible is never persisted for the User Layers root: a saved
      // visible:false blanks every scene load (see createEntities).
      if (entityData.id === 'street-container' && entityData.components) {
        delete entityData.components.visible;
      }
      data.push(entityData);
    }
  }

  const storeState = useStore.getState();

  return {
    title: storeState.sceneTitle,
    version: '0.5.6',
    data: data,
    memory: {}
  };
}
STREET.utils.convertDOMElToObject = convertDOMElToObject;

function getElementData(entity, options = {}) {
  if (
    !entity.isEntity ||
    (entity.classList.contains('autocreated') && !options.includeAutocreated) ||
    (entity.hasAttribute('data-temporary-file') && !options.includeTemporary)
  ) {
    // autocreated entities are procedural output (regenerated on load from
    // their generator component's config) and are skipped on save. Callers
    // that need the rendered output itself — like convert-to-shapes, which
    // bakes a managed street into plain entities — pass includeAutocreated.
    // data-temporary-file marks an in-flight or local-only asset upload
    // (a gltf-model/src pointing at a transient blob: URL). Skipping these
    // honors the design brief's "Local only — will not persist" guarantee.
    // The marker is removed by uploadAndPlaceAsset.js once the cloud URL
    // is wired up. Moving an entity in the layer panel recreates it from this
    // data, so that caller passes includeTemporary to keep a pending upload
    // (and its marker) through the move.
    return;
  }
  // node id's that should save without child nodes. #reference-layers saves
  // its children: data layers (geo-layer entities, #2090) live there, while
  // the map layers street-geo builds are autocreated and skipped above.
  const skipChildrenNodes = ['environment'];
  const elementTree = getAttributes(entity, options);
  const children = entity.childNodes;
  if (children.length && !skipChildrenNodes.includes(elementTree.id)) {
    const savedChildren = [];
    for (const child of children) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        const elementData = getElementData(child, options);
        if (elementData) savedChildren.push(elementData);
      }
    }
    if (savedChildren.length > 0) elementTree['children'] = savedChildren;
  }
  return elementTree;
}
STREET.utils.getElementData = getElementData;

function getAttributes(entity, options = {}) {
  const elemObj = {};

  const tagName = entity.tagName.toLowerCase();
  if (tagName !== 'a-entity') {
    elemObj['element'] = tagName;
  }

  if (entity.id) {
    elemObj['id'] = entity.id;
  }
  if (entity.className) {
    // convert from DOMTokenList to Array
    elemObj['class'] = Array.from(entity.classList);
  }
  if (entity.getAttribute('mixin')) {
    elemObj['mixin'] = entity.getAttribute('mixin');
  }
  if (entity.getAttribute('data-layer-name')) {
    elemObj['data-layer-name'] = entity.getAttribute('data-layer-name');
  }
  // Persistent cloud-asset identity. Other asset metadata (size, original
  // filename, etc.) lives in Firestore at users/{ownerUid}/assets/{assetId}
  // and is fetched on demand — only the identity pair is persisted in the scene.
  if (entity.getAttribute('data-asset-id')) {
    elemObj['data-asset-id'] = entity.getAttribute('data-asset-id');
  }
  if (entity.getAttribute('data-asset-owner-uid')) {
    elemObj['data-asset-owner-uid'] = entity.getAttribute(
      'data-asset-owner-uid'
    );
  }
  if (options.includeTemporary && entity.hasAttribute('data-temporary-file')) {
    elemObj['data-temporary-file'] = entity.getAttribute('data-temporary-file');
  }
  const entityComponents = entity.components;

  if (entityComponents) {
    // A street-segment's geometry and material are derived output: the
    // component regenerates both from its own data on every init/update, and
    // a pathed street's segments carry the `street-ribbon` primitive, which
    // only exists in builds that register it. Persisting them would freeze a
    // recomputed schema into the saved contract and make any bundle without
    // the ribbon geometry throw at load (A-Frame's geometry component throws
    // on an unknown primitive). Skip them on save: the segment rebuilds
    // either way. Convert-to-shapes is the one caller that wants the rendered
    // surface itself, and it already asks for that via includeAutocreated.
    const ownsMesh =
      Boolean(entityComponents['street-segment']) &&
      !options.includeAutocreated;
    const skipComponents = ownsMesh ? ['geometry', 'material'] : [];

    const geometryAttr = !ownsMesh && entity.getAttribute('geometry');
    if (geometryAttr && geometryAttr.primitive) {
      elemObj['primitive'] = geometryAttr.primitive;
    }

    elemObj['components'] = {};
    // A shape that could not be drawn on load keeps its saved geometry, unless
    // it has been given another since.
    const { unknownGeometry } = entity;
    if (unknownGeometry && !ownsMesh && !entityComponents.geometry) {
      elemObj['primitive'] = unknownGeometry.primitive;
      if (unknownGeometry.geometry) {
        elemObj['components'].geometry = unknownGeometry.geometry;
      }
    }
    for (const componentName in entityComponents) {
      if (skipComponents.includes(componentName)) continue;
      const modifiedProperty = getModifiedProperty(entity, componentName);
      if (
        componentName === 'street-align' &&
        entityComponents['managed-street']
      ) {
        // Always explicit (#1863): alignment decides where a street sits
        // relative to its origin, and the length default has already changed
        // once. Writing every value keeps the file self-describing, and lets
        // migrateImplicitStreetAlign read "no length" as a pre-flip file.
        elemObj['components'][componentName] = toPropString({
          ...entityComponents[componentName].data
        });
        continue;
      }
      if (modifiedProperty !== null) {
        if (isEmptyObject(modifiedProperty)) {
          elemObj['components'][componentName] = '';
        } else {
          elemObj['components'][componentName] = toPropString(modifiedProperty);
        }
      }
    }
  }
  return elemObj;
}

function toPropString(propData) {
  if (
    typeof propData === 'string' ||
    typeof propData === 'number' ||
    typeof propData === 'boolean' ||
    Array.isArray(propData)
  ) {
    return propData.toString();
  }
  if (
    propData.isVector3 ||
    propData.isVector2 ||
    propData.isVector4 ||
    (propData.hasOwnProperty('x') && propData.hasOwnProperty('y')) // eslint-disable-line
  ) {
    // Six decimals (a micrometre, a millionth of a degree) is far below what
    // anyone can see, and drops float noise like 22.620000000000005.
    const round = (v) =>
      typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v;
    const { x, y, z, w } = propData;
    return AFRAME.utils.coordinates.stringify({
      x: round(x),
      y: round(y),
      ...(z !== undefined && { z: round(z) }),
      ...(w !== undefined && { w: round(w) })
    });
  }
  if (typeof propData === 'object') {
    return Object.entries(propData)
      .map(([key, value]) => {
        if (key === 'src') {
          // checking to ensure the object's src value is correctly stored
          if (value.src && !value.src.includes(assetsUrl)) {
            // asset came from external sources. So need to save it src value if it has
            return `${key}: ${value.src}`;
          } else if (value.id) {
            // asset came from 3dstreet. So it has id for link to it
            return `${key}: #${value.id}`;
          } else {
            return `${key}: ${value}`;
          }
        } else {
          return `${key}: ${toPropString(value)}`;
        }
      })
      .join('; ');
  }
}

function isSingleProperty(schema) {
  return AFRAME.schema.isSingleProperty(schema);
}

function isEmptyObject(object) {
  return (
    typeof object === 'object' &&
    !Array.isArray(object) &&
    object !== null &&
    Object.keys(object).length === 0
  );
}

// a list of component:value pairs to exclude from the JSON string.
// * - remove component with any value
// "propName": {"attribute": "..."} - remove attribute from component
const removeProps = {
  src: {},
  normalMap: {},
  'set-loader-from-hash': '*',
  'create-from-json': '*',
  street: { JSON: '*' }
};
// a list of component_name:new_component_name pairs to rename in JSON string
const renameProps = {};

function filterJSONstreet(streetJSON) {
  function removeValueCheck(removeVal, value) {
    if (AFRAME.utils.deepEqual(removeVal, value) || removeVal === '*') {
      return true;
    }
    return undefined;
  }

  let stringJSON = JSON.stringify(streetJSON, function replacer(key, value) {
    // Preserve memory data
    if (key === 'memory') {
      return value;
    }

    let compAttributes;
    for (var removeKey in removeProps) {
      // check for removing components
      if (key === removeKey) {
        compAttributes = AFRAME.utils.styleParser.parse(value);
        const removeVal = removeProps[removeKey];
        // check for deleting component's attribute
        if (!isEmptyObject(removeVal)) {
          // remove attribute in component
          const attrNames = Object.keys(removeVal);
          for (var attrName of attrNames) {
            const attrVal = removeVal[attrName];
            if (
              Object.prototype.hasOwnProperty.call(compAttributes, attrName) &&
              removeValueCheck(attrVal, compAttributes[attrName])
            ) {
              delete compAttributes[attrName];
            }
          }
        }
        // for other cases
        if (removeValueCheck(removeVal, value)) {
          return undefined;
        }
      }
    }

    return compAttributes || value;
  });
  // rename components
  for (var renameKey in renameProps) {
    const reKey = new RegExp(`"${renameKey}":`, 'g');
    stringJSON = stringJSON.replaceAll(reKey, `"${renameProps[renameKey]}":`);
  }
  return stringJSON;
}

STREET.utils.filterJSONstreet = filterJSONstreet;

/**
 * function from 3dstreet-editor/src/lib/entity.js
 * Gets the value for a component or component's property coming from mixins of
 * an element.
 *
 * If the component or component's property is not provided by mixins, the
 * functions will return `undefined`.
 *
 * @param {Component} component      Component to be found.
 * @param {string}    [propertyName] If provided, component's property to be
 *                                   found.
 * @param {Element}   source         Element owning the component.
 * @return                           The value of the component or components'
 *                                   property coming from mixins of the source.
 */
function getMixedValue(component, propertyName, source) {
  var value;
  // toReversed: `reverse()` would flip the entity's own mixin list in place
  // on every serialized component (mixin precedence alternating per call).
  var reversedMixins = source.mixinEls.toReversed();
  for (var i = 0; value === undefined && i < reversedMixins.length; i++) {
    var mixin = reversedMixins[i];
    /* eslint-disable-next-line no-prototype-builtins */
    if (mixin.attributes.hasOwnProperty(component.name)) {
      if (!propertyName) {
        value = mixin.getAttribute(component.name);
      } else {
        value = mixin.getAttribute(component.name)[propertyName];
      }
    }
  }
  return [component.name, value];
}

function shallowEqual(object1, object2) {
  if (
    (typeof object1 === 'string' && typeof object2 === 'string') ||
    (typeof object1 === 'number' && typeof object2 === 'number')
  ) {
    return object1 === object2;
  }
  const keys1 = Object.keys(object1);
  const keys2 = Object.keys(object2);

  if (keys1.length !== keys2.length) {
    return false;
  }

  for (const key of keys1) {
    if (object1[key] !== object2[key]) {
      return false;
    }
  }

  return true;
}

function getModifiedProperty(entity, componentName) {
  const data = AFRAME.utils.entity.getComponentProperty(entity, componentName);

  // if it is element's attribute
  if (!entity.components[componentName]) {
    if (!['id', 'class', 'tag', 'mixin'].includes(componentName)) {
      return data;
    } else {
      return null;
    }
  }

  const defaultData = entity.components[componentName].schema;

  // component's data, that exists in the element's mixin
  const [mixinCompName, mixinsData] = getMixedValue(
    entity.components[componentName],
    null,
    entity
  );

  const mixinSkipProps = [
    'src',
    'atlas-uvs',
    'gltf-model',
    'gltf-part',
    'shadow'
  ];
  if (mixinsData && mixinSkipProps.includes(mixinCompName)) {
    // skip properties, if they exists in element's mixin
    return null;
  }
  // If its single-property like position, rotation, etc
  if (isSingleProperty(defaultData)) {
    const defaultValue = defaultData.default;
    const currentValue = data;
    if (mixinsData && shallowEqual(mixinsData, currentValue)) {
      // property will be get from mixin
      return null;
    }

    if ((currentValue || defaultValue) && currentValue !== defaultValue) {
      return data;
    }
  }
  const diff = {};
  for (const key in data) {
    // in case the property value is not in schema, but needs to be saved
    const defaultValue = defaultData[key] ? defaultData[key].default : '';
    const currentValue = data[key];

    if (
      mixinsData &&
      mixinsData[key] &&
      shallowEqual(mixinsData[key], data[key])
    ) {
      continue;
    }
    // Persist both fields even at their defaults so a future recommendation
    // change cannot silently switch a saved scene to another imagery source.
    if (
      componentName === 'street-geo' &&
      (key === 'basemapStyle' || key === 'basemapProvider')
    ) {
      diff[key] = currentValue;
      continue;
    }
    // Some parameters could be null and '' like mergeTo
    if (
      (currentValue || defaultValue) &&
      !AFRAME.utils.deepEqual(currentValue, defaultValue)
    ) {
      diff[key] = data[key];
    }
  }
  return diff;
}

// Legacy flattening migration (#1476): street-geo used to reference a single
// flattening shape entity by id (`flatteningShape`); flattening volumes are
// now declared per-entity via geo-flatten components. Move the reference onto
// the target entity as a mesh-mode geo-flatten (preserving the legacy
// flatten-onto-the-box behavior) and drop the deprecated property so a
// re-save writes only the new form. Runs as a pre-pass because the street-geo
// entity (reference-layers) and the shape live in different subtrees.
function migrateLegacyFlatteningShape(entitiesData) {
  let targetId = null;
  for (const entityData of entitiesData) {
    const components = entityData?.components;
    const geoVal = components?.['street-geo'];
    if (!geoVal) continue;
    const isString = typeof geoVal === 'string';
    const parsed = isString ? AFRAME.utils.styleParser.parse(geoVal) : geoVal;
    if (!parsed || typeof parsed !== 'object') continue;
    // 'create-default' was a transient sentinel the old UI could leave behind.
    if (parsed.flatteningShape && parsed.flatteningShape !== 'create-default') {
      targetId = parsed.flatteningShape;
    }
    delete parsed.flatteningShape;
    if (isString) {
      components['street-geo'] = AFRAME.utils.styleParser.stringify(parsed);
    }
  }
  if (!targetId) return;

  const attachToTarget = (nodes) => {
    for (const node of nodes) {
      if (!node || typeof node !== 'object') continue;
      if (node.id === targetId) {
        node.components = node.components || {};
        if (!node.components['geo-flatten']) {
          node.components['geo-flatten'] = 'mode: mesh';
        }
        return true;
      }
      if (Array.isArray(node.children) && attachToTarget(node.children)) {
        return true;
      }
    }
    return false;
  };
  attachToTarget(entitiesData);
}

// A scene with a saved story (docs/shots.md) opens at its first shot.
const isConverted = (entitiesData) =>
  entitiesData.some((e) => parseStory(e?.components?.shots));

/**
 * Legacy start pose → Starting View entity. Before the Starting View
 * existed, set-thumbnail pinned the opening view through the default
 * snapshot's camera state. There is now exactly one place a start pose
 * lives, so a saved scene with a default-snapshot pose and no
 * `viewer-start` entity gets one synthesized (top-level, at that pose)
 * before its entities are created. Idempotent: the entity is saved with
 * the scene on the next save and the check finds it from then on. The
 * snapshot's cameraState itself is left alone (the gallery's "fly to this
 * view" still reads it).
 *
 * Runs once per scene: `memory.viewerStartMigrated` (written on every save
 * once the scene has, or has had, a Starting View entity) says the entity
 * owns the start pose from then on, so deleting the entity and saving is a
 * durable off switch and the snapshot pose is not resurrected on the next
 * load. A scene with a saved story never gets one. The store mirrors the
 * flag for the save path.
 */
function migrateDefaultSnapshotToViewerStart(entitiesData, memory) {
  const owned =
    !!memory?.viewerStartMigrated ||
    (Array.isArray(entitiesData) &&
      (hasViewerStart(entitiesData) || isConverted(entitiesData)));
  useStore.setState({ viewerStartMigrated: owned });
  if (owned || !Array.isArray(entitiesData)) return;
  const { legacyStartCameraState: state } = resolveSavedCameraStates(memory);
  if (!state || !state.position) return;
  useStore.setState({ viewerStartMigrated: true });
  const rot = state.rotation || {};
  // Saved rotations are radians applied as XYZ (see applyCameraState /
  // the fly-in's scratch camera); A-Frame rotation is degrees, YXZ.
  const quaternion = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(rot.x || 0, rot.y || 0, rot.z || 0, 'XYZ')
  );
  const euler = new THREE.Euler().setFromQuaternion(quaternion, 'YXZ');
  const deg = THREE.MathUtils.radToDeg;
  // Saved data's top level holds the scene's direct children; user layers
  // live under the street-container entry. The Starting View is a user
  // layer (pinned to the top of the list, saved with the scene), so it
  // goes there; a file with no container entry falls back to top level.
  const container = entitiesData.find((e) => e && e.id === 'street-container');
  const target = container
    ? (container.children = container.children || [])
    : entitiesData;
  target.push({
    element: 'a-entity',
    components: {
      position: {
        x: state.position.x || 0,
        y: state.position.y || 0,
        z: state.position.z || 0
      },
      rotation: { x: deg(euler.x), y: deg(euler.y), z: deg(euler.z) },
      'viewer-start': { fov: state.zoom || DEFAULT_FOV_DEGREES },
      'data-layer-name': 'Starting View'
    }
  });
  console.log(
    '[migration] default snapshot pose → Starting View entity (viewer-start)'
  );
}
STREET.utils.migrateDefaultSnapshotToViewerStart =
  migrateDefaultSnapshotToViewerStart;

function createEntities(entitiesData, parentEl) {
  const sceneElement = document.querySelector('a-scene');
  const removeEntities = ['environment', 'reference-layers'];
  migrateLegacyFlatteningShape(entitiesData);
  migrateMeasureLinesToShapes(entitiesData);
  migrateImplicitStreetAlign(entitiesData);
  // After the street-align pass, so a converted street gets the schema
  // alignment (as the Convert to managed street command does), and before
  // conformToKindLimits, which drops the scale a managed street never has.
  const legacyStreets = migrateLegacyStreetmixLoader(entitiesData);
  if (legacyStreets.converted || legacyStreets.synchronized) {
    console.log('[migration] legacy streetmix-loader streets', legacyStreets);
  }
  // Unlike the migrations above, this one discards part of a saved transform
  // (the tilt or scale an item's kind forbids), so it says so. It runs after
  // the ruler migration, which turns an old ruler into a shape.
  const conformed = conformToKindLimits(entitiesData, {
    mixinPose: readMixinPose
  });
  if (conformed.length) console.warn(describeConformedItems(conformed));
  // Arm batching before any entity is minted below; batchModels runs on the "newScene"
  // event emitted after this createEntities pass. See beginBatching for the state model.
  if (BATCHING_ENABLED) {
    beginBatching(sceneElement);
  }
  for (const entityData of entitiesData) {
    // Legacy street-geo migrations, applied to the saved data before the
    // entity is minted so the component (and any open editor panel) only
    // ever sees migrated values.
    const components = entityData.components;
    const geoVal = components?.['street-geo'];
    if (geoVal) {
      const isString = typeof geoVal === 'string';
      const parsed = isString ? AFRAME.utils.styleParser.parse(geoVal) : geoVal;
      if (parsed && typeof parsed === 'object') {
        // The layer's visibility used to be toggled via the entity's
        // `visible` attribute. The new sidepanel exposes this through the
        // map type ("No Map" = off), so convert any hidden geo entity into
        // the equivalent maps:none state.
        if (components.visible === false || components.visible === 'false') {
          parsed.maps = 'none';
          delete components.visible;
        }
        // blendingEnabled/blendMode presets → opacity (#1738). Only google3d
        // ever rendered blending, but switching map type never reset the
        // flag, so scenes saved on other map types can carry a stale
        // blendingEnabled:true — those migrate to the (default) full
        // opacity. The non-opacity modes (Darker/Lighter) were broken in
        // practice and are dropped.
        if (
          parsed.blendingEnabled === true ||
          parsed.blendingEnabled === 'true'
        ) {
          if (
            (parsed.maps ?? 'google3d') === 'google3d' &&
            parsed.opacity === undefined
          ) {
            parsed.opacity =
              {
                '30% Opacity': 30,
                '60% Opacity': 60
              }[parsed.blendMode ?? '30% Opacity'] ?? 100;
          }
        }
        delete parsed.blendingEnabled;
        delete parsed.blendMode;
        // The single-plane mapbox2d layer was replaced by the tiled 2D
        // basemap (#1962 step C); scenes saved on it load (and re-save) as
        // the equivalent tiles2d map type.
        if (parsed.maps === 'mapbox2d') {
          parsed.maps = 'tiles2d';
        }
        // Earlier saves omitted MapTiler and hybrid as schema defaults.
        if (
          parsed.maps === 'tiles2d' ||
          parsed.basemapProvider ||
          parsed.basemapStyle
        ) {
          parsed.basemapProvider ??= 'maptiler';
          parsed.basemapStyle ??= ['arcgis', 'google'].includes(
            parsed.basemapProvider
          )
            ? 'satellite'
            : 'hybrid';
        }
        if (isString) {
          components['street-geo'] = AFRAME.utils.styleParser.stringify(parsed);
        }
      }
    }

    // Never apply a saved visible:false to the User Layers root. Some older
    // scenes were saved with it (an old UI exposed an eye toggle on the
    // container), which blanks the whole scene on load; and because the
    // singleton #street-container element is reused across loads, it then
    // blanks every scene loaded after it in the same session. Container
    // visibility is session UI state, not scene data: ignored here, stripped
    // on save (convertDOMElToObject), healed by newScene (street-utils.js).
    if (entityData.id === 'street-container' && components) {
      delete components.visible;
    }

    const sceneChildElement = document.getElementById(entityData.id);
    if (sceneChildElement) {
      if (removeEntities.includes(entityData.id)) {
        // remove existing elements from scene
        sceneChildElement.remove();
      } else {
        // or save link to the element
        entityData.entityElement = sceneChildElement;
      }
    }

    const entity = createEntityFromObj(entityData, sceneElement);
    // The marker is not saved: without it, a selected geospatial layer would
    // get a gizmo that moves the whole map.
    if (removeEntities.includes(entityData.id)) {
      entity.setAttribute('data-no-transform', '');
    }
  }
}

STREET.utils.createEntities = createEntities;

/**
 * Apply a saved camera state to the current scene camera
 * @param {Object} cameraState - Camera state object with position, rotation, and zoom
 */
function applyCameraState(cameraState) {
  if (!cameraState) return;

  const camera = AFRAME.scenes[0].camera;
  if (!camera) {
    console.error('[STREET.utils.applyCameraState] No camera found in scene');
    return;
  }

  // Set position
  if (cameraState.position) {
    camera.position.set(
      cameraState.position.x,
      cameraState.position.y,
      cameraState.position.z
    );
  }

  // Set rotation
  if (cameraState.rotation) {
    camera.rotation.set(
      cameraState.rotation.x,
      cameraState.rotation.y,
      cameraState.rotation.z
    );
  }

  // Set zoom/FOV if applicable
  if (cameraState.zoom && camera.fov !== undefined) {
    camera.fov = cameraState.zoom;
    camera.updateProjectionMatrix();
  }

  // Update camera
  camera.updateMatrixWorld();

  console.log(
    '[STREET.utils.applyCameraState] Camera state applied:',
    cameraState
  );
}

STREET.utils.applyCameraState = applyCameraState;

/*
Add a new entity with a list of components and children (if exists)
 * @param {object} entityData Entity definition to add:
 *   {
 *    element: String ('a-entity' for Example),
 *    id: String,
 *    class: {Array} of element classes,
 *    mixin: String,
 *    children: {Array} of entities,
 *    components: {geometry: 'primitive:box', ...}
 *   }
 * @param {Element} parentEl the parent element to which the Entity will be added
 * @return {Element} Entity created
*/
function createEntityFromObj(entityData, parentEl, beforeEl) {
  // Strip legacy viewer-mode / WebXR components from a saved cameraRig
  // entry. These were removed from the codebase along with the legacy
  // viewer mode; ignoring them here lets old scenes load cleanly and
  // re-save without the attrs. Scoped to the cameraRig — the only entity
  // legacy saves wrote them to — so a user-authored entity carrying e.g.
  // look-controls is not silently stripped on load/reparent/paste.
  if (entityData.id === 'cameraRig' && entityData.components) {
    for (const legacy of LEGACY_STRIPPED_COMPONENTS) {
      if (legacy in entityData.components) {
        delete entityData.components[legacy];
      }
    }
  }
  // A saved cameraRig entry (legacy scenes stored one, typically carrying
  // only the now-stripped viewer-mode/controls) must never spawn a second
  // element: index.html already ships a static #cameraRig, and a duplicate id
  // would make querySelector('#cameraRig') — used by mode-manager for the
  // drive/WebXR camera handoff — bind to the wrong node. Reuse the existing
  // rig, applying any surviving components onto it rather than creating a
  // sibling.
  if (entityData.id === 'cameraRig') {
    const existingRig = document.querySelector('#cameraRig');
    if (existingRig) {
      if (entityData.components) {
        for (const [name, value] of Object.entries(entityData.components)) {
          existingRig.setAttribute(name, value);
        }
      }
      return existingRig;
    }
  }

  const tagName = entityData.element || 'a-entity';
  const entity = entityData.entityElement || document.createElement(tagName);

  if (!entity.parentEl && parentEl) {
    if (beforeEl) {
      parentEl.insertBefore(entity, beforeEl);
    } else {
      parentEl.appendChild(entity);
    }
  }

  // One shape this build cannot draw must not stop the rest of the scene from
  // loading. The entity stays, without a mesh, and saves its geometry back
  // unchanged (getAttributes).
  const unknownGeometry = unknownSavedGeometry(entityData);
  if (unknownGeometry) {
    console.warn(
      `[scene-load] Unknown geometry "${unknownGeometry.primitive}" on ${entityData.id || 'an entity'}: not drawn, kept for saving`
    );
    entity.unknownGeometry = unknownGeometry;
    delete entityData.components?.geometry;
  } else if (entityData['primitive']) {
    // define a primitive in advance to apply other primitive-specific geometry properties
    entity.setAttribute('geometry', 'primitive', entityData['primitive']);
  }

  // load this attributes in advance in right order to correctly apply other specific components
  for (const attr of ['geometry', 'material']) {
    if (entityData.components?.[attr]) {
      entity.setAttribute(attr, wrapDataUris(entityData.components[attr]));
      delete entityData.components[attr];
    }
  }

  if (entityData.id) {
    entity.setAttribute('id', entityData.id);
  }

  if (entityData.class) {
    entity.classList.add(...entityData.class);
  }

  if (entityData['data-layer-name']) {
    entity.setAttribute('data-layer-name', entityData['data-layer-name']);
  }

  if (entityData['data-asset-id']) {
    entity.setAttribute('data-asset-id', entityData['data-asset-id']);
  }
  if (entityData['data-asset-owner-uid']) {
    entity.setAttribute(
      'data-asset-owner-uid',
      entityData['data-asset-owner-uid']
    );
  }
  // Only present in data serialized with includeTemporary (a pending upload
  // being moved); a saved scene never carries it.
  if (entityData['data-temporary-file'] !== undefined) {
    entity.setAttribute(
      'data-temporary-file',
      entityData['data-temporary-file']
    );
  }

  // Migrate legacy saved scenes:
  // - street-segment used to store its vertical offset as an integer `level`
  //   (1 level == 0.15m curb height); the current schema only knows metric
  //   `elevation`. Without this conversion A-Frame drops the unknown property
  //   and raised segments (e.g. sidewalks) would load flush with the road.
  // - `type: building` was renamed to `type: boundary` (and the managed-street
  //   `showBuildings` toggle to `showBoundaries`).
  // - `surface: hatched` became a street-generated-striping treatment (#1728);
  //   the migration touches the whole components object because it also adds
  //   the striping component.
  if (entityData.components?.['street-segment']) {
    entityData.components['street-segment'] = migrateSegmentBuildingType(
      migrateSegmentLevelToElevation(entityData.components['street-segment'])
    );
    migrateSegmentHatchedSurface(entityData.components);
    // - street-generated-pedestrians lost its own `direction` (walks in the
    //   segment direction instead).
    migratePedestriansDirection(entityData.components);
  }
  if (entityData.components?.['managed-street']) {
    entityData.components['managed-street'] = migrateShowBuildingsFlag(
      entityData.components['managed-street']
    );
  }

  for (const attr in entityData.components) {
    entity.setAttribute(attr, wrapDataUris(entityData.components[attr]));
  }

  if (entityData.mixin) {
    entity.setAttribute('mixin', entityData.mixin);
  }

  if (entityData.children) {
    for (const childEntityData of entityData.children) {
      createEntityFromObj(childEntityData, entity);
    }
  }

  return entity;
}

STREET.utils.createEntityFromObj = createEntityFromObj;

/*
  Code imported from index.html, mix of save load utils and some ui functions
*/

AFRAME.registerComponent('metadata', {
  schema: {
    sceneId: { default: '' },
    authorId: { default: '' }
  },
  // The store's copies tell the editor UI when the open scene or its author
  // changes (a load, a save, a copy).
  update: function () {
    const { sceneId, authorId } = this.data;
    useStore.setState({ sceneId, authorId });
  }
});

AFRAME.registerComponent('set-loader-from-hash', {
  schema: {
    defaultURL: { type: 'string' }
  },
  init: function () {
    this.runOnce = false;
  },
  play: function () {
    // using play instead of init method so scene loads before setting its metadata component
    if (!this.runOnce) {
      this.runOnce = true;
      this.urlCameraState = null;
      // Canonical path-form cloud scene URL: /scenes/UUID (#1970). Query
      // params compose normally here, so the camera vantage deep link
      // (#1605) is a real ?camera= query param.
      const pathSceneId = getSceneIdFromPathname(window.location.pathname);
      if (pathSceneId) {
        this.urlCameraState = decodeCameraStateFromParam(
          new URLSearchParams(window.location.search).get('camera')
        );
        useStore
          .getState()
          .startLoadingScene(formatSharedMessage('sceneLoading'));
        console.log(
          '[set-loader-from-hash]',
          'Load 3DStreet scene from path URL',
          pathSceneId
        );
        this.fetchJSON(`${scenePath(pathSceneId)}.json`);
        return;
      }
      // get hash from window
      let streetURL = window.location.hash.substring(1);
      if (!streetURL) {
        return;
      }
      // Legacy hash scene link (#/scenes/UUID or #scenes/UUID.json,
      // optionally ?camera=… inside the hash). Old links in Discord/docs/
      // emails must keep working forever; they self-upgrade to the path form
      // so a copied URL is the server-visible one (#1970). Gated on the
      // prefix so a JSON-blob hash that merely mentions a scene URL can't
      // rewrite the address bar.
      if (streetURL.startsWith('/scenes/') || streetURL.startsWith('scenes/')) {
        const upgradedURL = upgradedSceneUrlFromHash(window.location);
        if (upgradedURL) {
          window.history.replaceState(null, '', upgradedURL);
        }
      }
      // Camera vantage deep link: #/scenes/UUID?camera=px,py,pz,rx,ry,rz,fov
      // (e.g. snapshot gallery "open scene at capture pose", #1605). Strip
      // the param before the path is used to build the fetch URL; the decoded
      // pose overrides the scene's default snapshot camera in fetchJSON.
      if (streetURL.startsWith('/scenes/') && streetURL.includes('?')) {
        const [hashScenePath, queryString] = streetURL.split('?');
        this.urlCameraState = decodeCameraStateFromParam(
          new URLSearchParams(queryString).get('camera')
        );
        streetURL = hashScenePath;
      }
      // `#mcp` (with optional `=PORT`) is the MCP relay auto-pair URL —
      // handled by AIChatPanel, not the scene loader. Without this bail,
      // the dispatcher would fall through to fetchJSON('mcp.json') below.
      if (/^mcp(=\d+)?$/.test(streetURL)) {
        return;
      }
      // `#asset:OWNER/ID` is an asset deep-link (e.g. from a "your splat is
      // ready" email), opened by AssetDeepLinkModal in React — NOT a scene to
      // load. Without this bail it falls through to the generic
      // fetchJSON('asset:….json') below and errors with "Could not fetch scene"
      // / "Could not connect to server."
      if (streetURL.startsWith('asset:')) {
        return;
      }
      // `#project-pass` opens the one-time Project Pass checkout,
      // `#redeem?code=` the pass-code redemption (#1922) and `#invite=` an
      // organization invitation (#1267), see store.firstModal; not a scene.
      if (
        isProjectPassHash(window.location.hash) ||
        isRedeemHash(window.location.hash) ||
        isInviteHash(window.location.hash)
      ) {
        return;
      }
      // Deflated scene JSON (links made by the retired Visitor
      // Build's "Open in 3DStreet", which people may have kept): same result as the crushed form
      // below, loaded as an unsaved draft, but fast to produce. Async: the
      // native decompression stream is.
      if (streetURL.startsWith(DEFLATE_HASH_PREFIX)) {
        const payload = window.location.hash.substring(
          1 + DEFLATE_HASH_PREFIX.length
        );
        decodeSceneHash(payload)
          .then((jsonStr) => {
            const jsonScene = JSON.parse(jsonStr);
            STREET.utils.newScene(true, false);
            STREET.utils.createElementsFromJSON(jsonScene, false);
          })
          .catch((err) => {
            console.error('[set-loader-from-hash] bad deflate payload:', err);
            // Localized toast in React (Main.jsx); this module has no intl.
            useStore.getState().setSceneLinkError(true);
          });
        return;
      }
      if (streetURL.startsWith('crushed-3dstreet-json:')) {
        const fragment = window.location.hash;
        const prefix = '#crushed-3dstreet-json:';
        let jsonStr = {};
        try {
          const substring = fragment.substring(prefix.length);
          jsonStr = JSONCrush.uncrush(decodeURIComponent(substring));
          let jsonScene = JSON.parse(jsonStr);
          console.log(
            '[set-loader-from-hash]',
            'crushed-3dstreet-json => jsonScene:',
            jsonScene
          );
          // parse the json string into a scene
          STREET.utils.newScene(true, false);
          STREET.utils.createElementsFromJSON(jsonScene, false);
        } catch (err) {
          console.error('Error parsing fragment:', err);
        }
        return;
      }
      if (streetURL.startsWith('managed-street-json:')) {
        // url.com/page#managed-street-json:{"data":"value"}
        const fragment = window.location.hash;
        const prefix = '#managed-street-json:';

        let jsonStr = {};
        try {
          const encodedJsonStr = fragment.substring(prefix.length);
          jsonStr = decodeURIComponent(encodedJsonStr);
        } catch (err) {
          console.error('Error parsing fragment:', err);
        }
        const definition = {
          components: {
            'managed-street': {
              sourceType: 'json-blob',
              sourceValue: jsonStr,
              synchronize: true
            }
          }
        };
        // use set timeout
        setTimeout(() => {
          AFRAME.INSPECTOR.execute('entitycreate', definition);
          // street notify
          STREET.notify.successMessage(
            formatSharedMessage('managedStreetLoadingFromUrl')
          );
        }, 1000);
        return;
      }
      if (
        process.env.NODE_ENV === 'development' &&
        streetURL.startsWith('fixture:')
      ) {
        // Dev/test convenience: load a local parity fixture by slug through the
        // managed-street importer, e.g. #fixture:protected-bikeway-parking-couplet
        // The dev server serves test/parity/fixtures/*.streetmix.json from root.
        // Gated to development builds — these fixtures are not deployed to prod.
        const slug = streetURL.substring('fixture:'.length);
        const fixtureURL = `${window.location.origin}/test/parity/fixtures/${slug}.streetmix.json`;
        const definition = {
          id: createUniqueId(),
          components: {
            'managed-street': {
              sourceType: 'streetmix-url',
              sourceValue: fixtureURL,
              synchronize: true
            }
          }
        };
        setTimeout(() => {
          AFRAME.INSPECTOR.execute('entitycreate', definition);
          STREET.notify.successMessage(
            formatSharedMessage('parityFixtureLoading', { slug })
          );
        }, 1000);
        return;
      }
      if (streetURL.startsWith('geojson:')) {
        // url.com/page#geojson:{"type":"FeatureCollection","features":[...]}
        const fragment = window.location.hash;
        const prefix = '#geojson:';

        let geoJsonStr = '';
        let geoJsonData = null;
        try {
          const encodedGeoJsonStr = fragment.substring(prefix.length);
          geoJsonStr = decodeURIComponent(encodedGeoJsonStr);
          geoJsonData = JSON.parse(geoJsonStr);
          console.log(
            '[set-loader-from-hash] Loading GeoJSON from URL hash:',
            geoJsonData
          );
        } catch (err) {
          console.error('Error parsing GeoJSON fragment:', err);
          STREET.notify.errorMessage(formatSharedMessage('geojsonInvalidJson'));
          return;
        }

        // Validate GeoJSON structure (similar to AppMenu validation)
        if (
          !geoJsonData.features ||
          !Array.isArray(geoJsonData.features) ||
          geoJsonData.features.length === 0
        ) {
          STREET.notify.errorMessage(formatSharedMessage('geojsonNoFeatures'));
          return;
        }

        // Filter for valid polygon features (same logic as AppMenu)
        const buildingFeatures = geoJsonData.features.filter((feature) => {
          if (!feature.properties) return false;
          if (
            !feature.geometry ||
            (feature.geometry.type !== 'Polygon' &&
              feature.geometry.type !== 'MultiPolygon')
          ) {
            return false;
          }
          return true;
        });

        if (buildingFeatures.length === 0) {
          STREET.notify.errorMessage(formatSharedMessage('geojsonNoPolygons'));
          return;
        }

        // Create cleaned GeoJSON with only valid features
        const cleanedGeoJSON = {
          ...geoJsonData,
          features: buildingFeatures
        };

        // Create GeoJSON entity (same logic as AppMenu)
        setTimeout(() => {
          let osmEntity = document.querySelector('[geojson]');
          if (!osmEntity) {
            osmEntity = document.createElement('a-entity');
            osmEntity.setAttribute('id', 'imported-geojson');
            osmEntity.setAttribute(
              'data-layer-name',
              'Imported GeoJSON Buildings'
            );
            // Rotate -90 degrees on Y axis to align with 3DStreet coordinate system (X+ north)
            osmEntity.setAttribute('rotation', '0 -90 0');
            // Add to user layers (street-container)
            document.querySelector('#street-container').appendChild(osmEntity);
          }

          // Set the geojson component with direct data
          osmEntity.setAttribute('geojson', {
            data: JSON.stringify(cleanedGeoJSON),
            lat: 0,
            lon: 0
          });

          STREET.notify.successMessage(
            formatSharedMessage('geojsonLoadedFromUrl', {
              count: buildingFeatures.length
            })
          );

          // Wait for GeoJSON component to calculate center, then open Geo Modal
          setTimeout(async () => {
            const geoJsonComponent = osmEntity.components.geojson;
            if (
              geoJsonComponent &&
              geoJsonComponent.data.lat !== 0 &&
              geoJsonComponent.data.lon !== 0
            ) {
              // Import setGeojsonImportData and setModal from store
              const { setGeojsonImportData, setModal } = useStore.getState();

              // Store coordinates for Geo Modal
              setGeojsonImportData({
                lat: geoJsonComponent.data.lat,
                lon: geoJsonComponent.data.lon,
                source: 'geojson-hash'
              });

              // Clear the hash to avoid "URI Too Long" errors in auth
              window.history.replaceState(
                null,
                '',
                window.location.pathname + window.location.search
              );

              // Open Geo Modal
              setModal('geo');
            }
          }, 200);
        }, 1000);
        return;
      }
      if (isStreetmixURL(streetURL)) {
        console.log(
          '[set-loader-from-hash]',
          'Create new Managed Street with Streetmix URL',
          streetURL
        );

        const definition = {
          id: createUniqueId(),
          components: {
            'managed-street': {
              sourceType: 'streetmix-url',
              sourceValue: streetURL,
              synchronize: true,
              // Tag as the URL-fragment auto-import path so the loader fires
              // streetmix_import_completed/_failed with source 'url_fragment'
              // (#1874), the path most Streetmix users actually arrive on.
              importSource: 'url_fragment'
            }
          }
        };

        // Save once the street has loaded (the Streetmix fetch is async), so
        // a slow fetch never saves an empty scene. No save on a failed load.
        AFRAME.scenes[0].addEventListener(
          'managed-street-streetmix-loaded',
          () => {
            console.log('trigger saveScene from managed street');
            useStore.getState().saveNewScene();
          },
          { once: true }
        );
        setTimeout(() => {
          AFRAME.INSPECTOR.execute('entitycreate', definition);
        }, 1000);
      } else if (streetURL.includes('streetplan.net/')) {
        // instead, load streetplan via managed street the new addlayerpanel
        console.log(
          '[set-loader-from-hash]',
          'Create new Managed Street with StreetPlan URL',
          streetURL
        );
        if (streetURL && streetURL !== '') {
          const definition = {
            id: createUniqueId(),
            components: {
              'managed-street': {
                sourceType: 'streetplan-url',
                sourceValue: streetURL,
                showVehicles: true,
                showStriping: true,
                synchronize: true
              }
            }
          };

          setTimeout(() => {
            AFRAME.INSPECTOR.execute('entitycreate', definition);
            setTimeout(() => {
              console.log('trigger saveScene from street component');
              useStore.getState().saveNewScene();
            }, 3000);
          }, 1000);
        }
      } else if (
        !streetURL.includes('payment') &&
        !streetURL.includes('profile') &&
        !streetURL.includes('modal') &&
        streetURL !== 'admin' &&
        !streetURL.startsWith('admin/')
      ) {
        useStore
          .getState()
          .startLoadingScene(formatSharedMessage('sceneLoading'));
        // try to load JSON file from remote resource
        console.log(
          '[set-loader-from-hash]',
          'Load 3DStreet scene with fetchJSON from',
          streetURL
        );
        const jsonURL = streetURL.endsWith('.json')
          ? streetURL
          : `${streetURL}.json`;
        this.fetchJSON(jsonURL);
      }
      // else {
      //   console.log('[set-loader-from-hash]','Using default URL', this.data.defaultURL)
      //   this.el.setAttribute('streetmix-loader', 'streetmixStreetURL', this.data.defaultURL);
      // }
    }
  },
  fetchJSON: function (requestURL, idToken = null) {
    // Captured for the onload closure (`this` is the XHR in there).
    const urlCameraState = this.urlCameraState || null;
    const component = this;
    const request = new XMLHttpRequest();

    // Prepend the base URL to the requestURL (dev deployment or the local
    // functions emulator when running on localhost)
    const fullURL = sceneJsonBaseURL() + requestURL;

    request.open('GET', fullURL, true);
    if (idToken) {
      // Private scene (#1267): getScene serves it to its author only.
      request.setRequestHeader('Authorization', `Bearer ${idToken}`);
    }
    request.onload = function () {
      if (this.status >= 200 && this.status < 400) {
        // Connection success
        // Parse the JSON response. Wrapped so a malformed body (or any failure
        // building the scene) surfaces the error modal explicitly — otherwise
        // it falls through to the optimistic loading-timeout dismiss, which
        // would silently treat a real parse/build failure as success.
        try {
          const responseData = JSON.parse(this.response);
          console.log(
            '[set-loader-from-hash] Full response data:',
            responseData
          );

          // Extract memory data if it exists
          const memoryData = responseData.memory;

          // Log the memory data for debugging
          if (memoryData) {
            console.log(
              '[set-loader-from-hash] Memory data found:',
              memoryData
            );
          } else {
            console.log(
              '[set-loader-from-hash] No memory data found in the JSON'
            );
          }

          // Create a clean JSON object without the set-loader-from-hash component
          const jsonData = JSON.parse(
            JSON.stringify(responseData),
            (key, value) => (key === 'set-loader-from-hash' ? undefined : value)
          );

          console.log(
            '[set-loader-from-hash]',
            '200 response received and JSON parsed, now createElementsFromJSON'
          );

          // Ensure memory data is preserved
          if (memoryData && !jsonData.memory) {
            jsonData.memory = memoryData;
            console.log(
              '[set-loader-from-hash] Restored memory data to jsonData'
            );
          }

          // A ?camera= deep link beats the scene's own start pose; it rides
          // along to createElementsFromJSON, which resolves the load pose.
          AFRAME.scenes[0].pendingSceneLoadCamera = {
            urlCameraState: urlCameraState || null
          };
          useStore
            .getState()
            .updateLoadingProgress(50, formatSharedMessage('sceneCreating'));
          STREET.utils.createElementsFromJSON(jsonData, false);
          const sceneId = getUUIDFromPath(fullURL);
          if (sceneId) {
            console.log('sceneId from fetchJSON from url hash loader', sceneId);
            AFRAME.scenes[0].setAttribute('metadata', 'sceneId', sceneId);
          }
          AFRAME.scenes[0].setAttribute(
            'metadata',
            'authorId',
            jsonData.author
          );
          useStore.getState().setSceneVisibility(jsonData.visibility);
          useStore.getState().setSceneAllowRemix(jsonData.allowRemix);
          useStore.getState().setSceneTeam({
            orgId: jsonData.orgId,
            projectId: jsonData.projectId
          });
          useStore.getState().setSceneRevision(jsonData.revision);
          useStore.getState().setPrivateSceneBlocked(false);
        } catch (err) {
          console.error(
            '[set-loader-from-hash] Error parsing/building scene:',
            err
          );
          useStore
            .getState()
            .errorLoadingScene(formatSharedMessage('sceneInvalidData'));
          STREET.notify.errorMessage(
            formatSharedMessage('sceneInvalidDataToast')
          );
        }
      } else if (this.status === 403 && isPrivateSceneResponse(this)) {
        component.onPrivateScene(requestURL, !!idToken, {
          team: isTeamSceneResponse(this)
        });
      } else if (this.status === 404) {
        console.error(
          '[set-loader-from-hash] Error trying to load scene: Resource not found.'
        );
        useStore
          .getState()
          .errorLoadingScene(formatSharedMessage('sceneNotFound'));
        STREET.notify.errorMessage(formatSharedMessage('sceneNotFoundToast'));
      }
    };
    request.onerror = function () {
      // There was a connection error of some sort
      console.error(
        'Loading Error: There was a connection error during JSON loading'
      );
      useStore
        .getState()
        .errorLoadingScene(formatSharedMessage('sceneConnectionError'));
      STREET.notify.errorMessage(formatSharedMessage('sceneFetchError'));
    };
    request.send();
  },
  // getScene refused a private scene (#1267). Retry once with the signed-in
  // user's ID token (getScene serves the scene if they are its author);
  // signed out, ask them to sign in and retry when they do. An embed never
  // retries: a private scene can't be embedded.
  onPrivateScene: async function (
    requestURL,
    alreadyRetried,
    { team = false } = {}
  ) {
    // Loaded on demand: this module also runs where the Firebase config
    // isn't defined (component tests), and only private scenes need auth.
    const [{ auth }, { onAuthStateChanged }] = await Promise.all([
      import('./shared/services/firebase.js'),
      import('firebase/auth')
    ]);
    const isEmbed =
      new URLSearchParams(window.location.search).get('embed') === 'true';
    if (!isEmbed && !alreadyRetried) {
      await auth.authStateReady();
      if (auth.currentUser) {
        this.fetchJSON(requestURL, await auth.currentUser.getIdToken());
        return;
      }
    }
    useStore.getState().setPrivateSceneBlocked(true);
    if (isEmbed || auth.currentUser) {
      // Signing in can't help: an embed, or a signed-in non-author.
      const message = formatSharedMessage(
        isEmbed
          ? 'privateSceneEmbed'
          : team
            ? 'privateSceneNotMember'
            : 'privateSceneNotAuthor'
      );
      console.error('[set-loader-from-hash]', message);
      useStore.getState().errorLoadingScene(message);
      return;
    }
    // Signed out: ask to sign in (the modal says why, see SignInModal),
    // then load with that account.
    useStore.getState().finishLoadingScene();
    useStore.getState().setModal('signin');
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) return;
      unsubscribe();
      useStore
        .getState()
        .startLoadingScene(formatSharedMessage('sceneLoading'));
      this.fetchJSON(requestURL, await user.getIdToken());
    });
  }
});

function isTeamSceneResponse(request) {
  try {
    return JSON.parse(request.response).team === true;
  } catch {
    return false;
  }
}

function isPrivateSceneResponse(request) {
  try {
    return JSON.parse(request.response).reason === 'private';
  } catch {
    return false;
  }
}

function getUUIDFromPath(path) {
  // UUID regex pattern: [0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}
  const uuidPattern =
    /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;

  const match = path.match(uuidPattern);
  if (match) {
    return match[0];
  }

  return null; // return null or whatever default value you prefer if no UUID found
}

// JSON loading starts here
function getValidJSON(stringJSON) {
  // Preserve newlines, etc. - use valid JSON
  // Remove non-printable and other non-valid JSON characters
  return stringJSON
    .replace(/'/g, '')
    .replace(/\n/g, '')
    .replace(/[\u0000-\u0019]+/g, ''); // eslint-disable-line no-control-regex
}

function createElementsFromJSON(streetJSON, clearUrlHash) {
  let streetObject = {};
  if (typeof streetJSON === 'string') {
    const validJSONString = getValidJSON(streetJSON);
    streetObject = JSON.parse(validJSONString);
  } else if (typeof streetJSON === 'object') {
    streetObject = streetJSON;
  }

  // clear scene data, create new blank scene.
  // clearMetadata = true, clearUrlHash = true
  STREET.utils.newScene(true, clearUrlHash);

  const sceneTitle = streetObject.title;
  if (sceneTitle) {
    console.log('sceneTitle from createElementsFromJSON', sceneTitle);
    useStore.getState().setSceneTitle(sceneTitle);
  }

  const streetContainerEl = document.getElementById('street-container');

  // Start pose: the Starting View entity (migrated here from the legacy
  // default-snapshot pose if needed) wins; the autosaved editor pose is
  // the fallback; a ?camera= deep link (parked by the hash loader) beats
  // both. The viewport's newScene handler picks (scene-camera-pose.js)
  // once the entities exist in the DOM.
  migrateDefaultSnapshotToViewerStart(streetObject.data, streetObject.memory);
  createEntities(streetObject.data, streetContainerEl);
  resolveCloudAssetUrls(streetContainerEl);
  useStore
    .getState()
    .updateLoadingProgress(90, formatSharedMessage('sceneFinalizing'));
  STREET.notify.successMessage(formatSharedMessage('sceneLoaded'));

  const pending = AFRAME.scenes[0].pendingSceneLoadCamera || {};
  delete AFRAME.scenes[0].pendingSceneLoadCamera;
  emitNewScene({
    editorCameraState: resolveSavedCameraStates(streetObject.memory)
      .editorCameraState,
    urlCameraState: pending.urlCameraState || null
  });
}

STREET.utils.createElementsFromJSON = createElementsFromJSON;

/**
 * Emit `newScene` with the saved camera poses the viewport's load fly-in
 * picks from (src/tested/scene-camera-pose.js). The detail is also parked
 * on the scene element for a viewport that initializes after this event
 * (a fast cloud response on a slow editor boot); it replays the fly-in
 * once on init and clears it. Every scene-load route emits through here.
 */
function emitNewScene(detail = {}) {
  AFRAME.scenes[0].lastNewSceneDetail = { ...detail };
  AFRAME.scenes[0].emit('newScene', { ...detail });
}
STREET.utils.emitNewScene = emitNewScene;

/**
 * Re-resolve cloud-asset URLs from the Firestore asset doc after a scene load.
 *
 * A model's URL is baked into the saved scene at placement time, but what the
 * asset serves changes afterwards: a splat's streaming .rad variant is produced
 * async in the cloud AFTER upload, and a GLB's optimized variant changes every
 * time the owner presses Reoptimize or Remove optimized. Here every entity
 * with an asset identity (data-asset-id + data-asset-owner-uid) is repointed
 * at the doc's served URL (optimizedSourceUrl ?? storageUrl), so existing
 * scenes pick up the current variant instead of the one saved months ago.
 * Assets are public-read so anonymous viewers can fetch too. A real swap
 * reloads the model (desired); an unchanged URL is a no-op.
 *
 * Fire-and-forget: deliberately not awaited so it never blocks entity creation.
 */
async function resolveCloudAssetUrls(containerEl) {
  const root = containerEl || document;
  const els = root.querySelectorAll(
    '[splat][data-asset-id][data-asset-owner-uid], ' +
      '[gltf-model][data-asset-id][data-asset-owner-uid]'
  );
  if (!els.length) return;

  const { assetsService, getServedUrl } = await import('@shared/assets');
  for (const el of els) {
    const assetId = el.getAttribute('data-asset-id');
    const ownerUid = el.getAttribute('data-asset-owner-uid');
    try {
      const asset = await assetsService.getAsset(assetId, ownerUid);
      // getAsset returns soft-deleted docs (deleted:true) whose Storage object
      // may already be GC-purged. Re-resolving to that now-404 URL would clobber
      // a src the entity could otherwise still render from cache, so skip it.
      if (asset?.deleted) continue;
      // Bounds stored by the optimizer at upload (or backfilled by the owner)
      // let model-placeholder draw a ghost box before the GLB arrives (#2009).
      // Runtime registry only: bounds never enter the scene JSON.
      if (asset?.bounds && el.hasAttribute('gltf-model')) {
        registerEntityBounds(el, asset.bounds);
      }
      const servedUrl = getServedUrl(asset);
      if (!servedUrl) continue;
      if (el.hasAttribute('splat')) {
        const currentSrc = el.getAttribute('splat')?.src;
        if (servedUrl !== currentSrc) {
          console.log(
            `[splat] re-resolved asset ${assetId} to served URL:`,
            servedUrl
          );
          el.setAttribute('splat', 'src', servedUrl);
        }
      } else {
        // The `model` property type parses `url(...)` away, but be tolerant
        // of a raw string in case the attribute was set before init.
        const currentSrc = String(el.getAttribute('gltf-model') || '').replace(
          /^url\(|\)$/g,
          ''
        );
        if (servedUrl !== currentSrc) {
          console.log(
            `[gltf-model] re-resolved asset ${assetId} to served URL:`,
            servedUrl
          );
          el.setAttribute('gltf-model', `url(${servedUrl})`);
        }
      }
    } catch (err) {
      console.warn(`[asset] could not re-resolve asset ${assetId}:`, err);
    }
  }
}
STREET.utils.resolveCloudAssetUrls = resolveCloudAssetUrls;

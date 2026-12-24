/* global AFRAME, STREET, THREE */
/**
 * Pinning an image to the map as a plan layer, and unpinning it (#2278).
 * Doc: docs/plan-layers.md.
 */
import { geoPlacement } from '../../tested/plan-georeference.js';
import { activatedGeo } from './geo/baseMaps.js';
import { isPlanLayer } from './geo/dataLayers.js';
import { getEntityAssetType } from './asset-upload/swapCloudAsset.js';
import { TRANSFORM_REFUSED } from './transformGuard.js';

const referenceLayers = () => document.getElementById('reference-layers');

/** The URL of the image an entity shows, or null. */
export function planImageUrl(entity) {
  const src = entity?.getAttribute('material')?.src;
  return (typeof src === 'string' ? src : src?.currentSrc || src?.src) || null;
}

/** An image on a flat plane: what can be locked, or pinned as a plan. */
export function isImagePlane(entity) {
  return (
    getEntityAssetType(entity) === 'image' &&
    entity.getAttribute('geometry')?.primitive === 'plane' &&
    !!planImageUrl(entity)
  );
}

/**
 * Why an image can't be aligned to the map now: 'no-location' (the scene has
 * none), 'uploading' (its file isn't in the cloud yet, so the layer could not
 * be saved), or null when it can.
 */
export function alignBlocker(entity) {
  if (entity.hasAttribute('data-temporary-file')) return 'uploading';
  return activatedGeo(referenceLayers()) ? null : 'no-location';
}

const round = (value, digits) => Number(value.toFixed(digits));

// Millimetres on the ground, a fraction of a pixel at the edge of any plan.
function roundPlacement(placement) {
  return {
    ...placement,
    latitude: round(placement.latitude, 9),
    longitude: round(placement.longitude, 9),
    heading: round(placement.heading, 4),
    elevation: round(placement.elevation, 3)
  };
}

/** `data` with its size set and without what the new parent decides. */
function movedDefinition(entity, size, components, parentEl) {
  const definition = STREET.utils.getElementData(entity);
  const {
    position: _position,
    rotation: _rotation,
    scale: _scale,
    'transform-lock': _lock,
    'plan-layer': _plan,
    ...kept
  } = definition.components;
  return {
    ...definition,
    parentEl,
    components: {
      ...kept,
      geometry: {
        primitive: 'plane',
        width: round(size.width, 4),
        height: round(size.height, 4)
      },
      ...components
    }
  };
}

/**
 * Pin an image to the map at `pose` (plan-georeference.js alignPlan), or move
 * a plan layer there: one undo step. Returns false when it was refused.
 */
export function pinPlan(entity, pose) {
  const geoEl = referenceLayers();
  const planLayer = roundPlacement(
    geoPlacement(pose, geoEl.getAttribute('street-geo'))
  );
  const commands = isPlanLayer(entity)
    ? [
        ...['width', 'height'].map((property) => [
          'entityupdate',
          {
            entity,
            component: 'geometry',
            property,
            value: round(pose[property], 4),
            noSelectEntity: true
          }
        ]),
        [
          'entityupdate',
          {
            entity,
            component: 'plan-layer',
            value: planLayer,
            noSelectEntity: true
          }
        ]
      ]
    : [
        ['entityremove', entity],
        [
          'entitycreate',
          movedDefinition(entity, pose, { 'plan-layer': planLayer }, geoEl)
        ]
      ];
  return (
    AFRAME.INSPECTOR.execute('multi', commands, 'Align to Map') !==
    TRANSFORM_REFUSED
  );
}

/** Turn a plan layer back into an ordinary image, where it now lies. */
export function unpinPlan(entity) {
  const { position, rotation } = entity.object3D;
  const { width, height } = entity.getAttribute('geometry');
  const degrees = THREE.MathUtils.radToDeg;
  return (
    AFRAME.INSPECTOR.execute(
      'multi',
      [
        ['entityremove', entity],
        [
          'entitycreate',
          movedDefinition(
            entity,
            { width, height },
            {
              position: { x: position.x, y: position.y, z: position.z },
              rotation: {
                x: degrees(rotation.x),
                y: degrees(rotation.y),
                z: degrees(rotation.z)
              }
            },
            document.getElementById('street-container')
          )
        ]
      ],
      'Unpin from Map'
    ) !== TRANSFORM_REFUSED
  );
}

/** Lock an image in place, or unlock it. */
export function setTransformLock(entity, locked) {
  AFRAME.INSPECTOR.execute(locked ? 'componentadd' : 'componentremove', {
    entity,
    component: 'transform-lock',
    value: ''
  });
}

/* global AFRAME, THREE */
import { paintLineShape } from '@/tested/street-striping.js';
import { STRIPE_SHAPE_NAME, straightVertices } from './convertToShapes.js';

/**
 * "Duplicate as Shape" (#2243): a street's lane line as a drawn line of its
 * own, in the same place with the same dashes, that can be extended, bent and
 * restyled with the Shape Tool. The street keeps its stripe.
 */

/** The lane line mesh entity of one striping component, or null. */
export function getLaneLine(segmentEl, componentName) {
  const stripe =
    segmentEl?.components?.[componentName]?.createdEntities?.[0] ?? null;
  return stripe?.getAttribute('geometry')?.primitive === 'paint-line'
    ? stripe
    : null;
}

/** Entity definition of the drawn copy, or null when there is no line. */
export function buildStripeShape(segmentEl, componentName) {
  const stripe = getLaneLine(segmentEl, componentName);
  const streetEl = segmentEl?.closest?.('[managed-street]');
  if (!stripe || !streetEl) return null;
  const geometry = stripe.getAttribute('geometry');
  const shape = paintLineShape(
    geometry,
    stripe.getAttribute('material')?.color
  );
  const segment = segmentEl.object3D.position;

  // Everything in the street's frame first: `origin` is the shape's position.
  let origin;
  let children;
  if (geometry.streetId) {
    const curve = streetEl.components['managed-street'].getCurveInput();
    if (!curve) return null;
    const { points, options } = curve;
    shape.curveType = options.curveType;
    if (options.curveType === 'arc') shape.filletRadius = options.filletRadius;
    if (options.closed) {
      // A line round a loop, not an area.
      Object.assign(shape, {
        closed: true,
        fillOpacity: 0,
        selectInside: false
      });
    }
    origin = new THREE.Box3()
      .setFromPoints(points)
      .getCenter(new THREE.Vector3());
    origin.y = points[0].y;
    children = points.map((p) => ({
      element: 'a-entity',
      components: {
        'shape-vertex': '',
        position: p.clone().sub(origin)
      }
    }));
    origin.y += segment.y;
  } else {
    origin = segment.clone();
    origin.x += stripe.object3D.position.x;
    children = straightVertices(geometry.length);
  }

  // A sibling of the street with the street's own turn and scale.
  const street = streetEl.object3D;
  street.updateMatrix();
  return {
    element: 'a-entity',
    parentEl: streetEl.parentElement,
    components: {
      'data-layer-name': STRIPE_SHAPE_NAME,
      position: origin.applyMatrix4(street.matrix),
      rotation: { ...streetEl.getAttribute('rotation') },
      scale: { ...streetEl.getAttribute('scale') },
      shape
    },
    children
  };
}

/** Add the copy as one undo step and select it. */
export function duplicateStripeAsShape(segmentEl, componentName) {
  const definition = buildStripeShape(segmentEl, componentName);
  if (definition) AFRAME.INSPECTOR.execute('entitycreate', definition);
}

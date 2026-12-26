import {
  ringEnclosesArea,
  ringSelfIntersects
} from '../../../aframe-components/polygonMath.js';

/**
 * LLM-path check for adding `street-generated-grass`: it grows on a geometry
 * primitive or inside a closed shape. Anywhere else it renders nothing while
 * the tool reports success (#2321). Throws the tool error; any other component
 * passes untouched.
 *
 * @param {string} componentName  e.g. 'street-generated-grass'
 * @param {Element} entity
 */
export function checkGrassHost(componentName, entity) {
  if (componentName.split('__')[0] !== 'street-generated-grass') return;
  const shape = entity.components?.shape;
  if (!shape) {
    if (entity.getAttribute('geometry')) return;
    throw new Error(
      'Grass grows only on an entity with a geometry component or on a closed shape; this entity is neither'
    );
  }
  // Read off the vertices, not the derived ring: a shape created in the same
  // batch has not derived yet.
  const ring = shape.getVertexEls().map((v) => v.object3D.position);
  if (!shape.data.closed || ring.length < 3) {
    throw new Error(
      'Grass cannot grow on an open shape: it has no interior. Close it first (at least 3 vertices, shape property closed: true)'
    );
  }
  if (ringSelfIntersects(ring)) {
    throw new Error(
      'Grass cannot grow on a shape whose outline crosses itself: it has no interior. Fix its vertices first'
    );
  }
  if (!ringEnclosesArea(ring)) {
    throw new Error(
      'Grass cannot grow on a shape that encloses no area: its vertices lie on one line. Move a vertex off the line first'
    );
  }
}

/** Geospatial data layers (docs/geo-data-layers.md) as the editor lists them. */

import { isContainer } from '../groups/groupModel.js';

/** Is `el` a plan image pinned to the map (docs/plan-layers.md)? */
export function isPlanLayer(el) {
  return !!el?.hasAttribute?.('plan-layer');
}

/**
 * Is `el` listed under the Geospatial row because geography places it: a
 * `geo-layer` entity or a plan layer?
 */
export function isDataLayer(el) {
  return !!el?.hasAttribute?.('geo-layer') || isPlanLayer(el);
}

/**
 * Does `el` surround the scene instead of standing somewhere in it: a data
 * layer, the base map, the sky? Its origin is only the scene's, so the camera
 * neither orbits nor frames it, and it gets no selection box.
 */
export function isBackdrop(el) {
  return isContainer(el) || isDataLayer(el);
}

/** The data layers of the scene's geospatial entity, in draw order. */
export function dataLayerEntities(geoEl) {
  return Array.from(geoEl?.children ?? []).filter(
    (el) => isDataLayer(el) && !el.classList?.contains('autocreated')
  );
}

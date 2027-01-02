/** Geospatial data layers (docs/geo-data-layers.md) as the editor lists them. */

import { isContainer } from '../groups/groupModel.js';
import {
  GEO_LAYER_KINDS,
  getDataSource
} from '../../../tested/geo-data-sources.js';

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
  return Array.from(geoEl?.children ?? []).filter(isDataLayer);
}

/** Is `el` a Living Cities layer: a city with ground to stand things on? */
export function isLivingCity(el) {
  const id = el?.components?.['geo-layer']?.data?.source;
  return !!id && getDataSource(id)?.kind === GEO_LAYER_KINDS.LIVING;
}

/** The scene's Living Cities layers, hidden ones included. */
export function livingCityEntities(geoEl) {
  return Array.from(geoEl?.children ?? []).filter(isLivingCity);
}

/** Is a Living Cities layer set to show? */
export function isCityShown(el) {
  return (
    isLivingCity(el) &&
    el.getAttribute('visible') !== false &&
    el.components['geo-layer'].data.opacity > 0
  );
}

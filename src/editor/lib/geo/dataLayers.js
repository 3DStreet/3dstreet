/** Geospatial data layers (docs/geo-data-layers.md) as the editor lists them. */

/** Is `el` a data layer: a `geo-layer` entity? */
export function isDataLayer(el) {
  return !!el?.hasAttribute?.('geo-layer');
}

/** The data layers of the scene's geospatial entity, in draw order. */
export function dataLayerEntities(geoEl) {
  return Array.from(geoEl?.children ?? []).filter(isDataLayer);
}

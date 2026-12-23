/**
 * Reading a scene's base map from `street-geo` data: one map at a time, which
 * can be hidden without losing the choice or its opacity.
 *
 * Pure module: no AFRAME/DOM.
 */

/** The chosen map. `mapbox2d` is the legacy name of `tiles2d`. */
export function baseMapType(geo) {
  return geo.maps === 'mapbox2d' ? 'tiles2d' : geo.maps;
}

/**
 * The opacity the map is drawn at, in percent: 0 while it is hidden. At 0 the
 * map layers stop downloading, so hiding needs nothing else from them.
 */
export function baseMapOpacity(geo) {
  if (geo.mapVisible === false) return 0;
  return Number.isFinite(geo.opacity) ? geo.opacity : 100;
}

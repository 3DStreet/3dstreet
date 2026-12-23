/**
 * Settings of a `point-cloud` geo-layer. Apart from the code that draws one,
 * which loads only when a scene has one.
 */

/** What `colorBy` accepts. Surveys without RGB have only these. */
export const COLOR_MODES = ['height', 'intensity', 'class'];

/**
 * A point cloud's `detail` setting: load nodes until their points are at most
 * `spacingPx` apart on screen, keeping at most `cacheMB` of them in memory.
 */
export const POINT_CLOUD_DETAIL = {
  low: { spacingPx: 10, cacheMB: 60 },
  medium: { spacingPx: 6, cacheMB: 120 },
  high: { spacingPx: 3, cacheMB: 300 }
};

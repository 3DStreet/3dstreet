/**
 * Settings of the `street-heat` and `bike-lanes` layer kinds that the layer
 * component and the source registry need up front. Apart from the models, so
 * that those load only with a layer that uses them.
 *
 * Pure module: no three, no DOM.
 */

/** Time windows a piece is counted over, as of when the source was built. */
export const HEAT_PERIODS = ['all', 'year', 'month', 'week'];

/** Lengths (m) the streets are cut into, as option values. */
export const HEAT_PIECE_LENGTHS = ['25', '50', '100', '200', '400'];

/**
 * Least protected first: where two cross, the better one is drawn on top. The
 * colours are Bike Bureau's own as they show on its map, paler than the reports
 * drawn over them.
 */
export const LANE_CLASSES = [
  { id: 'painted', label: 'Painted', color: '#f3cf6b' },
  { id: 'protected', label: 'Protected (posts or a buffer)', color: '#7f9cec' },
  { id: 'separated', label: 'Separated path', color: '#6cc78d' }
];

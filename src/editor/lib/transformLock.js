/** Which items the editor holds in place (#2278, docs/plan-layers.md). */

/** Locked by the user, or pinned to the map as a plan layer. */
export function isTransformLocked(el) {
  return !!(
    el?.hasAttribute?.('transform-lock') || el?.hasAttribute?.('plan-layer')
  );
}

/** Entities viewport clicks go through, for a raycaster selector. */
export const NOT_LOCKED_SELECTOR = ':not([transform-lock]):not([plan-layer])';

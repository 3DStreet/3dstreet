/**
 * Linked (uniform) scale editing for the Vec3 widget.
 *
 * The link follows the values, not a stored preference (#2188): a scale whose
 * three axes are equal is linked, so editing one axis writes the same value
 * to all three; a non-uniform scale is unlinked. The toggle only unlinks a
 * uniform scale for the next edit, so one axis can be stretched; once the
 * axes differ the override is spent, and the scale relinks by itself when the
 * axes are equal again (by edit, reset, undo or selecting another entity).
 *
 * Restricting the link to uniform scales keeps the math trivial (no ratios,
 * so scrubbing through 0 or into negatives just mirrors uniformly).
 */

const UNIFORM_EPSILON = 1e-6;

/** True when x, y and z are finite and equal within float noise. */
export function isUniformScale(v) {
  const { x, y, z } = v || {};
  if (![x, y, z].every(Number.isFinite)) return false;
  return (
    Math.abs(x - y) <= UNIFORM_EPSILON && Math.abs(x - z) <= UNIFORM_EPSILON
  );
}

export function linkedScaleUpdate(value) {
  return { x: value, y: value, z: value };
}

/**
 * Linked (uniform) scale editing for the Vec3 widget.
 *
 * Linking is only offered while the three axes are already equal: a linked
 * edit then writes the edited value to every axis. Restricting the link to
 * uniform scales keeps the math trivial (no ratios, so scrubbing through 0
 * or into negatives just mirrors uniformly) and gives the reset button a
 * second job: a non-uniform scale can't be linked until reset makes it
 * uniform again.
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

// The link belongs to the entity being edited, not to the user (#2188): a
// uniform scale opens linked on every entity, whatever was done to another
// one. Unlinking is remembered for that entity alone, for this session, in a
// WeakMap so a removed entity takes its entry with it. Nothing is saved: the
// next session opens every uniform scale linked again.
const unlinkedEntities = new WeakMap();

/** Is scale linked for `entity`? Linked unless it was unlinked this session. */
export function isScaleLinked(entity) {
  return !(entity && unlinkedEntities.has(entity));
}

/** Link or unlink scale for `entity` alone. */
export function setScaleLinked(entity, linked) {
  if (!entity) return;
  if (linked) unlinkedEntities.delete(entity);
  else unlinkedEntities.set(entity, true);
}

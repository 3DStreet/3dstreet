/* global AFRAME */
/**
 * A-Frame's geometry component throws on a primitive it does not know, after
 * the bad value is already on the entity. Callers check here first.
 */

const primitiveIn = (geometry) =>
  typeof geometry === 'string'
    ? AFRAME.utils.styleParser.parse(geometry)?.primitive
    : geometry?.primitive;

const isKnown = (primitive) =>
  !primitive ||
  !AFRAME.geometries ||
  Object.hasOwn(AFRAME.geometries, primitive);

/** Throw, naming the valid types, if `geometry` (or a bare name) is unknown. */
export function assertKnownPrimitive(geometry, property) {
  const primitive = property ? geometry : primitiveIn(geometry);
  if (isKnown(primitive)) return;
  throw new Error(
    `Unknown geometry primitive '${primitive}'. Valid primitives: ${Object.keys(AFRAME.geometries).sort().join(', ')}`
  );
}

/**
 * The saved geometry of an entity this build cannot draw (made by a newer
 * build, or a bad write), as `{ primitive, geometry }`, or null when it can.
 */
export function unknownSavedGeometry(entityData) {
  const geometry = entityData.components?.geometry;
  const primitive = primitiveIn(geometry) || entityData.primitive;
  return isKnown(primitive) ? null : { primitive, geometry };
}

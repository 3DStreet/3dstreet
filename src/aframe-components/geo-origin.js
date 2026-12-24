/** The scene's geographic origin, as `street-geo` holds it. */

// street-geo fields that move what is placed by geography; a change to any
// other street-geo property (map type, opacity, ...) leaves it as it is.
export const ORIGIN_FIELDS = [
  'latitude',
  'longitude',
  'ellipsoidalHeight',
  'geoidHeight',
  'orthometricHeight'
];

/** A street-geo entity's location fields, or null when it has none. */
export function readOrigin(geoEl) {
  const geo = geoEl?.components?.['street-geo']?.data;
  if (!geo) return null;
  const origin = {};
  for (const field of ORIGIN_FIELDS) origin[field] = geo[field];
  // 0,0 is street-geo's "no location" default.
  if (
    !Number.isFinite(origin.latitude) ||
    !Number.isFinite(origin.longitude) ||
    (origin.latitude === 0 && origin.longitude === 0)
  ) {
    return null;
  }
  return origin;
}

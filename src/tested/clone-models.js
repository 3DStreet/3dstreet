/**
 * Which values a `street-generated-clones` `modelsArray` may hold (#2238).
 *
 * The clone generator sets every entry as a clone's `mixin`, so an entry is
 * valid only when it names a live `<a-mixin>`. A URL (an uploaded model) or an
 * unknown id makes an empty, invisible clone, and A-Frame reports nothing.
 * The AI tool write paths reject such values with `cloneModelsError`; the
 * component and the sidebar flag ones already in a saved scene.
 *
 * Pure: the callers pass the mixin ids (`readMixinIds` reads the DOM).
 */

/** A modelsArray value (array, or comma-separated string) as trimmed names. */
export function parseModelNames(value) {
  if (value === undefined || value === null) return [];
  const list = Array.isArray(value) ? value : String(value).split(',');
  return list.map((v) => String(v).trim()).filter(Boolean);
}

/** True for a value that is a model file reference rather than a mixin id. */
export function isModelUrl(name) {
  return /^(?:[a-z][a-z0-9+.-]*:|\/|\.\.?\/)/i.test(String(name).trim());
}

/** The entries of `value` that name no mixin in `mixinIds` (array or Set). */
export function unknownCloneModels(value, mixinIds) {
  const known = mixinIds instanceof Set ? mixinIds : new Set(mixinIds || []);
  return parseModelNames(value).filter((name) => !known.has(name));
}

/**
 * The tool error for unknown clone models. `field` names where they were
 * written (e.g. `segments[0].generated.clones[1].modelsArray`).
 */
export function cloneModelsError(field, bad) {
  const quoted = bad.map((name) => `'${name}'`).join(', ');
  const hasUrl = bad.some(isModelUrl);
  const advice = hasUrl
    ? ' Uploaded models (file URLs) cannot be repeated along a lane yet: place copies of the uploaded model with entityClone instead.'
    : '';
  return new Error(
    `${field}: unknown model(s) ${quoted}. Clones only take 3D model ids from listMixins (generator "clones"); any other value renders nothing.${advice}`
  );
}

/** The ids of the live `<a-mixin>` elements, or null before any exist. */
export function readMixinIds(doc = globalThis.document) {
  if (!doc?.querySelectorAll) return null;
  const ids = Array.from(doc.querySelectorAll('a-mixin'), (el) => el.id).filter(
    Boolean
  );
  return ids.length ? new Set(ids) : null;
}

/** True when `componentName` is a clones generator (any instance). */
export function isClonesComponent(componentName) {
  return (
    String(componentName || '').split('__')[0] === 'street-generated-clones'
  );
}

/**
 * The modelsArray a component write would set, or undefined when it sets
 * none. Covers a property write (`property: 'modelsArray'`) and a
 * whole-component write (an object, or an A-Frame attribute string).
 */
export function modelsArrayFromWrite({ property, value }) {
  if (property) return property === 'modelsArray' ? value : undefined;
  if (value && typeof value === 'object') return value.modelsArray;
  if (typeof value === 'string' && value.trim()) {
    return parseAttributeString(value).modelsArray;
  }
  return undefined;
}

// A-Frame attribute string ('a: 1; b: x, y') to an object. Splits each
// declaration at its first colon only, so a URL value survives intact.
function parseAttributeString(value) {
  const out = {};
  for (const part of value.split(';')) {
    const i = part.indexOf(':');
    if (i < 0) continue;
    const key = part.slice(0, i).trim();
    if (key) out[key] = part.slice(i + 1).trim();
  }
  return out;
}

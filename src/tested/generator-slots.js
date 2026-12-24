/**
 * Which `street-generated-<kind>` component on a segment is entry N of the
 * segment's `generated.<kind>` list (#2303).
 *
 * Imports name the instances `__1`, `__2`, ...; the editor's Add menu names
 * the first one without a suffix. A segment can therefore hold both the bare
 * name and `__1`, two separate generators, and can have gaps after a delete.
 * Reading the list (getManagedStreetJSON) and writing it back
 * (generateComponentsFromSegmentObject) must agree on the order, or an update
 * adds a second generator beside the one it was meant to change.
 */

/**
 * Names of the kind's generator components, in list order: the bare name
 * first, then numeric suffixes ascending, then any custom suffixes.
 * @param {string[]} componentNames
 * @param {string} kind  'clones' | 'stencil' | 'pedestrians' | 'striping' | 'rail'
 * @returns {string[]}
 */
export function listGeneratorSlots(componentNames, kind) {
  const base = `street-generated-${kind}`;
  return componentNames
    .filter((name) => name === base || name.startsWith(`${base}__`))
    .map((name) => ({ name, order: slotOrder(name, base) }))
    .sort((a, b) =>
      a.order === b.order
        ? a.name.localeCompare(b.name)
        : a.order < b.order
          ? -1
          : 1
    )
    .map(({ name }) => name);
}

function slotOrder(name, base) {
  if (name === base) return 0;
  const suffix = name.slice(base.length + 2);
  return /^\d+$/.test(suffix) ? parseInt(suffix, 10) : Infinity;
}

/**
 * Component names to write a `count`-long list to: existing generators keep
 * their names, further entries get new ones that sort after them.
 * @param {string[]} componentNames
 * @param {string} kind
 * @param {number} count
 * @returns {string[]}
 */
export function assignGeneratorSlots(componentNames, kind, count) {
  const base = `street-generated-${kind}`;
  const slots = listGeneratorSlots(componentNames, kind);
  let last = 0;
  for (const name of slots) {
    const order = slotOrder(name, base);
    // The bare name takes the place of __1.
    if (Number.isFinite(order)) last = Math.max(last, order, 1);
  }
  while (slots.length < count) {
    last = Math.max(last, slots.length) + 1;
    slots.push(`${base}__${last}`);
  }
  return slots.slice(0, count);
}

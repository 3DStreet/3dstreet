/**
 * Rspack loader for the English catalog: { id: { defaultMessage, ... } } →
 * { id: string }, the shape src/editor/i18n/messages.js flattens to anyway.
 * The wrappers and translator descriptions are dead weight in the bundle.
 */
module.exports = function flattenEnLoader(source) {
  const flat = {};
  for (const [id, descriptor] of Object.entries(JSON.parse(source))) {
    flat[id] =
      typeof descriptor === 'string' ? descriptor : descriptor.defaultMessage;
  }
  return JSON.stringify(flat);
};

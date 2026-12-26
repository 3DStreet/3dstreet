// Entity type buckets for telemetry (`selected_type` on `nav_rotate_gesture`,
// `object_type` on `object_transformed`): the first component the entity
// carries wins; otherwise a mixin means a catalog model.
const TYPE_COMPONENTS = [
  'managed-street',
  'street-segment',
  'managed-intersection',
  'intersection',
  'shape',
  'splat',
  'gltf-model'
];

export function entityTypeOf(el) {
  if (!el) return null;
  if (el.isScene) return 'scene';
  if (!el.hasAttribute) return 'other';
  for (const name of TYPE_COMPONENTS) {
    if (el.hasAttribute(name)) return name === 'gltf-model' ? 'model' : name;
  }
  if (el.hasAttribute('mixin')) return 'model';
  return 'other';
}

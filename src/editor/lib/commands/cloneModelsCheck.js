import {
  cloneModelsError,
  isClonesComponent,
  modelsArrayFromWrite,
  readMixinIds,
  unknownCloneModels
} from '../../../tested/clone-models.js';

/**
 * LLM-path check for a write to a `street-generated-clones` component
 * (entityUpdate, componentAdd): every modelsArray entry must name a live
 * mixin, or the clones render nothing while the tool reports success (#2238).
 * Throws the tool error; any other write passes untouched.
 *
 * @param {string} componentName  e.g. 'street-generated-clones__1'
 * @param {{property?: string, value?: any}} args
 * @param {Set<string>|null} [mixinIds]  defaults to the live `<a-mixin>` ids
 */
export function checkCloneModelsWrite(
  componentName,
  args,
  mixinIds = readMixinIds()
) {
  if (!isClonesComponent(componentName) || !mixinIds) return;
  const models = modelsArrayFromWrite(args);
  if (models === undefined || models === null) return;
  const bad = unknownCloneModels(models, mixinIds);
  if (bad.length) throw cloneModelsError(`${componentName}.modelsArray`, bad);
}

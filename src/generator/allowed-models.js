/**
 * The AI models the user's teams allow (#2370) for the vanilla JS tabs.
 * TokenSync keeps window.authState.allowedAiModels current and announces
 * changes; the model selectors read it each time they render.
 */
import { formatSharedMessage } from '@shared/i18n/sharedMessages';
import {
  isAiModelAllowed,
  pickAllowedModel
} from '@shared/utils/aiModelPolicy.js';
import FluxUI from './main.js';

export const ALLOWED_MODELS_EVENT = 'allowedAiModelsChanged';

/** Null for every model (allowedAiModelsOf). */
export const getAllowedModels = () => window.authState?.allowedAiModels ?? null;

/**
 * Keep a tab on a model its user may use, now and when that changes.
 * `select` switches the tab and re-renders its selector; with no allowed
 * model the selection stays, and the selector says they're turned off.
 */
export const followAllowedModels = ({ modelIds, getSelected, select }) => {
  const apply = () => {
    const selected = getSelected();
    select(
      pickAllowedModel(getAllowedModels(), modelIds, selected) ?? selected
    );
  };
  window.addEventListener(ALLOWED_MODELS_EVENT, apply);
  if (getAllowedModels()) apply();
};

/** Whether the tab's model may be used; tells the user when it may not. */
export const checkModelAllowed = (modelId) => {
  if (isAiModelAllowed(getAllowedModels(), modelId)) return true;
  FluxUI.showNotification(formatSharedMessage('aiModelsOff'), 'error');
  return false;
};

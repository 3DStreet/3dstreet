import { formatSharedMessage } from '@shared/i18n/sharedMessages';
import { isAiModelRefusal } from '@shared/utils/aiModelPolicy.js';
import { refreshMembershipStatus } from './orgs';

/**
 * What to tell the user when the server refused a model their team doesn't
 * allow, or null for any other error. The pickers on screen offered it, so
 * they're out of date (the team changed its list since): re-read it.
 * `messageId`: the shared message to show.
 */
export const aiModelRefusalMessage = (
  error,
  messageId = 'aiModelNotAllowed'
) => {
  if (!isAiModelRefusal(error)) return null;
  // The auth contexts on the page apply it (MEMBERSHIP_CHANGED_EVENT).
  refreshMembershipStatus(() => {}).catch((refreshError) =>
    console.error('Error re-reading the allowed AI models:', refreshError)
  );
  return formatSharedMessage(messageId);
};

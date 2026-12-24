/**
 * The editor's view-only state (#2196, docs/view-only.md) for code outside
 * React; components use useViewOnlyTip (useViewOnly.js). The state is
 * `viewOnly` in the store: the reason the open scene can't be edited
 * (viewOnlyReason in sceneAccess.js), or null.
 */
import useStore from '@/store';
import { formatSharedMessage } from '@shared/i18n/sharedMessages';
import { notifyRefusal } from './transformGuard.js';

const MESSAGE_IDS = {
  'signed-out': 'viewOnlySignedOut',
  'other-scene': 'viewOnlyOtherScene',
  'own-only': 'viewOnlyOwnOnly',
  'team-viewer': 'viewOnlyTeamViewer',
  'team-inactive': 'viewOnlyTeamInactive',
  locked: 'viewOnlyLocked',
  acquiring: 'viewOnlyAcquiring'
};

/** What to tell the user about `reason`, in the active language. */
export const viewOnlyText = (reason, holderName) =>
  formatSharedMessage(MESSAGE_IDS[reason], {
    name: holderName || formatSharedMessage('someoneName')
  });

/**
 * Does the view-only state stop edits right now? Only while the editor is
 * open: playing changes the live scene, never the saved one, and Visitor
 * Build runs commands on other people's scenes.
 */
export function isEditingBlocked() {
  const { viewOnly, isInspectorEnabled } = useStore.getState();
  return !!viewOnly && !!isInspectorEnabled;
}

/** The reason text while edits are stopped, else null. */
export function editingBlockedText() {
  if (!isEditingBlocked()) return null;
  const { viewOnly, editLock } = useStore.getState();
  return viewOnlyText(viewOnly, editLock?.holderName);
}

/**
 * Stop an edit: when the scene is view-only, says why in a toast and returns
 * true. The caller then does nothing.
 */
export function refuseIfViewOnly() {
  const text = editingBlockedText();
  if (!text) return false;
  notifyRefusal(null, text);
  return true;
}

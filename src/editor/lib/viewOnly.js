/**
 * Why the open scene can't be edited (#2196, docs/view-only.md): `viewOnly` in
 * the store (viewOnlyReason in sceneAccess.js), or null. Whoever can't edit is
 * in the viewer; what is here explains it, and stops the edits that come in
 * anyway while the editor waits for a team scene's edit lock.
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

/**
 * What to tell the user about `reason`, in the active language. With
 * `copiesOff`, also that the author doesn't allow the copy they could
 * otherwise make.
 */
export function viewOnlyText(reason, { holderName, copiesOff = false } = {}) {
  if (copiesOff && reason === 'signed-out') {
    return formatSharedMessage('viewOnlySignedOutNoCopy');
  }
  const text = formatSharedMessage(MESSAGE_IDS[reason], {
    name: holderName || formatSharedMessage('someoneName')
  });
  return copiesOff && ['other-scene', 'own-only'].includes(reason)
    ? `${text} ${formatSharedMessage('viewOnlyCopiesOff')}`
    : text;
}

/**
 * Does the view-only state stop edits right now? Only while the editor is
 * open: playing changes the live scene, never the saved one, and Visitor
 * Build runs commands on other people's scenes.
 */
export function isEditingBlocked() {
  const { viewOnly, isInspectorEnabled } = useStore.getState();
  return !!viewOnly && !!isInspectorEnabled;
}

/** Why the open scene can't be edited, as text, or null when it can. */
export function currentViewOnlyText() {
  const { viewOnly, editLock } = useStore.getState();
  return viewOnly
    ? viewOnlyText(viewOnly, { holderName: editLock?.holderName })
    : null;
}

/**
 * Stop an edit: when the scene is view-only, says why in a toast and returns
 * true. The caller then does nothing.
 */
export function refuseIfViewOnly() {
  if (!isEditingBlocked()) return false;
  notifyRefusal(null, currentViewOnlyText());
  return true;
}

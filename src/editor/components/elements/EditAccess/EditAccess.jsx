/**
 * Decides who gets the editor and who the viewer (#2196, docs/view-only.md).
 * One rule: if the editor is open, the user can edit the scene. This works out
 * why they can't (the store's `viewOnly`), moves them to the viewer, whose
 * header says why (Toolbar.jsx), and back once they can. It draws nothing.
 *
 * It also holds the team edit lock (#1267, src/editor/lib/editLock.js) while
 * a team scene is open in the editor. When a teammate has it, the user waits
 * in the viewer, and opens the editor themselves when it is free.
 */
import { useEffect, useRef } from 'react';
import { useIntl } from 'react-intl';
import useStore from '@/store';
import { useAuthContext } from '../../../contexts';
import {
  canEditTeamScene,
  isTeamInactive,
  mustView,
  viewOnlyReason
} from '../../../lib/sceneAccess';
import {
  startEditLock,
  stopEditLock,
  watchEditLock
} from '../../../lib/editLock';
import {
  formatSharedMessage,
  useSharedLocale
} from '@shared/i18n/sharedMessages';

export function EditAccess() {
  const intl = useIntl();
  // A holder without a public @username yet.
  useSharedLocale();
  const someone = formatSharedMessage('someoneName');
  const { currentUser, isLoading: isAuthLoading } = useAuthContext();
  const sceneOrgId = useStore((state) => state.sceneOrgId);
  const isInspectorEnabled = useStore((state) => state.isInspectorEnabled);
  const editLock = useStore((state) => state.editLock);
  const isLoadingScene = useStore((state) => state.isLoadingScene);
  // Re-render when the open scene or its author changes: a load, a save, a
  // copy. sceneAccess.js reads them itself.
  useStore((state) => state.sceneId);
  useStore((state) => state.authorId);
  useStore((state) => state.lockExpectedFor);
  const sceneId = STREET.utils.getCurrentSceneId() || null;

  const usesLock = !!(
    sceneId &&
    sceneOrgId &&
    currentUser &&
    canEditTeamScene(currentUser, sceneOrgId, STREET.utils.getAuthorId()) &&
    !isTeamInactive(currentUser, sceneOrgId)
  );
  // Hold it in the editor; in the viewer, watch it only while someone else's
  // lock keeps the user there.
  const lockUse = !usesLock
    ? null
    : isInspectorEnabled
      ? 'hold'
      : editLock.status === 'other'
        ? 'watch'
        : null;

  useEffect(() => {
    if (lockUse === 'hold') startEditLock(sceneId, currentUser);
    else if (lockUse === 'watch') watchEditLock(sceneId);
    else stopEditLock();
  }, [lockUse, sceneId, currentUser]);

  useEffect(() => () => stopEditLock(), []);

  // Tell the user when the lock changes hands under them.
  const previous = useRef(editLock.status);
  useEffect(() => {
    const before = previous.current;
    previous.current = editLock.status;
    if (editLock.status === 'mine' && editLock.reloaded) {
      // Someone saved since this tab loaded the scene: it was reloaded.
      STREET.notify.successMessage(
        intl.formatMessage({
          id: 'editLock.gainedReloaded',
          defaultMessage:
            'You can edit this scene now. It was reloaded with the latest changes.'
        })
      );
    } else if (before === 'other' && editLock.freed) {
      STREET.notify.successMessage(
        intl.formatMessage({
          id: 'editLock.gained',
          defaultMessage: 'You can edit this scene now.'
        })
      );
    } else if (before === 'mine' && editLock.status === 'other') {
      STREET.notify.warningMessage(
        intl.formatMessage(
          {
            id: 'editLock.lost',
            defaultMessage:
              '{name} took over editing this scene. It is view-only for you now.'
          },
          { name: editLock.holderName || someone }
        )
      );
    }
  }, [editLock, intl, someone]);

  // The one source of the reason: this keeps the store's copy current, and
  // everything else reads it there. Compared with what the store has, not with
  // the last render: loading a scene resets it.
  const reason = isAuthLoading ? null : viewOnlyReason(currentUser);
  const viewOnly = useStore((state) => state.viewOnly);
  useEffect(() => {
    if (viewOnly !== reason) useStore.getState().setViewOnly(reason);
  }, [viewOnly, reason]);

  // The viewer while the user can't edit the scene, the editor again once they
  // can: signed in as its author, made a copy, opened a scene of their own.
  // Not when a teammate's lock is freed: they may be playing, or away. And
  // someone who chose the viewer for a scene they can edit is left there.
  const inViewer = mustView(reason);
  const isEmbed = useStore((state) => state.isEmbed);
  const sentToViewer = useRef(null); // { sceneId, reason }
  useEffect(() => {
    if (inViewer) {
      sentToViewer.current = { sceneId, reason };
      if (isInspectorEnabled) useStore.getState().enterViewerMode();
      return;
    }
    // Between two scenes there is no reason either: wait for the next one.
    const sent = sentToViewer.current;
    if (!sent || isAuthLoading || isLoadingScene) return;
    if (!isInspectorEnabled) {
      if (sent.reason === 'locked' && sent.sceneId === sceneId) return;
      if (!isEmbed) useStore.getState().setIsInspectorEnabled(true);
    }
    sentToViewer.current = null;
  }, [
    inViewer,
    reason,
    sceneId,
    isInspectorEnabled,
    isAuthLoading,
    isLoadingScene,
    isEmbed
  ]);

  // A located scene that was never activated offers its location picker as it
  // loads (street-geo): not to someone who can't set it.
  const modal = useStore((state) => state.modal);
  useEffect(() => {
    if (modal === 'geo' && inViewer) useStore.getState().setModal(null);
  }, [modal, inViewer]);

  return null;
}

/**
 * The editor's view-only state (#2196, docs/view-only.md): works out why the
 * open scene can't be edited and keeps that in the store (`viewOnly`).
 *
 * Someone who can't edit the scene is in the viewer, whose header says why
 * (Toolbar.jsx); this moves them there, and into the editor once they can
 * edit. Only a team scene that a teammate is editing stays open in the editor,
 * grayed out, with this bar on top.
 *
 * Also starts and stops the team edit lock (#1267, src/editor/lib/editLock.js):
 * a team editor holds it while the scene is open in the editor. While someone
 * else has it the editor is view-only, and it switches to editing by itself
 * when the lock is free; owners and admins can take it over.
 */
import { useEffect, useRef, useState } from 'react';
import classNames from 'classnames';
import { createPortal } from 'react-dom';
import { FormattedMessage, useIntl } from 'react-intl';
import useStore from '@/store';
import { useAuthContext } from '../../../contexts';
import { Button } from '../Button';
import {
  canEditTeamScene,
  isTeamEditorRole,
  isTeamInactive,
  isTeamManagerRole,
  teamRoleOf,
  isWaitingToEdit,
  viewOnlyReason
} from '../../../lib/sceneAccess';
import {
  startEditLock,
  stopEditLock,
  takeOverEditLock
} from '../../../lib/editLock';
import { viewOnlyText } from '../../../lib/viewOnly';
import { makeSceneCopy } from '../../../lib/copyScene';
import {
  formatSharedMessage,
  useSharedLocale
} from '@shared/i18n/sharedMessages';
import styles from './ViewOnlyBar.module.scss';

export function ViewOnlyBar() {
  const intl = useIntl();
  // A holder without a public @username yet.
  useSharedLocale();
  const someone = formatSharedMessage('someoneName');
  const { currentUser, isLoading: isAuthLoading } = useAuthContext();
  const sceneOrgId = useStore((state) => state.sceneOrgId);
  const isInspectorEnabled = useStore((state) => state.isInspectorEnabled);
  const editLock = useStore((state) => state.editLock);
  // Hidden behind modals: it sits above the side panels, not above dialogs.
  const isModalOpen = useStore((state) => !!state.modal);
  const isLoadingScene = useStore((state) => state.isLoadingScene);
  const isSavingScene = useStore((state) => state.isSavingScene);
  const setModal = useStore((state) => state.setModal);
  // Re-render when the open scene, its author or its sharing changes: a load,
  // a save, a copy. sceneAccess.js reads them itself.
  useStore((state) => state.sceneId);
  useStore((state) => state.authorId);
  useStore((state) => state.sceneAllowRemix);
  useStore((state) => state.sceneVisibility);
  useStore((state) => state.lockExpectedFor);
  const sceneId = STREET.utils.getCurrentSceneId() || null;
  const [busy, setBusy] = useState(false);

  const role = sceneOrgId ? teamRoleOf(currentUser, sceneOrgId) : null;
  const isEditor = isTeamEditorRole(role);
  const isInactive = isTeamInactive(currentUser, sceneOrgId);
  // A member of a team whose members edit only their own scenes, on someone
  // else's: no lock; saving makes their own copy in the team.
  const canEdit =
    isEditor &&
    canEditTeamScene(currentUser, sceneOrgId, STREET.utils.getAuthorId());
  const shouldLock = !!(
    isInspectorEnabled &&
    sceneId &&
    sceneOrgId &&
    currentUser &&
    canEdit &&
    !isInactive
  );

  useEffect(() => {
    if (shouldLock) startEditLock(sceneId, currentUser);
    else stopEditLock();
  }, [shouldLock, sceneId, currentUser]);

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
    } else if (before === 'other' && editLock.status === 'mine') {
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
  }, [editLock.status, editLock.holderName, editLock.reloaded, intl, someone]);

  // The one source of the view-only state (#2196): this keeps the store's copy
  // current, and everything else reads it there. Compared with what the store
  // has, not with the last render: loading a scene resets it.
  const reason = isAuthLoading ? null : viewOnlyReason(currentUser);
  const viewOnly = useStore((state) => state.viewOnly);
  useEffect(() => {
    if (viewOnly !== reason) useStore.getState().setViewOnly(reason);
  }, [viewOnly, reason]);

  // The viewer while the user can't edit the scene, the editor again once they
  // can: signed in as its author, made a copy, opened a scene of their own.
  // Someone who chose the viewer for a scene they can edit is left there.
  const mustView = !!reason && !isWaitingToEdit(reason);
  const isEmbed = useStore((state) => state.isEmbed);
  const wasMustView = useRef(false);
  useEffect(() => {
    if (mustView) {
      wasMustView.current = true;
      if (isInspectorEnabled) useStore.getState().enterViewerMode();
      return;
    }
    // Between two scenes there is no reason either: wait for the next one.
    if (!wasMustView.current || isAuthLoading || isLoadingScene) return;
    wasMustView.current = false;
    if (!isInspectorEnabled && !isEmbed) {
      useStore.getState().setIsInspectorEnabled(true);
    }
  }, [mustView, isInspectorEnabled, isAuthLoading, isLoadingScene, isEmbed]);

  // A located scene that was never activated offers its location picker as it
  // loads (street-geo): not to someone who can't set it.
  const modal = useStore((state) => state.modal);
  useEffect(() => {
    if (modal === 'geo' && reason && reason !== 'acquiring') {
      useStore.getState().setModal(null);
    }
  }, [modal, reason]);

  if (
    !isInspectorEnabled ||
    !isWaitingToEdit(reason) ||
    isModalOpen ||
    isLoadingScene
  ) {
    return null;
  }

  const takeOver = async () => {
    setBusy(true);
    try {
      await takeOverEditLock();
    } finally {
      setBusy(false);
    }
  };

  const isLocked = reason === 'locked';
  return createPortal(
    <div
      className={classNames(styles.bar, {
        // Usually over before it could be read.
        [styles.delayed]: reason === 'acquiring'
      })}
      role="status"
      data-testid="view-only-bar"
    >
      <span>
        {viewOnlyText(reason, editLock.holderName)}
        {isLocked && (
          <>
            {' '}
            <FormattedMessage
              id="viewOnlyBar.waiting"
              defaultMessage="You can edit as soon as they are done."
            />
          </>
        )}
      </span>
      <div className={classNames(styles.actions, { [styles.busy]: busy })}>
        {isLocked && isTeamManagerRole(role) && (
          <Button variant="toolbtn" disabled={busy} onClick={takeOver}>
            <FormattedMessage
              id="editLock.takeOver"
              defaultMessage="Take over"
            />
          </Button>
        )}
        <Button variant="toolbtn" onClick={() => setModal('scenes')}>
          <FormattedMessage
            id="viewOnlyBar.open"
            defaultMessage="Open another scene"
          />
        </Button>
        <Button
          disabled={busy || isSavingScene}
          onClick={() => makeSceneCopy(currentUser, reason)}
        >
          <FormattedMessage
            id="viewOnlyBar.makeCopy"
            defaultMessage="Make a copy"
          />
        </Button>
      </div>
    </div>,
    document.body
  );
}

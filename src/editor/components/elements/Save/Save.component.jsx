import { useState, useEffect, useRef } from 'react';
import { useIntl } from 'react-intl';
import * as Sentry from '@sentry/react';
import { saveSceneWithScreenshot } from '@/editor/lib/SceneUtils';
import useStore from '@/store';
import {
  canCopyScene,
  canSaveInPlace,
  sceneSaveMode
} from '@/editor/lib/sceneAccess';
import { Button } from '@/editor/components/elements';
import {
  CloudSavedIcon,
  CloudSavingIcon,
  CloudNotSavedIcon
} from '@shared/icons';
import debounce from 'lodash-es/debounce';
import Events from '@/editor/lib/Events';
import { HoverCard } from 'radix-ui';
import { SaveStatusCard, describeSaveState } from './SaveStatusCard';
import cardStyles from './SaveStatusCard.module.scss';

export const Save = ({ currentUser }) => {
  const intl = useIntl();
  const [savedScene, setSavedScene] = useState(false);
  const editedWhileSaving = useRef(false);
  const currentUserRef = useRef(currentUser);
  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);
  const {
    isSavingScene,
    isAutoSave,
    doSaveAs,
    doPromptTitle,
    openSignInToSave,
    saveScene,
    postSaveScene
  } = useStore();

  useEffect(() => {
    if (savedScene) {
      debounce(() => {
        setSavedScene(false);
      }, 1000);
    }
  }, [savedScene]);

  useEffect(() => {
    const autoSaveScene = debounce((cmd) => {
      if (cmd) {
        // Your personal scene, or a team scene this tab holds the lock of.
        if (currentUser && canSaveInPlace(currentUser)) {
          // The running save doesn't have this edit: save again after it.
          if (useStore.getState().isSavingScene) {
            editedWhileSaving.current = true;
          } else {
            saveScene(false, false, { autoSave: true });
          }
        }
      } else {
        // History cleared (new/loaded scene): drop any queued follow-up save.
        editedWhileSaving.current = false;
      }
    }, 1000);
    const onHistoryChanged = (cmd) => {
      if (!cmd) {
        autoSaveScene.cancel();
        editedWhileSaving.current = false;
        return;
      }
      autoSaveScene(cmd);
    };
    const sceneEl = document.querySelector('a-scene');
    const clearPending = () => {
      autoSaveScene.cancel();
      editedWhileSaving.current = false;
    };
    Events.on('historychanged', onHistoryChanged);
    sceneEl?.addEventListener('newScene', clearPending);
    return () => {
      autoSaveScene.cancel();
      Events.off('historychanged', onHistoryChanged);
      sceneEl?.removeEventListener('newScene', clearPending);
    };
  }, [currentUser]); // eslint-disable-line react-hooks/exhaustive-deps

  // Re-render when the team scene's lock or team changes (sceneSaveMode
  // reads them from the store).
  useStore((state) => state.editLock.status);
  useStore((state) => state.sceneOrgId);
  useStore((state) => state.viewOnly);
  useStore((state) => state.sceneVisibility);
  useStore((state) => state.sceneAllowRemix);
  const saveFailure = useStore((state) => state.saveFailure);
  const saveMode = currentUser ? sceneSaveMode(currentUser) : null;
  const isAuthor = () => saveMode === 'own' || saveMode === 'team';
  // Nothing to save here: a team scene someone else is editing, one the
  // user may only view, or a scene they may not copy either (#2196).
  const isBlockedTeamScene =
    ['team-locked', 'team-viewer', 'team-inactive'].includes(saveMode) ||
    (saveMode === 'copy' && !canCopyScene(currentUser));

  const handleSave = async (saveAs, doPromptTitle, autoSave) => {
    // As the save started: the lock or scene may be gone once it fails.
    const saveModeAtStart = sceneSaveMode(currentUser);
    try {
      await saveSceneWithScreenshot(currentUser, saveAs, doPromptTitle, {
        autoSave
      });
    } catch (error) {
      const { sceneOrgId, newSceneTarget } = useStore.getState();
      const orgId =
        sceneOrgId || newSceneTarget?.orgId || currentUser?.activeOrgId;
      const team = (currentUser?.orgs || []).find((o) => o.orgId === orgId);
      const errorCode = error?.code || error?.cause?.code;
      Sentry.captureException(error, {
        // One issue per cause, not one for every failed save.
        fingerprint: ['{{ default }}', String(errorCode)],
        tags: {
          action: 'save_scene',
          error_code: errorCode,
          save_mode: saveModeAtStart,
          team_role: team?.role || 'none',
          team_status: team?.status || 'none'
        },
        extra: { orgId, saveAs: !!saveAs }
      });
      // A failed save shows in SaveStatusBanner until one succeeds.
      if (!useStore.getState().saveFailure) {
        STREET.notify.errorMessage(
          `Error trying to save 3DStreet scene to cloud. Error: ${error}`
        );
      }
      console.error(error);
    } finally {
      postSaveScene();
      setSavedScene(true);
      if (editedWhileSaving.current) {
        editedWhileSaving.current = false;
        // Next tick: isSavingScene must be seen going false first.
        // Read live currentUserRef so signing out mid-save never pops SignInModal.
        setTimeout(() => {
          const liveUser = currentUserRef.current;
          if (liveUser && canSaveInPlace(liveUser)) {
            saveScene(false, false, { autoSave: true });
          }
        });
      }
    }
  };

  useEffect(() => {
    if (isSavingScene) {
      handleSave(doSaveAs, doPromptTitle, isAutoSave);
    }
  }, [isSavingScene]); // eslint-disable-line react-hooks/exhaustive-deps

  // The icon's state, which the hover card explains (#2248).
  let state;
  if (!currentUser) state = 'signedOut';
  else if (isSavingScene) state = 'saving';
  else if (isBlockedTeamScene) state = 'blocked';
  else if (!isAuthor()) state = 'copy';
  else if (saveFailure) state = 'failed';
  else state = 'saved';

  const [cardOpen, setCardOpen] = useState(false);
  const editLock = useStore((s) => s.editLock);
  const { title } = describeSaveState(intl, state, saveMode, editLock);

  const runAction = (action) => {
    setCardOpen(false);
    if (action === 'signIn') openSignInToSave();
    else if (action === 'saveAs') saveScene(true, true);
    else if (action === 'save') saveScene(false);
    else if (action === 'move') useStore.getState().openShareSettings();
    else if (action === 'share') useStore.getState().setModal('share');
  };
  // What clicking the icon does: the state's action, or save again. A team
  // scene that can't be saved here, or a save in flight: nothing.
  const onClick = {
    signedOut: () => runAction('signIn'),
    copy: () => runAction('saveAs'),
    failed: () => runAction('save'),
    saved: () => runAction('save')
  }[state];

  const Icon =
    state === 'saving'
      ? CloudSavingIcon
      : state === 'saved'
        ? CloudSavedIcon
        : CloudNotSavedIcon;

  return (
    <HoverCard.Root
      open={cardOpen}
      onOpenChange={setCardOpen}
      openDelay={150}
      closeDelay={200}
    >
      <HoverCard.Trigger asChild>
        <Button
          variant="save"
          aria-label={title}
          data-save-state={state}
          onClick={onClick}
        >
          <Icon />
        </Button>
      </HoverCard.Trigger>
      <HoverCard.Portal>
        <HoverCard.Content
          side="bottom"
          align="end"
          sideOffset={6}
          collisionPadding={8}
          className={cardStyles.content}
        >
          <SaveStatusCard
            state={state}
            saveMode={saveMode}
            currentUser={currentUser}
            onAction={runAction}
          />
          <HoverCard.Arrow className={cardStyles.arrow} />
        </HoverCard.Content>
      </HoverCard.Portal>
    </HoverCard.Root>
  );
};

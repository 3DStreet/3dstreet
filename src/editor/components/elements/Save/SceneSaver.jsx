/**
 * Runs the saves the store asks for (`saveScene` sets isSavingScene) and the
 * editor's autosave. Mounted once in Main, in the editor and the viewer: a
 * copy is made from the viewer (#2196), and a save must run once however often
 * the Save buttons mount.
 */
import { useEffect, useRef } from 'react';
import * as Sentry from '@sentry/react';
import debounce from 'lodash-es/debounce';
import { saveSceneWithScreenshot } from '@/editor/lib/SceneUtils';
import { canSaveInPlace, sceneSaveMode } from '@/editor/lib/sceneAccess';
import Events from '@/editor/lib/Events';
import { useAuthContext } from '@/editor/contexts';
import useStore from '@/store';

export function SceneSaver() {
  const { currentUser } = useAuthContext();
  const editedWhileSaving = useRef(false);
  const currentUserRef = useRef(currentUser);
  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);
  const isSavingScene = useStore((state) => state.isSavingScene);
  const isInspectorEnabled = useStore((state) => state.isInspectorEnabled);

  useEffect(() => {
    // Nothing done while playing is saved (docs/agent-context/play-mode.md).
    if (!isInspectorEnabled) return undefined;
    const autoSaveScene = debounce((cmd) => {
      if (cmd) {
        // Your personal scene, or a team scene this tab holds the lock of.
        if (currentUser && canSaveInPlace(currentUser)) {
          // The running save doesn't have this edit: save again after it.
          if (useStore.getState().isSavingScene) {
            editedWhileSaving.current = true;
          } else {
            useStore.getState().saveScene(false, false, { autoSave: true });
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
  }, [currentUser, isInspectorEnabled]);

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
      useStore.getState().postSaveScene();
      if (editedWhileSaving.current) {
        editedWhileSaving.current = false;
        // Next tick: isSavingScene must be seen going false first.
        // Read live currentUserRef so signing out mid-save never pops SignInModal.
        setTimeout(() => {
          const liveUser = currentUserRef.current;
          if (liveUser && canSaveInPlace(liveUser)) {
            useStore.getState().saveScene(false, false, { autoSave: true });
          }
        });
      }
    }
  };

  useEffect(() => {
    if (isSavingScene) {
      const { doSaveAs, doPromptTitle, isAutoSave } = useStore.getState();
      handleSave(doSaveAs, doPromptTitle, isAutoSave);
    }
  }, [isSavingScene]); // eslint-disable-line react-hooks/exhaustive-deps

  return null;
}

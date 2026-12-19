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
import { Tooltip } from 'radix-ui';

const TooltipWrapper = ({ children, content, side = 'bottom', ...props }) => {
  return (
    <Tooltip.Root delayDuration={0}>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          side={side}
          sideOffset={5}
          style={{
            backgroundColor: '#2d2d2d',
            color: 'white',
            padding: '8px 12px',
            borderRadius: '6px',
            fontSize: '12px',
            border: '1px solid #4b4b4b',
            zIndex: 1000
          }}
          {...props}
        >
          {content}
          <Tooltip.Arrow style={{ fill: '#2d2d2d' }} />
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
};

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

  const handleUnsignedSave = () => {
    openSignInToSave();
  };

  return (
    <Tooltip.Provider>
      <div>
        {currentUser ? (
          <div className="relative">
            {isSavingScene ? (
              <TooltipWrapper
                content={intl.formatMessage({
                  id: 'save.saving',
                  defaultMessage: 'Saving...'
                })}
              >
                <Button variant="save">
                  <CloudSavingIcon />
                </Button>
              </TooltipWrapper>
            ) : (
              <>
                {isBlockedTeamScene ? (
                  // A team scene someone else is editing, or a viewer's:
                  // nothing to save here (EditLockBanner says why).
                  <TooltipWrapper
                    content={intl.formatMessage({
                      id: 'save.teamSceneNotEditable',
                      defaultMessage:
                        "Not saved: you can't edit this team scene right now"
                    })}
                  >
                    <Button variant="save">
                      <CloudNotSavedIcon />
                    </Button>
                  </TooltipWrapper>
                ) : !isAuthor() ? (
                  <TooltipWrapper
                    content={intl.formatMessage({
                      id: 'save.notSavedSaveAs',
                      defaultMessage: 'Scene not saved, press to save as...'
                    })}
                  >
                    <Button
                      onClick={() => {
                        saveScene(true, true);
                      }}
                      variant="save"
                    >
                      <CloudNotSavedIcon />
                    </Button>
                  </TooltipWrapper>
                ) : saveFailure ? (
                  <TooltipWrapper
                    content={intl.formatMessage({
                      id: 'save.failedRetry',
                      defaultMessage: 'Not saved, press to try again'
                    })}
                  >
                    <Button
                      onClick={() => {
                        saveScene(false);
                      }}
                      variant="save"
                    >
                      <CloudNotSavedIcon />
                    </Button>
                  </TooltipWrapper>
                ) : (
                  <TooltipWrapper
                    content={intl.formatMessage({
                      id: 'save.savedSaveAgain',
                      defaultMessage:
                        'Scene saved to cloud, press to save again'
                    })}
                  >
                    <Button
                      onClick={() => {
                        saveScene(false);
                      }}
                      variant="save"
                    >
                      <CloudSavedIcon />
                    </Button>
                  </TooltipWrapper>
                )}
              </>
            )}
          </div>
        ) : (
          <TooltipWrapper
            content={intl.formatMessage({
              id: 'save.notSavedSignIn',
              defaultMessage: 'Scene not saved, sign in to save as...'
            })}
          >
            <Button
              onClick={!isSavingScene ? handleUnsignedSave : undefined}
              variant="save"
            >
              <CloudNotSavedIcon />
            </Button>
          </TooltipWrapper>
        )}
      </div>
    </Tooltip.Provider>
  );
};

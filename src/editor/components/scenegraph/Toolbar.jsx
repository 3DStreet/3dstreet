/* global STREET */
import { useCallback, useEffect, useRef, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Tooltip } from 'radix-ui';
import {
  faPlay,
  faPause,
  faStop,
  faRotateRight,
  faFlagCheckered,
  faTriangleExclamation,
  faArrowUpRightFromSquare,
  faCopy,
  faLock,
  faLockOpen,
  faPenToSquare
} from '@fortawesome/free-solid-svg-icons';
import posthog from 'posthog-js';
import useStore from '@/store';
import {
  canCopyScene,
  isTeamManagerRole,
  mustView,
  teamRoleOf,
  viewOnlyReason
} from '@/editor/lib/sceneAccess';
import { makeSceneCopy } from '@/editor/lib/copyScene';
import { viewOnlyText } from '@/editor/lib/viewOnly';
import {
  formatSharedMessage,
  useSharedLocale
} from '@shared/i18n/sharedMessages';
import { useAuthContext } from '@/editor/contexts';
import { useHasPlayable, useHasBuildArea, useHasTraffic } from '@/editor/hooks';
import { openSceneInNewEditor } from '@/editor/lib/sceneHandoff';
import { getCurrentCameraState } from '@/editor/lib/cameraUtils.js';
import { getUserProfile } from '@shared/utils/username';
import { takeOverEditLock } from '@/editor/lib/editLock';
import { commonMessages } from '@/editor/i18n/commonMessages';
import SceneHeader from './SceneHeader';
import { AccountButton } from '../elements/AccountButton';
import { Button } from '../elements/Button';
import { AwesomeIcon } from '../elements/AwesomeIcon';
import { ViewerSnapshot } from '../elements/ViewerSnapshot/ViewerSnapshot';
import { HandoffPrompt } from '../elements/HandoffPrompt';
import { ToolTip } from '../elements/PrimaryToolbar/PrimaryToolbar';
import primaryStyles from '../elements/PrimaryToolbar/PrimaryToolbar.module.scss';
import styles from './Toolbar.module.scss';
import { formatSimTime } from '@/aframe-components/play/format-sim-time';

function getPlayModeSystem() {
  return document.querySelector('a-scene')?.systems?.['play-mode'];
}

/** A manager takes a team scene over from the teammate editing it. */
async function takeOverAndEdit(currentUser, intl) {
  try {
    await takeOverEditLock(STREET.utils.getCurrentSceneId(), currentUser);
  } catch (error) {
    console.error('Taking over the scene failed:', error);
    STREET.notify?.errorMessage(
      intl.formatMessage({
        id: 'editLock.takeOverFailed',
        defaultMessage: 'Could not take over. Please try again.'
      })
    );
  }
}

/**
 * The mode-manager's current control mode ('editor' | 'viewer' |
 * 'drive' | ...), tracked reactively via the mode-changed scene event.
 */
function useControlMode() {
  const [mode, setMode] = useState(null);
  useEffect(() => {
    const sceneEl = document.querySelector('a-scene');
    if (!sceneEl) return undefined;
    const update = () =>
      setMode(sceneEl.systems?.['mode-manager']?.getMode() || null);
    update();
    sceneEl.addEventListener('mode-changed', update);
    return () => sceneEl.removeEventListener('mode-changed', update);
  }, []);
  return mode;
}

/**
 * Simulation clock pill, shown while playing. Displays
 * play-mode.runTime() (scene-timer.simulationTime, the clock every
 * play feature reads) and doubles as the pause/resume toggle.
 */
function SimClock() {
  const isPlayPaused = useStore((s) => s.isPlayPaused);
  const playOutcome = useStore((s) => s.playOutcome);
  const playOutcomeTimeMs = useStore((s) => s.playOutcomeTimeMs);
  const [simMs, setSimMs] = useState(0);
  const rafRef = useRef(null);

  useEffect(() => {
    let lastUpdate = 0;
    const loop = (now) => {
      rafRef.current = requestAnimationFrame(loop);
      if (now - lastUpdate < 100) return;
      lastUpdate = now;
      setSimMs(getPlayModeSystem()?.runTime() || 0);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, []);

  const intl = useIntl();
  // Separate formatMessage calls so formatjs can statically extract
  // each descriptor.
  const pausedTitle = intl.formatMessage({
    id: 'viewer.simClockPaused',
    defaultMessage: 'Paused — click to resume'
  });
  const runningTitle = intl.formatMessage({
    id: 'viewer.simClockRunning',
    defaultMessage: 'Simulation time — click to pause'
  });
  const finishTitle = intl.formatMessage(
    {
      id: 'viewer.simClockFinish',
      defaultMessage: 'Finished in {time} — press Reset to race again'
    },
    { time: formatSimTime(playOutcomeTimeMs) }
  );
  const crashTitle = intl.formatMessage(
    {
      id: 'viewer.simClockCrash',
      defaultMessage: 'Crash at {time}'
    },
    { time: formatSimTime(playOutcomeTimeMs) }
  );

  const isFinish = playOutcome === 'finish';
  const isCrash = playOutcome === 'crash';
  // Outcome states freeze the display value so the user sees the
  // event time, not the still-running sim clock.
  const displayMs = isFinish || isCrash ? playOutcomeTimeMs : simMs;
  const icon = isFinish
    ? faFlagCheckered
    : isCrash
      ? faTriangleExclamation
      : isPlayPaused
        ? faPlay
        : faPause;
  const title = isFinish
    ? finishTitle
    : isCrash
      ? crashTitle
      : isPlayPaused
        ? pausedTitle
        : runningTitle;
  const className = [
    styles.simClock,
    isFinish ? styles.simClockFinish : '',
    isCrash ? styles.simClockCrash : '',
    !isFinish && !isCrash && isPlayPaused ? styles.simClockPaused : ''
  ].join(' ');

  return (
    <button
      type="button"
      className={className}
      onClick={() => getPlayModeSystem()?.togglePause()}
      title={title}
    >
      <AwesomeIcon icon={icon} size={10} />
      <span className={styles.simClockValue}>{formatSimTime(displayMs)}</span>
    </button>
  );
}

/**
 * Viewer top bar, shown whenever the scene is presented without the editor
 * (inspector closed). One component for every audience (#2196,
 * docs/view-only.md), with the editor's own header (SceneHeader):
 *   - can edit the scene (author, team editor, unsaved local scene): "Edit"
 *     opens the editor
 *   - can't: the header says why, and "Make a copy" where that is allowed
 *   - a teammate is editing it: "Edit" waits for them; managers can take over
 * Play/pause controls appear only when the scene has a registered
 * playable capability: static scenes never see them.
 */
function Toolbar() {
  const intl = useIntl();
  const isInspectorEnabled = useStore((s) => s.isInspectorEnabled);
  const setIsInspectorEnabled = useStore((s) => s.setIsInspectorEnabled);
  const isPlaying = useStore((s) => s.isPlaying);
  const isPlayPaused = useStore((s) => s.isPlayPaused);
  const { currentUser, isLoading: isAuthLoading } = useAuthContext() || {};
  const hasPlayable = useHasPlayable();
  const hasBuildArea = useHasBuildArea();
  const hasTraffic = useHasTraffic();
  const isShowingShots = useStore((s) => !!s.shotTour);
  // ?embed=true (docs/visitor-build.md): an <iframe> on another site gets
  // the scene and its play controls only — no app switcher, byline or
  // Edit action. A build scene's Open in 3DStreet stays: it is the
  // visitor's way to keep their work.
  const isEmbed = useStore((s) => s.isEmbed);
  // Open in 3DStreet's link when its new tab was blocked (HandoffPrompt).
  const [handoffUrl, setHandoffUrl] = useState(null);
  const closeHandoffPrompt = useCallback(
    () => setHandoffUrl(null),
    [setHandoffUrl]
  );
  const controlMode = useControlMode();
  // First-entry call-to-action: until Play has run once for this scene
  // load, the idle Start is a large centered button instead of the small
  // shuttle, so a visitor knows what to press (hotspot tour, traffic, or
  // the car). After the first Start (or an auto-start) the small shuttle
  // is enough. Reset per scene load. Owners never see it: they enter the
  // viewer through Start.
  const [hasPlayedThisScene, setHasPlayedThisScene] = useState(false);
  useEffect(() => {
    if (isPlaying) setHasPlayedThisScene(true);
  }, [isPlaying]);
  useEffect(() => {
    const sceneEl = AFRAME.scenes[0] || document.querySelector('a-scene');
    if (!sceneEl) return undefined;
    const reset = () => setHasPlayedThisScene(false);
    sceneEl.addEventListener('newScene', reset);
    return () => sceneEl.removeEventListener('newScene', reset);
  }, []);
  const [authorId, setAuthorId] = useState(null);
  const [authorUsername, setAuthorUsername] = useState(null);

  // Resolve the scene creator's username for the "by {creator}" byline.
  // authorId lives on the scene's `metadata` component, stamped a tick after
  // the `newScene` event fires — so key off that event, not just auth/mode
  // state. Otherwise a viewer that mounted before the scene finished loading
  // reads no author and the byline never appears (the original bug). Shown to
  // the owner too, so an owner viewing their own scene still gets the byline.
  // socialProfile reads require auth (firestore.rules), so signed-out visitors
  // get no byline yet.
  useEffect(() => {
    const sceneEl = AFRAME.scenes[0] || document.querySelector('a-scene');
    if (!sceneEl) return undefined;
    let cancelled = false;
    const resolveByline = () => {
      // metadata is stamped synchronously right after createElementsFromJSON
      // returns (just after newScene) — defer one tick so authorId is readable.
      setTimeout(() => {
        if (cancelled) return;
        const id = STREET.utils.getAuthorId() || null;
        setAuthorId(id);
        setAuthorUsername(null);
        if (!id || !currentUser) return;
        getUserProfile(id)
          .then((profile) => {
            if (!cancelled && profile?.username) {
              setAuthorUsername(profile.username);
            }
          })
          .catch(() => {});
      }, 0);
    };
    resolveByline(); // catch a scene already loaded before this effect ran
    sceneEl.addEventListener('newScene', resolveByline);
    // Re-resolve after a save completes: the post-sign-in fork (SignInModal's
    // onSuccess) reassigns the scene to the newly signed-in user by rewriting
    // metadata + URL hash without a newScene event, so authorship must be
    // re-read or Edit keeps treating the new owner as a visitor (#1949).
    const unsubscribeSave = useStore.subscribe(
      (state) => state.isSavingScene,
      (isSavingScene) => {
        if (!isSavingScene) resolveByline();
      }
    );
    return () => {
      cancelled = true;
      sceneEl.removeEventListener('newScene', resolveByline);
      unsubscribeSave();
    };
  }, [currentUser]);

  // Re-read what the user may do when the scene, its author or its sharing
  // changes; sceneAccess.js reads them itself.
  useStore((state) => state.sceneId);
  useStore((state) => state.authorId);
  useStore((state) => state.sceneOrgId);
  useStore((state) => state.sceneAllowRemix);
  const sceneVisibility = useStore((state) => state.sceneVisibility);
  const editLock = useStore((state) => state.editLock);
  const isSavingScene = useStore((state) => state.isSavingScene);
  useSharedLocale();
  // While Firebase is still restoring the session on a cloud scene we can't
  // tell a visitor from the scene's own author: Edit, disabled, for ~1s.
  const authPending = isAuthLoading && !!authorId && !currentUser;
  const reason = isAuthLoading ? null : viewOnlyReason(currentUser);
  const cannotEdit = mustView(reason);
  const isLocked = reason === 'locked';
  const canCopy = canCopyScene(currentUser);
  const reasonText = cannotEdit
    ? viewOnlyText(reason, {
        holderName: editLock.holderName,
        copiesOff: useStore.getState().sceneAllowRemix === false
      })
    : null;
  const canTakeOver =
    isLocked &&
    isTeamManagerRole(teamRoleOf(currentUser, useStore.getState().sceneOrgId));
  const [isTakingOver, setIsTakingOver] = useState(false);
  const takeOver = () => {
    setIsTakingOver(true);
    takeOverAndEdit(currentUser, intl).then(() => setIsTakingOver(false));
  };
  const editLabel = intl.formatMessage({
    id: 'toolbar.edit',
    defaultMessage: 'Edit'
  });
  const copyLabel = intl.formatMessage({
    id: 'viewOnlyBar.makeCopy',
    defaultMessage: 'Make a copy'
  });

  // Shared by the Edit button and the viewer's Escape key so the gate can't
  // diverge.
  const handleEnterEditor = useCallback(() => {
    if (authPending || cannotEdit) return;
    setIsInspectorEnabled(true);
  }, [authPending, cannotEdit, setIsInspectorEnabled]);

  // Escape backs out one level. Stopping is entry-aware (#1824 Q1):
  // Play entered from the editor pops straight back to the editor (the
  // simulation and the mode were entered as one step, so they exit as
  // one); a visitor's session pops to View-idle, and the next press
  // opens the editor, for someone who can edit the scene.
  useEffect(() => {
    if (isInspectorEnabled) return undefined;
    const onKeyDown = (e) => {
      if (e.code !== 'Escape') return;
      if (e.defaultPrevented) return;
      // A modal owns Escape while it is open (it closes itself on keyup,
      // which fires after this keydown — acting here too would close the
      // modal AND kick the user out of the viewer in one press).
      if (useStore.getState().modal) return;
      const a = document.activeElement;
      if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA')) return;
      const playMode = getPlayModeSystem();
      const hotspotSystem = AFRAME.scenes[0]?.systems?.['focus-hotspot'];
      // ?embed=true hides Edit, so its keyboard path is closed too: an
      // idle embed has no level left to back out to, and opening the
      // editor (or the sign-in modal) inside a host's <iframe> is wrong.
      if (
        useStore.getState().isEmbed &&
        !hotspotSystem?.focusedEl &&
        !playMode?.isPlaying
      ) {
        return;
      }
      e.preventDefault();
      if (hotspotSystem?.focusedEl) {
        // A focused hotspot is one level deeper than playing: Escape backs
        // out to the overview before it ever stops the session (focus is
        // only possible while playing, so this check comes first).
        hotspotSystem.returnToOverview();
      } else if (playMode?.isPlaying) {
        useStore.getState().stopPlaying();
      } else {
        handleEnterEditor();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isInspectorEnabled, handleEnterEditor]);

  if (isInspectorEnabled) return null;
  // A counting millisecond clock only earns its place when time IS the
  // game (drive mode: lap timing, crash penalties). Other simulations
  // (traffic, replay) get a plain pause toggle instead.
  const showSimClock = controlMode === 'drive';
  // Pause only where something moves, or where the scene is paused already (a
  // gamepad can do that).
  const showPause =
    hasTraffic || isPlayPaused || ['drive', 'fly'].includes(controlMode);

  // The one next step, top right: a copy, taking over, or editing.
  const copies = cannotEdit && !isLocked;
  const primary = copies
    ? canCopy && {
        label: copyLabel,
        icon: faCopy,
        disabled: isSavingScene,
        onClick: () => makeSceneCopy(currentUser, reason)
      }
    : canTakeOver
      ? {
          label: intl.formatMessage({
            id: 'editLock.takeOver',
            defaultMessage: 'Take over'
          }),
          icon: faPenToSquare,
          disabled: isTakingOver,
          onClick: takeOver
        }
      : {
          label: editLabel,
          icon: faPenToSquare,
          disabled: authPending || isLocked,
          onClick: handleEnterEditor
        };
  const shareLabel = intl.formatMessage(commonMessages.share);

  return (
    <>
      {/* The editor's own header, where it is in the editor. */}
      {!isEmbed && (
        <div id="scenegraph" className="scenegraph">
          <div className="scenegraph-panel hide viewer-header">
            <SceneHeader
              currentUser={currentUser}
              isViewer
              note={
                isLocked ? (
                  <div
                    className="scene-locked-note"
                    data-testid="viewer-view-only-reason"
                    title={reasonText}
                  >
                    <FormattedMessage
                      id="viewer.teammateEditing"
                      defaultMessage="{name} is editing this scene"
                      values={{
                        name:
                          editLock.holderName ||
                          formatSharedMessage('someoneName')
                      }}
                    />
                  </div>
                ) : (
                  (authorUsername || reasonText) && (
                    <>
                      {authorUsername && (
                        <div>
                          <FormattedMessage
                            id="viewer.byAuthor"
                            defaultMessage="by {username}"
                            values={{ username: authorUsername }}
                          />
                        </div>
                      )}
                      {reasonText && (
                        <div data-testid="viewer-view-only-reason">
                          {reasonText}
                        </div>
                      )}
                    </>
                  )
                )
              }
            />
          </div>
        </div>
      )}

      {/* Shuttle controls, centered like the editor's PrimaryToolbar.
          Shown to anyone viewing a scene with something playable — owner
          or visitor — because playing mutates nothing persistent (the
          design doc: "Playing requires no permission"). This also matches
          the `P` shortcut, which already gates on hasPlayable() alone.
          Drive still requires an explicit action, so a visitor is never
          dropped into a vehicle they didn't ask for. Static scenes
          (hasPlayable === false) only get the snapshot, which sits here as
          Capture & Render does in the editor. */}
      <div id="viewer-shuttle" className={`clickable ${styles.shuttleDock}`}>
        <div className={primaryStyles.wrapper}>
          <Tooltip.Provider>
            {hasPlayable &&
              (isPlaying || hasPlayedThisScene) &&
              (isPlaying ? (
                <>
                  {showPause && (
                    <>
                      {showSimClock ? (
                        <SimClock />
                      ) : (
                        <ToolTip
                          content={
                            isPlayPaused
                              ? intl.formatMessage({
                                  id: 'viewer.resumeTitle',
                                  defaultMessage: 'Resume the simulation'
                                })
                              : intl.formatMessage({
                                  id: 'viewer.pauseTitle',
                                  defaultMessage: 'Pause the simulation'
                                })
                          }
                        >
                          <Button
                            variant="toolbtn"
                            onClick={() => getPlayModeSystem()?.togglePause()}
                            leadingIcon={
                              <AwesomeIcon
                                icon={isPlayPaused ? faPlay : faPause}
                                size={14}
                              />
                            }
                          >
                            {isPlayPaused ? (
                              <FormattedMessage
                                id="viewer.resume"
                                defaultMessage="Resume"
                              />
                            ) : (
                              <FormattedMessage
                                id="viewer.pause"
                                defaultMessage="Pause"
                              />
                            )}
                          </Button>
                        </ToolTip>
                      )}
                      <div className={primaryStyles.divider} />
                    </>
                  )}
                  {/* A quick restart (t=0, running), paused or not: matches R /
                    gamepad Y mid-drive. The shots have Start over instead. */}
                  {!isShowingShots && (
                    <>
                      <Button
                        variant="toolbtn"
                        onClick={() => getPlayModeSystem()?.reset()}
                        leadingIcon={
                          <AwesomeIcon icon={faRotateRight} size={14} />
                        }
                      >
                        <FormattedMessage
                          id="viewer.reset"
                          defaultMessage="Reset"
                        />
                      </Button>
                      <div className={primaryStyles.divider} />
                    </>
                  )}
                  {/* Entry-aware (#1824 Q1): back to the editor if Play was
                    entered from there, else to View-idle. */}
                  <Button
                    variant="toolbtn"
                    onClick={() => useStore.getState().stopPlaying()}
                    leadingIcon={<AwesomeIcon icon={faStop} size={14} />}
                  >
                    <FormattedMessage id="viewer.stop" defaultMessage="Stop" />
                  </Button>
                </>
              ) : (
                <Button
                  variant="toolbtn"
                  onClick={() => getPlayModeSystem()?.start()}
                  leadingIcon={<AwesomeIcon icon={faPlay} size={14} />}
                >
                  <FormattedMessage id="viewer.play" defaultMessage="Start" />
                </Button>
              ))}
            {hasPlayable && (isPlaying || hasPlayedThisScene) && (
              <div className={primaryStyles.divider} />
            )}
            {/* Capture-only snapshot (#1824 Q2): instant capture +
                non-blocking toast; no modal, no pause. The richer
                Capture & Render flow stays an editor action. */}
            <ViewerSnapshot />
          </Tooltip.Provider>
        </div>
      </div>

      {/* First-entry Start: large and centered until Play has run once
          for this scene load (see hasPlayedThisScene). */}
      {hasPlayable && !isPlaying && !hasPlayedThisScene && (
        <div className={`clickable ${styles.startCta}`}>
          <button
            id="viewer-start-cta"
            type="button"
            className={styles.startCtaButton}
            onClick={() => getPlayModeSystem()?.start()}
          >
            <AwesomeIcon icon={faPlay} size={28} />
            <FormattedMessage id="viewer.play" defaultMessage="Start" />
          </button>
        </div>
      )}

      {/* Identity + access, top-right: the editor's hidden right panel, with
          the next step for this user in place of the panel toggle. */}
      {(!isEmbed || (hasBuildArea && canCopy)) && (
        <div id="viewer-right-dock" className={`clickable ${styles.rightDock}`}>
          <Tooltip.Provider>
            {/* Visitor Build (docs/visitor-build.md): take the scene, the
            visitor's objects included, into a fresh editor tab as an
            unsaved draft via the JSON-in-hash loader. Save there signs
            them in and saves it as their own scene. */}
            {hasBuildArea && canCopy && (
              <ToolTip
                content={intl.formatMessage({
                  id: 'viewer.openInEditorTitle',
                  defaultMessage:
                    'Open this scene, with what you placed, in a new 3DStreet editor tab to keep working on it'
                })}
              >
                <Button
                  variant="toolbtn"
                  onClick={() => {
                    posthog.capture('visitor_build_open_in_editor', {
                      scene_id: STREET.utils.getCurrentSceneId(),
                      placed_count: useStore.getState().buildPlacedCount,
                      is_embed: isEmbed
                    });
                    setHandoffUrl(null);
                    openSceneInNewEditor({
                      getCameraState: getCurrentCameraState
                    })
                      .then(({ url, opened }) => {
                        // Popup blocked: offer the link behind a fresh
                        // click instead of losing the design.
                        if (!opened) setHandoffUrl(url);
                      })
                      .catch((err) => {
                        console.error('Open in 3DStreet failed:', err);
                        STREET.notify?.errorMessage(
                          intl.formatMessage({
                            id: 'viewer.openInEditorFailed',
                            defaultMessage:
                              'Could not open the scene in a new tab. Please try again.'
                          })
                        );
                      });
                  }}
                  leadingIcon={
                    <AwesomeIcon icon={faArrowUpRightFromSquare} size={14} />
                  }
                >
                  <FormattedMessage
                    id="viewer.openInEditor"
                    defaultMessage="Open in 3DStreet"
                  />
                </Button>
              </ToolTip>
            )}
            {!isEmbed && (
              <>
                <Button
                  variant="toolbtn"
                  onClick={() => useStore.getState().setModal('share')}
                  aria-label={shareLabel}
                  leadingIcon={
                    <AwesomeIcon
                      icon={sceneVisibility === 'private' ? faLock : faLockOpen}
                      size={18}
                    />
                  }
                >
                  <span className={styles.wideOnly}>{shareLabel}</span>
                </Button>
                {primary && (
                  <Button
                    onClick={primary.onClick}
                    disabled={primary.disabled}
                    title={(primary.disabled && reasonText) || undefined}
                    aria-label={primary.label}
                  >
                    {/* Only the icon on a phone. */}
                    <span className={styles.narrowOnly}>
                      <AwesomeIcon icon={primary.icon} size={14} />
                    </span>
                    <span className={styles.wideOnly}>{primary.label}</span>
                  </Button>
                )}
                <AccountButton />
              </>
            )}
          </Tooltip.Provider>
        </div>
      )}
      {handoffUrl && (
        <HandoffPrompt url={handoffUrl} onClose={closeHandoffPrompt} />
      )}
    </>
  );
}

export default Toolbar;

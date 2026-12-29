/**
 * The tutorial strip above the action bar: one step at a time, ticked off by
 * the real action. It never blocks the editor; a green outline marks the
 * control the step needs. See docs/tutorials.md.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FormattedMessage, useIntl } from 'react-intl';
import classNames from 'classnames';
import posthog from 'posthog-js';
import useStore from '@/store';
import Events from '@/editor/lib/Events';
import { useAuthContext } from '@/editor/contexts';
import { useTutorialStore } from '@/editor/lib/tutorials/tutorialStore.js';
import { currentStep, stepToShow } from '@/editor/lib/tutorials/definitions.js';
import {
  ACTION_EVENT,
  signalsOfCommand
} from '@/editor/lib/tutorials/signals.js';
import { Button } from '../Button';
import { guidanceFor, showsOver } from './guidance.js';
import {
  readContext,
  readEditor,
  revealTarget,
  saveNeeded,
  targetBox
} from './sceneState.js';
import { useTutorialOffer } from './useTutorialOffer.js';
import {
  bodies,
  finishes,
  hints,
  saveBodies,
  stepTitles,
  stripMessages,
  tutorialNames
} from './messages.js';
import styles from './TutorialStrip.module.scss';

// How often the strip looks at the scene and re-places the outline. Nothing
// runs while no tutorial is open.
const REFRESH_MS = 200;
const HINT_AFTER_MS = 20000;
// A dialog goes on laying itself out for a moment after it opens.
const REVEAL_FOR_MS = 2000;

const sameBox = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Feeds what the user does into the running tutorial. */
function useTutorialSignals(active) {
  const update = useTutorialStore((state) => state.update);
  useEffect(() => {
    if (!active) return undefined;
    const onAction = (signal) => update(signal, readContext());
    const onHistory = (cmd) => {
      // Undoing a step's edit isn't doing it.
      if (!cmd || AFRAME.INSPECTOR.history.undos.at(-1) !== cmd) return;
      signalsOfCommand(cmd).forEach(onAction);
    };
    Events.on(ACTION_EVENT, onAction);
    Events.on('historychanged', onHistory);
    return () => {
      Events.off(ACTION_EVENT, onAction);
      Events.off('historychanged', onHistory);
    };
  }, [active, update]);
}

/** Saves the scene; signed out, once the user has signed in. */
function save(tutorial, needed) {
  posthog.capture('tutorial_next_clicked', { tutorial, next: 'save' });
  const { modal, openSignInToSave, saveScene } = useStore.getState();
  if (needed === 'save') {
    saveScene(true);
    return;
  }
  openSignInToSave();
  // Back to the picture they took, if that is where they were.
  useStore.setState({ previousModal: modal });
}

/** `needed`: what saving the scene takes (saveNeeded), or null once saved. */
export const Finish = ({ tutorial, needed, isSaving, onNext, onClose }) => (
  <>
    <div className={styles.text} role="status">
      <div className={styles.title}>
        <FormattedMessage {...finishes[tutorial].title} />
      </div>
      <div>
        <FormattedMessage
          {...(needed ? saveBodies[needed] : finishes[tutorial].body)}
        />
      </div>
    </div>
    <div className={styles.actions}>
      {needed ? (
        <Button
          variant="toolbtn"
          className={styles.primary}
          disabled={isSaving}
          onClick={() => save(tutorial, needed)}
        >
          <FormattedMessage
            {...stripMessages[needed === 'signIn' ? 'signInToSave' : 'save']}
          />
        </Button>
      ) : (
        <Button
          variant="toolbtn"
          onClick={() => {
            posthog.capture('tutorial_next_clicked', {
              tutorial,
              next: 'share'
            });
            useStore.getState().setModal('share');
            onClose();
          }}
        >
          <FormattedMessage {...stripMessages.shareLink} />
        </Button>
      )}
      {tutorial !== 'location' && (
        <Button variant="toolbtn" onClick={() => onNext('location')}>
          <FormattedMessage {...stripMessages.nextLocation} />
        </Button>
      )}
      {tutorial !== 'render' && (
        <Button variant="toolbtn" onClick={() => onNext('render')}>
          <FormattedMessage {...stripMessages.nextRender} />
        </Button>
      )}
    </div>
  </>
);

const Step = ({ step, guidance, showHint }) => (
  <>
    <div className={styles.text} role="status">
      <div className={styles.title}>
        <FormattedMessage {...stepTitles[step]} />
      </div>
      <div>
        {guidance.body && <FormattedMessage {...bodies[guidance.body]} />}
        {showHint && hints[step] && (
          <span className={styles.hint}>
            {' '}
            <FormattedMessage {...hints[step]} />
          </span>
        )}
      </div>
    </div>
    {guidance.signIn && (
      <div className={styles.actions}>
        <Button
          variant="toolbtn"
          onClick={() => useStore.getState().setModal('signin', true)}
        >
          <FormattedMessage {...stripMessages.signIn} />
        </Button>
      </div>
    )}
  </>
);

export const TutorialStrip = () => {
  const intl = useIntl();
  const { currentUser } = useAuthContext() || {};
  const isSignedIn = !!currentUser;
  const modal = useStore((state) => state.modal);
  const isLoadingScene = useStore((state) => state.isLoadingScene);
  const isSaving = useStore((state) => state.isSavingScene);
  const { active, steps, done, start, update, close } = useTutorialStore();
  const step = active ? currentStep({ steps, done }) : null;
  const isVisible =
    !!active && !isLoadingScene && showsOver(modal, active, step);

  useTutorialOffer();
  useTutorialSignals(active);

  // Opening a dialog can be the step itself, and may hide the strip.
  useEffect(() => {
    if (active) update(null, readContext());
  }, [active, modal, update]);

  // The scene and the selection aren't React state, so they are read on a
  // timer; a re-render follows only when what the strip shows would change.
  const [view, setView] = useState({ guidance: {}, box: null });
  const revealedRef = useRef({ target: null, since: 0 });
  useEffect(() => {
    if (!isVisible) return undefined;
    const refresh = () => {
      const context = readContext();
      update(null, context);
      const shown = stepToShow(active, step, context);
      const guidance = shown
        ? guidanceFor(shown, readEditor(isSignedIn))
        : active === 'basics' && modal === 'screenshot'
          ? { target: 'download' }
          : {};
      // Only at first, so the user can scroll away.
      const { target, since } = revealedRef.current;
      const isNew = target !== guidance.target;
      if (isNew || Date.now() - since < REVEAL_FOR_MS) {
        const isThere = revealTarget(guidance.target);
        if (!isThere) revealedRef.current = { target: null, since: 0 };
        else if (isNew) {
          revealedRef.current = { target: guidance.target, since: Date.now() };
        }
      }
      const needed = saveNeeded(currentUser);
      const box = targetBox(guidance.target);
      setView((previous) =>
        previous.shown === shown &&
        previous.needed === needed &&
        sameBox(previous.guidance, guidance) &&
        sameBox(previous.box, box)
          ? previous
          : { shown, needed, guidance, box }
      );
    };
    refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    return () => clearInterval(timer);
  }, [isVisible, active, step, modal, isSignedIn, currentUser, update]);

  const [showHint, setShowHint] = useState(false);
  useEffect(() => {
    setShowHint(false);
    if (!step || !isVisible) return undefined;
    const timer = setTimeout(() => setShowHint(true), HINT_AFTER_MS);
    return () => clearTimeout(timer);
  }, [step, isVisible]);

  if (!isVisible) return null;

  const goOn = (next) => {
    posthog.capture('tutorial_next_clicked', { tutorial: active, next });
    useStore.getState().setModal(null);
    start(next, 'next', readContext());
  };
  // The street a step needs first, once the timer has seen it is missing.
  const titled = view.shown === 'street' ? 'street' : step;
  const closeLabel = intl.formatMessage(
    step ? stripMessages.skip : stripMessages.close
  );

  return createPortal(
    <>
      {view.box && (
        <div
          className={classNames(styles.outline, {
            [styles.round]: view.box.round
          })}
          style={{
            left: view.box.left,
            top: view.box.top,
            width: view.box.width,
            height: view.box.height
          }}
          aria-hidden="true"
        />
      )}
      <section
        className={classNames('clickable', styles.strip, {
          [styles.overModal]: !!modal
        })}
        aria-label={intl.formatMessage(tutorialNames[active])}
        // A click here must not count as a click outside the open dialog.
        data-keeps-modal-open=""
        data-tutorial-strip=""
      >
        <div className={styles.header}>
          <span>
            <FormattedMessage {...tutorialNames[active]} />
          </span>
          <span
            className={styles.dots}
            role="img"
            aria-label={intl.formatMessage(stripMessages.progress, {
              step: step ? steps.indexOf(step) + 1 : steps.length,
              total: steps.length
            })}
          >
            {steps.map((id) => (
              <span
                key={id}
                className={classNames(styles.dot, {
                  [styles.done]: done.includes(id),
                  [styles.now]: id === step
                })}
              />
            ))}
          </span>
          <button type="button" className={styles.close} onClick={close}>
            {closeLabel}
          </button>
        </div>
        {/* Keyed, so each step slides in anew. */}
        <div className={styles.content} key={titled || 'finish'}>
          {step ? (
            <Step step={titled} guidance={view.guidance} showHint={showHint} />
          ) : (
            <Finish
              tutorial={active}
              needed={view.needed}
              isSaving={isSaving}
              onNext={goOn}
              onClose={close}
            />
          )}
        </div>
      </section>
    </>,
    document.body
  );
};

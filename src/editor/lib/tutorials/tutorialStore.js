/**
 * The running tutorial (docs/tutorials.md). One at a time, kept per device so
 * a reload resumes at the same step.
 */
import { create } from 'zustand';
import posthog from 'posthog-js';
import * as Sentry from '@sentry/react';
import { TUTORIAL_IDS, advance, currentStep, stepsFor } from './definitions.js';

const STORAGE_KEY = '3dstreet.tutorial';
const FREE_DOWNLOAD_KEY = '3dstreet.tutorialDownloadUsed';

const IDLE = { active: null, steps: [], done: [], source: null };

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
    const completed = (saved.completed || []).filter((id) =>
      TUTORIAL_IDS.includes(id)
    );
    if (
      !TUTORIAL_IDS.includes(saved.active) ||
      !Array.isArray(saved.steps) ||
      !Array.isArray(saved.done)
    ) {
      return { ...IDLE, completed };
    }
    const { active, steps, done, source } = saved;
    // Finished before the reload: there is nothing left to resume.
    if (steps.every((id) => done.includes(id))) return { ...IDLE, completed };
    return { active, steps, done, source, completed };
  } catch {
    return { ...IDLE, completed: [] };
  }
}

function persist({ active, steps, done, source, completed }) {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ active, steps, done, source, completed })
    );
  } catch {
    // Private mode: the tutorial works, it just won't survive a reload.
  }
}

const stepOf = (state) =>
  state.active ? currentStep({ steps: state.steps, done: state.done }) : null;

export const isFinished = (state) => !!state.active && stepOf(state) === null;

/** So an error can be traced to the step it happened in. */
const tagErrors = (state) =>
  Sentry.setTag(
    'tutorial_step',
    state.active ? `${state.active}:${stepOf(state) || 'finished'}` : undefined
  );

export const useTutorialStore = create((set, get) => {
  let stepShownAt = Date.now();

  const commit = (changes) => {
    set(changes);
    persist(get());
    tagErrors(get());
  };

  return {
    ...load(),

    /** `source`: 'auto' | 'help' | 'next'. Restarts from the first step. */
    start: (tutorial, source, ctx) => {
      stepShownAt = Date.now();
      commit({
        active: tutorial,
        steps: stepsFor(tutorial, ctx),
        done: [],
        source
      });
      posthog.capture('tutorial_started', { tutorial, source });
      get().update(null, ctx);
    },

    /** Take in what the user did (`signal`), or re-check the scene (null). */
    update: (signal, ctx) => {
      const state = get();
      if (!state.active || isFinished(state)) return;
      const tutorial = state.active;
      const done = advance(
        { tutorial, steps: state.steps, done: state.done },
        signal,
        ctx
      );
      if (done === state.done) return;
      const before = stepOf(state);
      const finished = done.length === state.steps.length;
      commit({
        done,
        completed:
          finished && !state.completed.includes(tutorial)
            ? [...state.completed, tutorial]
            : state.completed
      });
      const seconds = Math.round((Date.now() - stepShownAt) / 1000);
      done
        .filter((id) => !state.done.includes(id))
        .forEach((step) =>
          posthog.capture('tutorial_step_completed', {
            tutorial,
            step,
            source: state.source,
            // Time on the step shown; a step done early has none of its own.
            seconds: step === before ? seconds : null
          })
        );
      if (stepOf(get()) !== before) stepShownAt = Date.now();
      if (finished) {
        posthog.capture('tutorial_finished', {
          tutorial,
          source: state.source
        });
      }
    },

    /** Skip, or close the finish. */
    close: () => {
      const state = get();
      if (!state.active) return;
      if (!isFinished(state)) {
        posthog.capture('tutorial_skipped', {
          tutorial: state.active,
          step: stepOf(state),
          source: state.source
        });
      }
      commit(IDLE);
    }
  };
});

// One resumed after a reload.
if (useTutorialStore.getState().active) {
  tagErrors(useTutorialStore.getState());
}

/**
 * The basics tutorial ends on a picture to download. That one download goes
 * straight through, watermark and all, instead of opening the upgrade dialog
 * on top of the reward. Once per device.
 */
export function isTutorialDownload() {
  const state = useTutorialStore.getState();
  if (state.active !== 'basics' || !isFinished(state)) return false;
  try {
    return !localStorage.getItem(FREE_DOWNLOAD_KEY);
  } catch {
    return false;
  }
}

export function markTutorialDownloadUsed() {
  try {
    localStorage.setItem(FREE_DOWNLOAD_KEY, '1');
  } catch {
    // isTutorialDownload already said no.
  }
}

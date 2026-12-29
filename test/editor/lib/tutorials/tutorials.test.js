import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('posthog-js', () => ({ default: { capture: vi.fn() } }));
vi.mock('@sentry/react', () => ({ setTag: vi.fn() }));

import posthog from 'posthog-js';
import * as Sentry from '@sentry/react';
import {
  advance,
  currentStep,
  stepToShow,
  stepsFor
} from '@/editor/lib/tutorials/definitions.js';
import { signalsOfCommand } from '@/editor/lib/tutorials/signals.js';
import {
  assignTutorialGroup,
  isAwaitingOffer,
  isEstablishedAccount,
  markOffered
} from '@/editor/lib/tutorials/audience.js';

const CTX = {
  hasStreet: true,
  hasLanes: true,
  hasLocation: false,
  geoSelected: false,
  modal: null
};
const run = (tutorial, done, signal, ctx = CTX) =>
  advance({ tutorial, steps: stepsFor(tutorial, ctx), done }, signal, ctx);

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

describe('tutorial steps', () => {
  it('asks for a street first only when the scene has none', () => {
    expect(stepsFor('basics', CTX)[0]).toBe('orbit');
    expect(stepsFor('basics', { ...CTX, hasLanes: false })[0]).toBe('street');
  });

  it('asks for a street with lanes when the scene has an intersection', () => {
    const intersection = { ...CTX, hasLanes: false };
    expect(stepsFor('basics', intersection)[0]).toBe('street');
    expect(run('basics', [], null, intersection)).toEqual([]);
    expect(stepsFor('render', intersection)[0]).toBe('angle');
  });

  it('asks for a street again when it is gone', () => {
    const empty = { ...CTX, hasStreet: false, hasLanes: false };
    expect(stepToShow('basics', 'lane', empty)).toBe('street');
    expect(stepToShow('location', 'align', empty)).toBe('street');
    expect(stepToShow('basics', 'lane', CTX)).toBe('lane');
    expect(stepToShow('basics', 'capture', empty)).toBe('capture');
    expect(stepToShow('basics', null, empty)).toBe(null);
  });

  it('ticks off a step done out of order and stays on the first open one', () => {
    const steps = stepsFor('basics', CTX);
    const done = run('basics', [], 'add');
    expect(done).toEqual(['add']);
    expect(currentStep({ steps, done })).toBe('orbit');
  });

  it('returns the same array when nothing changed', () => {
    const done = ['orbit'];
    expect(run('basics', done, 'orbit')).toBe(done);
    expect(run('basics', done, null)).toBe(done);
  });

  it('skips the geospatial steps on a scene that has a location', () => {
    expect(run('location', [], null, { ...CTX, hasLocation: true })).toEqual([
      'geospatial',
      'setLocation'
    ]);
  });

  it('does not ask for a style once the render is made', () => {
    expect(run('render', ['angle', 'openCapture'], 'render')).toEqual([
      'angle',
      'openCapture',
      'style',
      'generate'
    ]);
  });
});

describe('signals of a command', () => {
  const update = (component, property) => ({
    type: 'entityupdate',
    component,
    property
  });

  it('reads edits, looking inside a multi', () => {
    expect(signalsOfCommand(update('street-segment', 'type'))).toEqual([
      'lane'
    ]);
    expect(signalsOfCommand(update('street-segment', 'width'))).toEqual([]);
    expect(
      signalsOfCommand({
        type: 'multi',
        commands: [update('position'), update('rotation')]
      })
    ).toEqual(['move']);
    expect(signalsOfCommand(update('street-geo', 'maps'))).toEqual(['baseMap']);
    expect(signalsOfCommand(null)).toEqual([]);
  });

  it('does not count a new street as adding something to it', () => {
    const create = (definition) => ({ type: 'entitycreate', definition });
    expect(signalsOfCommand(create({ mixin: 'bus' }))).toEqual(['add']);
    expect(
      signalsOfCommand(create({ components: { 'managed-street': {} } }))
    ).toEqual([]);
  });
});

describe('tutorial audience', () => {
  it('splits new devices and keeps the group', () => {
    expect(assignTutorialGroup(() => 0.1)).toBe('tutorial');
    expect(assignTutorialGroup(() => 0.9)).toBe('tutorial');
    localStorage.clear();
    expect(assignTutorialGroup(() => 0.9)).toBe('control');
  });

  it('leaves a device with an earlier PostHog record alone', () => {
    localStorage.setItem('ph_phc_abc_posthog', '{}');
    expect(assignTutorialGroup(() => 0)).toBe('returning');
    expect(isAwaitingOffer()).toBe(false);
  });

  it('offers once', () => {
    assignTutorialGroup(() => 0);
    expect(isAwaitingOffer()).toBe(true);
    markOffered();
    expect(isAwaitingOffer()).toBe(false);
  });

  it('knows an older account on a new device', () => {
    const now = Date.parse('2026-01-10');
    const user = (creationTime) => ({ metadata: { creationTime } });
    expect(isEstablishedAccount(user('2026-01-01'), now)).toBe(true);
    expect(isEstablishedAccount(user('2026-01-10'), now)).toBe(false);
    expect(isEstablishedAccount(null, now)).toBe(false);
  });
});

describe('the running tutorial', () => {
  let store;
  const load = async () => {
    vi.resetModules();
    store = await import('@/editor/lib/tutorials/tutorialStore.js');
    return store.useTutorialStore;
  };
  afterEach(() => vi.resetModules());

  const finishBasics = (tutorial) => {
    ['orbit', 'lane', 'add', 'move'].forEach((signal) =>
      tutorial.getState().update(signal, CTX)
    );
    tutorial.getState().update(null, { ...CTX, modal: 'screenshot' });
  };

  it('resumes after a reload, and can be started over', async () => {
    let tutorial = await load();
    tutorial.getState().start('basics', 'auto', CTX);
    tutorial.getState().update('orbit', CTX);
    tutorial = await load();
    expect(tutorial.getState()).toMatchObject({
      active: 'basics',
      done: ['orbit']
    });
    tutorial.getState().start('basics', 'help', CTX);
    expect(tutorial.getState().done).toEqual([]);
  });

  it('remembers a finished tutorial, and leaves nothing to resume', async () => {
    let tutorial = await load();
    tutorial.getState().start('basics', 'help', CTX);
    finishBasics(tutorial);
    expect(store.isFinished(tutorial.getState())).toBe(true);
    tutorial = await load();
    expect(tutorial.getState()).toMatchObject({
      active: null,
      completed: ['basics']
    });
  });

  it('lets one download past the watermark dialog, only at the end', async () => {
    const tutorial = await load();
    expect(store.isTutorialDownload()).toBe(false);
    tutorial.getState().start('basics', 'help', CTX);
    expect(store.isTutorialDownload()).toBe(false);
    finishBasics(tutorial);
    expect(store.isTutorialDownload()).toBe(true);
    store.markTutorialDownloadUsed();
    tutorial.getState().start('basics', 'help', CTX);
    finishBasics(tutorial);
    expect(store.isTutorialDownload()).toBe(false);
  });

  it('reports a skip with its step, but not closing the finish', async () => {
    const tutorial = await load();
    const skips = () =>
      posthog.capture.mock.calls.filter(
        ([name]) => name === 'tutorial_skipped'
      );
    tutorial.getState().start('basics', 'auto', CTX);
    expect(Sentry.setTag).toHaveBeenLastCalledWith(
      'tutorial_step',
      'basics:orbit'
    );
    tutorial.getState().close();
    expect(skips()).toEqual([
      [
        'tutorial_skipped',
        { tutorial: 'basics', step: 'orbit', source: 'auto' }
      ]
    ]);
    expect(Sentry.setTag).toHaveBeenLastCalledWith('tutorial_step', undefined);
    tutorial.getState().start('basics', 'help', CTX);
    finishBasics(tutorial);
    tutorial.getState().close();
    expect(skips()).toHaveLength(1);
  });
});

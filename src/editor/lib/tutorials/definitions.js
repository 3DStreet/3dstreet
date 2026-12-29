/**
 * The tutorials (docs/tutorials.md): which steps each has, and what counts as
 * doing one. Pure: everything a step looks at comes in through `ctx`, so the
 * rules are unit-tested without a scene.
 *
 * A step is done when its signal arrives (`signals`, see signals.js) or when
 * its `isDone(ctx)` holds. Either works at any time, in any order: a later
 * step done early is simply ticked off. `implies` ticks off earlier steps
 * that no longer make sense once this one is done.
 *
 * ctx: { hasStreet, hasLanes, hasLocation, geoSelected, modal }
 */

export const TUTORIAL_IDS = ['basics', 'location', 'render'];

// Getting Started changes a lane, which an intersection has none of.
const hasStreetFor = (tutorial, ctx) =>
  tutorial === 'basics' ? ctx.hasLanes : ctx.hasStreet;

// Only asked for when the scene has no street to work on.
const STREET_STEP = {
  id: 'street',
  isDone: (ctx, tutorial) => hasStreetFor(tutorial, ctx)
};

// Can't be done without a street, which may be gone by then: a new scene, a
// reload of an unsaved one, a deletion.
const STEPS_ON_A_STREET = ['lane', 'align'];

/** What to ask for now: `step`, or first a street for it to happen on. */
export const stepToShow = (tutorial, step, ctx) =>
  STEPS_ON_A_STREET.includes(step) && !hasStreetFor(tutorial, ctx)
    ? STREET_STEP.id
    : step;

const DEFINITIONS = {
  basics: [
    { id: 'orbit', signals: ['orbit'] },
    { id: 'lane', signals: ['lane'] },
    { id: 'add', signals: ['add'] },
    { id: 'move', signals: ['move'] },
    { id: 'capture', isDone: (ctx) => ctx.modal === 'screenshot' }
  ],
  location: [
    { id: 'geospatial', isDone: (ctx) => ctx.geoSelected || ctx.hasLocation },
    {
      id: 'setLocation',
      isDone: (ctx) => ctx.hasLocation,
      implies: ['geospatial']
    },
    { id: 'baseMap', signals: ['baseMap'] },
    { id: 'align', signals: ['move'] }
  ],
  render: [
    { id: 'angle', signals: ['orbit'] },
    {
      id: 'openCapture',
      isDone: (ctx) => ctx.modal === 'screenshot',
      implies: ['angle']
    },
    { id: 'style', signals: ['style'] },
    { id: 'generate', signals: ['render'], implies: ['style'] },
    { id: 'compare', signals: ['compare'] }
  ]
};

/** The step ids of a tutorial started on this scene. */
export function stepsFor(tutorial, ctx) {
  const steps = DEFINITIONS[tutorial].map((step) => step.id);
  return hasStreetFor(tutorial, ctx) ? steps : [STREET_STEP.id, ...steps];
}

const definitionOf = (tutorial, stepId) =>
  stepId === STREET_STEP.id
    ? STREET_STEP
    : DEFINITIONS[tutorial].find((step) => step.id === stepId);

/**
 * The steps done after `signal` (or null for a plain re-check of the scene).
 * Returns the same array when nothing changed.
 */
export function advance({ tutorial, steps, done }, signal, ctx) {
  const next = new Set(done);
  for (const id of steps) {
    if (next.has(id)) continue;
    const step = definitionOf(tutorial, id);
    if (
      (signal && step.signals?.includes(signal)) ||
      (step.isDone && step.isDone(ctx, tutorial))
    ) {
      next.add(id);
      step.implies?.forEach((implied) => next.add(implied));
    }
  }
  return next.size === done.length ? done : steps.filter((id) => next.has(id));
}

/** The step to show, or null when every step is done. */
export const currentStep = ({ steps, done }) =>
  steps.find((id) => !done.includes(id)) ?? null;

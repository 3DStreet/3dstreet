/**
 * What pressing Start does with the camera (#2230). Traffic, sensor replay and
 * hotspots run side by side, but only one thing can own the camera, so a scene
 * has one start action:
 *
 *   explore  the visitor steers (from the Starting View)
 *   shots    the camera plays the scene's shots
 *   drive    the car, fly: the helicopter
 *
 * The author's choice is saved with the scene. Docs: docs/shots.md.
 */
export const START_ACTIONS = ['explore', 'shots', 'drive', 'fly'];

/** The actions a scene supports. `has`: { shots, drive, fly } booleans. */
export function startActionOptions(has) {
  return START_ACTIONS.filter((a) => a === 'explore' || has[a]);
}

/**
 * The action Start takes. With no saved choice, or one the scene no longer
 * supports (its car was deleted), the rules from before the setting existed
 * apply, so older scenes keep behaving as they did: car, helicopter, explore.
 * Do not add to them: a new kind of start has to be chosen.
 */
export function resolveStartAction(choice, has) {
  if (startActionOptions(has).includes(choice)) return choice;
  if (has.drive) return 'drive';
  if (has.fly) return 'fly';
  return 'explore';
}

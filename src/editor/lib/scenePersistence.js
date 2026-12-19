/**
 * Where the open scene's edits stand with the cloud (#2224), for the AI tool
 * surface: `getSessionInfo.persistence` and the `persistence:` line on every
 * mutating tool result.
 *
 *   unsaved    no cloud scene this tab can save in place (new, signed out,
 *              someone else's, a team scene without the lock): edits live
 *              only in this tab until saveScene
 *   pending    edits since the last confirmed write; autosave (debounced on
 *              `historychanged`, Save.component.jsx) will write them
 *   saving     a write is in flight
 *   confirmed  the last write succeeded and nothing changed since
 *   failed     the last write threw; edits since the last confirmed write are
 *              only in this tab
 *
 * Edits are counted per `historychanged` with a command, as autosave reacts
 * to them; `history.clear()` (a scene load or new scene) starts over. A save
 * that returns without an id (cancelled, refused by a team rule) is
 * "skipped": it changes nothing confirmed.
 *
 * `createPersistenceTracker` is pure (tests drive it directly); the editor
 * uses the singleton below, fed by History and by `saveScene` in
 * SceneUtils.js.
 */
import Events from './Events.js';

export const PERSISTENCE_STATUSES = Object.freeze([
  'unsaved',
  'pending',
  'saving',
  'confirmed',
  'failed'
]);

const errorText = (error) =>
  (error && (error.message || String(error))) || 'unknown error';

export function createPersistenceTracker({ now = () => Date.now() } = {}) {
  let edits = 0; // edits since the scene was opened or cleared
  let confirmedEdits = 0; // edits the last confirmed write included
  let inFlight = 0;
  let generation = 0; // bumped on reset() so an earlier scene's save never poisons the new one
  let lastSavedAt = null;
  let lastError = null;
  let lastAttempt = null; // 'saved' | 'failed' | 'skipped'

  return {
    noteEdit() {
      edits++;
    },
    /** A cleared history: a new or freshly loaded scene, nothing unsaved. */
    reset() {
      generation++;
      edits = 0;
      confirmedEdits = 0;
      inFlight = 0;
      lastError = null;
      lastAttempt = null;
    },
    beginSave() {
      inFlight++;
      return { editsAtStart: edits, generation };
    },
    endSave(token, { sceneId = null, error = null } = {}) {
      // Ignore completions from a scene that was replaced while the save ran.
      if (token?.generation !== undefined && token.generation !== generation) {
        return;
      }
      inFlight = Math.max(0, inFlight - 1);
      if (error) {
        lastError = { message: errorText(error), at: new Date(now()) };
        lastAttempt = 'failed';
      } else if (sceneId) {
        // Edits made while the write was in flight are still pending.
        confirmedEdits = Math.max(confirmedEdits, token?.editsAtStart ?? 0);
        lastSavedAt = new Date(now());
        lastError = null;
        lastAttempt = 'saved';
      } else if (lastAttempt !== 'failed') {
        // A cancelled/skipped save changes nothing confirmed, and must not
        // mask a previous failed save.
        lastAttempt = 'skipped';
      }
    },
    /**
     * `context`: { sceneId, sceneUrl, canSaveInPlace, signedIn, saveMode }.
     */
    describe(context = {}) {
      const unsavedEdits = Math.max(0, edits - confirmedEdits);
      let status;
      if (inFlight > 0) status = 'saving';
      else if (!context.sceneId || !context.canSaveInPlace) status = 'unsaved';
      else if (lastAttempt === 'failed') status = 'failed';
      else if (unsavedEdits > 0) status = 'pending';
      else status = 'confirmed';
      return {
        status,
        sceneId: context.sceneId || null,
        sceneUrl: context.sceneUrl || null,
        saveMode: context.saveMode || null,
        unsavedEdits,
        lastSavedAt: lastSavedAt ? lastSavedAt.toISOString() : null,
        lastError: lastError ? lastError.message : null,
        lastAttempt,
        guidance: guidanceFor(status, context)
      };
    }
  };
}

function guidanceFor(status, context) {
  switch (status) {
    case 'unsaved':
      if (!context.signedIn) {
        return 'Edits exist only in this tab: closing or reloading it loses them. Ask the user to sign in, then call saveScene.';
      }
      if (!context.sceneId) {
        return 'Edits exist only in this tab: closing or reloading it loses them. Call saveScene now (after setLatLon and a title, before building), then autosave keeps it.';
      }
      if (
        ['team-locked', 'team-viewer', 'team-inactive'].includes(
          context.saveMode
        )
      ) {
        return 'This team scene cannot be saved from this tab right now (another editor holds it, or the role or team does not allow edits). Edits exist only in this tab; ask the user.';
      }
      return "This scene belongs to someone else, so edits are not autosaved. Call saveScene to save a copy under the user's account.";
    case 'pending':
      return 'Autosave writes these edits within a few seconds. Do not report work as saved until getSessionInfo shows persistence.status "confirmed".';
    case 'saving':
      return 'A cloud write is in flight. Check getSessionInfo again before closing the tab or reporting the work saved.';
    case 'failed':
      return 'The last cloud write failed, so recent edits exist only in this tab. Do not close or reload it. Call saveScene to retry; if it fails again, tell the user the error.';
    default:
      return null;
  }
}

// The editor's tracker. History emits `historychanged` with the command for
// execute, undo and redo, and with null when cleared.
export const scenePersistence = createPersistenceTracker();

Events.on('historychanged', (cmd) => {
  if (cmd) scenePersistence.noteEdit();
  else scenePersistence.reset();
});

/* global AFRAME */
/**
 * Run editor commands as one undo step, for the WebMCP tools that change
 * several things at once (shapeUpdate, groupUpdate, groupAddEntities).
 *
 * The commands run as one `multi` command, so through the editor's own
 * execute (routing, transform guard, History). A multi runs each member once
 * the previous one has called back, and some members finish only once an
 * entity has loaded (entitycreate, entityreparent), so this resolves on the
 * multi's final callback, or after `timeoutMs`.
 */
import { TRANSFORM_REFUSED } from '../transformGuard.js';

export class RefusedError extends Error {
  constructor(message) {
    super(message);
    this.name = 'RefusedError';
  }
}

/**
 * `tuples` are `[commandType, payload]`; `name` labels the undo step. Resolves with 'done' or 'timeout';
 * throws RefusedError when the editor refused the batch (nothing ran).
 */
export function runAsOneUndoStep(
  tuples,
  { name = undefined, timeoutMs = 10000 } = {}
) {
  if (!tuples.length) return Promise.resolve('done');
  const history = AFRAME.INSPECTOR?.history;
  const undosBefore = history?.undos?.length ?? 0;
  let finish;
  const done = new Promise((resolve) => (finish = resolve));
  const timer = setTimeout(() => finish('timeout'), timeoutMs);
  // `name` labels the undo step in the history (default "Multiple changes").
  let result;
  try {
    result = AFRAME.INSPECTOR.execute('multi', tuples, name, () =>
      finish('done')
    );
  } catch (error) {
    clearTimeout(timer);
    // History.execute pushes the MultiCommand onto undos before running it:
    // roll back the partial batch so it doesn't corrupt subsequent undos.
    if (history?.undos && history.undos.length > undosBefore) {
      if (history.historyDisabled) {
        history.undos.length = undosBefore;
      } else {
        try {
          history.undo();
        } catch {
          history.undos.length = undosBefore;
        }
        history.redos?.pop?.();
      }
    }
    throw error;
  }
  if (result === TRANSFORM_REFUSED) {
    clearTimeout(timer);
    throw new RefusedError('the editor refused the change');
  }
  return done.finally(() => clearTimeout(timer));
}

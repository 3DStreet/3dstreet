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

/**
 * Remove what a failed creation left behind: its undo entry (never an
 * unrelated redo) and any of `ids` still in the scene.
 */
export function rollBackCreation(ids, historyLengthBefore) {
  const history = AFRAME.INSPECTOR.history;
  if (history?.undos && history.undos.length > historyLengthBefore) {
    if (history.historyDisabled) {
      // Play mode: history.undo() is a no-op; never pop an unrelated redo entry.
      history.undos.length = historyLengthBefore;
    } else {
      history.undo();
      history.redos.pop();
    }
  }
  const selected = AFRAME.INSPECTOR?.selectedEntity;
  for (const id of ids) {
    const el = document.getElementById(id);
    if (el) {
      if (selected === el) AFRAME.INSPECTOR.selectEntity?.(null);
      el.remove();
    }
  }
  if (selected && !selected.isConnected && ids.includes(selected.id)) {
    AFRAME.INSPECTOR.selectEntity?.(null);
  }
}

/**
 * Create entities from `entitycreate` definitions, each carrying its `id`, as
 * one undo step (one `multi`), and wait until the last has mounted (each
 * entitycreate runs once the previous entity has loaded). Resolves with the
 * ids, in order. If the editor refuses, a command throws, or not every entity
 * mounts within `timeoutMs`, the batch is undone and removed from history,
 * including entities still queued behind the failure, and this rejects:
 * nothing is left half-made. `noun` names the items in the error ("shapes").
 */
export async function createAsOneUndoStep(
  definitions,
  { name = undefined, noun = 'entities', timeoutMs = 10000 } = {}
) {
  const ids = definitions.map((definition) => definition.id);
  if (ids.some((id) => !id)) {
    throw new Error('createAsOneUndoStep: every definition needs an id');
  }
  const historyLengthBefore = AFRAME.INSPECTOR.history?.undos?.length ?? 0;
  // Each entity's own create callback: once the last one has mounted the
  // batch is done; after a failure, an entity still queued in the batch that
  // mounts later is removed as it does.
  let aborted = false;
  let finish;
  const done = new Promise((resolve) => (finish = resolve));
  const timer = setTimeout(() => finish('timeout'), timeoutMs);
  const mounted = (i) => (entity) => {
    if (aborted) {
      if (entity && AFRAME.INSPECTOR?.selectedEntity === entity) {
        AFRAME.INSPECTOR.selectEntity?.(null);
      }
      entity?.remove();
    } else if (i === ids.length - 1) {
      finish('done');
    }
  };
  const abort = () => {
    aborted = true;
    clearTimeout(timer);
    rollBackCreation(ids, historyLengthBefore);
  };
  try {
    const result =
      definitions.length === 1
        ? AFRAME.INSPECTOR.execute(
            'entitycreate',
            definitions[0],
            undefined,
            mounted(0)
          )
        : AFRAME.INSPECTOR.execute(
            'multi',
            definitions.map((definition, i) => [
              'entitycreate',
              definition,
              mounted(i)
            ]),
            name
          );
    if (result === TRANSFORM_REFUSED) {
      abort();
      throw new RefusedError(`the scene refused the new ${noun}`);
    }
  } catch (error) {
    abort();
    throw new Error(
      `creating the ${noun} failed and was undone: ${error.message}`
    );
  }
  const outcome = await done;
  clearTimeout(timer);
  const missing = ids.filter((id) => !document.getElementById(id));
  if (outcome === 'timeout' || missing.length) {
    abort();
    throw new Error(
      `${missing.length} of ${ids.length} ${noun} did not finish mounting within ${timeoutMs / 1000} s; the batch was undone`
    );
  }
  return ids;
}

/**
 * Queue behind the in-app dialog API (#2192). Plain Zustand (vanilla) so
 * non-React callers — layer handlers, SceneUtils, entity helpers — can open a
 * dialog and await the answer; `<DialogHost />` renders the head of the queue.
 *
 * Each request is `{ id, kind, options, resolve }`. Only the head is shown; a
 * second call while one is open waits its turn rather than stacking modals.
 */
import { createStore } from 'zustand/vanilla';

export const dialogStore = createStore(() => ({ queue: [] }));

let nextId = 1;

/** Value a dismissed (Esc / Cancel / backdrop) dialog of `kind` resolves to. */
export function cancelValue(kind) {
  if (kind === 'prompt') return null;
  if (kind === 'confirm') return false;
  return undefined;
}

/**
 * Queue a dialog and return a promise for its answer. Never rejects: dismissal
 * resolves to `cancelValue(kind)`.
 */
export function enqueueDialog(kind, options = {}) {
  return new Promise((resolve) => {
    const request = { id: nextId++, kind, options, resolve };
    dialogStore.setState((s) => ({ queue: [...s.queue, request] }));
  });
}

/** Settle the dialog with `id` (normally the head) and show the next one. */
export function settleDialog(id, value) {
  const { queue } = dialogStore.getState();
  const request = queue.find((r) => r.id === id);
  if (!request) return;
  dialogStore.setState({ queue: queue.filter((r) => r.id !== id) });
  request.resolve(value);
}

/** Dismiss every open and queued dialog with its cancel value. */
export function cancelAllDialogs() {
  const { queue } = dialogStore.getState();
  dialogStore.setState({ queue: [] });
  queue.forEach((r) => r.resolve(cancelValue(r.kind)));
}

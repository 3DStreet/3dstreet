/**
 * In-app replacement for window.prompt / confirm / alert (#2192).
 *
 * Native dialogs throw or silently do nothing in chat/social in-app browsers,
 * sandboxed iframes without `allow-modals`, and kiosk/TV/XR browsers, and they
 * can't be styled, translated or validated. This API works from plain JS and
 * React alike and never touches the native ones:
 *
 *   const url = await dialog.prompt({ title, label, defaultValue, validate });
 *   //   → trimmed string, or null on cancel
 *   const ok = await dialog.confirm({ title, message, confirmLabel, danger });
 *   //   → boolean
 *   await dialog.alert({ title, message });
 *
 * `validate(value)` returns true (or nothing) when the value is fine, or an
 * error string to show under the field. Prompts are required unless
 * `required: false`.
 *
 * The host React root is created lazily on first use and appended to
 * document.body, so no app has to mount anything. Native events inside it stop
 * at the host element: editor shortcuts (Delete, Ctrl+Z…), A-Frame controls
 * and an underlying modal's document-level Esc / click-outside handlers never
 * see keystrokes and clicks meant for the dialog.
 */
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { enqueueDialog, cancelAllDialogs } from './dialogStore';
import { DialogHost } from './DialogHost';

const HOST_ID = 'app-dialog-root';
const ISOLATED_EVENTS = [
  'keydown',
  'keyup',
  'keypress',
  'mousedown',
  'mouseup',
  'pointerdown',
  'pointerup',
  'click',
  'dblclick',
  'wheel',
  'touchstart',
  'touchend',
  'contextmenu'
];

let hostEl = null;

export function ensureDialogHost() {
  if (typeof document === 'undefined' || !document.body) return false;
  if (hostEl && hostEl.isConnected) return true;
  hostEl = document.createElement('div');
  hostEl.id = HOST_ID;
  for (const type of ISOLATED_EVENTS) {
    hostEl.addEventListener(type, (e) => e.stopPropagation());
  }
  document.body.appendChild(hostEl);
  createRoot(hostEl).render(createElement(DialogHost));
  return true;
}

function open(kind, options) {
  ensureDialogHost();
  return enqueueDialog(kind, options);
}

export const dialog = {
  /** @returns {Promise<string|null>} */
  prompt: (options) => open('prompt', options),
  /** @returns {Promise<boolean>} */
  confirm: (options) => open('confirm', options),
  /** @returns {Promise<void>} */
  alert: (options) => open('alert', options),
  /** Dismiss everything open or queued (each resolves as cancelled). */
  cancelAll: cancelAllDialogs
};

export default dialog;

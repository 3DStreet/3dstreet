/**
 * Editor notices raised during a tool call (#2224).
 *
 * The editor tells a person about warnings, partial successes and refusals
 * with toasts (`STREET.notify`). An agent never sees them: in the Los Ranchos
 * test a user saw a blue notice the agent did not acknowledge — the group
 * placement notice ("This was added at the top level of the scene, not
 * inside the open group…", groupPlacement.js), raised because shapes were
 * created without a parentId while the user had a group open. The notify
 * component announces every toast as a `street-notify` window event; this
 * collects the ones shown while a tool runs, so the dispatcher can return
 * them with the result or the error.
 */

export const NOTICE_EVENT = 'street-notify';

// Notices are often longer than an agent needs; HTML is the notify layer's
// own formatting (a few callers pass markup).
const plain = (text) =>
  String(text)
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Run `fn` and collect the notices shown until it settles. Resolves to
 * `{ value, notices }`; if `fn` throws, the error carries `notices`.
 * Overlapping calls each see every notice shown while they run.
 */
export async function withEditorNotices(fn) {
  const notices = [];
  const onNotice = (event) => {
    const { type, message } = event.detail || {};
    if (!message) return;
    const text = plain(message);
    // A toast repeated in one call (a batch) is reported once.
    if (!notices.some((n) => n.type === type && n.message === text)) {
      notices.push({ type: type || 'info', message: text });
    }
  };
  window.addEventListener(NOTICE_EVENT, onNotice);
  try {
    const value = await fn();
    return { value, notices };
  } catch (error) {
    if (error && typeof error === 'object') error.notices = notices;
    throw error;
  } finally {
    window.removeEventListener(NOTICE_EVENT, onNotice);
  }
}

/** The text block a tool result carries for `notices`, or null. */
export function noticesText(notices) {
  if (!notices?.length) return null;
  return `editorNotices (shown to the user in the editor during this call; act on or mention them): ${JSON.stringify(notices)}`;
}

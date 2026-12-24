import { editingBlockedText } from './viewOnly.js';

// Tools flagged as mutating that leave the open scene as it is: they save a
// copy of it, open another one, or take and render pictures.
const ALLOWED = new Set([
  'saveScene',
  'loadScene',
  'takeSnapshot',
  'captureShot',
  'requestRender',
  'requestRenderBatch',
  'updateRenderRequest',
  'cancelRenderRequest',
  'retryRender'
]);

/**
 * Throws when an AI tool would change a view-only scene (#2196). Checked per
 * tool as well as in Inspector.execute, because some tools write directly.
 */
export function assertToolAllowed(toolName) {
  if (ALLOWED.has(toolName)) return;
  const reason = editingBlockedText();
  if (!reason) return;
  throw new Error(
    `${toolName} refused, nothing changed. ${reason} Tell the user; saveScene makes an editable copy where that is allowed.`
  );
}

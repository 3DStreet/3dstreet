/**
 * What the mouse will do, as a key of `actions` (messages.js). Pure, so the
 * wording rules are testable.
 *
 * tool:       'select' | 'hand' | 'shape'
 * mode:       the move gizmo: 'easy' | 'translate' | 'rotate' | 'scale'
 * selected:   anything selected?
 * hover:      null | 'other' | 'selected' | 'group' (a click opens the
 *             selected group)
 * handle:     a gizmo handle is under the mouse ('hover') or held ('drag'):
 *             null | 'hover' | 'drag'. A click there selects nothing.
 * isLane:     the selection is a lane of a managed street
 * canMove:    the selection takes the move gizmo
 */
const GIZMO_ACTIONS = {
  easy: 'dragEasy',
  translate: 'dragTranslate',
  rotate: 'dragRotate',
  scale: 'dragScale'
};

export function statusFor({
  tool,
  mode,
  selected,
  hover,
  handle,
  isLane,
  canMove
}) {
  if (tool === 'hand') return 'hand';
  if (tool === 'shape') return 'shape';
  if (handle === 'drag') return 'release';
  if (hover === 'other' && !handle) return 'clickSelect';
  if (hover === 'group') return 'clickOpenGroup';
  if (!selected) return 'idle';
  if (isLane) return 'dragLane';
  if (!canMove) return 'fixed';
  return GIZMO_ACTIONS[mode] || 'idle';
}

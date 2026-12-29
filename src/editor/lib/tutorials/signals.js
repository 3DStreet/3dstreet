/**
 * What the user just did, in the words the tutorials use. Camera and dialog
 * code calls `signalAction`; edits are read off the undo history
 * (`signalsOfCommand`), so every way of making one counts: the panel, a
 * gizmo, a drag from the catalog.
 *
 * Signals: orbit, lane, add, move, baseMap, style, render, compare, download
 */
import Events from '../Events';

export const ACTION_EVENT = 'useraction';

export const signalAction = (signal) => Events.emit(ACTION_EVENT, signal);

const STREET_COMPONENTS = [
  'managed-street',
  'managed-intersection',
  'intersection',
  'street'
];
const isStreet = (definition) =>
  STREET_COMPONENTS.some((name) => definition?.components?.[name] != null);

function signalOf(cmd) {
  switch (cmd.type) {
    case 'entitycreate':
      return isStreet(cmd.definition) ? null : 'add';
    case 'detachclone':
      return 'move';
    case 'entityupdate':
      if (cmd.component === 'position' || cmd.component === 'rotation') {
        return 'move';
      }
      if (cmd.component === 'street-segment' && cmd.property === 'type') {
        return 'lane';
      }
      if (cmd.component === 'street-geo' && cmd.property === 'maps') {
        return 'baseMap';
      }
      return null;
    default:
      return null;
  }
}

/** The signals a command carries, looking inside a `multi`. */
export function signalsOfCommand(cmd) {
  if (!cmd) return [];
  const signals = (cmd.commands || [cmd]).map(signalOf).filter(Boolean);
  return [...new Set(signals)];
}

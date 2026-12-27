/* global AFRAME */
/**
 * Tiny Undo-all helpers for the Console agent run footer, kept separate from
 * `consoleAgent.js` so `AIChatPanel.jsx` can lazy-load the agent loop without
 * pulling it into the core bundle.
 */

const undoStack = () => AFRAME.INSPECTOR?.history?.undos || [];
export const lastUndoId = () => undoStack().at(-1)?.id ?? 0;

/** How many edits "Undo all" would take back; 0 once the user has gone on. */
export function undoableEdits(run) {
  const undos = undoStack();
  const top = undos.at(-1)?.id ?? 0;
  if (top <= run.undoIdBefore || top > run.undoIdAfter) return 0;
  return undos.filter((cmd) => cmd.id > run.undoIdBefore).length;
}

/** Take back everything since the run started. */
export function undoRun(run) {
  if (!undoableEdits(run)) return 0;
  let steps = 0;
  while (lastUndoId() > run.undoIdBefore) {
    const before = undoStack().length;
    AFRAME.INSPECTOR.undo();
    // Undo is refused while playing.
    if (undoStack().length === before) break;
    steps++;
  }
  return steps;
}

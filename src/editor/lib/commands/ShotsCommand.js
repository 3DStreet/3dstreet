import { Command } from '../command.js';
import useStore from '@/store';
import { writeStoryboard } from '../shots/storyboard.js';

/**
 * Change the scene's list of shots and / or its start action (#2230). One
 * command for every such edit: it holds both before and after. Captures are
 * not part of it, so undoing an edit never unlinks an asset made since.
 *
 * payload: { shots?, startAction?, activeShotId? } (the shot to make current);
 * what is left out stays as it is.
 */
export class ShotsCommand extends Command {
  constructor(editor, payload) {
    super(editor);
    this.type = 'shots';
    this.name = 'Edit Shots';
    this.updatable = false;
    const { shots, startAction, activeShotId } = useStore.getState();
    this.before = { shots, startAction, activeShotId };
    const changes = Object.entries(payload).filter(([, v]) => v !== undefined);
    this.after = { ...this.before, ...Object.fromEntries(changes) };
  }

  apply({ shots, startAction, activeShotId }) {
    writeStoryboard({ shots, startAction });
    useStore.setState({ activeShotId });
  }

  execute(nextCommandCallback) {
    this.apply(this.after);
    nextCommandCallback?.();
  }

  undo(nextCommandCallback) {
    this.apply(this.before);
    nextCommandCallback?.();
  }
}

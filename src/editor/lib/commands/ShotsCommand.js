import { Command } from '../command.js';
import useStore from '@/store';
import { writeStoryboard } from '../shots/storyboard.js';

/**
 * Replace the scene's list of shots (#2230). One command for every list edit:
 * it holds the list before and after. Captures are not part of it, so undoing
 * an edit never unlinks an asset made since.
 *
 * payload: { shots, activeShotId? } (the shot to make current)
 */
export class ShotsCommand extends Command {
  constructor(editor, payload) {
    super(editor);
    this.type = 'shots';
    this.name = 'Edit Shots';
    this.updatable = false;
    const { shots, activeShotId } = useStore.getState();
    this.oldShots = shots;
    this.oldActiveShotId = activeShotId;
    this.newShots = payload.shots;
    this.newActiveShotId =
      payload.activeShotId === undefined ? activeShotId : payload.activeShotId;
  }

  apply(shots, activeShotId) {
    writeStoryboard({ shots, captures: useStore.getState().shotCaptures });
    useStore.setState({ activeShotId });
  }

  execute(nextCommandCallback) {
    this.apply(this.newShots, this.newActiveShotId);
    nextCommandCallback?.();
  }

  undo(nextCommandCallback) {
    this.apply(this.oldShots, this.oldActiveShotId);
    nextCommandCallback?.();
  }
}

import { Command } from '../command.js';
import useStore from '@/store';
import { stringifyStory } from '@/tested/story-model.js';
import { prepareForSerialization } from '../entity.jsx';

/** `activeShotId` while the "After the last shot" row is selected. */
export const ENDING_ROW_ID = 'after-last-shot';

const container = () => document.getElementById('street-container');
const startingView = () => document.querySelector('[viewer-start]');

/**
 * Change the scene's story (#2230, docs/shots.md): its shots, ending and play
 * settings. One command for every such edit: it holds both before and after.
 *
 * The first one converts an old scene: it saves the story, which until then
 * was read from the Starting View, and deletes that entity. Undo restores the
 * entity and removes the story.
 *
 * payload: { story: the changed fields, activeShotId?: the row to select }
 */
export class ShotsCommand extends Command {
  constructor(editor, { story, ...selection }) {
    super(editor);
    this.type = 'shots';
    this.name = 'Edit Shots';
    this.updatable = false;
    const state = useStore.getState();
    this.before = state.story;
    this.after = { ...state.story, ...story };
    this.converts = !state.storyConverted;
    this.selects = selection.activeShotId !== undefined;
    this.selectedBefore = state.activeShotId;
    this.selectedAfter = selection.activeShotId;
  }

  execute(nextCommandCallback) {
    container().setAttribute('shots', stringifyStory(this.after));
    if (this.converts) this.removeStartingView();
    this.select(this.selectedAfter);
    nextCommandCallback?.();
  }

  undo(nextCommandCallback) {
    if (this.converts) {
      container().removeAttribute('shots');
      this.restoreStartingView();
      // The entity takes a moment to load before its pose can be read.
      useStore.setState({ story: this.before, storyConverted: false });
    } else {
      container().setAttribute('shots', stringifyStory(this.before));
    }
    this.select(this.selectedBefore);
    nextCommandCallback?.();
  }

  // Found again each time: undo makes a new element.
  removeStartingView() {
    const el = startingView();
    this.removed = null;
    if (!el) return;
    el.flushToDOM();
    this.removed = {
      copy: prepareForSerialization(el),
      parent: el.parentNode,
      index: [...el.parentNode.children].indexOf(el)
    };
    if (this.editor.selectedEntity === el) this.editor.selectEntity(null);
    el.remove();
  }

  restoreStartingView() {
    if (!this.removed?.copy) return;
    const { copy, parent, index } = this.removed;
    const target = parent.isConnected ? parent : container();
    target.insertBefore(copy, target.children[index] ?? null);
  }

  select(id) {
    const { story, activeShotId } = useStore.getState();
    const wanted = this.selects ? id : activeShotId;
    const exists =
      wanted === ENDING_ROW_ID || story.shots.some((s) => s.id === wanted);
    useStore.setState({ activeShotId: exists ? wanted : null });
    // One selection at a time, so Delete has one target.
    if (this.selects && exists && this.editor.selectedEntity) {
      this.editor.selectEntity(null);
    }
  }
}

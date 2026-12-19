/* global AFRAME */
import useStore from '../store.js';
import { parseStoryboard, pruneCaptures } from '../tested/shot-model.js';

/**
 * `shots` on #street-container: the scene's saved camera views (#2230), as
 * one JSON string so it saves, exports, copies and loads with the scene
 * data. The store holds the parsed copy that the editor reads; write only
 * through writeStoryboard (src/editor/lib/shots/storyboard.js). Docs: docs/shots.md.
 */
AFRAME.registerComponent('shots', {
  schema: { type: 'string', default: '' },

  update() {
    const board = parseStoryboard(this.data);
    if (!this.loadedOnce) {
      // Captures of a deleted shot are kept only so undo finds them again;
      // a loaded scene has no undo.
      this.loadedOnce = true;
      board.captures = pruneCaptures(board);
    }
    useStore.setState({
      shots: board.shots,
      shotCaptures: board.captures,
      startAction: board.startAction
    });
  },

  remove() {
    useStore.setState({ shots: [], shotCaptures: {}, startAction: '' });
  }
});

/* global AFRAME */
import { refreshStory } from './story-store.js';

/**
 * `shots` on #street-container: the scene's story (#2230), its ordered camera
 * views, ending and play settings, as one JSON string, so it saves, exports,
 * copies and loads with the scene data. The store holds the parsed copy that
 * the app reads; every edit goes through src/editor/lib/shots/shotActions.js.
 * Docs: docs/shots.md.
 */
AFRAME.registerComponent('shots', {
  schema: { type: 'string', default: '' },

  update() {
    refreshStory({ value: this.data });
  },

  remove() {
    refreshStory({ value: '' });
  }
});

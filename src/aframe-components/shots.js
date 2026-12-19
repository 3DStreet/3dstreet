/* global AFRAME */

/**
 * `shots` on #street-container: a scene's saved camera views (#2230), as one
 * JSON string. Nothing reads it yet. It is registered because saving writes
 * only registered components: without this, a version of the app older than
 * the feature (an old tab, a rollback) would erase a scene's shots on save.
 */
AFRAME.registerComponent('shots', {
  schema: { type: 'string', default: '' }
});

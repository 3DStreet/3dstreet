/* global AFRAME */
/**
 * `transform-lock`: holds an item where it is (#2278). A component, so it is
 * saved with the scene and undone like any other.
 *
 * It does nothing here: the editor reads it through `isTransformLocked`
 * (src/editor/lib/transformLock.js). A locked item gets no gizmo or transform
 * fields, clicks in the viewport go through it, and the command layer refuses
 * a move, turn or scale. It stays selectable in the scene graph.
 */
AFRAME.registerComponent('transform-lock', { schema: {} });

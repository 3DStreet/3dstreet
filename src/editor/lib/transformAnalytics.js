// Telemetry for objects transformed in the 3D view.
//
// `transform_mode_changed` counts toolbar switches only, so nothing said
// whether anyone actually moved an object. `object_transformed` fires once
// per finished drag that changed something, never per frame, on click
// without a move, or on undo/redo. Not deduplicated: raw events give both
// volume and unique-user reach, as with `street_segment_changed`.

import posthog from 'posthog-js';
import useStore from '@/store';
import { entityTypeOf } from './entityType.js';

/**
 * @param {Element} entity The entity that was dragged. Call before a command
 *   that replaces it (detaching a clone).
 * @param {object} props
 * @param {'move'|'rotate'|'scale'|'place'} props.action
 * @param {'easy'|'advanced'} props.gizmo
 */
export function captureObjectTransformed(entity, { action, gizmo }) {
  posthog.capture('object_transformed', {
    action,
    gizmo,
    object_type: entityTypeOf(entity),
    // A visitor placing objects in a shared scene, not someone editing.
    visitor_build: !!useStore.getState().buildSessionActive,
    scene_id: window.STREET?.utils?.getCurrentSceneId?.() || null
  });
}

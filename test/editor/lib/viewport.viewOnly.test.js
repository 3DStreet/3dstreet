/** No handles in a view-only scene (#2196); they return when it is editable. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import useStore from '@/store';
import Events from '@/editor/lib/Events.js';
import { entity, mountViewport } from './viewportHarness.js';

vi.mock('@/editor/lib/cameras', () => ({ copyCameraPosition: vi.fn() }));
vi.mock('@/editor/lib/raycaster', () => ({
  initRaycaster: () => ({ enable() {}, disable() {} })
}));
vi.mock('@/editor/lib/entity', () => ({ isManagedStreetSegment: vi.fn() }));
vi.mock('@/editor/lib/navAnalytics.js', () => ({
  captureNavDiscovery: vi.fn()
}));
vi.mock('@/editor/lib/nav-experimental/index.js', async () => {
  const { EventDispatcher, Vector3 } = await import('three');
  return {
    isStreetLevelNav: () => false,
    ExperimentalControls: class extends EventDispatcher {
      center = new Vector3();
      setAspectRatio() {}
    }
  };
});

let viewport;
beforeEach(() => {
  useStore.setState({ viewOnly: null, isInspectorEnabled: true });
  viewport = mountViewport();
  viewport.inspector.cursor = { isPlaying: true };
});
afterEach(() => {
  viewport.dispose();
  useStore.setState({ viewOnly: null });
  Events.removeAllListeners();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

it('takes the handles away and gives them back with the selection kept', () => {
  const { inspector, sceneEl } = viewport;
  const el = entity(sceneEl);
  inspector.selectedEntity = el;
  Events.emit('objectselect', el.object3D);
  expect(inspector.easyGizmoControls.el).toBe(el);

  useStore.getState().setViewOnly('locked');
  expect(inspector.easyGizmoControls.el).toBeFalsy();
  expect(inspector.selectedEntity).toBe(el);

  useStore.getState().setViewOnly(null);
  expect(inspector.easyGizmoControls.el).toBe(el);
});

it('attaches none to an entity selected while view-only', () => {
  const { inspector, sceneEl } = viewport;
  useStore.getState().setViewOnly('other-scene');
  const el = entity(sceneEl);
  inspector.selectedEntity = el;
  Events.emit('objectselect', el.object3D);
  expect(inspector.easyGizmoControls.el).toBeFalsy();
});

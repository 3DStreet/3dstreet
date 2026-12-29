import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initRaycaster } from '@/editor/lib/raycaster';

vi.mock('@/editor/lib/navAnalytics.js', () => ({
  captureNavDiscovery: vi.fn()
}));
vi.mock('@/editor/lib/cascadingSelection.js', () => ({
  resolveClickSelection: (el) => el
}));
vi.mock('@/store', () => ({
  default: {
    getState: () => ({ isInspectorEnabled: true, setOsmWayCandidate() {} })
  }
}));

// A finger on an entity: the A-Frame cursor emits `click` when it went down
// and came up on the same one, which a pan always does.
describe('selecting by touch', () => {
  const entity = { id: 'car' };
  let inspector;
  let handlers;

  beforeEach(() => {
    handlers = {};
    const cursor = {
      components: {
        raycaster: {
          intersections: [],
          refreshObjects() {},
          checkIntersections() {}
        },
        cursor: { intersectedEl: entity, clearCurrentIntersection() {} }
      },
      setAttribute() {},
      addEventListener: (type, handler) => (handlers[type] = handler)
    };
    const createElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag) =>
      tag === 'a-entity' ? cursor : createElement(tag)
    );
    inspector = {
      container: document.createElement('div'),
      sceneEl: { appendChild() {}, canvas: document.createElement('canvas') },
      controls: { touchPress: null },
      selectEntity: vi.fn(),
      groupScope: {
        hasGroupPickTargets: () => false,
        groupSelectedOrOpen: () => false,
        openElements: () => []
      }
    };
    initRaycaster(inspector);
  });
  afterEach(() => vi.restoreAllMocks());

  const release = (touchPress, detail = {}) => {
    inspector.controls.touchPress = touchPress;
    handlers.mousedown();
    handlers.click({ detail });
  };

  it('a tap selects, whatever the mouse did before it', () => {
    // The cursor's reused detail still holds an earlier mouse drag's release.
    const mouseEvent = { clientX: 300, clientY: 200, detail: 2 };
    release('tap', { mouseEvent });
    expect(inspector.selectEntity).toHaveBeenCalledWith(entity);
  });

  it('a pan or pinch released on the entity it began on does not', () => {
    release('gesture');
    expect(inspector.selectEntity).not.toHaveBeenCalled();
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { mountPlacementScene } from './groups/_placementHarness.js';

// #2230: the real actions, command and History over a scene whose `shots`
// attribute and Starting View are mirrored into the store as their components
// do.
const { default: useStore } = await import('@/store');
const { readStory } = await import('@/tested/story-model.js');
const { refreshStory } = await import('@/aframe-components/story-store.js');
const actions = await import('@/editor/lib/shots/shotActions.js');
const { mcpShotTools } = await import('@/editor/lib/mcp/shotTools.js');
const { getWebMCPAnnotations } = await import('@/editor/lib/mcp/dispatch.js');
const { showShotLocations } =
  await import('@/editor/lib/shots/shotLocations.js');
const { ShotThumbnails } = await import('@/editor/lib/shots/shotThumbnails.js');

let scene;
const story = () => useStore.getState().story;
const names = () => story().shots.map((s) => s.name);
const saved = () => scene.root.getAttribute('shots');
const startingView = () => document.querySelector('[viewer-start]');
const undo = () => scene.inspector.history.undo();
const look = (x, pitch = 0) => {
  scene.camera.position.set(x, 1.5, 0);
  scene.camera.rotation.set(pitch, 0, 0);
  scene.camera.updateMatrixWorld();
};
const tool = (name, args = {}) =>
  mcpShotTools.find((t) => t.name === name).handler(args);

// The old opening view. Undo puts a plain copy back, so its component data is
// found through the attribute, as A-Frame would parse it.
function mountStartingView() {
  const el = document.createElement('a-entity');
  el.id = 'start';
  scene.root.append(el);
  el.setAttribute('viewer-start', 'fov: 40; autoStart: true');
  el.object3D.position.set(3, 4, 5);
  el.components = {
    ...el.components,
    'viewer-start': { data: { fov: 40, autoStart: true, freeLook: true } }
  };
  el.hasLoaded = true;
  // Its attribute is already current, and the copy for undo is made from it.
  HTMLElement.prototype.flushToDOM = function () {
    delete this.components?.['viewer-start'];
  };
  refreshStory();
  return el;
}

beforeEach(() => {
  scene = mountPlacementScene();
  scene.sceneEl.camera = scene.camera;
  scene.camera.fov = 50;
  scene.sceneEl.renderer = { domElement: { width: 1600, height: 900 } };
  scene.inspector.controls = {
    focusCameraState({ position: p, rotation: r, zoom }) {
      scene.camera.position.set(p.x, p.y, p.z);
      scene.camera.rotation.set(r.x, r.y, r.z);
      scene.camera.fov = zoom;
    }
  };
  const set = scene.root.setAttribute.bind(scene.root);
  scene.root.setAttribute = (name, value) => {
    set(name, value);
    if (name === 'shots') refreshStory({ value });
  };
  const remove = scene.root.removeAttribute.bind(scene.root);
  scene.root.removeAttribute = (name) => {
    remove(name);
    if (name === 'shots') refreshStory({ value: '' });
  };
  useStore.setState({
    story: readStory('').story,
    storyConverted: false,
    activeShotId: null
  });
  scene.sceneEl.systems = {
    'mode-manager': {
      getEnding: () => 'drive'
    }
  };
  look(0);
});

afterEach(() => {
  document.body.innerHTML = '';
  delete HTMLElement.prototype.flushToDOM;
  vi.unstubAllGlobals();
});

describe('shot edits', () => {
  it('are one undo step each, and leave other shots alone', () => {
    const a = actions.createShot({ name: 'A' });
    look(10);
    actions.createShot({ name: 'B' });
    actions.reorderShot(a.id, 1);
    expect(names()).toEqual(['B', 'A']);
    actions.copyShot(a.id);
    actions.deleteShot(a.id);
    expect(names()).toEqual(['B', 'A copy']);
    undo();
    undo();
    expect(names()).toEqual(['B', 'A']);
    undo();
    expect(names()).toEqual(['A', 'B']);
    expect(actions.getShot(a.id).poses[0].cameraState.position.x).toBe(0);
  });

  it('several shots are deleted as one undo step, or none are', () => {
    const [a, b, c] = ['A', 'B', 'C'].map((name) =>
      actions.createShot({ name })
    );
    expect(() => actions.deleteShots([a.id, 'nope'])).toThrow();
    expect(names()).toEqual(['A', 'B', 'C']);
    actions.deleteShots([a.id, c.id]);
    expect(names()).toEqual(['B']);
    expect(story().shots[0].id).toBe(b.id);
    undo();
    expect(names()).toEqual(['A', 'B', 'C']);
  });

  it('a moved view changes a shot only on update', () => {
    const { id } = actions.createShot();
    expect(actions.shotIdOfCurrentView()).toBe(id);
    look(5);
    expect(actions.shotIdOfCurrentView()).toBe('');
    expect(actions.getShot(id).poses[0].cameraState.position.x).toBe(0);
    actions.updateShotToCurrentView(id);
    expect(actions.getShot(id).poses[0].cameraState.position.x).toBe(5);
  });

  it('a deleted last shot leaves an empty list, so the scene stays converted', () => {
    const { id } = actions.createShot();
    actions.deleteShot(id);
    expect(JSON.parse(saved()).shots).toEqual([]);
    expect(useStore.getState()).toMatchObject({
      storyConverted: true,
      activeShotId: null
    });
    undo();
    undo();
    expect(saved()).toBe(null);
  });
});

describe('selection', () => {
  it('is one thing at a time, and renaming leaves it alone', () => {
    const el = document.createElement('a-entity');
    const { id } = actions.createShot();
    const other = actions.createShot();
    scene.inspector.selectedEntity = el;
    actions.editShot(id, { name: 'Renamed' });
    expect(scene.inspector.selectedEntity).toBe(el);
    actions.selectStoryRow(id);
    expect(scene.inspector.selectedEntity).toBe(null);
    actions.deleteShot(other.id);
    expect(useStore.getState().activeShotId).toBe(id);
  });
});

describe('an old scene', () => {
  it('shows its Starting View as shot 1 and saves nothing until a Story edit', () => {
    mountStartingView();
    expect(story()).toMatchObject({
      shots: [{ id: 'opening-view', name: 'Opening view' }],
      autoStart: true
    });
    expect(story().shots[0].poses[0].cameraState).toMatchObject({
      position: { x: 3, y: 4, z: 5 },
      zoom: 40
    });
    expect(saved()).toBe(null);
  });

  it.each([
    ['adding a shot', () => actions.createShot(), 2],
    ['a play setting', () => actions.setPlaySettings({ freeLook: false }), 1],
    ['Set as thumbnail', () => actions.setOpeningView(), 1]
  ])('is converted by %s, in one undo step', (_, edit, count) => {
    mountStartingView();
    edit();
    expect(startingView()).toBe(null);
    expect(JSON.parse(saved())).toMatchObject({ autoStart: true });
    expect(story().shots).toHaveLength(count);
    expect(story().shots[0]).toMatchObject({
      id: 'opening-view',
      name: 'Opening view'
    });
    undo();
    expect(startingView()).not.toBe(null);
    expect(saved()).toBe(null);
    expect(story().shots).toHaveLength(1);
    expect(story().shots[0].poses[0].cameraState.position.x).toBe(3);
    expect(useStore.getState().storyConverted).toBe(false);
    scene.inspector.history.redo();
    expect(startingView()).toBe(null);
    expect(story().shots).toHaveLength(count);
  });
});

describe('the opening view and play settings', () => {
  it('Set as thumbnail makes shot 1, then moves it and keeps its name', () => {
    expect(actions.setOpeningView()).toBe(true);
    const [{ id }] = story().shots;
    actions.editShot(id, { name: 'Front' });
    expect(actions.setOpeningView()).toBe(false);
    look(8);
    expect(actions.setOpeningView()).toBe(true);
    expect(names()).toEqual(['Front']);
    expect(story().shots[0].poses[0].cameraState.position.x).toBe(8);
  });

  it('clears an older setting, and saves nothing when nothing changes', async () => {
    actions.setPlaySettings({ autoStart: false, freeLook: true });
    expect(saved()).toBe(null);
    mountStartingView();
    expect(await tool('setPlaySettings', { autoStart: false })).toEqual({
      ending: 'drive',
      autoStart: false,
      freeLook: true
    });
    expect(JSON.parse(saved()).autoStart).toBe(undefined);
  });
});

describe('the shot tools', () => {
  const pose = (x) => ({
    target: { point: { x, y: 0, z: 0 } },
    bearingDeg: 90,
    pitchDeg: 10,
    distance: 20
  });

  it('shows a composed view and returns a pose that reproduces it', async () => {
    const made = await tool('createShot', { name: 'Approach', pose: pose(5) });
    expect(made).toMatchObject({ name: 'Approach', viewportShowsShot: true });
    expect(actions.shotIdOfCurrentView()).toBe(made.shotId);
    const again = await tool('createShot', { pose: made.pose });
    const [a, b] = story().shots.map((s) => s.poses[0].cameraState.position);
    expect(new THREE.Vector3().copy(a).distanceTo(b)).toBeLessThan(0.01);
    expect(again.index).toBe(1);
  });

  it('lists, reorders and reports a view the user has moved', async () => {
    const a = await tool('createShot', { name: 'A' });
    look(6);
    await tool('createShot', { name: 'B' });
    const { order } = await tool('reorderShot', {
      shotId: a.shotId,
      toIndex: 1
    });
    expect(order.map((s) => s.name)).toEqual(['B', 'A']);
    look(8);
    expect(await tool('listShots')).toMatchObject({ activeShotModified: true });
    await expect(tool('updateShot', { shotId: 'nope' })).rejects.toThrow();
    await expect(tool('deleteShot', { shotId: 'nope' })).rejects.toThrow(
      /not found/
    );
  });

  it('only listing and activating are read-only', () => {
    const readOnly = mcpShotTools
      .map((t) => t.name)
      .filter((name) => getWebMCPAnnotations(name).readOnlyHint);
    expect(readOnly).toEqual(['listShots', 'activateShot']);
  });
});

describe('thumbnails', () => {
  it('draws one per view, again only when a view changes, and survives a failure', async () => {
    const draw = vi.fn(async ({ position }) => {
      if (position.x === 1) throw new Error('no');
      return `url-${position.x}`;
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let images = new Map();
    const thumbs = new ShotThumbnails((next) => (images = next), draw);
    const { id } = actions.createShot();
    look(1);
    actions.createShot();
    thumbs.setShots(story().shots);
    await vi.waitFor(() => expect(thumbs.running).toBe(false));
    expect(draw).toHaveBeenCalledTimes(2);
    expect(images.get(id)).toBe('url-0');
    look(2);
    actions.updateShotToCurrentView(id);
    thumbs.setShots(story().shots);
    await vi.waitFor(() => expect(images.get(id)).toBe('url-2'));
    await vi.waitFor(() => expect(thumbs.running).toBe(false));
    actions.editShot(id, { name: 'Renamed' });
    thumbs.setShots(story().shots);
    await vi.waitFor(() => expect(thumbs.running).toBe(false));
    expect(draw).toHaveBeenCalledTimes(3);
  });
});

describe('shot markers', () => {
  it('can be clicked, but never block the navigation raycasts', () => {
    const { id } = actions.createShot();
    look(0);
    scene.camera.position.z = 10;
    scene.camera.updateMatrixWorld();
    const helpers = new THREE.Scene();
    scene.inspector.sceneHelpers = helpers;
    Object.assign(scene.inspector.controls, {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    });
    const hide = showShotLocations();

    // As nav's wall probe does: everything in the scene, visible or not.
    const probe = new THREE.Raycaster();
    for (const z of [10, 0]) {
      probe.set(new THREE.Vector3(0, 1.5, z), new THREE.Vector3(0, 0, -1));
      expect(probe.intersectObject(helpers, true)).toEqual([]);
    }

    useStore.setState({ activeShotId: null });
    const { canvas } = scene.sceneEl;
    document.body.append(canvas);
    const at = { clientX: 600, clientY: 400, button: 0, bubbles: true };
    canvas.dispatchEvent(new MouseEvent('mousedown', at));
    canvas.dispatchEvent(new MouseEvent('mouseup', at));
    expect(useStore.getState().activeShotId).toBe(id);
    hide();
    expect(helpers.children).toEqual([]);
  });

  it('gives new shots a motion, and leaves an old opening view still', () => {
    mountStartingView();
    look(2);
    const shot = actions.createShot();
    expect(shot.motion.distance).toBeGreaterThan(0);
    expect(story().shots[0].motion).toBe(undefined);
    actions.deleteShots(story().shots.map((s) => s.id));
    actions.setOpeningView();
    expect(story().shots[0].motion.move).toBeTruthy();
  });

  it('sets, re-chooses and clears a motion, one undo step each', async () => {
    scene.sceneEl.object3D ??= new THREE.Scene();
    look(0);
    const { id } = actions.createShot();
    const motion = () => actions.getShot(id).motion;
    actions.setShotMotion(id);
    const first = motion();
    expect(first.distance).toBeGreaterThan(0);
    look(5, -1.4);
    actions.updateShotToCurrentView(id);
    expect(motion()).not.toEqual(first);
    undo();
    expect(motion()).toEqual(first);
    await tool('updateShot', { shotId: id, motion: 'off' });
    expect(motion()).toBe(undefined);
    undo();
    expect(motion()).toEqual(first);
  });
});

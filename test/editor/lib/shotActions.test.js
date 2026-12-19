import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { mountPlacementScene } from './groups/_placementHarness.js';

// #2230: the real actions, command and History over a scene whose `shots`
// attribute is mirrored into the store as the component does.
const { default: useStore } = await import('@/store');
const { parseStoryboard } = await import('@/tested/shot-model.js');
const { resolveStartAction, startActionOptions } =
  await import('@/tested/start-action.js');
const actions = await import('@/editor/lib/shots/shotActions.js');
const { mcpShotTools } = await import('@/editor/lib/mcp/shotTools.js');
const { getWebMCPAnnotations } = await import('@/editor/lib/mcp/dispatch.js');
const { showShotLocations } =
  await import('@/editor/lib/shots/shotLocations.js');
const { ShotThumbnails } = await import('@/editor/lib/shots/shotThumbnails.js');

let scene;
let start;
let vehicles;
const names = () => useStore.getState().shots.map((s) => s.name);
const undo = () => scene.inspector.history.undo();
const look = (x, pitch = 0) => {
  scene.camera.position.set(x, 1.5, 0);
  scene.camera.rotation.set(pitch, 0, 0);
  scene.camera.updateMatrixWorld();
};
const tool = (name, args = {}) =>
  mcpShotTools.find((t) => t.name === name).handler(args);

// A Starting View as plain data: pose attributes drive its object3D.
function mountStartingView() {
  const el = document.createElement('a-entity');
  el.id = 'start';
  scene.root.append(el);
  const data = { fov: 50, shotId: '' };
  el.setAttribute('viewer-start', '');
  const component = {
    data,
    schema: {
      fov: { stringify: String },
      shotId: { stringify: String }
    }
  };
  el.components = { ...el.components, 'viewer-start': component };
  const get = el.getAttribute.bind(el);
  const set = el.setAttribute.bind(el);
  el.getAttribute = (name) => (name === 'viewer-start' ? data : get(name));
  el.setAttribute = (name, value, extra) => {
    if (name !== 'viewer-start') return set(name, value, extra);
    data[value] = value === 'fov' ? Number(extra) : extra;
  };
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
  const mirror = (value) => {
    const { shots, captures, startAction } = parseStoryboard(value);
    useStore.setState({ shots, shotCaptures: captures, startAction });
  };
  const set = scene.root.setAttribute.bind(scene.root);
  scene.root.setAttribute = (name, value) =>
    name === 'shots' ? mirror(value) : set(name, value);
  const remove = scene.root.removeAttribute.bind(scene.root);
  scene.root.removeAttribute = (name) =>
    name === 'shots' ? mirror('') : remove(name);
  useStore.setState({
    shots: [],
    shotCaptures: {},
    startAction: '',
    activeShotId: null
  });
  const has = () => ({ ...vehicles, shots: useStore.getState().shots.length });
  vehicles = {};
  scene.sceneEl.systems = {
    'mode-manager': {
      getStartAction: () =>
        resolveStartAction(useStore.getState().startAction, has()),
      getStartActionOptions: () => startActionOptions(has())
    }
  };
  look(0);
});

afterEach(() => {
  document.body.innerHTML = '';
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

  it('a moved view changes a shot only on update', () => {
    const { id } = actions.createShot();
    expect(actions.isViewOnActiveShot()).toBe(true);
    look(5);
    expect(actions.isViewOnActiveShot()).toBe(false);
    expect(actions.getShot(id).poses[0].cameraState.position.x).toBe(0);
    actions.updateShotToCurrentView(id);
    expect(actions.getShot(id).poses[0].cameraState.position.x).toBe(5);
  });

  it('undo keeps the link to an asset captured since', () => {
    const { id } = actions.createShot();
    actions.editShot(id, { name: 'Yield' });
    actions.linkShotCapture(id, { assetId: 'x', owner: 'u' });
    undo();
    expect(names()).toEqual(['Shot 1']);
    expect(useStore.getState().shotCaptures[id]).toHaveLength(1);
    actions.linkShotCapture('other-scene-shot', { assetId: 'y' });
    expect(Object.keys(useStore.getState().shotCaptures)).toEqual([id]);
  });
});

describe('the starting shot', () => {
  beforeEach(() => {
    start = mountStartingView();
  });

  // Straight down is where Euler angles degenerate.
  it.each([0, -0.4, -Math.PI / 2])(
    'is recognised through the entity’s degrees (pitch %s)',
    (pitch) => {
      look(3, pitch);
      const { id } = actions.createShot();
      expect(actions.startingShotId()).toBe(null);
      actions.setStartingShot(id);
      expect(actions.startingShotId()).toBe(id);
    }
  );

  it('moves with its shot, in one undo step', () => {
    const { id } = actions.createShot();
    actions.setStartingShot(id);
    look(7);
    actions.updateShotToCurrentView(id);
    expect(start.object3D.position.x).toBe(7);
    expect(actions.startingShotId()).toBe(id);
    undo();
    expect(start.object3D.position.x).toBe(0);
    expect(actions.startingShotId()).toBe(id);
  });

  it('moved any other way is no longer the shot, and stays put when the shot changes', () => {
    const { id } = actions.createShot();
    actions.setStartingShot(id);
    start.setAttribute('position', '1 2 3');
    expect(actions.startingShotId()).toBe(null);
    look(9);
    actions.updateShotToCurrentView(id);
    expect(start.object3D.position.x).toBe(1);
  });

  it('keeps its pose when the shot is deleted; undo restores the link', () => {
    look(4);
    const { id } = actions.createShot();
    actions.setStartingShot(id);
    actions.deleteShot(id);
    expect(start.object3D.position.x).toBe(4);
    expect(start.getAttribute('viewer-start').shotId).toBe('');
    undo();
    expect(actions.startingShotId()).toBe(id);
  });
});

describe('the start action', () => {
  const choice = () => useStore.getState().startAction;

  it('is suggested with the second shot, in its undo step', () => {
    const { id } = actions.createShot();
    expect(choice()).toBe('');
    actions.copyShot(id);
    expect(choice()).toBe('shots');
    undo();
    expect(choice()).toBe('');
    expect(names()).toHaveLength(1);
  });

  it('is not changed by shots once chosen, or where there is a car', () => {
    const { id } = actions.createShot();
    actions.setStartAction('explore');
    actions.copyShot(id);
    expect(choice()).toBe('explore');
    undo();
    undo();
    expect(choice()).toBe('');
    vehicles = { drive: true };
    actions.copyShot(id);
    expect(choice()).toBe('');
    expect(() => actions.setStartAction('fly')).toThrow(/Options/);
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
    expect(actions.isViewOnActiveShot()).toBe(true);
    const again = await tool('createShot', { pose: made.pose });
    const [a, b] = useStore
      .getState()
      .shots.map((s) => s.poses[0].cameraState.position);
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
    thumbs.setShots(useStore.getState().shots);
    await vi.waitFor(() => expect(thumbs.running).toBe(false));
    expect(draw).toHaveBeenCalledTimes(2);
    expect(images.get(id)).toBe('url-0');
    look(2);
    actions.updateShotToCurrentView(id);
    thumbs.setShots(useStore.getState().shots);
    await vi.waitFor(() => expect(images.get(id)).toBe('url-2'));
    await vi.waitFor(() => expect(thumbs.running).toBe(false));
    actions.editShot(id, { name: 'Renamed' });
    thumbs.setShots(useStore.getState().shots);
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
});

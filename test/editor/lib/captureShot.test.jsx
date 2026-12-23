import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, waitFor } from '@testing-library/react';
import { IntlProvider } from 'react-intl';
import { mountPlacementScene } from './groups/_placementHarness.js';

// #2275: a still saved by captureShot and one saved by opening Screenshot &
// Render land under the same shot, once each. Real shots, screenshot and save
// code over a gallery kept in memory; only the draw itself is mocked.

vi.mock('posthog-js', () => ({ default: { capture: vi.fn() } }));
vi.mock('@/editor/api/scene', () => ({
  takeScreenshotWithOptions: vi.fn(async () => {
    const img = document.getElementById('screentock-destination');
    img.src = 'data:image/png;base64,VIEW';
    setTimeout(() => img.dispatchEvent(new Event('load')), 0);
  })
}));
// Registers an A-Frame component on import; the dialog's ray tracer uses it.
vi.mock('@/aframe-components/screentock.js', () => ({
  drawCaptureLogo: vi.fn(),
  drawCommunityWatermark: vi.fn()
}));
const map = vi.hoisted(() => ({ wait: null }));
vi.mock('@/editor/lib/geo/mapReadiness.js', async (importOriginal) => ({
  ...(await importOriginal()),
  waitForMapReady: (options) => map.wait(options)
}));
vi.mock('@shared/utils/tokens', async (importOriginal) => ({
  ...(await importOriginal()),
  getTokenProfile: vi.fn(async () => ({ genToken: 5 }))
}));

const { default: useStore } = await import('@/store');
const { assetsService } = await import('@shared/assets');
const { AuthContext } = await import('@/editor/contexts');
const { takeScreenshotWithOptions } = await import('@/editor/api/scene');
const { readStory } = await import('@/tested/story-model.js');
const { refreshStory } = await import('@/aframe-components/story-store.js');
const actions = await import('@/editor/lib/shots/shotActions.js');
const { callToolAsMCPContent } = await import('@/editor/lib/mcp/dispatch.js');
const { ScreenshotModal } =
  await import('@/editor/components/modals/ScreenshotModal/index.js');

const USER = { uid: 'u1', isPro: true, orgs: [] };
const READY = {
  geospatial: false,
  tiles: [],
  flattening: { enabled: false, ready: true },
  visual: { ready: true },
  timedOut: false,
  waitedMs: 0
};
const NOT_READY = {
  ...READY,
  geospatial: true,
  visual: { ready: false, incomplete: ['tiles:google3d'] },
  timedOut: true,
  waitedMs: 10000
};

let scene;
let library;
const look = (x) => {
  scene.camera.position.set(x, 1.5, 0);
  scene.camera.rotation.set(0, 0, 0);
  scene.camera.updateMatrixWorld();
};
const call = (name, args = {}, currentUser = USER) =>
  callToolAsMCPContent(name, args, { currentUser });
const json = (content) =>
  JSON.parse(content.find((c) => c.text?.startsWith('{')).text);
const listed = async () =>
  json(await call('listShots', { includeCaptures: true }));
const captureIds = async (shotId) =>
  (await listed()).shots
    .find((s) => s.shotId === shotId)
    .captures.map((c) => c.assetId);

class LoadingImage {
  width = 1600;
  height = 900;
  naturalWidth = 1600;
  naturalHeight = 900;
  get src() {
    return this._src;
  }
  set src(value) {
    this._src = value;
    setTimeout(() => this.onload?.(), 0);
  }
}

beforeEach(() => {
  scene = mountPlacementScene();
  scene.sceneEl.camera = scene.camera;
  scene.camera.fov = 50;
  scene.sceneEl.renderer = { domElement: { width: 1600, height: 900 } };
  const set = scene.root.setAttribute.bind(scene.root);
  scene.root.setAttribute = (name, value) => {
    set(name, value);
    if (name === 'shots') refreshStory({ value });
  };
  globalThis.STREET.utils = {
    getCurrentSceneId: () => 'scene-1',
    getAuthorId: () => 'u1'
  };
  const img = document.createElement('img');
  img.id = 'screentock-destination';
  document.body.append(img);
  useStore.setState({
    story: readStory('').story,
    storyConverted: false,
    activeShotId: null,
    modal: null,
    sceneTitle: 'Plaza',
    sceneOrgId: null
  });

  map.wait = vi.fn(async () => READY);
  takeScreenshotWithOptions.mockClear();
  vi.stubGlobal('Image', LoadingImage);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage: vi.fn()
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(
    'data:image/jpeg;base64,VIEW'
  );
  library = [];
  vi.spyOn(assetsService, 'init').mockResolvedValue();
  vi.spyOn(assetsService, 'addAsset').mockImplementation(
    async (_data, generationMetadata) => {
      const id = `capture-${library.length + 1}`;
      library.push({ id, generationMetadata });
      return id;
    }
  );
  vi.spyOn(assetsService, 'getAssetsOfShot').mockImplementation(
    async (_owner, shotId) =>
      library.filter((a) => a.generationMetadata.shotId === shotId)
  );
  look(0);
});

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('captureShot', () => {
  it('adds one capture to the shot, as opening the dialog does', async () => {
    const { id } = actions.createShot({ name: 'Corner' });
    expect(await captureIds(id)).toEqual([]);

    const content = await call('captureShot', { shotId: id });
    expect(json(content)).toMatchObject({
      shotId: id,
      captureId: 'capture-1',
      owner: 'u1',
      width: 1600,
      height: 900
    });
    expect(content.some((c) => c.type === 'image')).toBe(true);
    expect(useStore.getState().modal).toBeNull();
    expect(await captureIds(id)).toEqual(['capture-1']);

    useStore.setState({ modal: 'screenshot' });
    render(
      <IntlProvider locale="en" onError={() => {}}>
        <AuthContext.Provider
          value={{
            currentUser: USER,
            tokenProfile: { genToken: 5 },
            refreshTokenProfile: vi.fn()
          }}
        >
          <ScreenshotModal />
        </AuthContext.Provider>
      </IntlProvider>
    );
    await waitFor(() => expect(library).toHaveLength(2));
    expect(await captureIds(id)).toEqual(['capture-1', 'capture-2']);
    const [byTool, byDialog] = library.map(({ generationMetadata }) => {
      const { timestamp, cameraState, ...rest } = generationMetadata;
      expect(cameraState.position.x).toBe(0);
      return rest;
    });
    expect(byTool).toEqual(byDialog);
  });

  it('defaults to the active shot and leaves view, selection and history alone', async () => {
    const first = actions.createShot({ name: 'A' });
    look(5);
    const { id } = actions.createShot({ name: 'B' });
    const edits = scene.inspector.history.undos.length;
    await call('captureShot');
    expect(await captureIds(id)).toEqual(['capture-1']);
    expect(await captureIds(first.id)).toEqual([]);
    expect(await listed()).toMatchObject({
      activeShotId: id,
      activeShotModified: false
    });
    expect(scene.camera.position.x).toBe(5);
    expect(scene.inspector.history.undos).toHaveLength(edits);
  });

  it('refuses a viewport that is not on the shot, without moving it', async () => {
    const { id } = actions.createShot();
    look(3);
    await expect(call('captureShot', { shotId: id })).rejects.toThrow(
      /does not show shot/
    );
    expect(scene.camera.position.x).toBe(3);
    expect(library).toEqual([]);
  });

  it.each([
    ['the camera moves', () => look(9), /the camera moved/],
    [
      'another shot is selected',
      () => useStore.setState({ activeShotId: 'other' }),
      /another shot was selected/
    ],
    [
      'another scene is opened',
      () => (globalThis.STREET.utils.getCurrentSceneId = () => 'scene-2'),
      /another scene was opened/
    ]
  ])('saves nothing when %s meanwhile', async (_what, change, message) => {
    const { id } = actions.createShot();
    map.wait.mockImplementationOnce(async () => {
      change();
      return READY;
    });
    await expect(call('captureShot', { shotId: id })).rejects.toThrow(message);
    expect(takeScreenshotWithOptions).not.toHaveBeenCalled();
    expect(library).toEqual([]);
  });

  it('saves nothing when the camera moves while the picture is encoded', async () => {
    const { id } = actions.createShot();
    const draw = takeScreenshotWithOptions.getMockImplementation();
    takeScreenshotWithOptions.mockImplementationOnce(async () => {
      await draw();
      look(9);
    });
    await expect(call('captureShot', { shotId: id })).rejects.toThrow(
      /the camera moved/
    );
    expect(library).toEqual([]);
  });

  it('saves nothing before the map is ready, unless told to', async () => {
    const { id } = actions.createShot();
    map.wait.mockResolvedValue(NOT_READY);
    await expect(call('captureShot', { shotId: id })).rejects.toThrow(
      /did not finish loading.*tiles:google3d/
    );
    expect(library).toEqual([]);
    const content = await call('captureShot', {
      shotId: id,
      requireReady: false
    });
    expect(json(content).mapReadiness.warning).toMatch(/not real/);
    expect(library).toHaveLength(1);
  });

  it('reports a failed upload and lists no capture', async () => {
    const { id } = actions.createShot();
    assetsService.addAsset.mockRejectedValueOnce(new Error('quota'));
    await expect(call('captureShot', { shotId: id })).rejects.toThrow('quota');
    expect(await captureIds(id)).toEqual([]);
  });

  it('needs a signed-in user, a saved scene and a shot', async () => {
    await expect(call('captureShot')).rejects.toThrow(/No shot is active/);
    const { id } = actions.createShot();
    await expect(call('captureShot', { shotId: id }, null)).rejects.toThrow(
      /Not signed in/
    );
    expect(useStore.getState().modal).toBe('signin');
    globalThis.STREET.utils.getCurrentSceneId = () => null;
    await expect(call('captureShot', { shotId: id })).rejects.toThrow(
      /never been saved/
    );
    expect(library).toEqual([]);
  });

  it('is not what captureView does: that stays a read', async () => {
    const { getWebMCPAnnotations } =
      await import('@/editor/lib/mcp/dispatch.js');
    expect(getWebMCPAnnotations('captureView').readOnlyHint).toBe(true);
    expect(getWebMCPAnnotations('captureShot').readOnlyHint).toBe(false);
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';

// A failed save stays in the store until one succeeds, and a scene over the
// document size limit is refused before it is sent.
const updateScene = vi.hoisted(() => vi.fn());
const createScene = vi.hoisted(() => vi.fn());
const store = vi.hoisted(() => ({}));
vi.mock('@/editor/api/scene', () => ({
  updateScene,
  createScene,
  uploadThumbnailImage: vi.fn()
}));
vi.mock('@/store.js', () => ({ default: { getState: () => store } }));
vi.mock('@/editor/lib/sceneAccess', () => ({
  sceneSaveMode: () => 'own',
  activeTeamTarget: () => null,
  isTeamEditorRole: () => false,
  teamRoleOf: () => null
}));
vi.mock('@/editor/lib/cameraUtils.js', () => ({
  getCurrentCameraState: () => null
}));
vi.mock('@shared/utils/teamWallet', () => ({
  inactiveBillingOrgOf: () => null
}));
vi.mock('@shared/asset-upload/uploadAsset.js', () => ({
  uploadAsset: async () => ({ ok: true, assetId: 'img', ownerUid: 'u1' })
}));
vi.mock('@shared/assets', () => ({
  assetsService: {
    getAsset: async () => ({ storageUrl: 'https://storage.example/image.png' })
  }
}));
vi.mock('posthog-js', () => ({ default: { capture: vi.fn() } }));

import { saveScene } from '../../../src/editor/lib/SceneUtils.js';

const USER = { uid: 'u1', orgs: [] };
let sceneId;
let layers;

beforeEach(() => {
  sceneId = 's1';
  layers = [{ id: 'a', 'data-layer-name': 'Small', components: {} }];
  updateScene.mockReset().mockResolvedValue();
  Object.assign(store, {
    sceneTitle: 'T',
    sceneOrgId: null,
    saveFailure: null,
    sceneSizeWarning: null,
    setSaveFailure: (value) => (store.saveFailure = value),
    setSceneSizeWarning: (value) => (store.sceneSizeWarning = value)
  });
  const sceneEl = Object.assign(document.createElement('div'), {});
  vi.stubGlobal('AFRAME', { scenes: [sceneEl] });
  vi.stubGlobal('STREET', {
    notify: { successMessage: vi.fn(), warningMessage: vi.fn() },
    utils: {
      getCurrentSceneId: () => sceneId,
      convertDOMElToObject: () => ({
        data: [{ id: 'street-container', children: layers }],
        version: '1',
        memory: {}
      }),
      filterJSONstreet: (data) => JSON.stringify(data)
    }
  });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('saveScene', () => {
  it('refuses an oversized scene, naming the layer, then recovers', async () => {
    layers.push({
      id: 'b',
      'data-layer-name': 'Huge',
      components: { x: 'y'.repeat(1100000) }
    });
    await expect(saveScene(USER, false)).rejects.toMatchObject({
      code: 'scene-too-large'
    });
    expect(updateScene).not.toHaveBeenCalled();
    expect(store.saveFailure).toMatchObject({ tooLarge: true, saveAs: false });
    expect(store.saveFailure.layers[0].name).toBe('Huge');

    layers.pop();
    await expect(saveScene(USER, false)).resolves.toBe('s1');
    expect(store.saveFailure).toBeNull();
  });

  it('saves URLs in place of embedded images', async () => {
    const uri = `data:image/png;base64,${'A'.repeat(2000000)}`;
    layers.push({ id: 'b', components: { material: `src: ${uri}` } });
    await saveScene(USER, false);
    const saved = JSON.stringify(updateScene.mock.calls[0][1]);
    expect(saved).toContain('src: https://storage.example/image.png');
    expect(saved).not.toContain('data:image/');
    expect(store.saveFailure).toBeNull();
  });

  it('warns near the limit but still saves', async () => {
    layers.push({ id: 'b', components: { x: 'y'.repeat(800000) } });
    await saveScene(USER, false);
    expect(updateScene).toHaveBeenCalledTimes(1);
    expect(store.sceneSizeWarning.bytes).toBeGreaterThan(800000);
  });

  it('keeps any other failure, unless another scene was opened', async () => {
    updateScene.mockRejectedValue(new Error('offline'));
    await expect(saveScene(USER, false)).rejects.toThrow('offline');
    expect(store.saveFailure).toMatchObject({ tooLarge: false });

    store.saveFailure = null;
    updateScene.mockImplementation(() => {
      sceneId = 's2';
      return Promise.reject(new Error('permission-denied'));
    });
    await expect(saveScene(USER, false)).rejects.toThrow('permission-denied');
    expect(store.saveFailure).toBeNull();

    // Switching from one unsaved scene (sceneId='') to a new blank scene ('')
    // dispatches newScene; the old failure must not land on the new blank scene.
    sceneId = '';
    store.saveFailure = null;
    createScene.mockImplementation(() => {
      globalThis.AFRAME.scenes[0].dispatchEvent(new Event('newScene'));
      return Promise.reject(new Error('old-unsaved-err'));
    });
    await expect(saveScene(USER, false)).rejects.toThrow('old-unsaved-err');
    expect(store.saveFailure).toBeNull();
  });
});

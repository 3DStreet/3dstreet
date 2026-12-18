import { describe, it, expect, beforeEach, vi } from 'vitest';

// A scene's assets following it into a team (docs/team-assets.md): the
// open scene is pointed at the team's copies the server made, so its next
// save keeps them; and an asset the rules refuse to show is reported as
// private, not purged.

const moveScene = vi.fn();
vi.mock('@/editor/api/orgs', () => ({ moveScene: (...a) => moveScene(...a) }));
vi.mock('posthog-js', () => ({ default: { capture: vi.fn() } }));
vi.mock('@shared/dialog', () => ({ dialog: { confirm: vi.fn() } }));
const getAsset = vi.fn();
vi.mock('@shared/assets', () => ({
  getServedUrl: (item) => item?.optimizedSourceUrl ?? item?.storageUrl,
  teamAssetOwner: (orgId) => `org:${orgId}`,
  assetsService: {
    getAsset: (...a) => getAsset(...a),
    events: new EventTarget()
  }
}));

// The editor store's scene-team state, without loading the whole store.
const state = {
  sceneOrgId: null,
  isSavingScene: false,
  setSceneTeam: (team) => {
    state.sceneOrgId = team?.orgId || null;
  },
  setSceneRevision: () => {},
  setSceneVisibility: () => {},
  setMovingScene: () => {}
};
vi.mock('@/store', () => ({
  default: { getState: () => state, subscribe: () => () => {} }
}));

const { moveSceneTo, notifyCarriedAssets } =
  await import('@/editor/lib/moveScene');
const { default: useAssetUploadStore } =
  await import('@/editor/state/assetUploadStore.js');

function placed(assetId, owner) {
  const el = document.createElement('a-entity');
  el.setAttribute('gltf-model', `url(https://personal/${assetId}.glb)`);
  el.setAttribute('data-asset-id', assetId);
  el.setAttribute('data-asset-owner-uid', owner);
  return el;
}

describe('moving a scene into a team carries its assets', () => {
  let scene;
  let execute;

  beforeEach(() => {
    scene = document.createElement('a-scene');
    document.body.replaceChildren(scene);
    execute = vi.fn();
    globalThis.AFRAME = { scenes: [scene], INSPECTOR: { execute } };
    globalThis.STREET = {
      utils: { getCurrentSceneId: () => 'scene-1' },
      notify: { successMessage: vi.fn(), warningMessage: vi.fn() }
    };
    state.setSceneTeam(null);
    moveScene.mockReset();
  });

  it("points the open scene at the team's copies the server made", async () => {
    const bench = placed('bench', 'ana');
    const theirs = placed('tree', 'ben');
    scene.append(bench, theirs);
    moveScene.mockResolvedValue({
      orgId: 'team1',
      projectId: null,
      visibility: 'private',
      copied: 1,
      reused: 0,
      skipped: [],
      assets: [
        {
          fromAssetId: 'bench',
          fromOwnerUid: 'ana',
          assetId: 'team-bench',
          url: 'https://team/bench.glb',
          type: 'mesh'
        }
      ]
    });

    await moveSceneTo({
      sceneId: 'scene-1',
      fromOrgId: null,
      toOrgId: 'team1'
    });

    expect(state.sceneOrgId).toBe('team1');
    expect(execute).toHaveBeenCalledTimes(1);
    const payloads = execute.mock.calls[0][1].map(([, p]) => p);
    expect(payloads.every((p) => p.entity === bench)).toBe(true);
    expect(payloads.map((p) => [p.component, p.value])).toEqual([
      ['data-asset-id', 'team-bench'],
      ['data-asset-owner-uid', 'org:team1'],
      ['gltf-model', 'url(https://team/bench.glb)']
    ]);
  });

  it('leaves a scene that is not open alone', async () => {
    scene.append(placed('bench', 'ana'));
    moveScene.mockResolvedValue({
      orgId: 'team1',
      assets: [
        {
          fromAssetId: 'bench',
          fromOwnerUid: 'ana',
          assetId: 'team-bench',
          url: 'u',
          type: 'mesh'
        }
      ]
    });
    await moveSceneTo({ sceneId: 'other', fromOrgId: null, toOrgId: 'team1' });
    expect(execute).not.toHaveBeenCalled();
  });

  it('says how many assets moved and how many could not', () => {
    const intl = {
      formatMessage: ({ id }, { count }) => `${id}:${count}`
    };
    notifyCarriedAssets(intl, { copied: 2, reused: 1, skipped: [{}] });
    expect(globalThis.STREET.notify.successMessage).toHaveBeenCalledWith(
      'moveScene.assetsCopied:3'
    );
    expect(globalThis.STREET.notify.warningMessage).toHaveBeenCalledWith(
      'moveScene.assetsSkipped:1'
    );
    notifyCarriedAssets(intl, { copied: 0, reused: 0, skipped: [] });
    expect(globalThis.STREET.notify.successMessage).toHaveBeenCalledTimes(1);
  });
});

describe('an asset the rules refuse', () => {
  it('is remembered as refused, not as missing', async () => {
    getAsset.mockRejectedValueOnce(
      Object.assign(new Error('denied'), { code: 'permission-denied' })
    );
    await useAssetUploadStore.getState().ensureAsset('a1', 'ben');
    expect(useAssetUploadStore.getState().assets['a1:ben']).toMatchObject({
      data: null,
      denied: true
    });

    getAsset.mockResolvedValueOnce(null);
    await useAssetUploadStore.getState().ensureAsset('a2', 'ben');
    expect(useAssetUploadStore.getState().assets['a2:ben']).toMatchObject({
      data: null,
      denied: false
    });
  });
});

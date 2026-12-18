import { describe, it, expect, beforeEach, vi } from 'vitest';

// Snapshots save where AI generations do (docs/team-assets.md): the open
// scene's team, else the active team, where the user holds a seat; My assets
// otherwise, and when a team upload is refused.

const addAsset = vi.fn();
vi.mock('@shared/assets', () => ({
  assetsService: {
    init: () => Promise.resolve(),
    addAsset: (...a) => addAsset(...a)
  }
}));
const state = { sceneOrgId: null, sceneTitle: 'Plaza' };
vi.mock('@/store', () => ({ default: { getState: () => state } }));
vi.mock('@/editor/lib/cameraUtils', () => ({
  getCurrentCameraState: () => ({ position: [0, 1, 2] })
}));
vi.mock('@/editor/api/scene', () => ({ takeScreenshotWithOptions: vi.fn() }));
vi.mock('@shared/utils/username', () => ({
  publicNameOf: () => Promise.resolve('@ana')
}));

globalThis.STREET = { utils: { getCurrentSceneId: () => 'scene-1' } };

const { saveScreenshotToGallery } = await import('@/editor/api/snapshot');

const seat = (orgId, role = 'member') => ({ orgId, role, status: 'active' });
const meta = {
  source: 'screenshot',
  model: 'Editor Snapshot',
  width: 4,
  height: 3
};

describe('where a snapshot is saved', () => {
  beforeEach(() => {
    addAsset.mockReset();
    addAsset.mockResolvedValue('asset-1');
    state.sceneOrgId = null;
  });

  it("goes to the open team scene's team, ahead of the active team", async () => {
    state.sceneOrgId = 'team-a';
    const user = {
      uid: 'ana',
      orgs: [seat('team-a'), seat('team-b')],
      activeOrgId: 'team-b'
    };

    await expect(
      saveScreenshotToGallery('data:x', meta, user)
    ).resolves.toEqual({
      assetId: 'asset-1',
      orgId: 'team-a'
    });
    const [, metadata, type, category, uid, options] = addAsset.mock.calls[0];
    expect([type, category, uid]).toEqual(['image', 'screenshot', 'ana']);
    expect(options).toEqual({ orgId: 'team-a', addedByName: '@ana' });
    expect(metadata).toMatchObject({
      sceneId: 'scene-1',
      cameraState: { position: [0, 1, 2] }
    });
  });

  it('goes to the active team outside a team scene', async () => {
    const user = { uid: 'ana', orgs: [seat('team-b')], activeOrgId: 'team-b' };
    const result = await saveScreenshotToGallery('data:x', meta, user);
    expect(result.orgId).toBe('team-b');
  });

  it('stays in My assets without a seat (a viewer) or a team', async () => {
    state.sceneOrgId = 'team-a';
    const viewer = {
      uid: 'ana',
      orgs: [seat('team-a', 'viewer')],
      activeOrgId: null
    };
    await saveScreenshotToGallery('data:x', meta, viewer);
    await saveScreenshotToGallery('data:x', meta, { uid: 'ana' });
    expect(addAsset.mock.calls.map((c) => c[5])).toEqual([
      undefined,
      undefined
    ]);
  });

  it('falls back to My assets when the team upload is refused', async () => {
    addAsset.mockRejectedValueOnce(new Error('permission-denied'));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const user = { uid: 'ana', orgs: [seat('team-b')], activeOrgId: 'team-b' };

    await expect(
      saveScreenshotToGallery('data:x', meta, user)
    ).resolves.toEqual({
      assetId: 'asset-1',
      orgId: null
    });
    expect(addAsset).toHaveBeenCalledTimes(2);
    expect(addAsset.mock.calls[1][5]).toBeUndefined();
  });
});

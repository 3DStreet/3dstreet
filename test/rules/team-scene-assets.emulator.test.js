/**
 * Emulator-backed tests for a scene's personal assets following it into a
 * team (docs/team-assets.md): moveScene copies the author's assets into the
 * team's library and points the scene at them; copySceneAssets does the
 * copies for a scene moved in before that.
 *
 * Runs under `npm run test:rules` (Firestore and Storage emulators).
 */

import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const functionsRequire = createRequire(
  resolve(__dirname, '../../public/functions/index.js')
);
const admin = functionsRequire('firebase-admin');

let db;
let bucket;
let teamScenes;
let seq = 0;
const uniq = () => `${Date.now().toString(36)}${++seq}`;

const expectReason = (promise, reason) =>
  expect(promise).rejects.toMatchObject({ reason });

async function setupOrg({ storageLimitGb } = {}) {
  const orgId = `org-${uniq()}`;
  const uids = {
    owner: `owner-${uniq()}`,
    member: `member-${uniq()}`,
    viewer: `viewer-${uniq()}`
  };
  await db.doc(`orgs/${orgId}`).set({
    name: 'Team',
    plan: 'PRO',
    seats: 5,
    status: 'active',
    ...(storageLimitGb && { storageLimitGb })
  });
  for (const role of ['owner', 'member', 'viewer']) {
    await db
      .doc(`orgs/${orgId}/members/${uids[role]}`)
      .set({ uid: uids[role], role });
    await db
      .doc(`socialProfile/${uids[role]}`)
      .set({ userId: uids[role], username: role });
  }
  return { orgId, ...uids };
}

/** A personal mesh asset with real files in Storage. */
async function personalAsset(uid, { size = 1000, deleted = false } = {}) {
  const assetId = `asset-${uniq()}`;
  const base = `users/${uid}/assets/meshes/${assetId}`;
  const files = {
    storagePath: `${base}.glb`,
    optimizedSourcePath: `${base}-opt.glb`
  };
  for (const path of Object.values(files)) {
    await bucket.file(path).save(Buffer.from(`bytes of ${path}`));
  }
  await db.doc(`users/${uid}/assets/${assetId}`).set({
    assetId,
    userId: uid,
    type: 'mesh',
    name: 'Bench',
    size,
    visibility: 'private',
    deleted,
    ...files,
    storageUrl: `https://personal/${assetId}.glb`,
    optimizedSourceUrl: `https://personal/${assetId}-opt.glb`
  });
  return assetId;
}

const placed = (assetId, owner) => ({
  element: 'a-entity',
  'data-asset-id': assetId,
  'data-asset-owner-uid': owner,
  components: { 'gltf-model': `url(https://personal/${assetId}-opt.glb)` }
});

async function scene(data) {
  const ref = db.collection('scenes').doc();
  await ref.set({ data: [], updateTimestamp: new Date('2026-11-01'), ...data });
  return ref.id;
}

const sceneDoc = async (id) => (await db.doc(`scenes/${id}`).get()).data();
const teamAssets = async (orgId) =>
  (await db.collection(`orgs/${orgId}/assets`).get()).docs.map((d) => d.data());

describe('team scene assets (emulator)', () => {
  beforeAll(() => {
    expect(process.env.FIRESTORE_EMULATOR_HOST).toBeTruthy();
    expect(process.env.FIREBASE_STORAGE_EMULATOR_HOST).toBeTruthy();
    if (!admin.apps.length) {
      admin.initializeApp({
        projectId: 'demo-3dstreet-rules',
        storageBucket: 'demo-3dstreet-rules.appspot.com'
      });
    }
    db = admin.firestore();
    bucket = admin.storage().bucket('demo-3dstreet-rules.appspot.com');
    teamScenes = functionsRequire('./team-scenes.js');
  });

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  it("moving a personal scene copies the author's assets and points the scene at them", async () => {
    const { orgId, member } = await setupOrg();
    const bench = await personalAsset(member);
    const other = `someone-${uniq()}`;
    const sceneId = await scene({
      author: member,
      orgId: null,
      visibility: 'public',
      data: [
        placed(bench, member),
        { element: 'a-entity', children: [placed(bench, member)] },
        placed('theirs', other)
      ]
    });

    const result = await teamScenes.moveScene({
      actorUid: member,
      sceneId,
      orgId
    });

    const [copy] = await teamAssets(orgId);
    expect(copy).toMatchObject({
      type: 'mesh',
      addedBy: member,
      addedFrom: { assetId: bench, ownerUid: member },
      addedWithScene: sceneId,
      deleted: false
    });
    // Its own files, under the team's folder.
    expect(copy.storagePath).toMatch(`orgs/${orgId}/assets/${copy.assetId}/`);
    const saved = await sceneDoc(sceneId);
    expect(saved.orgId).toBe(orgId);
    for (const entity of [saved.data[0], saved.data[1].children[0]]) {
      expect(entity['data-asset-id']).toBe(copy.assetId);
      expect(entity['data-asset-owner-uid']).toBe(`org:${orgId}`);
      expect(entity.components['gltf-model']).toBe(
        `url(${copy.optimizedSourceUrl})`
      );
    }
    // Another member's asset is never copied.
    expect(saved.data[2]).toEqual(placed('theirs', other));
    expect(result).toMatchObject({
      copied: 1,
      reused: 0,
      skipped: [],
      assets: [
        {
          fromAssetId: bench,
          fromOwnerUid: member,
          assetId: copy.assetId,
          url: copy.optimizedSourceUrl,
          type: 'mesh'
        }
      ]
    });
  });

  it('reuses a copy the team already has, and skips a deleted asset', async () => {
    const { orgId, member } = await setupOrg();
    const bench = await personalAsset(member);
    const gone = await personalAsset(member, { deleted: true });
    const first = await scene({
      author: member,
      orgId: null,
      data: [placed(bench, member)]
    });
    await teamScenes.moveScene({ actorUid: member, sceneId: first, orgId });
    const second = await scene({
      author: member,
      orgId: null,
      data: [placed(bench, member), placed(gone, member)]
    });

    const result = await teamScenes.moveScene({
      actorUid: member,
      sceneId: second,
      orgId
    });

    expect(await teamAssets(orgId)).toHaveLength(1);
    expect(result).toMatchObject({
      copied: 0,
      reused: 1,
      skipped: [{ assetId: gone, reason: 'asset-not-found' }]
    });
    const saved = await sceneDoc(second);
    expect(saved.data[0]['data-asset-owner-uid']).toBe(`org:${orgId}`);
    expect(saved.data[1]).toEqual(placed(gone, member));
  });

  it("refuses a move the team's storage can't hold, copying nothing", async () => {
    const { orgId, member } = await setupOrg({ storageLimitGb: 1 });
    const huge = await personalAsset(member, { size: 2 * 1000 * 1000 * 1000 });
    const sceneId = await scene({
      author: member,
      orgId: null,
      data: [placed(huge, member)]
    });

    await expectReason(
      teamScenes.moveScene({ actorUid: member, sceneId, orgId }),
      'team-storage-full'
    );
    expect(await teamAssets(orgId)).toHaveLength(0);
    expect((await sceneDoc(sceneId)).orgId).toBeNull();
  });

  it('a refused move copies nothing', async () => {
    const { orgId, member, viewer } = await setupOrg();
    const bench = await personalAsset(viewer);
    const sceneId = await scene({
      author: viewer,
      orgId: null,
      data: [placed(bench, viewer)]
    });
    await expectReason(
      teamScenes.moveScene({ actorUid: viewer, sceneId, orgId }),
      'not-editor'
    );
    await expectReason(
      teamScenes.moveScene({ actorUid: member, sceneId, orgId }),
      'not-author'
    );
    expect(await teamAssets(orgId)).toHaveLength(0);
  });

  it("copies an already-moved scene's personal assets only for their owner, never another member's", async () => {
    const { orgId, owner, member, viewer } = await setupOrg();
    const memberBench = await personalAsset(member);
    const ownerSign = await personalAsset(owner);
    const sceneId = await scene({
      author: member,
      orgId,
      data: [placed(memberBench, member), placed(ownerSign, owner)]
    });

    await expectReason(
      teamScenes.copySceneAssets({ actorUid: viewer, sceneId }),
      'not-editor'
    );

    // Another editor cannot exfiltrate the creator's private personal asset
    // by referencing it in scene.data; only the caller's own assets copy.
    const byOwner = await teamScenes.copySceneAssets({
      actorUid: owner,
      sceneId
    });
    expect(byOwner).toMatchObject({
      orgId,
      copied: 1,
      reused: 0,
      assets: [{ fromAssetId: ownerSign, fromOwnerUid: owner }]
    });
    expect((await teamAssets(orgId)).map((a) => a.addedFrom)).toEqual([
      { assetId: ownerSign, ownerUid: owner }
    ]);

    // The creator can copy their own personal assets in the scene.
    const byMember = await teamScenes.copySceneAssets({
      actorUid: member,
      sceneId
    });
    const copies = await teamAssets(orgId);
    const memberCopy = copies.find((a) => a.addedFrom.assetId === memberBench);
    expect(memberCopy).toMatchObject({
      addedBy: member,
      addedFrom: { assetId: memberBench, ownerUid: member }
    });
    expect(byMember).toMatchObject({
      orgId,
      copied: 1,
      assets: [
        {
          fromAssetId: memberBench,
          fromOwnerUid: member,
          assetId: memberCopy.assetId
        }
      ]
    });
    // The scene itself is left to the editor holding its lock.
    expect((await sceneDoc(sceneId)).data[0]).toEqual(
      placed(memberBench, member)
    );
    // A second run copies nothing twice.
    const again = await teamScenes.copySceneAssets({
      actorUid: member,
      sceneId
    });
    expect(again).toMatchObject({ copied: 0, reused: 1 });
    expect(await teamAssets(orgId)).toHaveLength(2);
  });
});

/**
 * Emulator-backed tests for staff bulk transfer and undo (org-transfers.js,
 * docs/orgs.md#bulk-transfer) against Firestore, Auth and Storage emulators.
 *
 * Runs under `npm run test:rules`.
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const functionsRequire = createRequire(
  resolve(__dirname, '../../public/functions/index.js')
);
const admin = functionsRequire('firebase-admin');

let db;
let bucket;
let transfers;
let seq = 0;
const uniq = () => `${Date.now().toString(36)}${++seq}`;

async function makeUser() {
  const email = `author-${uniq()}@example.test`;
  const user = await admin.auth().createUser({ email, emailVerified: true });
  return { uid: user.uid, email };
}

async function seedOrg({
  status = 'active',
  seats = 5,
  plan = 'PRO',
  storageLimitGb = null
} = {}) {
  const orgId = `org-tr-${uniq()}`;
  await db.doc(`orgs/${orgId}`).set({
    name: 'Acme Planning',
    plan,
    seats,
    storageLimitGb,
    status,
    createdAt: admin.firestore.FieldValue.serverTimestamp()
  });
  return orgId;
}

async function seedPersonalAsset(uid, { name = 'Bench', size = 1024 } = {}) {
  const assetId = `asset-${uniq()}`;
  const storagePath = `users/${uid}/assets/meshes/${assetId}.glb`;
  await bucket.file(storagePath).save(Buffer.from('glb-bytes'), {
    contentType: 'model/gltf-binary'
  });
  const storageUrl = `http://${process.env.FIREBASE_STORAGE_EMULATOR_HOST}/v0/b/${bucket.name}/o/${encodeURIComponent(storagePath)}?alt=media&token=orig`;
  await db.doc(`users/${uid}/assets/${assetId}`).set({
    assetId,
    userId: uid,
    type: 'mesh',
    category: 'mesh',
    name,
    size,
    storagePath,
    storageUrl,
    deleted: false
  });
  return { assetId, storagePath, storageUrl };
}

async function seedScene({
  author,
  title = 'Main St',
  visibility = 'public',
  orgId = null,
  assetRef = null
}) {
  const sceneId = `scene-${uniq()}`;
  const data = [
    {
      id: 'street-container',
      children: assetRef
        ? [
            {
              id: 'm1',
              'data-asset-id': assetRef.assetId,
              'data-asset-owner-uid': author,
              components: { 'gltf-model': `url(${assetRef.storageUrl})` }
            }
          ]
        : []
    }
  ];
  await db.doc(`scenes/${sceneId}`).set({
    author,
    title,
    visibility,
    orgId,
    projectId: null,
    data,
    updateTimestamp: admin.firestore.FieldValue.serverTimestamp()
  });
  return { sceneId, data };
}

describe('staff bulk transfer (emulator)', () => {
  beforeAll(() => {
    expect(process.env.FIRESTORE_EMULATOR_HOST).toBeTruthy();
    expect(process.env.FIREBASE_AUTH_EMULATOR_HOST).toBeTruthy();
    expect(process.env.FIREBASE_STORAGE_EMULATOR_HOST).toBeTruthy();
    if (!admin.apps.length) {
      admin.initializeApp({
        projectId: 'demo-3dstreet-rules',
        storageBucket: 'demo-3dstreet-rules.appspot.com'
      });
    }
    db = admin.firestore();
    bucket = admin.storage().bucket('demo-3dstreet-rules.appspot.com');
    transfers = functionsRequire('./org-transfers.js');
  });

  it('previews scenes, resulting visibility and assets without modifying anything, then transfers and undoes cleanly', async () => {
    const user = await makeUser();
    const orgId = await seedOrg();
    const projRef = db.doc(`orgs/${orgId}/projects/p1`);
    await projRef.set({ name: 'Corridor Study' });

    const asset = await seedPersonalAsset(user.uid, {
      name: 'Bus Shelter',
      size: 2048
    });
    const pubScene = await seedScene({
      author: user.uid,
      title: 'Public Plaza',
      visibility: 'public',
      assetRef: asset
    });
    const privScene = await seedScene({
      author: user.uid,
      title: 'Draft Design',
      visibility: 'private',
      assetRef: asset
    });
    const alreadyTeam = await seedScene({
      author: user.uid,
      title: 'Already Moved',
      visibility: 'private',
      orgId: 'other-org'
    });

    // 1. Dry-run preview
    const preview = await transfers.bulkTransfer({
      actorUid: 'staff-1',
      sourceEmail: user.email,
      targetOrgId: orgId,
      projectId: 'p1',
      dryRun: true
    });
    expect(preview.dryRun).toBe(true);
    expect(preview.scenes).toHaveLength(2);
    const pubRow = preview.scenes.find((s) => s.sceneId === pubScene.sceneId);
    const privRow = preview.scenes.find((s) => s.sceneId === privScene.sceneId);
    expect(pubRow).toMatchObject({
      visibility: 'public',
      resultingVisibility: 'public',
      resultingMeaning: 'public',
      assetRefsCount: 1
    });
    expect(privRow).toMatchObject({
      visibility: 'private',
      resultingVisibility: 'private',
      resultingMeaning: 'team-only',
      assetRefsCount: 1
    });
    expect(preview.assets).toHaveLength(1);
    expect(preview.assets[0]).toMatchObject({
      assetId: asset.assetId,
      action: 'copy',
      size: 2048
    });
    expect(preview.storage.fits).toBe(true);
    // Dry run wrote nothing.
    expect(
      (await db.doc(`scenes/${pubScene.sceneId}`).get()).data().orgId
    ).toBe(null);

    // 2. Execute requires written approval
    await expect(
      transfers.bulkTransfer({
        actorUid: 'staff-1',
        sourceEmail: user.email,
        targetOrgId: orgId,
        dryRun: false
      })
    ).rejects.toMatchObject({ reason: 'approval-required' });

    // 3. Execute transfer
    const result = await transfers.bulkTransfer({
      actorUid: 'staff-1',
      sourceEmail: user.email,
      targetOrgId: orgId,
      projectId: 'p1',
      approvalRef: 'Email approval 2026-11-27',
      dryRun: false
    });
    expect(result).toMatchObject({
      movedScenes: 2,
      copiedAssets: 1,
      reusedAssets: 0
    });
    expect(result.transferId).toBeTruthy();

    // Public scene stayed public; private stayed private; both moved into orgId/p1
    // and repointed their entity at the new team asset copy.
    const movedPub = (await db.doc(`scenes/${pubScene.sceneId}`).get()).data();
    const movedPriv = (
      await db.doc(`scenes/${privScene.sceneId}`).get()
    ).data();
    expect(movedPub).toMatchObject({
      orgId,
      projectId: 'p1',
      visibility: 'public'
    });
    expect(movedPriv).toMatchObject({
      orgId,
      projectId: 'p1',
      visibility: 'private'
    });
    const newOwner = movedPub.data[0].children[0]['data-asset-owner-uid'];
    const newAssetId = movedPub.data[0].children[0]['data-asset-id'];
    expect(newOwner).toBe(`org:${orgId}`);
    expect(newAssetId).not.toBe(asset.assetId);
    expect(movedPriv.data[0].children[0]['data-asset-id']).toBe(newAssetId);

    // Team asset doc + Storage file exist; original personal asset untouched.
    const teamAsset = (
      await db.doc(`orgs/${orgId}/assets/${newAssetId}`).get()
    ).data();
    expect(teamAsset).toMatchObject({
      name: 'Bus Shelter',
      deleted: false,
      transferId: result.transferId,
      addedFrom: { assetId: asset.assetId, ownerUid: user.uid }
    });
    const [copiedFileExists] = await bucket
      .file(teamAsset.storagePath)
      .exists();
    expect(copiedFileExists).toBe(true);
    expect(
      (await db.doc(`users/${user.uid}/assets/${asset.assetId}`).get()).data()
        .deleted
    ).toBe(false);
    // Scene already in another org was not touched.
    expect(
      (await db.doc(`scenes/${alreadyTeam.sceneId}`).get()).data().orgId
    ).toBe('other-org');

    // 4. A follow-up transfer using the same personal asset reuses the team copy.
    const thirdScene = await seedScene({
      author: user.uid,
      title: 'Follow-up',
      visibility: 'unlisted',
      assetRef: asset
    });
    const second = await transfers.bulkTransfer({
      actorUid: 'staff-1',
      sourceUid: user.uid,
      targetOrgId: orgId,
      sceneIds: [thirdScene.sceneId],
      approvalRef: 'Email follow-up',
      dryRun: false
    });
    expect(second).toMatchObject({
      movedScenes: 1,
      copiedAssets: 0,
      reusedAssets: 1
    });
    const movedThird = (
      await db.doc(`scenes/${thirdScene.sceneId}`).get()
    ).data();
    expect(movedThird.data[0].children[0]['data-asset-id']).toBe(newAssetId);
    expect(movedThird.visibility).toBe('unlisted');

    // 5. Audit listing
    const list = await transfers.listTransfers({ orgId });
    expect(list).toHaveLength(2);
    expect(list.map((t) => t.transferId)).toContain(result.transferId);

    // 6. Undo first transfer: restores scenes to personal with original asset refs
    // and soft-deletes the team asset created by that transfer.
    const undone = await transfers.undoTransfer({
      actorUid: 'staff-1',
      transferId: result.transferId
    });
    expect(undone).toMatchObject({
      transferId: result.transferId,
      restoredScenes: 2,
      removedAssets: 1
    });
    const restoredPub = (
      await db.doc(`scenes/${pubScene.sceneId}`).get()
    ).data();
    expect(restoredPub).toMatchObject({
      orgId: null,
      projectId: null,
      visibility: 'public'
    });
    expect(restoredPub.data[0].children[0]['data-asset-owner-uid']).toBe(
      user.uid
    );
    expect(restoredPub.data[0].children[0]['data-asset-id']).toBe(
      asset.assetId
    );
    expect(
      (await db.doc(`orgs/${orgId}/assets/${newAssetId}`).get()).data().deleted
    ).toBe(true);

    // Second undo is refused.
    await expect(
      transfers.undoTransfer({
        actorUid: 'staff-1',
        transferId: result.transferId
      })
    ).rejects.toMatchObject({ reason: 'transfer-already-undone' });
  });

  it('refuses execution when team storage limit would be exceeded or team is inactive', async () => {
    const user = await makeUser();
    const tinyOrg = await seedOrg({ storageLimitGb: 1 });
    await db.doc(`orgs/${tinyOrg}/meta/usage`).set({ bytesUsed: 1e9 });
    const asset = await seedPersonalAsset(user.uid, { size: 500 });
    await seedScene({ author: user.uid, assetRef: asset });

    const preview = await transfers.bulkTransfer({
      actorUid: 'staff-1',
      sourceUid: user.uid,
      targetOrgId: tinyOrg,
      dryRun: true
    });
    expect(preview.storage.fits).toBe(false);

    await expect(
      transfers.bulkTransfer({
        actorUid: 'staff-1',
        sourceUid: user.uid,
        targetOrgId: tinyOrg,
        approvalRef: 'Approved',
        dryRun: false
      })
    ).rejects.toMatchObject({ reason: 'team-storage-full' });

    const inactiveOrg = await seedOrg({ status: 'inactive' });
    await expect(
      transfers.bulkTransfer({
        actorUid: 'staff-1',
        sourceUid: user.uid,
        targetOrgId: inactiveOrg,
        dryRun: true
      })
    ).rejects.toMatchObject({ reason: 'org-inactive' });
  });
});

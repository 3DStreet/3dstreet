/**
 * Staff bulk transfer of personal scenes (and their referenced personal
 * assets) into a team, with dry-run preview, written approval reference,
 * audit log and undo record (docs/orgs.md#bulk-transfer). Pure rules in
 * org-transfer-utils.js.
 *
 * Data (Admin SDK writes only; staff read, firestore.rules):
 *   orgTransfers/{transferId}                       audit & undo metadata
 *   orgTransfers/{transferId}/sceneSnapshots/{id}   pre-transfer scene.data
 *                                                   (only when rewritten)
 */

const crypto = require('crypto');
const admin = require('firebase-admin');
const { FieldValue } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');
const { OrgError, callable, requireAuth } = require('./orgs.js');
const { copyFiles } = require('./team-assets.js');
const {
  teamStorageLimit,
  teamAssetCopies,
  contentFieldsOf
} = require('./team-assets-utils.js');
const {
  MAX_TRANSFER_SCENES,
  assetRefKey,
  extractSceneAssetRefs,
  rewriteSceneAssetRefs,
  teamAssetIdsInScene,
  transferVisibility,
  validateTransferRequest
} = require('./org-transfer-utils.js');

const db = () => admin.firestore();
const orgRef = (orgId) => db().collection('orgs').doc(orgId);
const transferRef = (transferId) => db().collection('orgTransfers').doc(transferId);

const requireStaff = (context) => {
  const uid = requireAuth(context);
  if (context.auth.token.admin !== true) throw new OrgError('staff-only');
  return uid;
};

const toMs = (value) =>
  value && typeof value.toMillis === 'function' ? value.toMillis() : value ?? null;

const servedUrlOf = (asset) => asset?.optimizedSourceUrl || asset?.storageUrl || null;

const describeActor = async (uid) => {
  try {
    const user = await getAuth().getUser(uid);
    return user.displayName || user.email || null;
  } catch {
    return null;
  }
};

/**
 * Preview (`dryRun: true`) or execute (`dryRun: false`) a staff bulk transfer
 * of personal scenes into `targetOrgId` (and optional `projectId`).
 *
 * Moving a scene never changes its visibility: public stays public, unlisted
 * stays unlisted, and private becomes team-only. When `includeAssets` is true,
 * referenced personal assets are copied into the team's library (reusing any
 * existing team copy from the same source asset) and scene references are
 * repointed to `org:<targetOrgId>`.
 */
async function bulkTransfer({
  actorUid,
  sourceUid = null,
  sourceEmail = null,
  targetOrgId,
  projectId = null,
  sceneIds = null,
  includeAssets = true,
  approvalRef = null,
  dryRun = true
}) {
  const { request, refusal } = validateTransferRequest({
    sourceUid,
    sourceEmail,
    targetOrgId,
    projectId,
    sceneIds,
    includeAssets,
    approvalRef,
    dryRun
  });
  if (refusal) throw new OrgError(refusal);

  const orgSnap = await orgRef(request.targetOrgId).get();
  if (!orgSnap.exists) throw new OrgError('org-not-found');
  const org = orgSnap.data();
  if (org.status !== 'active') throw new OrgError('org-inactive');

  if (request.projectId) {
    const projSnap = await orgRef(request.targetOrgId)
      .collection('projects')
      .doc(request.projectId)
      .get();
    if (!projSnap.exists) throw new OrgError('project-not-found');
  }

  // Resolve source account when given by email or uid.
  let resolvedSourceUid = request.sourceUid;
  let resolvedSourceEmail = request.sourceEmail;
  if (resolvedSourceEmail && !resolvedSourceUid) {
    const user = await getAuth()
      .getUserByEmail(resolvedSourceEmail)
      .catch(() => null);
    if (!user) throw new OrgError('user-not-found');
    resolvedSourceUid = user.uid;
  } else if (resolvedSourceUid && !resolvedSourceEmail) {
    const user = await getAuth()
      .getUser(resolvedSourceUid)
      .catch(() => null);
    resolvedSourceEmail = user?.email || null;
  }

  // Gather candidate personal scenes.
  const candidates = [];
  const skippedScenes = [];
  let truncated = false;

  if (request.sceneIds) {
    const snaps = await Promise.all(
      request.sceneIds.map((id) => db().collection('scenes').doc(id).get())
    );
    for (let i = 0; i < request.sceneIds.length; i++) {
      const id = request.sceneIds[i];
      const snap = snaps[i];
      if (!snap.exists) {
        skippedScenes.push({ sceneId: id, reason: 'not-found' });
        continue;
      }
      const data = snap.data();
      if (data.orgId) {
        skippedScenes.push({ sceneId: id, title: data.title || null, reason: 'already-in-team' });
        continue;
      }
      if (resolvedSourceUid && data.author !== resolvedSourceUid) {
        skippedScenes.push({ sceneId: id, title: data.title || null, reason: 'different-author' });
        continue;
      }
      candidates.push({ sceneId: id, scene: data });
    }
  } else {
    const snap = await db()
      .collection('scenes')
      .where('author', '==', resolvedSourceUid)
      .get();
    const personal = snap.docs
      .filter((d) => !d.data().orgId)
      .sort((a, b) => (toMs(b.data().updateTimestamp) || 0) - (toMs(a.data().updateTimestamp) || 0));
    if (personal.length > MAX_TRANSFER_SCENES) truncated = true;
    for (const d of personal.slice(0, MAX_TRANSFER_SCENES)) {
      candidates.push({ sceneId: d.id, scene: d.data() });
    }
  }

  // Inspect referenced personal assets across all candidate scenes.
  const refMap = new Map(); // key -> { ownerUid, assetId }
  const scenePlan = candidates.map(({ sceneId, scene }) => {
    const refs = request.includeAssets ? extractSceneAssetRefs(scene.data) : [];
    for (const ref of refs) {
      const key = assetRefKey(ref.ownerUid, ref.assetId);
      if (!refMap.has(key)) refMap.set(key, ref);
    }
    const vis = transferVisibility(scene);
    return {
      sceneId,
      scene,
      summary: {
        sceneId,
        title: scene.title || null,
        author: scene.author || null,
        updatedAt: toMs(scene.updateTimestamp) || null,
        visibility: vis.before,
        resultingVisibility: vis.after,
        resultingMeaning: vis.meaning,
        assetRefsCount: refs.length
      }
    };
  });

  // Check existing team assets so repeated transfers reuse prior copies.
  const existingBySource = new Map();
  if (request.includeAssets && refMap.size > 0) {
    const teamAssetsSnap = await orgRef(request.targetOrgId)
      .collection('assets')
      .where('deleted', '==', false)
      .get();
    for (const doc of teamAssetsSnap.docs) {
      const a = doc.data();
      if (a.addedFrom?.ownerUid && a.addedFrom?.assetId) {
        existingBySource.set(assetRefKey(a.addedFrom.ownerUid, a.addedFrom.assetId), {
          teamAssetId: doc.id,
          asset: a
        });
      }
    }
  }

  const assetPlan = [];
  let bytesAdding = 0;
  for (const [key, { ownerUid, assetId }] of refMap.entries()) {
    const existing = existingBySource.get(key);
    if (existing) {
      assetPlan.push({
        key,
        ownerUid,
        assetId,
        action: 'reuse',
        existingTeamAssetId: existing.teamAssetId,
        servedUrl: servedUrlOf(existing.asset),
        name: existing.asset.name || null,
        type: existing.asset.type || null,
        size: 0
      });
      continue;
    }
    const sourceSnap = await db()
      .collection('users')
      .doc(ownerUid)
      .collection('assets')
      .doc(assetId)
      .get();
    if (!sourceSnap.exists || sourceSnap.data().deleted) {
      assetPlan.push({
        key,
        ownerUid,
        assetId,
        action: 'missing',
        name: sourceSnap.exists ? sourceSnap.data().name || null : null,
        type: sourceSnap.exists ? sourceSnap.data().type || null : null,
        size: 0
      });
      continue;
    }
    const source = sourceSnap.data();
    const probeCopies = teamAssetCopies(source, {
      uid: ownerUid,
      orgId: request.targetOrgId,
      assetId: 'probe',
      copyId: 'probe'
    });
    if (!probeCopies) {
      assetPlan.push({
        key,
        ownerUid,
        assetId,
        action: 'missing',
        name: source.name || null,
        type: source.type || null,
        size: 0
      });
      continue;
    }
    const size = Number(source.size) || 0;
    bytesAdding += size;
    assetPlan.push({
      key,
      ownerUid,
      assetId,
      action: 'copy',
      source,
      name: source.name || null,
      type: source.type || null,
      size
    });
  }

  const usageSnap = await orgRef(request.targetOrgId).collection('meta').doc('usage').get();
  const bytesUsed = usageSnap.exists ? Number(usageSnap.data().bytesUsed) || 0 : 0;
  const bytesLimit = teamStorageLimit(org);
  const fits = bytesUsed + bytesAdding <= bytesLimit;

  const assetSummaries = assetPlan.map(
    ({ ownerUid, assetId, action, existingTeamAssetId, name, type, size }) => ({
      ownerUid,
      assetId,
      action,
      ...(existingTeamAssetId ? { existingTeamAssetId } : {}),
      name,
      type,
      size
    })
  );

  const baseResponse = {
    dryRun: request.dryRun,
    targetOrg: { orgId: request.targetOrgId, name: org.name, plan: org.plan },
    projectId: request.projectId,
    source: { uid: resolvedSourceUid, email: resolvedSourceEmail },
    truncated,
    scenes: scenePlan.map((s) => s.summary),
    skippedScenes,
    assets: assetSummaries,
    storage: { bytesUsed, bytesAdding, bytesLimit, fits }
  };

  if (request.dryRun) return baseResponse;
  if (request.includeAssets && !fits) throw new OrgError('team-storage-full');
  if (scenePlan.length === 0) {
    return { ...baseResponse, transferId: null, movedScenes: 0, copiedAssets: 0, reusedAssets: 0 };
  }

  const transferId = transferRef('x').parent.doc().id;
  const actorName = await describeActor(actorUid);
  const ownerKey = `org:${request.targetOrgId}`;
  const rewriteMapping = new Map();
  const copiedAssets = [];
  let reusedAssets = 0;

  for (const entry of assetPlan) {
    if (entry.action === 'reuse') {
      rewriteMapping.set(entry.key, {
        assetId: entry.existingTeamAssetId,
        ownerKey,
        servedUrl: entry.servedUrl
      });
      reusedAssets++;
      continue;
    }
    if (entry.action !== 'copy') continue;

    const newAssetId = crypto.randomUUID();
    const files = await copyFiles({
      source: entry.source,
      uid: entry.ownerUid,
      orgId: request.targetOrgId,
      assetId: newAssetId
    });
    await orgRef(request.targetOrgId)
      .collection('assets')
      .doc(newAssetId)
      .set({
        ...contentFieldsOf(entry.source),
        ...files,
        assetId: newAssetId,
        orgId: request.targetOrgId,
        addedBy: actorUid,
        addedByName: actorName,
        addedFrom: { assetId: entry.assetId, ownerUid: entry.ownerUid },
        transferId,
        deleted: false,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      });
    copiedAssets.push({
      teamAssetId: newAssetId,
      sourceOwnerUid: entry.ownerUid,
      sourceAssetId: entry.assetId,
      name: entry.name,
      size: entry.size
    });
    rewriteMapping.set(entry.key, {
      assetId: newAssetId,
      ownerKey,
      servedUrl: servedUrlOf(files)
    });
  }

  // Prepare rewritten scene payloads and persist audit + undo snapshots first.
  const preparedScenes = scenePlan.map(({ sceneId, scene, summary }) => {
    const rewritten = request.includeAssets
      ? rewriteSceneAssetRefs(scene.data, rewriteMapping)
      : { data: scene.data, rewrittenCount: 0 };
    return {
      sceneId,
      scene,
      summary,
      rewrittenData: rewritten.data,
      rewrittenCount: rewritten.rewrittenCount
    };
  });

  await transferRef(transferId).set({
    transferId,
    targetOrgId: request.targetOrgId,
    projectId: request.projectId,
    sourceUid: resolvedSourceUid,
    sourceEmail: resolvedSourceEmail,
    approvalRef: request.approvalRef,
    actorUid,
    status: 'completed',
    createdAt: FieldValue.serverTimestamp(),
    scenes: preparedScenes.map(({ sceneId, summary, rewrittenCount }) => ({
      sceneId,
      title: summary.title,
      author: summary.author,
      visibility: summary.visibility,
      previousOrgId: null,
      previousProjectId: null,
      assetRefsRewritten: rewrittenCount
    })),
    copiedAssets
  });

  // Store pre-transfer scene.data snapshots in subcollection docs (avoids 1MB doc cap).
  for (const item of preparedScenes) {
    if (item.rewrittenCount > 0) {
      await transferRef(transferId)
        .collection('sceneSnapshots')
        .doc(item.sceneId)
        .set({
          sceneId: item.sceneId,
          data: item.scene.data,
          // Undo restores `data` only while the scene is unchanged since.
          updateTimestamp: item.scene.updateTimestamp || null
        });
    }
  }

  // Move scenes into the team (visibility is never touched).
  for (const item of preparedScenes) {
    await db()
      .collection('scenes')
      .doc(item.sceneId)
      .update({
        orgId: request.targetOrgId,
        projectId: request.projectId,
        editLock: null,
        ...(item.rewrittenCount > 0 ? { data: item.rewrittenData } : {})
      });
  }

  return {
    ...baseResponse,
    transferId,
    movedScenes: preparedScenes.length,
    copiedAssets: copiedAssets.length,
    reusedAssets
  };
}

/**
 * Staff: reverse a completed bulk transfer. Restores each scene still in the
 * target team back to personal (and restores pre-transfer `data` if asset
 * refs were rewritten) and soft-deletes team asset copies created by this
 * transfer (leaving original personal assets intact). A rewritten scene
 * edited in the team since is kept there with the copies it uses
 * (`keptScenes`), so undo never discards team work.
 */
async function undoTransfer({ actorUid, transferId }) {
  if (typeof transferId !== 'string' || !/^[A-Za-z0-9_-]+$/.test(transferId)) {
    throw new OrgError('invalid-argument');
  }
  const snap = await transferRef(transferId).get();
  if (!snap.exists) throw new OrgError('transfer-not-found');
  const transfer = snap.data();
  if (transfer.status !== 'completed') throw new OrgError('transfer-already-undone');

  // A scene edited in the team since the transfer keeps its edits: it stays
  // in the team (restoring the pre-transfer data would discard them), and
  // the team asset copies it uses stay too. Staff move it back by hand.
  let restoredScenes = 0;
  const keptScenes = [];
  const keptAssetIds = new Set();
  for (const item of transfer.scenes || []) {
    const sceneRef = db().collection('scenes').doc(item.sceneId);
    const sceneSnap = await sceneRef.get();
    if (!sceneSnap.exists || sceneSnap.data().orgId !== transfer.targetOrgId) continue;
    const patch = {
      orgId: item.previousOrgId ?? null,
      projectId: item.previousProjectId ?? null,
      editLock: null
    };
    if (item.assetRefsRewritten > 0) {
      const snapshot = await transferRef(transferId)
        .collection('sceneSnapshots')
        .doc(item.sceneId)
        .get();
      const before = snapshot.exists ? snapshot.data() : null;
      const unchanged =
        before?.updateTimestamp != null &&
        toMs(before.updateTimestamp) === toMs(sceneSnap.data().updateTimestamp);
      if (!unchanged) {
        keptScenes.push({ sceneId: item.sceneId, title: item.title || null });
        for (const id of teamAssetIdsInScene(sceneSnap.data().data, transfer.targetOrgId)) {
          keptAssetIds.add(id);
        }
        continue;
      }
      patch.data = before.data;
    }
    await sceneRef.update(patch);
    restoredScenes++;
  }

  let removedAssets = 0;
  for (const asset of transfer.copiedAssets || []) {
    const assetRef = orgRef(transfer.targetOrgId).collection('assets').doc(asset.teamAssetId);
    if (keptAssetIds.has(asset.teamAssetId)) continue;
    const assetSnap = await assetRef.get();
    if (!assetSnap.exists || assetSnap.data().deleted) continue;
    await assetRef.update({
      deleted: true,
      deletedAt: FieldValue.serverTimestamp(),
      deletedBy: actorUid,
      updatedAt: FieldValue.serverTimestamp()
    });
    removedAssets++;
  }

  await transferRef(transferId).update({
    status: 'undone',
    undoneBy: actorUid,
    undoneAt: FieldValue.serverTimestamp(),
    keptScenes
  });

  return { transferId, restoredScenes, removedAssets, keptScenes };
}

/** Staff: recent bulk transfers into a team (newest first). */
async function listTransfers({ orgId }) {
  if (typeof orgId !== 'string' || !/^[A-Za-z0-9_-]+$/.test(orgId)) {
    throw new OrgError('invalid-argument');
  }
  const snap = await db()
    .collection('orgTransfers')
    .where('targetOrgId', '==', orgId)
    .get();
  return snap.docs
    .map((d) => {
      const data = d.data();
      return {
        transferId: d.id,
        targetOrgId: data.targetOrgId,
        projectId: data.projectId || null,
        sourceUid: data.sourceUid || null,
        sourceEmail: data.sourceEmail || null,
        approvalRef: data.approvalRef || null,
        actorUid: data.actorUid || null,
        status: data.status,
        createdAt: toMs(data.createdAt),
        undoneAt: toMs(data.undoneAt),
        undoneBy: data.undoneBy || null,
        sceneCount: (data.scenes || []).length,
        copiedAssetCount: (data.copiedAssets || []).length
      };
    })
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .slice(0, 20);
}

const orgBulkTransfer = callable((data, context) =>
  bulkTransfer({
    actorUid: requireStaff(context),
    sourceUid: data.sourceUid ?? null,
    sourceEmail: data.sourceEmail ?? null,
    targetOrgId: data.targetOrgId,
    projectId: data.projectId ?? null,
    sceneIds: data.sceneIds ?? null,
    includeAssets: data.includeAssets ?? true,
    approvalRef: data.approvalRef ?? null,
    dryRun: data.dryRun ?? true
  })
);

const orgUndoTransfer = callable((data, context) =>
  undoTransfer({
    actorUid: requireStaff(context),
    transferId: data.transferId
  })
);

const orgListTransfers = callable(async (data, context) => {
  requireStaff(context);
  return { transfers: await listTransfers({ orgId: data.orgId }) };
});

module.exports = {
  bulkTransfer,
  undoTransfer,
  listTransfers,
  orgBulkTransfer,
  orgUndoTransfer,
  orgListTransfers
};

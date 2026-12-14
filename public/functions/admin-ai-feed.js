/**
 * 3DStreet Admin live feed of AI outputs (#admin/feed, P4 4.5).
 *
 * Reads the collectionGroup `generationJobs` newest-first, enriches each job
 * with user identity (Auth), scene visibility (Firestore scenes), and team
 * name (Firestore orgs), and strips secrets (`webhookSecret`). Gated strictly
 * on `{ admin: true }` custom claim + App Check.
 */

const functions = require('firebase-functions/v1');
const admin = require('firebase-admin');
const { Timestamp } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');
const { assertAppCheck } = require('./app-check.js');
const {
  ALLOWED_KINDS,
  ALLOWED_STATUSES,
  ALLOWED_SOURCES,
  serializeJobForAdmin
} = require('./admin-ai-feed-utils.js');

const DEFAULT_LIMIT = 40;
const MAX_LIMIT = 100;
const MAX_SCAN_BATCHES = 5;

const db = () => admin.firestore();

const clampLimit = (raw) => {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_LIMIT;
  return Math.min(Math.floor(n), MAX_LIMIT);
};

/** Batch-resolve Firebase Auth user records (up to 100 per getUsers call). */
async function loadUsersByUid(uids) {
  const map = new Map();
  const unique = [...new Set(uids.filter(Boolean))];
  for (let i = 0; i < unique.length; i += 100) {
    const chunk = unique.slice(i, i + 100).map((uid) => ({ uid }));
    try {
      const res = await getAuth().getUsers(chunk);
      for (const u of res.users) {
        map.set(u.uid, { email: u.email || null, displayName: u.displayName || null });
      }
    } catch (err) {
      console.warn('admin-ai-feed: getUsers chunk failed:', err.message || err);
    }
  }
  return map;
}

/** Batch-resolve Firestore docs by ID from a top-level collection. */
async function loadDocsById(collectionName, ids) {
  const map = new Map();
  const unique = [...new Set(ids.filter((id) => typeof id === 'string' && id && !id.includes('/')))];
  for (let i = 0; i < unique.length; i += 100) {
    const refs = unique.slice(i, i + 100).map((id) => db().collection(collectionName).doc(id));
    if (!refs.length) continue;
    const snaps = await db().getAll(...refs);
    for (const snap of snaps) {
      if (snap.exists) map.set(snap.id, snap.data());
    }
  }
  return map;
}

/**
 * List recent generationJobs across all users, newest first, with optional
 * kind/status/source filters and cursor pagination (`beforeCreatedAtMs`).
 * Exported for emulator tests.
 */
async function listGenerationJobs({
  limit = DEFAULT_LIMIT,
  beforeCreatedAtMs = null,
  kind = null,
  status = null,
  source = null
} = {}) {
  const pageSize = clampLimit(limit);
  const wantKind = ALLOWED_KINDS.includes(kind) ? kind : null;
  const wantStatus = ALLOWED_STATUSES.includes(status) ? status : null;
  const wantSource = ALLOWED_SOURCES.includes(source) ? source : null;
  const hasServerFilter = !!(wantKind || wantStatus || wantSource);
  // Over-fetch per batch when filtering in memory so we avoid needing many
  // composite collectionGroup indexes while still returning a full page.
  const batchSize = hasServerFilter ? Math.min(pageSize * 3, 150) : pageSize + 1;

  const matched = [];
  let cursor =
    typeof beforeCreatedAtMs === 'number' && Number.isFinite(beforeCreatedAtMs) && beforeCreatedAtMs > 0
      ? Timestamp.fromMillis(beforeCreatedAtMs)
      : null;
  let reachedEnd = false;
  let lastScannedCreatedAtMs = null;

  for (let round = 0; round < MAX_SCAN_BATCHES && matched.length < pageSize + 1; round++) {
    let q = db()
      .collectionGroup('generationJobs')
      .orderBy('createdAt', 'desc')
      .limit(batchSize);
    if (cursor) q = q.startAfter(cursor);

    const snap = await q.get();
    if (snap.empty) {
      reachedEnd = true;
      break;
    }

    for (const doc of snap.docs) {
      const data = doc.data();
      const createdMs = data.createdAt?.toMillis ? data.createdAt.toMillis() : null;
      if (createdMs != null) lastScannedCreatedAtMs = createdMs;
      const docKind = data.kind || 'splat';
      if (wantKind && docKind !== wantKind) continue;
      if (wantStatus && data.status !== wantStatus) continue;
      if (wantSource && data.source !== wantSource) continue;
      const uid = doc.ref.parent.parent?.id || null;
      matched.push({ jobId: doc.id, uid, job: data, createdMs });
      if (matched.length >= pageSize + 1) break;
    }

    if (snap.size < batchSize) {
      reachedEnd = true;
      break;
    }
    const lastDoc = snap.docs[snap.docs.length - 1];
    const lastTs = lastDoc.data().createdAt;
    if (!lastTs) {
      reachedEnd = true;
      break;
    }
    cursor = lastTs;
  }

  const hasMore = matched.length > pageSize || !reachedEnd;
  const page = matched.slice(0, pageSize);

  const sceneIds = page.map((m) => m.job.generationParams?.scene_id).filter(Boolean);
  const [usersMap, scenesMap] = await Promise.all([
    loadUsersByUid(page.map((m) => m.uid)),
    loadDocsById('scenes', sceneIds)
  ]);

  const orgIds = [];
  for (const m of page) {
    if (m.job.chargedOrgId) orgIds.push(m.job.chargedOrgId);
    const sid = m.job.generationParams?.scene_id;
    const sc = sid ? scenesMap.get(sid) : null;
    if (sc?.orgId) orgIds.push(sc.orgId);
  }
  const orgsMap = await loadDocsById('orgs', orgIds);

  const jobs = page.map(({ jobId, uid, job }) => {
    const sid = job.generationParams?.scene_id;
    const scene = sid ? scenesMap.get(sid) || null : null;
    const orgId = job.chargedOrgId || scene?.orgId || null;
    const orgName = orgId ? orgsMap.get(orgId)?.name || null : null;
    const sceneOrgName = scene?.orgId ? orgsMap.get(scene.orgId)?.name || null : null;
    return serializeJobForAdmin({
      jobId,
      uid,
      job,
      user: uid ? usersMap.get(uid) || null : null,
      scene,
      orgName,
      sceneOrgName
    });
  });

  const lastPageCreatedMs = page.length ? page[page.length - 1].createdMs : null;
  const nextCursorMs = hasMore ? (lastPageCreatedMs ?? lastScannedCreatedAtMs) : null;

  return { jobs, nextCursorMs, hasMore };
}

const adminListGenerationJobs = functions.https.onCall(async (data, context) => {
  assertAppCheck(context);
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'User must be authenticated.');
  }
  if (context.auth.token.admin !== true) {
    throw new functions.https.HttpsError('permission-denied', 'Admin access required.');
  }
  const payload = data || {};
  return listGenerationJobs({
    limit: payload.limit,
    beforeCreatedAtMs: payload.beforeCreatedAtMs ?? null,
    kind: payload.kind ?? null,
    status: payload.status ?? null,
    source: payload.source ?? null
  });
});

module.exports = {
  listGenerationJobs,
  adminListGenerationJobs
};

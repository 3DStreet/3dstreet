/**
 * Emulator-backed tests for where a finished AI generation is saved
 * (generation-library.js): the team library recorded on the job, or the
 * user's own assets. Runs the real terminal processor (replicate.js) with
 * only the provider's file download stubbed.
 *
 * Runs under `npm run test:rules` (Firestore and Storage emulators).
 */
import {
  describe,
  it,
  expect,
  beforeAll,
  beforeEach,
  afterEach,
  vi
} from 'vitest';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const functionsRequire = createRequire(
  resolve(__dirname, '../../public/functions/index.js')
);
const admin = functionsRequire('firebase-admin');

const PROVIDER_URL = 'https://provider.example/out';
const CONTENT_TYPE = {
  image: 'image/png',
  video: 'video/mp4',
  mesh: 'model/gltf-binary',
  splat: 'application/octet-stream'
};

let db;
let bucket;
let replicate;
let library;
let seq = 0;
const uniq = () => `${Date.now().toString(36)}${++seq}`;

async function team({ role = 'member', status = 'active', ...org } = {}) {
  const orgId = `org-${uniq()}`;
  const uid = `user-${uniq()}`;
  await db
    .doc(`orgs/${orgId}`)
    .set({ name: 'Team', plan: 'PRO', seats: 2, status, ...org });
  await db.doc(`orgs/${orgId}/members/${uid}`).set({ uid, role });
  await db.doc(`socialProfile/${uid}`).set({ userId: uid, username: 'ana' });
  return { orgId, uid };
}

async function finish(uid, kind, libraryOrgId) {
  const jobRef = db.doc(`users/${uid}/generationJobs/job-${uniq()}`);
  await jobRef.set({
    status: 'running',
    kind,
    provider: 'replicate',
    providerJobId: `pred${uniq()}`,
    model: 'm',
    source: 'generator',
    tokenCost: 1,
    tokenCharged: true,
    assetName: 'AI result',
    ...(libraryOrgId !== undefined && { libraryOrgId })
  });
  const result = await replicate.processTerminalPrediction(db, uid, jobRef, {
    status: 'succeeded',
    output: `${PROVIDER_URL}/${kind}`,
    ...(kind === 'mesh' && { thumbnail: `${PROVIDER_URL}/image` })
  });
  return { result, job: (await jobRef.get()).data() };
}

const docAt = async (path) => (await db.doc(path).get()).data();

describe('generation library (emulator)', () => {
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
    bucket = admin.storage().bucket();
    replicate = functionsRequire('./replicate.js');
    library = functionsRequire('./generation-library.js');
  });

  beforeEach(() => {
    const realFetch = globalThis.fetch;
    vi.stubGlobal('fetch', async (url, init) => {
      if (!String(url).startsWith(PROVIDER_URL)) return realFetch(url, init);
      const kind = String(url).split('/').pop();
      return new Response(`bytes of ${kind}`, {
        headers: { 'content-type': CONTENT_TYPE[kind] }
      });
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  for (const kind of ['image', 'video', 'mesh', 'splat']) {
    it(`saves a team ${kind} into the team's library only`, async () => {
      const { orgId, uid } = await team();
      const { result, job } = await finish(uid, kind, orgId);

      expect(result.status).toBe('succeeded');
      expect(result.assetOwner).toBe(`org:${orgId}`);
      expect(job.libraryOrgId).toBe(orgId);

      const asset = await docAt(`orgs/${orgId}/assets/${result.assetId}`);
      expect(asset).toMatchObject({
        type: kind,
        orgId,
        addedBy: uid,
        addedByName: '@ana',
        deleted: false,
        size: `bytes of ${kind}`.length
      });
      // Either would make the app treat it as a personal asset.
      expect(asset).not.toHaveProperty('userId');
      expect(asset).not.toHaveProperty('visibility');
      const folder = `orgs/${orgId}/assets/${result.assetId}/`;
      expect(asset.storagePath.startsWith(folder)).toBe(true);
      expect((await bucket.file(asset.storagePath).exists())[0]).toBe(true);
      if (kind === 'mesh') {
        expect(asset.thumbnailPath.startsWith(folder)).toBe(true);
      }
      const own = await db.collection(`users/${uid}/assets`).get();
      expect(own.empty).toBe(true);
    });
  }

  it('saves to the own assets without a team, also for older jobs', async () => {
    const { uid } = await team();
    for (const libraryOrgId of [null, undefined]) {
      const { result, job } = await finish(uid, 'image', libraryOrgId);
      expect(result.assetOwner).toBe(uid);
      expect(job.libraryOrgId).toBe(null);
      const asset = await docAt(`users/${uid}/assets/${result.assetId}`);
      expect(asset).toMatchObject({ userId: uid, visibility: 'unlisted' });
      expect(asset.storagePath.startsWith(`users/${uid}/assets/images/`)).toBe(
        true
      );
    }
  });

  it('falls back to the own assets when the seat or team is gone at save time', async () => {
    const left = await team();
    await db.doc(`orgs/${left.orgId}/members/${left.uid}`).delete();
    const inactive = await team({ status: 'inactive' });
    for (const { orgId, uid } of [left, inactive]) {
      const { result, job } = await finish(uid, 'image', orgId);
      expect(result.status).toBe('succeeded');
      expect(result.assetOwner).toBe(uid);
      expect(job.libraryOrgId).toBe(null);
      expect(await docAt(`users/${uid}/assets/${result.assetId}`)).toBeTruthy();
      expect((await db.collection(`orgs/${orgId}/assets`).get()).empty).toBe(
        true
      );
    }
  });

  it('accepts only a team where the user holds a seat', async () => {
    const member = await team();
    const viewer = await team({ role: 'viewer' });
    const { resolveLibraryOrg } = library;
    expect(await resolveLibraryOrg(member.uid, member.orgId)).toBe(
      member.orgId
    );
    expect(await resolveLibraryOrg(viewer.uid, viewer.orgId)).toBe(null);
    expect(await resolveLibraryOrg(member.uid, viewer.orgId)).toBe(null);
    for (const bad of [undefined, null, '', 'a/b', '../x', {}, 'no-such-org']) {
      expect(await resolveLibraryOrg(member.uid, bad)).toBe(null);
    }
  });
});

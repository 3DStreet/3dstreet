/**
 * Emulator-backed tests for the 3DStreet Admin live AI outputs feed
 * (admin-ai-feed.js, P4 4.5).
 *
 * Runs under `npm run test:rules`.
 */

import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const functionsRequire = createRequire(
  resolve(__dirname, '../../public/functions/index.js')
);
const admin = functionsRequire('firebase-admin');
const { Timestamp } = functionsRequire('firebase-admin/firestore');

let db;
let feed;
let seq = 0;
const uniq = () => `${Date.now().toString(36)}${++seq}`;

describe('admin AI outputs feed (emulator)', () => {
  beforeAll(() => {
    expect(process.env.FIRESTORE_EMULATOR_HOST).toBeTruthy();
    expect(process.env.FIREBASE_AUTH_EMULATOR_HOST).toBeTruthy();
    if (!admin.apps.length) {
      admin.initializeApp({ projectId: 'demo-3dstreet-rules' });
    }
    db = admin.firestore();
    feed = functionsRequire('./admin-ai-feed.js');
  });

  beforeEach(async () => {
    // Clear existing generationJobs across users so order/count assertions are deterministic.
    const snap = await db.collectionGroup('generationJobs').get();
    await Promise.all(snap.docs.map((d) => d.ref.delete()));
  });

  it('lists newest-first across users, enriches visibility/team/user, filters, paginates, and strips secrets', async () => {
    const userA = await admin.auth().createUser({
      email: `ana-${uniq()}@example.test`,
      displayName: 'Ana'
    });
    const userB = await admin.auth().createUser({
      email: `ben-${uniq()}@example.test`,
      displayName: 'Ben'
    });

    const orgId = `org-feed-${uniq()}`;
    await db
      .doc(`orgs/${orgId}`)
      .set({ name: 'Acme Transit', status: 'active' });

    const pubSceneId = `scene-pub-${uniq()}`;
    const privSceneId = `scene-priv-${uniq()}`;
    await db.doc(`scenes/${pubSceneId}`).set({
      author: userA.uid,
      title: 'Public Plaza',
      visibility: 'public',
      orgId: null
    });
    await db.doc(`scenes/${privSceneId}`).set({
      author: userA.uid,
      title: 'Private Draft',
      visibility: 'private',
      orgId: null
    });

    const base = Date.UTC(2026, 10, 30, 12, 0, 0);
    await db.doc(`users/${userA.uid}/generationJobs/j1`).set({
      kind: 'image',
      status: 'succeeded',
      source: 'editor',
      model: 'Nano Banana Pro',
      webhookSecret: 'secret-1',
      imageUrl: 'https://storage.example.test/1.jpg',
      tokenCost: 4,
      generationParams: { prompt: 'bike lane', scene_id: pubSceneId },
      createdAt: Timestamp.fromMillis(base + 1000)
    });
    await db.doc(`users/${userA.uid}/generationJobs/j2`).set({
      kind: 'image',
      status: 'succeeded',
      source: 'editor',
      model: 'Flux 2 Max',
      webhookSecret: 'secret-2',
      imageUrl: 'https://storage.example.test/2.jpg',
      tokenCost: 6,
      generationParams: { prompt: 'private study', scene_id: privSceneId },
      createdAt: Timestamp.fromMillis(base + 2000)
    });
    await db.doc(`users/${userB.uid}/generationJobs/j3`).set({
      kind: 'video',
      status: 'failed',
      source: 'generator',
      model: 'Veo 3.1 Fast',
      webhookSecret: 'secret-3',
      chargedOrgId: orgId,
      tokenCost: 20,
      refunded: true,
      error: 'Provider timeout',
      generationParams: { prompt: 'bus corridor flythrough' },
      createdAt: Timestamp.fromMillis(base + 3000)
    });

    // Full feed, newest first
    const page1 = await feed.listGenerationJobs({ limit: 2 });
    expect(page1.jobs.map((j) => j.jobId)).toEqual(['j3', 'j2']);
    expect(page1.hasMore).toBe(true);
    expect(page1.nextCursorMs).toBe(base + 2000);

    expect(page1.jobs[0]).toMatchObject({
      jobId: 'j3',
      uid: userB.uid,
      userEmail: userB.email,
      kind: 'video',
      status: 'failed',
      refunded: true,
      error: 'Provider timeout',
      visibility: {
        level: 'team',
        label: 'Team · Acme Transit',
        teamName: 'Acme Transit'
      }
    });
    expect('webhookSecret' in page1.jobs[0]).toBe(false);

    expect(page1.jobs[1]).toMatchObject({
      jobId: 'j2',
      uid: userA.uid,
      userEmail: userA.email,
      sceneId: privSceneId,
      sceneTitle: 'Private Draft',
      outputUrl: 'https://storage.example.test/2.jpg',
      visibility: { level: 'private', label: 'Private' }
    });

    // Cursor pagination fetches the oldest remaining job
    const page2 = await feed.listGenerationJobs({
      limit: 2,
      beforeCreatedAtMs: page1.nextCursorMs
    });
    expect(page2.jobs.map((j) => j.jobId)).toEqual(['j1']);
    expect(page2.hasMore).toBe(false);
    expect(page2.jobs[0].visibility).toMatchObject({
      level: 'public',
      label: 'Public'
    });

    // Server-side filters
    const videosOnly = await feed.listGenerationJobs({ kind: 'video' });
    expect(videosOnly.jobs.map((j) => j.jobId)).toEqual(['j3']);

    const succeededImages = await feed.listGenerationJobs({
      kind: 'image',
      status: 'succeeded'
    });
    expect(succeededImages.jobs.map((j) => j.jobId)).toEqual(['j2', 'j1']);
  });
});

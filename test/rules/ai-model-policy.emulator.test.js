/**
 * Every callable that runs an AI model refuses one the user's team doesn't
 * allow (#2370), before any charge, job or provider call. Runs under
 * `npm run test:rules`.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const functionsRequire = createRequire(
  resolve(__dirname, '../../public/functions/index.js')
);
const admin = functionsRequire('firebase-admin');
const fetchSpy = vi.fn(async () => {
  throw new Error('no provider is called from here');
});
const generateContent = vi.fn(async () => ({ text: 'Done.' }));
const IMAGE = 'data:image/png;base64,iVBORw0KGgo=';
const TOKENS = 100;
let callables;
let seq = 0;

/** A member of a team with this list, with tokens to spend. */
async function member(allowedAiModels, { role = 'member' } = {}) {
  const db = admin.firestore();
  const { uid } = await admin.auth().createUser({});
  const orgId = `ai-policy-${Date.now()}-${++seq}`;
  await db.doc(`orgs/${orgId}`).set({
    name: 'Team',
    plan: 'PRO',
    status: 'active',
    seats: 5,
    ...(allowedAiModels && { allowedAiModels })
  });
  await db.doc(`orgs/${orgId}/members/${uid}`).set({ uid, role });
  // Personal is the active workspace: that must not get around the team.
  await db
    .doc(`userOrgs/${uid}`)
    .set({ orgs: { [orgId]: role }, activeOrgId: null });
  await db.doc(`tokenProfile/${uid}`).set({
    userId: uid,
    genToken: TOKENS,
    geoToken: 0,
    lastMonthlyRefill: admin.firestore.Timestamp.now()
  });
  return uid;
}

const call = (name, uid, data) =>
  callables[name].run(data, {
    auth: { uid, token: {} },
    app: { appId: 'test' }
  });

const CASES = [
  ['generateReplicateImage', { model_id: 'seedream-5-pro' }, 'seedream-5-pro'],
  // Retired from the pickers: still accepted without a list.
  ['generateReplicateImage', { model_version: 'unknown-hash' }, null],
  [
    'generateReplicateVideo',
    { model_name: 'google/veo-3.1', duration_seconds: 5 },
    'google/veo-3.1'
  ],
  ['generateReplicateSplat', { model_id: 'vid2scene-max' }, 'vid2scene'],
  ['generateReplicateSplat', { model_id: 'junk' }, 'sharp-ml'],
  ['generateFalMesh', { model_id: 'meshy' }, 'meshy'],
  ['generateEditorChat', { mode: 'agent' }, 'gemini-flash']
];
const request = (data) => ({
  prompt: 'A street',
  input_image: IMAGE,
  contents: [{ role: 'user', parts: [{ text: 'hello' }] }],
  ...data
});
const refusal = (modelId) => ({
  code: 'permission-denied',
  details: { reason: 'ai-model-not-allowed', modelId }
});

beforeAll(() => {
  process.env.REPLICATE_API_TOKEN ||= 'test';
  process.env.FAL_KEY ||= 'test';
  vi.stubGlobal('fetch', fetchSpy);
  if (!admin.apps.length) {
    admin.initializeApp({
      projectId: process.env.GCLOUD_PROJECT || 'demo-3dstreet-rules',
      storageBucket: 'demo-3dstreet-rules.appspot.com'
    });
  }
  const genai = functionsRequire.resolve('@google/genai');
  functionsRequire.cache[genai] = {
    id: genai,
    filename: genai,
    loaded: true,
    exports: {
      GoogleGenAI: class {
        models = { generateContent };
      }
    }
  };
  callables = {
    ...functionsRequire('./replicate.js'),
    ...functionsRequire('./fal-proxy.js'),
    ...functionsRequire('./fal-3d.js'),
    ...functionsRequire('./ai-chat-proxy.js')
  };
});
afterAll(async () => {
  vi.unstubAllGlobals();
  await Promise.all(admin.apps.map((app) => app.delete()));
});

describe('a model the team does not allow', () => {
  it.each(CASES)(
    '%s refuses %o before any charge',
    async (name, data, modelId) => {
      const uid = await member(['something-else']);
      await expect(call(name, uid, request(data))).rejects.toMatchObject(
        refusal(modelId)
      );
      const profile = await admin.firestore().doc(`tokenProfile/${uid}`).get();
      expect(profile.data().genToken).toBe(TOKENS);
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(generateContent).not.toHaveBeenCalled();
    }
  );

  it('generateFalImage refuses it too', async () => {
    const { REPLICATE_MODELS } = functionsRequire('./replicate-models.js');
    const [id] = Object.entries(REPLICATE_MODELS).find(
      ([, model]) => model.type === 'fal'
    );
    const uid = await member([]);
    await expect(
      call('generateFalImage', uid, request({ model_id: id }))
    ).rejects.toMatchObject(refusal(id));
  });
});

describe('the Console', () => {
  const agent = request({ mode: 'agent', runStep: 1 });
  it.each([
    ['a team without a list', null, 'member'],
    ['a list with its model', ['gemini-flash'], 'member'],
    ['a team where the user only views', [], 'viewer']
  ])('works in %s', async (_, list, role) => {
    const uid = await member(list, { role });
    expect(await call('generateEditorChat', uid, agent)).toMatchObject({
      text: 'Done.'
    });
  });

  it('still tells the day’s usage when it is off', async () => {
    const uid = await member([]);
    const { dailyUsage } = await call('generateEditorChat', uid, {
      mode: 'usage'
    });
    expect(dailyUsage.used).toBe(0);
  });
});

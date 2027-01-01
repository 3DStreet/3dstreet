/**
 * generateEditorChat refuses an agent step over the plan's daily limit, with
 * what the Console's limit card needs, before any model call; a run under way
 * gets a few more. Runs under `npm run test:rules`.
 */
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const functionsRequire = createRequire(
  resolve(__dirname, '../../public/functions/index.js')
);
const admin = functionsRequire('firebase-admin');
let generateEditorChat;
const generateContent = vi.fn(async () => ({ text: 'Done.' }));

/** A user with this many steps counted, whose day began an hour ago. */
async function userWithSteps(agentDayCount) {
  const { uid } = await admin.auth().createUser({});
  const agentDayStart = Date.now() - 60 * 60 * 1000;
  await admin
    .firestore()
    .doc(`users/${uid}/meta/aiChatRate`)
    .set({ agentDayStart, agentDayCount });
  return { uid, resetAt: agentDayStart + 24 * 60 * 60 * 1000 };
}
const send = (uid, data) =>
  generateEditorChat.run(data, {
    auth: { uid, token: {} },
    app: { appId: 'test' }
  });
const step = (runStep) => ({
  mode: 'agent',
  runStep,
  contents: [{ role: 'user', parts: [{ text: 'hello' }] }]
});

beforeAll(() => {
  if (!admin.apps.length) {
    admin.initializeApp({
      projectId: process.env.GCLOUD_PROJECT || 'demo-3dstreet-rules'
    });
  }
  // No model is called from here.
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
  ({ generateEditorChat } = functionsRequire('./ai-chat-proxy.js'));
});
afterAll(() => Promise.all(admin.apps.map((app) => app.delete())));

it.each([
  [null, 'FREE', 50, 125],
  ['PRO', 'PRO', 125, 500],
  ['MAX', 'MAX', 500, null]
])('claim %s stops at its own limit', async (plan, tier, limit, nextLimit) => {
  const { uid } = await admin.auth().createUser({});
  if (plan) await admin.auth().setCustomUserClaims(uid, { plan });
  const agentDayStart = Date.now() - 60 * 60 * 1000;
  await admin
    .firestore()
    .doc(`users/${uid}/meta/aiChatRate`)
    .set({ agentDayStart, agentDayCount: limit });

  await expect(
    generateEditorChat.run(
      {
        mode: 'agent',
        contents: [{ role: 'user', parts: [{ text: 'hello' }] }]
      },
      { auth: { uid, token: {} }, app: { appId: 'test' } }
    )
  ).rejects.toMatchObject({
    code: 'resource-exhausted',
    details: {
      reason: 'agent-daily-limit',
      tier,
      membership: 'individual',
      limit,
      nextLimit,
      resetAt: agentDayStart + 24 * 60 * 60 * 1000
    }
  });
});

it('lets a run under way finish, a new request not', async () => {
  const { uid, resetAt } = await userWithSteps(50);
  await expect(send(uid, step(1))).rejects.toMatchObject({
    code: 'resource-exhausted'
  });
  expect(generateContent).not.toHaveBeenCalled();
  expect(await send(uid, step(2))).toMatchObject({
    text: 'Done.',
    dailyUsage: { used: 51, limit: 50, grace: 10, resetAt }
  });
});

it('stops a run under way after its extra steps', async () => {
  const { uid } = await userWithSteps(60);
  await expect(send(uid, step(12))).rejects.toMatchObject({
    code: 'resource-exhausted',
    details: { reason: 'agent-daily-limit', limit: 50, used: 60 }
  });
});

it('tells the day’s usage without using a step', async () => {
  const { uid, resetAt } = await userWithSteps(12);
  const usage = { used: 12, limit: 50, tier: 'FREE', resetAt };
  for (let i = 0; i < 2; i++) {
    expect((await send(uid, { mode: 'usage' })).dailyUsage).toMatchObject(
      usage
    );
  }
  const { uid: newUid } = await admin.auth().createUser({});
  expect((await send(newUid, { mode: 'usage' })).dailyUsage).toMatchObject({
    used: 0,
    resetAt: null
  });
});

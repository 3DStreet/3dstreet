/**
 * generateEditorChat refuses an agent step over the plan's daily limit, with
 * what the Console's limit card needs, before any model call. Runs under
 * `npm run test:rules`.
 */
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const functionsRequire = createRequire(
  resolve(__dirname, '../../public/functions/index.js')
);
const admin = functionsRequire('firebase-admin');
let generateEditorChat;

beforeAll(() => {
  if (!admin.apps.length) {
    admin.initializeApp({
      projectId: process.env.GCLOUD_PROJECT || 'demo-3dstreet-rules'
    });
  }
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

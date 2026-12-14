/**
 * Emulator-backed tests for a team's renewal and contract reference
 * (org-contracts.js, docs/orgs.md#contract-terms).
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
let contracts;
let seq = 0;
const uniq = () => `${Date.now().toString(36)}${++seq}`;
const DAY = 24 * 60 * 60 * 1000;

async function newOrg(status = 'active') {
  const orgId = `org-${uniq()}`;
  await db.doc(`orgs/${orgId}`).set({
    name: 'Metro',
    plan: 'MAX',
    seats: 5,
    status,
    createdAt: admin.firestore.FieldValue.serverTimestamp()
  });
  await db.doc(`orgs/${orgId}/members/u1`).set({ uid: 'u1', role: 'owner' });
  return orgId;
}

describe('team contracts (emulator)', () => {
  beforeAll(() => {
    expect(process.env.FIRESTORE_EMULATOR_HOST).toBeTruthy();
    if (!admin.apps.length) {
      admin.initializeApp({ projectId: 'demo-3dstreet-rules' });
    }
    db = admin.firestore();
    contracts = functionsRequire('./org-contracts.js');
  });

  it('saves renewal fields and contractUrl, refuses unknown fields and missing teams', async () => {
    const orgId = await newOrg();
    await contracts.updateContract({
      orgId,
      actorUid: 'staff',
      patch: {
        autoRenew: true,
        billingContact: { name: 'AP Desk', email: 'ap@metro.test' },
        contractUrl: 'https://docs.example.test/contracts/metro'
      }
    });
    const contract = (await db.doc(`orgContracts/${orgId}`).get()).data();
    expect(contract).toMatchObject({
      autoRenew: true,
      billingContact: { name: 'AP Desk', email: 'ap@metro.test' },
      contractUrl: 'https://docs.example.test/contracts/metro',
      updatedBy: 'staff'
    });
    await expect(
      contracts.updateContract({ orgId, patch: { paidUntil: 1 } })
    ).rejects.toMatchObject({ reason: 'unknown-field' });
    await expect(
      contracts.updateContract({
        orgId,
        patch: { contractUrl: 'http://not-https.test' }
      })
    ).rejects.toMatchObject({ reason: 'invalid-contract' });
    await expect(
      contracts.updateContract({
        orgId: 'missing',
        patch: { autoRenew: true }
      })
    ).rejects.toMatchObject({ reason: 'org-not-found' });
  });

  it('setting a future paidThrough reactivates an inactive team and clears autoInactivatedFor', async () => {
    const orgId = await newOrg('inactive');
    const past = Date.now() - 5 * DAY;
    await db.doc(`orgContracts/${orgId}`).set({
      paidThrough: admin.firestore.Timestamp.fromMillis(past),
      autoInactivatedFor: '2026-01-01'
    });

    // Updating an unrelated field does not reactivate.
    const unchanged = await contracts.updateContract({
      orgId,
      actorUid: 'staff',
      patch: { autoRenew: false }
    });
    expect(unchanged.reactivated).toBe(false);
    expect((await db.doc(`orgs/${orgId}`).get()).data().status).toBe(
      'inactive'
    );

    // Extending paidThrough into the future reactivates and clears autoInactivatedFor.
    const later = Date.now() + 365 * DAY;
    const renewed = await contracts.updateContract({
      orgId,
      actorUid: 'staff',
      patch: { paidThrough: later }
    });
    expect(renewed).toMatchObject({ orgId, reactivated: true });
    expect((await db.doc(`orgs/${orgId}`).get()).data().status).toBe('active');
    expect(
      (await db.doc(`orgContracts/${orgId}`).get()).data().autoInactivatedFor
    ).toBeUndefined();

    const [team] = (await contracts.listTeams()).filter(
      (t) => t.orgId === orgId
    );
    expect(team).toMatchObject({
      memberCount: 1,
      status: 'active',
      contract: { paidThrough: later }
    });
  });
});

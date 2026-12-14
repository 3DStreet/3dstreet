/**
 * Emulator-backed tests for daily team contract renewal warnings (90/30/7d)
 * and auto-inactivation on paidThrough (scheduled/team-renewals.js).
 *
 * Runs under `npm run test:rules`. Postmark is stubbed via global fetch.
 */

import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  beforeEach,
  vi
} from 'vitest';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const functionsRequire = createRequire(
  resolve(__dirname, '../../public/functions/index.js')
);
const admin = functionsRequire('firebase-admin');
const { Timestamp } = functionsRequire('firebase-admin/firestore');

let db;
let renewals;
let contracts;
let seq = 0;
const uniq = () => `${Date.now().toString(36)}${++seq}`;
const DAY = 24 * 60 * 60 * 1000;

const okFetch = () =>
  vi.fn(async () => ({
    ok: true,
    json: async () => ({ MessageID: `pm-${++seq}` })
  }));

const sentPayloads = (fetchMock) =>
  fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body));

async function makeUser(email, displayName = null) {
  const user = await admin.auth().createUser({
    email,
    emailVerified: true,
    ...(displayName ? { displayName } : {})
  });
  return user;
}

async function seedTeam({
  name = `Team ${uniq()}`,
  plan = 'MAX',
  seats = 5,
  status = 'active',
  paidThroughMs,
  billingContact = null,
  autoRenew = false,
  contractUrl = 'https://docs.example.test/contracts/team',
  members = []
}) {
  const orgId = `org-ren-${uniq()}`;
  await db.doc(`orgs/${orgId}`).set({
    name,
    plan,
    seats,
    status,
    createdAt: admin.firestore.FieldValue.serverTimestamp()
  });
  for (const m of members) {
    await db.doc(`orgs/${orgId}/members/${m.uid}`).set(m);
  }
  await db.doc(`orgContracts/${orgId}`).set({
    paidThrough: paidThroughMs ? Timestamp.fromMillis(paidThroughMs) : null,
    autoRenew,
    billingContact,
    contractUrl
  });
  return orgId;
}

describe('team renewals & auto-inactivation (emulator)', () => {
  beforeAll(() => {
    expect(process.env.FIRESTORE_EMULATOR_HOST).toBeTruthy();
    expect(process.env.FIREBASE_AUTH_EMULATOR_HOST).toBeTruthy();
    process.env.POSTMARK_API_KEY = 'test-token';
    if (!admin.apps.length) {
      admin.initializeApp({ projectId: 'demo-3dstreet-rules' });
    }
    db = admin.firestore();
    renewals = functionsRequire('./scheduled/team-renewals.js');
    contracts = functionsRequire('./org-contracts.js');
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
  });

  beforeEach(async () => {
    vi.unstubAllGlobals();
    // Isolate orgContracts per test so other emulator tests' contracts don't mix in.
    const snap = await db.collection('orgContracts').get();
    await Promise.all(snap.docs.map((d) => d.ref.delete()));
  });

  it('sends 90/30/7d warnings once per bucket to owners, billing contact and staff (skipping managers, members and staff seats)', async () => {
    const owner = await makeUser(`owner-${uniq()}@example.test`, 'Ana');
    const manager = await makeUser(`manager-${uniq()}@example.test`, 'Dan');
    const member = await makeUser(`member-${uniq()}@example.test`, 'Ben');
    const staffOwner = await makeUser(`staff-${uniq()}@3dstreet.test`, 'Ops');
    const apEmail = `ap-${uniq()}@example.test`;
    const staffInbox = `team-${uniq()}@3dstreet.test`;
    const paidThroughMs = Date.UTC(2027, 5, 1);

    await seedTeam({
      name: 'Acme Transit',
      paidThroughMs,
      billingContact: { name: 'AP Desk', email: apEmail },
      members: [
        { uid: owner.uid, email: owner.email, role: 'owner' },
        { uid: manager.uid, email: manager.email, role: 'admin' },
        { uid: member.uid, email: member.email, role: 'member' },
        {
          uid: staffOwner.uid,
          email: staffOwner.email,
          role: 'owner',
          isStaff: true
        }
      ]
    });

    const fetchMock = okFetch();
    vi.stubGlobal('fetch', fetchMock);

    // 90 days before: owner + external billing contact + staff inbox = 3 sends
    // (manager, plain member, and isStaff owner do not get customer notices).
    const r90 = await renewals.runTeamRenewals(db, {
      nowMs: paidThroughMs - 90 * DAY,
      staffEmails: [staffInbox]
    });
    expect(r90).toMatchObject({
      teamsChecked: 1,
      inactivated: 0,
      sent: 3,
      errors: 0
    });
    const to90 = sentPayloads(fetchMock)
      .map((p) => p.To)
      .sort();
    expect(to90).toEqual([apEmail, owner.email, staffInbox].sort());
    const staffMail = sentPayloads(fetchMock).find((p) => p.To === staffInbox);
    expect(staffMail.Subject).toContain('Acme Transit renews in 90d');
    expect(staffMail.TextBody).toContain(
      'https://docs.example.test/contracts/team'
    );

    // Re-running in the same 90d window skips all 3 via dedupeKey.
    fetchMock.mockClear();
    const r85 = await renewals.runTeamRenewals(db, {
      nowMs: paidThroughMs - 85 * DAY,
      staffEmails: [staffInbox]
    });
    expect(r85.sent).toBe(0);
    expect(r85.skipped.dedupeKey).toBe(3);
    expect(fetchMock).not.toHaveBeenCalled();

    // 30d and 7d windows each send once.
    const r30 = await renewals.runTeamRenewals(db, {
      nowMs: paidThroughMs - 30 * DAY,
      staffEmails: [staffInbox]
    });
    expect(r30.sent).toBe(3);
    const r7 = await renewals.runTeamRenewals(db, {
      nowMs: paidThroughMs - 7 * DAY,
      staffEmails: [staffInbox]
    });
    expect(r7.sent).toBe(3);
  });

  it('auto-inactivates on paidThrough, respects manual reactivation, and re-arms on payment', async () => {
    const owner = await makeUser(`owner-${uniq()}@city.test`, 'Carlos');
    const staffInbox = `team-${uniq()}@3dstreet.test`;
    const paidThroughMs = Date.UTC(2027, 2, 15);
    const orgId = await seedTeam({
      name: 'City DOT',
      paidThroughMs,
      // Same email as owner: must be deduplicated, not sent twice.
      billingContact: { name: 'Carlos', email: owner.email },
      members: [{ uid: owner.uid, email: owner.email, role: 'owner' }]
    });

    const fetchMock = okFetch();
    vi.stubGlobal('fetch', fetchMock);

    // Dry run neither changes status nor calls Postmark.
    const dry = await renewals.runTeamRenewals(db, {
      dryRun: true,
      nowMs: paidThroughMs,
      staffEmails: [staffInbox]
    });
    expect(dry.wouldInactivate).toHaveLength(1);
    expect(dry.sent).toBe(2); // owner (deduped with billingContact) + staff
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await db.doc(`orgs/${orgId}`).get()).data().status).toBe('active');

    // Real run flips status to inactive, stamps autoInactivatedFor, sends notices.
    const run1 = await renewals.runTeamRenewals(db, {
      nowMs: paidThroughMs,
      staffEmails: [staffInbox]
    });
    expect(run1).toMatchObject({ inactivated: 1, sent: 2, errors: 0 });
    expect((await db.doc(`orgs/${orgId}`).get()).data().status).toBe(
      'inactive'
    );
    expect(
      (await db.doc(`orgContracts/${orgId}`).get()).data().autoInactivatedFor
    ).toBe('2027-03-15');

    // Staff manually reactivates without changing paidThrough: next day's run
    // must NOT fight staff and re-inactivate the same term.
    await db.doc(`orgs/${orgId}`).update({ status: 'active' });
    fetchMock.mockClear();
    const run2 = await renewals.runTeamRenewals(db, {
      nowMs: paidThroughMs + DAY,
      staffEmails: [staffInbox]
    });
    expect(run2).toMatchObject({ inactivated: 0, sent: 0 });
    expect((await db.doc(`orgs/${orgId}`).get()).data().status).toBe('active');
    expect(fetchMock).not.toHaveBeenCalled();

    // Updating paidThrough to next year reactivates, clears autoInactivatedFor,
    // and arms warnings + auto-inactivation for the new term.
    const nextYearMs = Date.UTC(2028, 2, 15);
    await db.doc(`orgs/${orgId}`).update({ status: 'inactive' });
    const renewed = await contracts.updateContract({
      orgId,
      actorUid: 'staff',
      patch: { paidThrough: nextYearMs },
      nowMs: paidThroughMs + 2 * DAY
    });
    expect(renewed.reactivated).toBe(true);
    expect((await db.doc(`orgs/${orgId}`).get()).data().status).toBe('active');
    expect(
      (await db.doc(`orgContracts/${orgId}`).get()).data().autoInactivatedFor
    ).toBeUndefined();

    const nextYearWarning = await renewals.runTeamRenewals(db, {
      nowMs: nextYearMs - 30 * DAY,
      staffEmails: [staffInbox]
    });
    expect(nextYearWarning).toMatchObject({ inactivated: 0, sent: 2 });
  });
});

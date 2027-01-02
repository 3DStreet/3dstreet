/**
 * Emulator-backed tests for organizations (#1267 Phase 1, orgs.js):
 * creating orgs, invitations and their seats, accepting with the right
 * account, roles, removal, domain auto-join and the plan members get.
 *
 * Runs under `npm run test:rules` (firestore + auth emulators). firebase-admin
 * must be the instance public/functions sees — hence createRequire anchored
 * there (same as pass-codes.emulator.test.js). Invitation emails fail without
 * POSTMARK_API_KEY, which orgs.js treats as best-effort (emailSent: false).
 */

import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const functionsRequire = createRequire(
  resolve(__dirname, '../../public/functions/index.js')
);
const admin = functionsRequire('firebase-admin');

let db;
let orgs;
let seq = 0;

const uniq = () => `${Date.now().toString(36)}${++seq}`;

async function makeUser({ verified = true, domain = 'example.test' } = {}) {
  const email = `user-${uniq()}@${domain}`;
  const user = await admin
    .auth()
    .createUser({ email, emailVerified: verified });
  return { uid: user.uid, email };
}

const member = async (orgId, uid) =>
  (await db.doc(`orgs/${orgId}/members/${uid}`).get()).data();
const userOrgs = async (uid) =>
  ((await db.doc(`userOrgs/${uid}`).get()).data() || {}).orgs || {};
const invitation = async (id) =>
  (await db.doc(`orgInvitations/${id}`).get()).data();

const expectReason = async (promise, reason) => {
  await expect(promise).rejects.toMatchObject({ reason });
};

async function newOrg({ seats = 3, plan = 'PRO', domains = [] } = {}) {
  const owner = await makeUser();
  const { orgId } = await orgs.createOrg({
    name: `Org ${uniq()}`,
    plan,
    seats,
    annualPriceUsd: 1200,
    domains,
    ownerEmail: owner.email,
    actorUid: 'staff'
  });
  return { orgId, owner };
}

async function invite(orgId, actorUid, email, role = 'member') {
  const [result] = await orgs.createInvitations({
    orgId,
    actorUid,
    inviterName: 'Tester',
    invites: [{ email, role }]
  });
  return result;
}

describe('organizations (emulator)', () => {
  beforeAll(() => {
    expect(process.env.FIRESTORE_EMULATOR_HOST).toBeTruthy();
    expect(process.env.FIREBASE_AUTH_EMULATOR_HOST).toBeTruthy();
    if (!admin.apps.length) {
      admin.initializeApp({ projectId: 'demo-3dstreet-rules' });
    }
    db = admin.firestore();
    orgs = functionsRequire('./orgs.js');
  });

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  describe('createOrg', () => {
    it('adds an existing user as owner and mirrors userOrgs', async () => {
      const { orgId, owner } = await newOrg();
      expect((await member(orgId, owner.uid)).role).toBe('owner');
      expect(await userOrgs(owner.uid)).toEqual({ [orgId]: 'owner' });
      const org = (await db.doc(`orgs/${orgId}`).get()).data();
      expect(org).toMatchObject({ plan: 'PRO', seats: 3, status: 'active' });
    });

    it('invites the owner when they have no account yet', async () => {
      const email = `nobody-${uniq()}@example.test`;
      const result = await orgs.createOrg({
        name: 'Future Org',
        plan: 'MAX',
        seats: 2,
        annualPriceUsd: 1200,
        ownerEmail: email,
        actorUid: 'staff'
      });
      expect(result.owner).toBe('invited');
      const inv = await invitation(result.invitation.invitationId);
      expect(inv).toMatchObject({ email, role: 'owner', status: 'pending' });
    });

    it('defaults owner to the creating admin (free staff seat) when ownerEmail is omitted', async () => {
      const adminUser = await makeUser({ domain: '3dstreet.test' });
      await admin.auth().setCustomUserClaims(adminUser.uid, { admin: true });
      const result = await orgs.createOrg({
        name: 'Prepped Team',
        plan: 'PRO',
        seats: 1,
        annualPriceUsd: 1200,
        ownerEmail: null,
        actorUid: adminUser.uid
      });
      expect(result.owner).toBe('added');
      expect(await member(result.orgId, adminUser.uid)).toMatchObject({
        role: 'owner',
        isStaff: true
      });
      // Because the creating admin is a free staff seat, the 1 paid seat is still open.
      const customer = await makeUser();
      const inv = await invite(
        result.orgId,
        adminUser.uid,
        customer.email,
        'owner'
      );
      expect(inv.status).toBe('invited');
    });

    it('rejects bad input', async () => {
      await expectReason(
        orgs.createOrg({
          name: ' ',
          plan: 'PRO',
          seats: 1,
          ownerEmail: 'a@b.co'
        }),
        'invalid-name'
      );
      await expectReason(
        orgs.createOrg({
          name: 'X',
          plan: 'FREE',
          seats: 1,
          ownerEmail: 'a@b.co'
        }),
        'invalid-plan'
      );
      await expectReason(
        orgs.createOrg({
          name: 'X',
          plan: 'PRO',
          seats: 0,
          ownerEmail: 'a@b.co'
        }),
        'invalid-seats'
      );
    });
  });

  describe('invitations', () => {
    it('invites, then the invitee accepts with the invited email', async () => {
      const { orgId, owner } = await newOrg();
      const invitee = await makeUser();
      const result = await invite(
        orgId,
        owner.uid,
        invitee.email.toUpperCase()
      );
      expect(result).toMatchObject({ status: 'invited', emailSent: false });
      const accepted = await orgs.acceptInvitation({
        uid: invitee.uid,
        invitationId: result.invitationId
      });
      expect(accepted).toMatchObject({
        orgId,
        role: 'member',
        alreadyMember: false
      });
      expect((await member(orgId, invitee.uid)).role).toBe('member');
      expect(await userOrgs(invitee.uid)).toEqual({ [orgId]: 'member' });
      expect((await invitation(result.invitationId)).status).toBe('accepted');
    });

    it('refuses another account, an unverified email and a second accept', async () => {
      const { orgId, owner } = await newOrg();
      const invitee = await makeUser({ verified: false });
      const stranger = await makeUser();
      const { invitationId } = await invite(orgId, owner.uid, invitee.email);
      await expectReason(
        orgs.acceptInvitation({ uid: stranger.uid, invitationId }),
        'wrong-account'
      );
      await expectReason(
        orgs.acceptInvitation({ uid: invitee.uid, invitationId }),
        'email-not-verified'
      );
      await admin.auth().updateUser(invitee.uid, { emailVerified: true });
      await orgs.acceptInvitation({ uid: invitee.uid, invitationId });
      await expectReason(
        orgs.acceptInvitation({ uid: invitee.uid, invitationId }),
        'invitation-closed'
      );
    });

    it('reports members, duplicates and bad emails per address', async () => {
      const { orgId, owner } = await newOrg();
      const results = await orgs.createInvitations({
        orgId,
        actorUid: owner.uid,
        inviterName: 'Tester',
        invites: [
          { email: owner.email, role: 'member' },
          { email: 'dup@example.test', role: 'member' },
          { email: 'DUP@example.test', role: 'member' },
          { email: 'not-an-email', role: 'member' }
        ]
      });
      expect(results.map((r) => r.status)).toEqual([
        'already-member',
        'invited',
        'already-invited',
        'invalid-email'
      ]);
    });

    it('pending invitations take seats; viewers take none', async () => {
      const { orgId, owner } = await newOrg({ seats: 2 });
      const results = await orgs.createInvitations({
        orgId,
        actorUid: owner.uid,
        inviterName: 'Tester',
        invites: [
          { email: `a-${uniq()}@example.test`, role: 'member' },
          { email: `b-${uniq()}@example.test`, role: 'member' },
          { email: `c-${uniq()}@example.test`, role: 'viewer' }
        ]
      });
      expect(results.map((r) => r.status)).toEqual([
        'invited',
        'no-seat-left',
        'invited'
      ]);
    });

    it('only managers invite, and only owners invite owners', async () => {
      const { orgId, owner } = await newOrg({ seats: 5 });
      const adminUser = await makeUser();
      const plain = await makeUser();
      for (const [user, role] of [
        [adminUser, 'admin'],
        [plain, 'member']
      ]) {
        const { invitationId } = await invite(
          orgId,
          owner.uid,
          user.email,
          role
        );
        await orgs.acceptInvitation({ uid: user.uid, invitationId });
      }
      await expectReason(
        invite(orgId, plain.uid, 'x@example.test'),
        'not-manager'
      );
      await expectReason(
        invite(orgId, adminUser.uid, 'y@example.test', 'owner'),
        'owner-only'
      );
      expect(
        (await invite(orgId, adminUser.uid, `z-${uniq()}@example.test`)).status
      ).toBe('invited');
    });

    it('an expired invitation can no longer be accepted, but can be resent', async () => {
      const { orgId, owner } = await newOrg();
      const invitee = await makeUser();
      const { invitationId } = await invite(orgId, owner.uid, invitee.email);
      await db.doc(`orgInvitations/${invitationId}`).update({
        expiresAt: admin.firestore.Timestamp.fromMillis(Date.now() - 1000)
      });
      await expectReason(
        orgs.acceptInvitation({ uid: invitee.uid, invitationId }),
        'invitation-expired'
      );
      const resent = await orgs.resendInvitation({
        actorUid: owner.uid,
        invitationId
      });
      expect(resent.emailSent).toBe(false);
      expect((await invitation(invitationId)).sendCount).toBe(2);
      await orgs.acceptInvitation({ uid: invitee.uid, invitationId });
      expect((await member(orgId, invitee.uid)).role).toBe('member');
    });

    it('a revoked or declined invitation is closed', async () => {
      const { orgId, owner } = await newOrg();
      const a = await makeUser();
      const b = await makeUser();
      const invA = await invite(orgId, owner.uid, a.email);
      const invB = await invite(orgId, owner.uid, b.email);
      await orgs.revokeInvitation({
        actorUid: owner.uid,
        invitationId: invA.invitationId
      });
      await orgs.declineInvitation({
        uid: b.uid,
        invitationId: invB.invitationId
      });
      await expectReason(
        orgs.acceptInvitation({ uid: a.uid, invitationId: invA.invitationId }),
        'invitation-closed'
      );
      expect((await invitation(invB.invitationId)).status).toBe('declined');
      await expectReason(
        orgs.acceptInvitation({ uid: b.uid, invitationId: invB.invitationId }),
        'invitation-closed'
      );
    });

    it('accepting fails when the seats were lowered below the members', async () => {
      const { orgId, owner } = await newOrg({ seats: 2 });
      const invitee = await makeUser();
      const { invitationId } = await invite(orgId, owner.uid, invitee.email);
      await orgs.updateOrg({ orgId, patch: { seats: 1 } });
      await expectReason(
        orgs.acceptInvitation({ uid: invitee.uid, invitationId }),
        'no-seat-left'
      );
    });
  });

  describe('members', () => {
    async function orgWithMember(role = 'member', seats = 5) {
      const { orgId, owner } = await newOrg({ seats });
      const user = await makeUser();
      const { invitationId } = await invite(orgId, owner.uid, user.email, role);
      await orgs.acceptInvitation({ uid: user.uid, invitationId });
      return { orgId, owner, user };
    }

    it('changes roles and keeps userOrgs in sync', async () => {
      const { orgId, owner, user } = await orgWithMember();
      await orgs.changeMemberRole({
        actorUid: owner.uid,
        orgId,
        targetUid: user.uid,
        role: 'admin'
      });
      expect((await member(orgId, user.uid)).role).toBe('admin');
      expect(await userOrgs(user.uid)).toEqual({ [orgId]: 'admin' });
    });

    it('never demotes or removes the last owner', async () => {
      const { orgId, owner } = await newOrg();
      await expectReason(
        orgs.changeMemberRole({
          actorUid: owner.uid,
          orgId,
          targetUid: owner.uid,
          role: 'member'
        }),
        'last-owner'
      );
      await expectReason(
        orgs.removeMember({ actorUid: owner.uid, orgId, targetUid: owner.uid }),
        'last-owner'
      );
    });

    it('a viewer becoming a member needs a free seat', async () => {
      const { orgId, owner, user } = await orgWithMember('viewer', 1);
      await expectReason(
        orgs.changeMemberRole({
          actorUid: owner.uid,
          orgId,
          targetUid: user.uid,
          role: 'member'
        }),
        'no-seat-left'
      );
    });

    it('members leave, managers remove, and userOrgs forgets the org', async () => {
      const { orgId, owner, user } = await orgWithMember();
      await expectReason(
        orgs.removeMember({ actorUid: user.uid, orgId, targetUid: owner.uid }),
        'not-manager'
      );
      await orgs.removeMember({
        actorUid: user.uid,
        orgId,
        targetUid: user.uid
      });
      expect(await member(orgId, user.uid)).toBeUndefined();
      expect(await userOrgs(user.uid)).toEqual({});
    });

    it('renames for managers only', async () => {
      const { orgId, owner, user } = await orgWithMember();
      await expectReason(
        orgs.renameOrg({ actorUid: user.uid, orgId, name: 'X' }),
        'not-manager'
      );
      await orgs.renameOrg({
        actorUid: owner.uid,
        orgId,
        name: '  New   name '
      });
      expect((await db.doc(`orgs/${orgId}`).get()).data().name).toBe(
        'New name'
      );
    });
  });

  describe('team settings', () => {
    it('managers set what members edit and the domain join role', async () => {
      const { orgId, owner } = await newOrg();
      const user = await makeUser();
      const { invitationId } = await invite(orgId, owner.uid, user.email);
      await orgs.acceptInvitation({ uid: user.uid, invitationId });
      await expectReason(
        orgs.updateOrgSettings({
          actorUid: user.uid,
          orgId,
          memberEditScope: 'own'
        }),
        'not-manager'
      );
      await expectReason(
        orgs.updateOrgSettings({
          actorUid: owner.uid,
          orgId,
          memberEditScope: 'mine'
        }),
        'invalid-setting'
      );
      await expectReason(
        orgs.updateOrgSettings({ actorUid: owner.uid, orgId }),
        'invalid-argument'
      );
      await orgs.updateOrgSettings({
        actorUid: owner.uid,
        orgId,
        memberEditScope: 'own'
      });
      const data = (await db.doc(`orgs/${orgId}`).get()).data();
      expect(data.memberEditScope).toBe('own');
      // The client learns the setting with the user's orgs.
      const [entry] = await orgs.readUserOrgs(user.uid);
      expect(entry.memberEditScope).toBe('own');
    });
  });

  describe('AI models (#2370)', () => {
    it('managers set the list, and every seat reads it', async () => {
      const { orgId, owner } = await newOrg();
      const user = await makeUser();
      const { invitationId } = await invite(orgId, owner.uid, user.email);
      await orgs.acceptInvitation({ uid: user.uid, invitationId });
      const set = (actorUid, allowedAiModels) =>
        orgs.updateOrgSettings({ actorUid, orgId, allowedAiModels });
      const read = async () =>
        (await orgs.readUserOrgs(user.uid))[0].allowedAiModels;

      expect(await read()).toBe(null);
      await expectReason(set(user.uid, ['seedream']), 'not-manager');
      for (const junk of ['seedream', null, [7], ['a b']]) {
        await expectReason(set(owner.uid, junk), 'invalid-setting');
      }
      await set(owner.uid, ['seedream', 'google/veo-3.1', 'seedream']);
      expect(await read()).toEqual(['seedream', 'google/veo-3.1']);
      await set(owner.uid, []);
      expect(await read()).toEqual([]);
    });
  });

  describe('domain auto-join and plan', () => {
    it('joins orgs claiming the verified email domain while seats last', async () => {
      const domain = `d${uniq()}.test`;
      const { orgId } = await newOrg({
        seats: 2,
        domains: [domain],
        plan: 'MAX'
      });
      const first = await makeUser({ domain });
      const second = await makeUser({ domain });
      const unverified = await makeUser({ domain, verified: false });
      expect(await orgs.autoJoinDomainOrgs(first.uid)).toEqual([orgId]);
      expect(await orgs.autoJoinDomainOrgs(first.uid)).toEqual([]);
      expect(await orgs.autoJoinDomainOrgs(second.uid)).toEqual([]); // owner + first fill 2 seats
      expect(await orgs.autoJoinDomainOrgs(unverified.uid)).toEqual([]);
      expect((await member(orgId, first.uid)).via).toBe('domain');
    });

    it('no seat limit: anyone on the domains joins, anyone can be invited', async () => {
      const domain = `d${uniq()}.test`;
      const { orgId, owner } = await newOrg({ seats: 2, domains: [domain] });
      const early = await makeUser();
      const earlyInvite = await invite(orgId, owner.uid, early.email);
      const first = await makeUser({ domain });
      expect(await orgs.autoJoinDomainOrgs(first.uid)).toEqual([]); // full

      // A priced team already has its budget and storage.
      await orgs.updateOrg({ orgId, patch: { siteLicense: true } });
      await expectReason(
        orgs.updateOrg({ orgId, patch: { storageLimitGb: null } }),
        'site-license-terms'
      );

      // Joining, inviting, accepting and promoting all pass the seat count.
      expect(await orgs.autoJoinDomainOrgs(first.uid)).toEqual([orgId]);
      const second = await makeUser({ domain });
      const joined = await Promise.all([
        orgs.autoJoinDomainOrgs(second.uid),
        orgs.autoJoinDomainOrgs(second.uid)
      ]);
      expect(joined.flat()).toEqual([orgId]); // reported once
      // Invitations aren't limited to the domains.
      await orgs.acceptInvitation({
        uid: early.uid,
        invitationId: earlyInvite.invitationId
      });
      expect((await member(orgId, early.uid)).role).toBe('member');
      const viewer = await makeUser({ domain });
      const result = await invite(orgId, owner.uid, viewer.email, 'viewer');
      await orgs.acceptInvitation({
        uid: viewer.uid,
        invitationId: result.invitationId
      });
      await orgs.changeMemberRole({
        actorUid: owner.uid,
        orgId,
        targetUid: viewer.uid,
        role: 'member'
      });
      expect((await member(orgId, viewer.uid)).role).toBe('member');

      const outsider = await makeUser();
      expect((await invite(orgId, owner.uid, outsider.email)).status).toBe(
        'invited'
      );

      // The plan and seats never change a priced budget or its member limit.
      await orgs.updateOrg({ orgId, patch: { plan: 'MAX' } });
      const wallet = (await db.doc(`orgWallets/${orgId}`).get()).data();
      expect(wallet.monthlyTokenBudget).toBe(1000);
      expect(wallet.memberMonthlyCap).toBe(500); // 1,000 over 2 seats

      // Back to seats: nobody is removed, the cap applies again.
      await orgs.updateOrg({ orgId, patch: { siteLicense: false, seats: 2 } });
      const third = await makeUser({ domain });
      expect(await orgs.autoJoinDomainOrgs(third.uid)).toEqual([]);
      expect((await member(orgId, first.uid)).role).toBe('member');
    });

    it('creates a team from its price, with no seat limit', async () => {
      const owner = await makeUser();
      const terms = {
        name: `Site ${uniq()}`,
        plan: 'PRO',
        seats: null,
        ownerEmail: owner.email,
        actorUid: 'staff'
      };
      await expectReason(orgs.createOrg(terms), 'invalid-price');
      await expectReason(
        orgs.createOrg({
          ...terms,
          annualPriceUsd: 2500,
          monthlyTokenBudget: 2084
        }),
        'over-price'
      );
      const { orgId } = await orgs.createOrg({
        ...terms,
        annualPriceUsd: 2500
      });
      // No seat limit is stored as a site license; storage defaults to 100 GB.
      expect((await db.doc(`orgs/${orgId}`).get()).data()).toMatchObject({
        siteLicense: true,
        seats: null,
        storageLimitGb: 100
      });
      expect((await member(orgId, owner.uid)).role).toBe('owner');
      const wallet = (await db.doc(`orgWallets/${orgId}`).get()).data();
      // What $2,500 buys a month; one Pro subscription's worth per member.
      expect(wallet).toMatchObject({
        monthlyTokenBudget: 2083,
        customBudget: true,
        memberMonthlyCap: 100
      });
      expect(
        (await db.doc(`orgContracts/${orgId}`).get()).data().annualPriceUsd
      ).toBe(2500);

      // 0 tokens: no AI, and so no member share.
      const { orgId: noAi } = await orgs.createOrg({
        ...terms,
        annualPriceUsd: 2500,
        monthlyTokenBudget: 0
      });
      expect((await db.doc(`orgWallets/${noAi}`).get()).data()).toMatchObject({
        monthlyTokenBudget: 0,
        memberMonthlyCap: 0
      });
      // Switching to seats needs a seat count.
      await expectReason(
        orgs.updateOrg({ orgId, patch: { siteLicense: false } }),
        'invalid-seats'
      );
    });

    it('updateOrg refuses a field it does not save', async () => {
      const { orgId } = await newOrg();
      await expectReason(
        orgs.updateOrg({ orgId, patch: { seats: 9, paidThrough: '2027' } }),
        'unknown-field'
      );
      expect((await db.doc(`orgs/${orgId}`).get()).data().seats).toBe(3);
    });

    it('never re-adds someone who was removed or left, until they accept an invitation', async () => {
      const domain = `d${uniq()}.test`;
      const { orgId, owner } = await newOrg({ seats: 5, domains: [domain] });
      const removed = await makeUser({ domain });
      const left = await makeUser({ domain });
      for (const user of [removed, left]) {
        expect(await orgs.autoJoinDomainOrgs(user.uid)).toEqual([orgId]);
      }
      await orgs.removeMember({
        actorUid: owner.uid,
        orgId,
        targetUid: removed.uid
      });
      await orgs.removeMember({
        actorUid: left.uid,
        orgId,
        targetUid: left.uid
      });
      for (const user of [removed, left]) {
        expect(await orgs.autoJoinDomainOrgs(user.uid)).toEqual([]);
        expect(await member(orgId, user.uid)).toBeUndefined();
        expect(await userOrgs(user.uid)).toEqual({});
      }
      // Also refused inside the transaction, not only by the pre-check.
      await expectReason(
        orgs.addMember({
          orgId,
          uid: removed.uid,
          role: 'member',
          via: 'domain'
        }),
        'departed'
      );
      // Others still join.
      const next = await makeUser({ domain });
      expect(await orgs.autoJoinDomainOrgs(next.uid)).toEqual([orgId]);

      const { invitationId } = await invite(orgId, owner.uid, removed.email);
      await orgs.acceptInvitation({ uid: removed.uid, invitationId });
      expect((await member(orgId, removed.uid)).role).toBe('member');
      expect(
        (await db.doc(`orgs/${orgId}/departed/${removed.uid}`).get()).exists
      ).toBe(false);
    });

    it('joins a team on a parent domain', async () => {
      const domain = `d${uniq()}.test`;
      const { orgId } = await newOrg({ domains: [domain] });
      const student = await makeUser({ domain: `cs.${domain}` });
      expect(await orgs.autoJoinDomainOrgs(student.uid)).toEqual([orgId]);
      expect((await member(orgId, student.uid)).role).toBe('member');
    });

    it('gives seat roles the org plan, but not viewers or inactive orgs', async () => {
      const { orgId, owner } = await newOrg({ plan: 'MAX' });
      const viewer = await makeUser();
      const { invitationId } = await invite(
        orgId,
        owner.uid,
        viewer.email,
        'viewer'
      );
      await orgs.acceptInvitation({ uid: viewer.uid, invitationId });
      expect(await orgs.readOrgPlan(owner.uid)).toBe('MAX');
      expect(await orgs.readOrgPlan(viewer.uid)).toBe(null);
      await orgs.updateOrg({ orgId, patch: { status: 'inactive' } });
      expect(await orgs.readOrgPlan(owner.uid)).toBe(null);
    });
  });

  describe('free staff seats', () => {
    async function makeStaff(domain = '3dstreet.test') {
      const user = await makeUser({ domain });
      await admin.auth().setCustomUserClaims(user.uid, { admin: true });
      return user;
    }

    it('lets 3DStreet staff join a full seat team without taking a customer seat', async () => {
      const { orgId, owner } = await newOrg({ seats: 1 });
      const staff = await makeStaff();
      const customer = await makeUser();

      // Seat is full (owner holds the 1 seat): customer is refused, staff succeeds.
      expect((await invite(orgId, owner.uid, customer.email)).status).toBe(
        'no-seat-left'
      );
      const staffInv = await invite(orgId, owner.uid, staff.email, 'admin');
      expect(staffInv.status).toBe('invited');
      expect((await invitation(staffInv.invitationId)).isStaff).toBe(true);

      await orgs.acceptInvitation({
        uid: staff.uid,
        invitationId: staffInv.invitationId
      });
      expect(await member(orgId, staff.uid)).toMatchObject({
        role: 'admin',
        isStaff: true
      });

      // Adding a 2nd seat still goes to a customer, not eaten by staff.
      await orgs.updateOrg({ orgId, patch: { seats: 2 } });
      const custInv = await invite(orgId, owner.uid, customer.email, 'member');
      expect(custInv.status).toBe('invited');
      await orgs.acceptInvitation({
        uid: customer.uid,
        invitationId: custInv.invitationId
      });
      expect((await member(orgId, customer.uid)).role).toBe('member');
    });

    it('lets staff be invited to a site license outside its domains and promoted from viewer on a full team', async () => {
      const domain = `u${uniq()}.edu`;
      const owner = await makeUser({ domain });
      const staff = await makeStaff('3dstreet.test');
      const { orgId: siteOrgId } = await orgs.createOrg({
        name: 'State U',
        plan: 'PRO',
        seats: null,
        annualPriceUsd: 1200,
        storageLimitGb: 50,
        domains: [domain],
        ownerEmail: owner.email,
        actorUid: 'staff'
      });
      const siteInv = await invite(siteOrgId, owner.uid, staff.email, 'admin');
      expect(siteInv.status).toBe('invited');
      await orgs.acceptInvitation({
        uid: staff.uid,
        invitationId: siteInv.invitationId
      });
      expect((await member(siteOrgId, staff.uid)).isStaff).toBe(true);

      // Full 1-seat team: promoting a staff viewer to admin succeeds.
      const { orgId: fullOrgId, owner: fullOwner } = await newOrg({ seats: 1 });
      const viewerInv = await invite(
        fullOrgId,
        fullOwner.uid,
        staff.email,
        'viewer'
      );
      await orgs.acceptInvitation({
        uid: staff.uid,
        invitationId: viewerInv.invitationId
      });
      await orgs.changeMemberRole({
        actorUid: fullOwner.uid,
        orgId: fullOrgId,
        targetUid: staff.uid,
        role: 'admin'
      });
      expect(await member(fullOrgId, staff.uid)).toMatchObject({
        role: 'admin',
        isStaff: true
      });
    });
  });

  describe('member contacts', () => {
    it('keeps email and name in contacts, not in the member record', async () => {
      const { orgId, owner } = await newOrg();
      const m = await member(orgId, owner.uid);
      expect(m.role).toBe('owner');
      expect(m).not.toHaveProperty('email');
      expect(m).not.toHaveProperty('displayName');
      const contact = (
        await db.doc(`orgs/${orgId}/contacts/${owner.uid}`).get()
      ).data();
      expect(contact).toMatchObject({ uid: owner.uid, email: owner.email });

      // An accepted invitation writes both; removal deletes both.
      const customer = await makeUser();
      const inv = await invite(orgId, owner.uid, customer.email);
      await orgs.acceptInvitation({
        uid: customer.uid,
        invitationId: inv.invitationId
      });
      expect(await member(orgId, customer.uid)).not.toHaveProperty('email');
      expect(
        (await db.doc(`orgs/${orgId}/contacts/${customer.uid}`).get()).data()
          .email
      ).toBe(customer.email);
      // Inviting a member again is refused as already a member.
      const again = await invite(orgId, owner.uid, customer.email);
      expect(again.status).toBe('already-member');
      await orgs.removeMember({
        actorUid: owner.uid,
        orgId,
        targetUid: customer.uid
      });
      expect(
        (await db.doc(`orgs/${orgId}/contacts/${customer.uid}`).get()).exists
      ).toBe(false);
    });

    it('lets managers turn on members seeing emails', async () => {
      const { orgId, owner } = await newOrg();
      await orgs.updateOrgSettings({
        actorUid: owner.uid,
        orgId,
        membersSeeEmails: true
      });
      expect(
        (await db.doc(`orgs/${orgId}`).get()).data().membersSeeEmails
      ).toBe(true);
      await expectReason(
        orgs.updateOrgSettings({
          actorUid: owner.uid,
          orgId,
          membersSeeEmails: 'yes'
        }),
        'invalid-setting'
      );
    });

    it('lets managers let members publish team scenes', async () => {
      const { orgId, owner } = await newOrg();
      await orgs.updateOrgSettings({
        actorUid: owner.uid,
        orgId,
        membersCanPublish: true
      });
      expect(
        (await db.doc(`orgs/${orgId}`).get()).data().membersCanPublish
      ).toBe(true);
      await expectReason(
        orgs.updateOrgSettings({
          actorUid: owner.uid,
          orgId,
          membersCanPublish: 'yes'
        }),
        'invalid-setting'
      );
    });
  });

  describe('deleteOrg', () => {
    async function staffTeam() {
      const staff = await makeUser({ domain: '3dstreet.test' });
      await admin.auth().setCustomUserClaims(staff.uid, { admin: true });
      const { orgId } = await orgs.createOrg({
        name: `Org ${uniq()}`,
        plan: 'PRO',
        seats: 2,
        annualPriceUsd: 1200,
        domains: [],
        actorUid: staff.uid
      });
      return { orgId, staff };
    }

    it('deletes an empty team with its invitations, wallet, contract and staff links', async () => {
      const { orgId, staff } = await staffTeam();
      expect((await member(orgId, staff.uid)).isStaff).toBe(true);
      const customer = await makeUser();
      const inv = await invite(orgId, staff.uid, customer.email, 'owner');
      expect(inv.status).toBe('invited');

      await orgs.deleteOrg({ orgId });

      expect((await db.doc(`orgs/${orgId}`).get()).exists).toBe(false);
      expect(
        (await db.doc(`orgs/${orgId}/members/${staff.uid}`).get()).exists
      ).toBe(false);
      expect((await db.doc(`orgWallets/${orgId}`).get()).exists).toBe(false);
      expect((await db.doc(`orgContracts/${orgId}`).get()).exists).toBe(false);
      expect(
        (await db.doc(`orgInvitations/${inv.invitationId}`).get()).exists
      ).toBe(false);
      expect(await userOrgs(staff.uid)).not.toHaveProperty(orgId);
      const links = (await db.doc(`userOrgs/${staff.uid}`).get()).data();
      expect(links.activeOrgId).toBeUndefined();
    });

    it('refuses a team with customers, scenes or library assets', async () => {
      const withCustomer = await newOrg();
      await expectReason(
        orgs.deleteOrg({ orgId: withCustomer.orgId }),
        'team-has-members'
      );

      const withScene = await staffTeam();
      await db.collection('scenes').add({ orgId: withScene.orgId, title: 'x' });
      await expectReason(
        orgs.deleteOrg({ orgId: withScene.orgId }),
        'team-has-scenes'
      );

      const withAsset = await staffTeam();
      await db
        .collection(`orgs/${withAsset.orgId}/assets`)
        .add({ deleted: true });
      await expectReason(
        orgs.deleteOrg({ orgId: withAsset.orgId }),
        'team-has-assets'
      );
      expect((await db.doc(`orgs/${withAsset.orgId}`).get()).exists).toBe(true);

      await expectReason(orgs.deleteOrg({ orgId: 'nope' }), 'org-not-found');
    });
  });
});

/**
 * Organizations (teams, #1267 Phase 1): members, roles, seats and
 * invitations. Pure rules are in org-utils.js; see docs/orgs.md.
 *
 * Data (Admin SDK writes only; clients read through firestore.rules):
 *   orgs/{orgId}                 { name, plan, seats, status, domains[],
 *                                  siteLicense (true: no seat cap),
 *                                  storageLimitGb (null = per seat),
 *                                  memberEditScope (all|own),
 *                                  allowedAiModels (missing = all),
 *                                  createdAt, createdBy, updatedAt }
 *   orgs/{orgId}/members/{uid}   { uid, role, joinedAt, invitedBy,
 *                                  via: invitation|domain|staff, isStaff? }
 *                                  read by owners, admins and members
 *   orgs/{orgId}/contacts/{uid}  { uid, email, displayName }: kept apart
 *                                  so the rules can show them only to
 *                                  owners and admins, and to members when
 *                                  the org's membersSeeEmails is on
 *   orgInvitations/{id}          { orgId, orgName, email, role, status,
 *                                  invitedBy, inviterName, createdAt,
 *                                  expiresAt, lastSentAt, sendCount, ... }
 *   orgs/{orgId}/departed/{uid}  { uid, removedBy, at }: left or removed
 *   userOrgs/{uid}               { orgs: { [orgId]: role }, activeOrgId }
 *                                  — the user's orgs in one read
 *                                  (entitlement, UI) and their active team
 *
 * Every write that changes membership also updates userOrgs, in the same
 * transaction.
 */

const functions = require('firebase-functions/v1');
const admin = require('firebase-admin');
const { FieldValue, Timestamp } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');
const { assertAppCheck } = require('./app-check.js');
const { sendPostmarkEmail } = require('./email/postmark.js');
const { resolveEmailLocale } = require('./email/locale.js');
const EMAIL_TEMPLATES = require('./email/templates.js');
const { appBaseForProject } = require('./pass-code-utils.js');
const {
  ORG_PLANS,
  ORG_STATUSES,
  MEMBER_EDIT_SCOPES,
  MAX_INVITES_PER_CALL,
  takesSeat,
  memberEditScopeOf,
  isValidAllowedAiModels,
  normalizeEmail,
  isPlausibleEmail,
  emailDomain,
  domainSuffixes,
  normalizeOrgName,
  isValidOrgName,
  countSeatsUsed,
  hasFreeSeat,
  invitationState,
  roleChangeRefusal,
  removalRefusal,
  inviteRefusal,
  planFromMemberships,
  invitationExpiry
} = require('./org-utils.js');
const {
  budgetChange,
  isValidCap,
  siteLicenseMemberCap,
  isValidPrice,
  tokensForPrice,
  defaultMemberCap,
  defaultTeamStorageGb,
  MAX_ANNUAL_PRICE_USD
} = require('./wallet-utils.js');

const db = () => admin.firestore();
const orgRef = (orgId) => db().collection('orgs').doc(orgId);
const memberRef = (orgId, uid) => orgRef(orgId).collection('members').doc(uid);
const contactRef = (orgId, uid) => orgRef(orgId).collection('contacts').doc(uid);

/**
 * How a user is named where others in a team (or anyone) can read it, like
 * a team asset's "Added by": their public @username, never their email or
 * account name. Null when they have none yet.
 */
const publicNameOf = async (uid) => {
  try {
    const profile = await db().collection('socialProfile').doc(uid).get();
    const username = profile.exists ? profile.data().username : null;
    return username ? `@${username}` : null;
  } catch {
    return null;
  }
};
const departedRef = (orgId, uid) => orgRef(orgId).collection('departed').doc(uid);
const invitationRef = (id) => db().collection('orgInvitations').doc(id);
const userOrgsRef = (uid) => db().collection('userOrgs').doc(uid);

/** A refusal with a machine-readable reason (mapped to HttpsError below). */
class OrgError extends Error {
  constructor(reason) {
    super(reason);
    this.reason = reason;
  }
}

const REASON_TO_HTTPS = {
  'invalid-argument': ['invalid-argument', 'Invalid request.'],
  'invalid-name': ['invalid-argument', 'Invalid team name.'],
  'invalid-plan': ['invalid-argument', 'Invalid plan.'],
  'invalid-seats': ['invalid-argument', 'Invalid number of seats.'],
  'invalid-role': ['invalid-argument', 'Invalid role.'],
  'invalid-email': ['invalid-argument', 'Invalid email address.'],
  'invalid-setting': ['invalid-argument', 'Invalid team setting.'],
  'unknown-field': ['invalid-argument', 'Unknown team field. Allowed: name, plan, seats, status, domains, siteLicense, storageLimitGb.'],
  'invalid-price': ['invalid-argument', `Enter the annual price in whole US dollars, up to $${MAX_ANNUAL_PRICE_USD.toLocaleString('en-US')}.`],
  'over-price': ['invalid-argument', 'More tokens than the annual price buys at pack price. Raise the price to give more.'],
  'over-grant-cap': ['invalid-argument', 'At most 10,000 tokens per grant (MAX_TOKEN_GRANT).'],
  'site-license-terms': ['failed-precondition', 'A team with no seat limit needs a price and a storage limit (storageLimitGb).'],
  'staff-only': ['permission-denied', 'Staff only.'],
  'invalid-contract': ['invalid-argument', 'Invalid contract terms.'],
  'invalid-storage': ['invalid-argument', 'Invalid storage limit.'],
  'too-many': ['invalid-argument', 'Too many invitations at once.'],
  'org-not-found': ['not-found', 'Team not found.'],
  'not-member': ['permission-denied', 'You are not a member of this team.'],
  'not-manager': ['permission-denied', 'Only owners and managers can do this.'],
  'owner-only': ['permission-denied', 'Only owners can do this.'],
  'last-owner': ['failed-precondition', 'A team needs at least one owner.'],
  'no-seat-left': ['resource-exhausted', 'No seat left in this team.'],
  'org-inactive': ['failed-precondition', 'This team is inactive.'],
  'invitation-not-found': ['not-found', 'Invitation not found.'],
  'invitation-expired': ['failed-precondition', 'This invitation has expired.'],
  'invitation-closed': ['failed-precondition', 'This invitation is no longer valid.'],
  'wrong-account': ['permission-denied', 'This invitation was sent to another email address.'],
  'email-not-verified': ['permission-denied', 'Your email address is not verified.'],
  'member-not-found': ['not-found', 'Member not found.'],
  'team-has-members': ['failed-precondition', 'Remove the members first: only a team with no one but 3DStreet staff can be deleted.'],
  'team-has-scenes': ['failed-precondition', 'This team has scenes: only an empty team can be deleted.'],
  'team-has-assets': ['failed-precondition', 'This team has library assets (deleted ones count until they are purged): only an empty team can be deleted.'],
  // Team scenes and projects (team-scenes.js)
  'not-editor': ['permission-denied', 'Only owners, managers and members can do this.'],
  'own-only': ['permission-denied', 'In this team, members can only change what they created.'],
  'not-author': ['permission-denied', 'Only the author of a personal scene can move it.'],
  'copy-not-allowed': ['permission-denied', 'You can not copy this scene out of the team.'],
  'would-be-public': ['failed-precondition', 'Without Pro, the copy would be public.'],
  'scene-not-found': ['not-found', 'Scene not found.'],
  'project-not-found': ['not-found', 'Project not found.'],
  'scene-locked': ['failed-precondition', 'Someone else is editing this scene.'],
  'invalid-move': ['failed-precondition', 'A team scene can only move between projects of its team.'],
  // Team asset library (team-assets.js)
  'asset-not-found': ['not-found', 'Asset not found.'],
  'asset-type-mismatch': ['failed-precondition', 'The new file must be the same kind of asset.'],
  'asset-converting': ['failed-precondition', 'This splat is still being optimized. Try again when it is done.'],
  'team-storage-full': ['resource-exhausted', "The team library's storage is full."],
  // Bulk transfers (org-transfers.js)
  'approval-required': ['invalid-argument', 'A written approval reference is required to run a transfer.'],
  'user-not-found': ['not-found', 'Source user not found.'],
  'transfer-not-found': ['not-found', 'Transfer not found.'],
  'transfer-already-undone': ['failed-precondition', 'This transfer was already undone.']
};

const toHttpsError = (error) => {
  if (error instanceof OrgError) {
    const [code, message] = REASON_TO_HTTPS[error.reason] || ['internal', error.reason];
    // `reason` lets the client pick localized copy without parsing messages.
    return new functions.https.HttpsError(code, message, { reason: error.reason });
  }
  console.error('orgs: unexpected error', error);
  return new functions.https.HttpsError('internal', 'Something went wrong.');
};

/**
 * The userOrgs update for `uid` getting `role` in `orgId` (null = leaving).
 * `current` is their userOrgs data as read in the transaction. Also keeps
 * their active team (the team switcher, team-wallet.js) consistent: joining
 * a first team makes it active, unless they have picked a workspace (an
 * `activeOrgId` key, null = they picked Personal); after that only they
 * switch. Leaving the active team goes back to Personal. A role change keeps
 * it (a viewer's team pays nothing anyway).
 */
const userOrgsPatch = (orgId, role, current = {}) => {
  const patch = {
    orgs: { [orgId]: role === null ? FieldValue.delete() : role },
    updatedAt: FieldValue.serverTimestamp()
  };
  const isFirstTeam = Object.keys(current.orgs || {}).length === 0;
  if (role !== null && isFirstTeam && !('activeOrgId' in current)) patch.activeOrgId = orgId;
  // Deleted, not null: the user didn't pick Personal, so a later first team
  // can become active again.
  if (role === null && current.activeOrgId === orgId) patch.activeOrgId = FieldValue.delete();
  return patch;
};

const readUserOrgsData = async (tx, uid) => {
  const snapshot = await tx.get(userOrgsRef(uid));
  return snapshot.exists ? snapshot.data() : {};
};

/** The members and live invitations of an org, read in a transaction. */
const readSeatState = async (tx, orgId) => {
  const [members, invitations] = await Promise.all([
    tx.get(orgRef(orgId).collection('members')),
    tx.get(
      db()
        .collection('orgInvitations')
        .where('orgId', '==', orgId)
        .where('status', '==', 'pending')
    )
  ]);
  return {
    members: members.docs.map((d) => d.data()),
    invitations: invitations.docs.map((d) => ({ id: d.id, ...d.data() }))
  };
};

const ownerCount = (members) => members.filter((m) => m.role === 'owner').length;

const requireOrg = (snapshot) => {
  if (!snapshot.exists) throw new OrgError('org-not-found');
  return snapshot.data();
};

const requireActorRole = (snapshot) => {
  if (!snapshot.exists) throw new OrgError('not-member');
  return snapshot.data().role;
};

/** Name, email and staff status for a member doc, from Auth. */
const describeUser = async (uid) => {
  const user = await getAuth().getUser(uid);
  return {
    email: normalizeEmail(user.email),
    displayName: user.displayName || null,
    emailVerified: !!user.emailVerified,
    isStaff: user.customClaims?.admin === true
  };
};

/** Whether an email address belongs to a 3DStreet staff account (admin claim). */
const isStaffEmail = async (email) => {
  if (!isPlausibleEmail(email)) return false;
  const user = await getAuth()
    .getUserByEmail(email)
    .catch(() => null);
  return user?.customClaims?.admin === true;
};

// ---------------------------------------------------------------------------
// Staff: create and update orgs (Phase 1 orgs are set up by hand)
// ---------------------------------------------------------------------------

const validateOrgFields = ({ name, plan, seats, domains, status, siteLicense, storageLimitGb }) => {
  if (name !== undefined && !isValidOrgName(name)) throw new OrgError('invalid-name');
  if (plan !== undefined && !ORG_PLANS.includes(plan)) throw new OrgError('invalid-plan');
  if (seats !== undefined && !(Number.isInteger(seats) && seats >= 1 && seats <= 10000)) {
    throw new OrgError('invalid-seats');
  }
  if (domains !== undefined && !(Array.isArray(domains) && domains.every((d) => typeof d === 'string'))) {
    throw new OrgError('invalid-argument');
  }
  if (siteLicense !== undefined && typeof siteLicense !== 'boolean') throw new OrgError('invalid-argument');
  // null = the plan's storage per seat.
  if (
    storageLimitGb !== undefined &&
    storageLimitGb !== null &&
    !(Number.isInteger(storageLimitGb) && storageLimitGb >= 1 && storageLimitGb <= 1000000)
  ) {
    throw new OrgError('invalid-storage');
  }
  if (status !== undefined && !ORG_STATUSES.includes(status)) {
    throw new OrgError('invalid-argument');
  }
};

/**
 * A team's tokens from its annual price (wallet-utils.js): the monthly budget
 * (what the price buys unless lowered) and the per-member limit (a default
 * share unless given). Refuses a budget the price doesn't buy.
 */
const priceTerms = ({ plan, seats, annualPriceUsd, monthlyTokenBudget, memberMonthlyCap }) => {
  if (!isValidPrice(annualPriceUsd)) throw new OrgError('invalid-price');
  const bought = tokensForPrice(annualPriceUsd);
  const budget = monthlyTokenBudget ?? bought;
  if (!(Number.isInteger(budget) && budget >= 0)) throw new OrgError('invalid-argument');
  if (budget > bought) throw new OrgError('over-price');
  const cap = memberMonthlyCap === undefined ? defaultMemberCap(plan, seats, budget) : memberMonthlyCap;
  if (!isValidCap(cap) || (cap !== null && cap > budget)) throw new OrgError('invalid-argument');
  return { budget, cap };
};

const normalizeDomains = (domains = []) => [
  ...new Set(domains.map((d) => d.trim().toLowerCase().replace(/^@/, '')).filter(Boolean))
];

/**
 * Create an org. Its first owner is added right away when `ownerEmail`
 * already has an account, otherwise invited by email. When `ownerEmail` is
 * left blank, `actorUid` (the creating admin, a free staff seat) is added as
 * the initial owner so the team always has an owner while being set up.
 *
 * Price-first (docs/team-wallet.md#price): `annualPriceUsd` is required and
 * sets the token budget; `seats` null is no seat limit (stored as a site
 * license). The budget, per-member limit and storage default from the price
 * and seats when null or omitted (the callable client sends omitted values as
 * null; a null per-member limit there means "default", not "no limit").
 */
async function createOrg({
  name,
  plan,
  seats = null,
  domains = [],
  annualPriceUsd,
  monthlyTokenBudget = null,
  memberMonthlyCap = null,
  storageLimitGb = null,
  ownerEmail,
  actorUid
}) {
  const isSite = seats === null;
  const storage = storageLimitGb ?? defaultTeamStorageGb(plan, seats);
  validateOrgFields({
    name,
    plan,
    seats: isSite ? undefined : seats,
    domains,
    siteLicense: isSite,
    storageLimitGb: storage
  });
  const { budget, cap } = priceTerms({
    plan,
    seats,
    annualPriceUsd,
    monthlyTokenBudget,
    memberMonthlyCap: memberMonthlyCap ?? undefined
  });
  const email = normalizeEmail(ownerEmail);
  if (email ? !isPlausibleEmail(email) : !actorUid) throw new OrgError('invalid-email');

  const ref = db().collection('orgs').doc();
  // The team's AI token wallet (#1267 Phase 3, team-wallet.js); staff can
  // change the price and budget with orgUpdateWallet. Set by the price, so
  // custom: seat and plan changes never move it (budgetChange).
  await db()
    .collection('orgWallets')
    .doc(ref.id)
    .set({
      genToken: 0,
      monthlyTokenBudget: budget,
      customBudget: true,
      memberMonthlyCap: cap,
      lastRefill: null,
      updatedAt: FieldValue.serverTimestamp()
    });
  await ref.set({
    name: normalizeOrgName(name),
    plan,
    seats: isSite ? null : seats,
    siteLicense: isSite,
    storageLimitGb: storage,
    status: 'active',
    domains: normalizeDomains(domains),
    createdAt: FieldValue.serverTimestamp(),
    createdBy: actorUid || null,
    updatedAt: FieldValue.serverTimestamp()
  });
  await db().collection('orgContracts').doc(ref.id).set({ annualPriceUsd }, { merge: true });

  if (!email) {
    await addMember({ orgId: ref.id, uid: actorUid, role: 'owner', via: 'staff', invitedBy: actorUid });
    return { orgId: ref.id, owner: 'added' };
  }
  const owner = await getAuth()
    .getUserByEmail(email)
    .catch(() => null);
  if (owner) {
    await addMember({ orgId: ref.id, uid: owner.uid, role: 'owner', via: 'staff', invitedBy: actorUid });
    return { orgId: ref.id, owner: 'added' };
  }
  const [result] = await createInvitations({
    orgId: ref.id,
    actorUid: actorUid || null,
    inviterName: '3DStreet',
    invites: [{ email, role: 'owner' }],
    skipActorCheck: true
  });
  return { orgId: ref.id, owner: 'invited', invitation: result };
}

/**
 * Staff update: name, plan, seats, status, domains, siteLicense,
 * storageLimitGb. A site license needs a custom token budget
 * (orgUpdateWallet) and a storage limit first or in the same call; going back
 * to seats needs a seat count.
 */
async function updateOrg({ orgId, patch = {} }) {
  const allowed = ['name', 'plan', 'seats', 'status', 'domains', 'siteLicense', 'storageLimitGb'];
  // Never report success for a field that isn't saved.
  if (Object.keys(patch).some((key) => !allowed.includes(key))) throw new OrgError('unknown-field');
  const fields = Object.fromEntries(
    Object.entries(patch).filter(([key]) => allowed.includes(key))
  );
  validateOrgFields(fields);
  if (fields.name !== undefined) fields.name = normalizeOrgName(fields.name);
  if (fields.domains !== undefined) fields.domains = normalizeDomains(fields.domains);
  const walletRef = db().collection('orgWallets').doc(orgId);
  const change = await db().runTransaction(async (tx) => {
    const org = requireOrg(await tx.get(orgRef(orgId)));
    const wallet = await tx.get(walletRef);
    const next = { ...org, ...fields };
    if (next.siteLicense) {
      if (!next.storageLimitGb || !wallet.data()?.customBudget) throw new OrgError('site-license-terms');
    } else {
      // Back from a site license created without seats.
      validateOrgFields({ seats: next.seats });
    }
    tx.update(orgRef(orgId), { ...fields, updatedAt: FieldValue.serverTimestamp() });
    // Becoming a site license: a member limit unless the team has one.
    if (next.siteLicense && !org.siteLicense && wallet.data().memberMonthlyCap == null) {
      tx.set(
        walletRef,
        { memberMonthlyCap: siteLicenseMemberCap(next.plan), updatedAt: FieldValue.serverTimestamp() },
        { merge: true }
      );
    }
    if (fields.plan === undefined && fields.seats === undefined) return null;
    const result = budgetChange({
      wallet: wallet.exists ? wallet.data() : {},
      plan: next.plan,
      seats: next.seats
    });
    if (!result) return null;
    tx.set(
      walletRef,
      {
        monthlyTokenBudget: result.budget,
        ...(result.addNow > 0 && { genToken: FieldValue.increment(result.addNow) }),
        updatedAt: FieldValue.serverTimestamp()
      },
      { merge: true }
    );
    if (result.addNow > 0) {
      tx.set(db().collection('tokenLog').doc(), {
        orgId,
        userId: null,
        type: 'refill',
        tokenCost: result.addNow,
        source: 'org-budget-increase',
        createdAt: FieldValue.serverTimestamp()
      });
    }
    return result;
  });
  if (change) {
    return { orgId, ...fields, monthlyTokenBudget: change.budget, tokensAdded: change.addNow };
  }
  return { orgId, ...fields };
}

/**
 * Add a member directly (staff, domain auto-join). Idempotent: returns
 * whether they were added now. A domain join never re-adds someone who left
 * or was removed.
 */
async function addMember({ orgId, uid, role, via, invitedBy = null }) {
  const who = await describeUser(uid);
  return db().runTransaction(async (tx) => {
    const org = requireOrg(await tx.get(orgRef(orgId)));
    const existing = await tx.get(memberRef(orgId, uid));
    if (existing.exists) return false;
    if (via === 'domain' && (await tx.get(departedRef(orgId, uid))).exists) {
      throw new OrgError('departed');
    }
    const current = await readUserOrgsData(tx, uid);
    // 3DStreet staff take no customer seat.
    if (takesSeat(role) && !who.isStaff && !org.siteLicense) {
      const state = await readSeatState(tx, orgId);
      if (!hasFreeSeat(org, state)) throw new OrgError('no-seat-left');
    }
    tx.set(memberRef(orgId, uid), {
      uid,
      role,
      ...(who.isStaff && { isStaff: true }),
      joinedAt: FieldValue.serverTimestamp(),
      invitedBy,
      via
    });
    tx.set(contactRef(orgId, uid), { uid, email: who.email, displayName: who.displayName });
    tx.set(userOrgsRef(uid), userOrgsPatch(orgId, role, current), { merge: true });
    tx.delete(departedRef(orgId, uid));
    return true;
  });
}

// ---------------------------------------------------------------------------
// Invitations
// ---------------------------------------------------------------------------


/**
 * Email an invitation. The invitee's language when they have an account,
 * else the inviter's. Best-effort: returns whether it was sent.
 */
async function sendInvitationEmail(id, invitation) {
  try {
    const invitee = await getAuth()
      .getUserByEmail(invitation.email)
      .catch(() => null);
    const localeUid = invitee ? invitee.uid : invitation.invitedBy;
    const locale = localeUid ? await resolveEmailLocale(db(), localeUid) : null;
    const t = EMAIL_TEMPLATES.orgInvitation;
    const data = {
      orgName: invitation.orgName,
      inviterName: invitation.inviterName,
      role: invitation.role,
      expiresAtMs: invitation.expiresAt.toMillis(),
      // Staging invitations open the staging app.
      appBase: appBaseForProject(process.env.GCLOUD_PROJECT),
      invitationId: id
    };
    const name = invitee ? invitee.displayName : null;
    await sendPostmarkEmail(
      invitation.email,
      t.getSubject(name, data, locale),
      t.getHtmlBody(name, data, locale),
      t.getTextBody(name, data, locale)
    );
    return true;
  } catch (error) {
    console.error(`orgInvitation email for ${id} failed:`, error);
    return false;
  }
}

/**
 * Invite people to an org. One result per requested email:
 * { email, status: 'invited' | 'already-member' | 'already-invited' |
 *   'invalid-email' | 'no-seat-left', invitationId?, emailSent? }.
 * Seats are reserved in one transaction for the whole batch.
 */
async function createInvitations({ orgId, actorUid, inviterName, invites, skipActorCheck = false }) {
  if (!Array.isArray(invites) || invites.length === 0) throw new OrgError('invalid-argument');
  if (invites.length > MAX_INVITES_PER_CALL) throw new OrgError('too-many');

  const uniqueEmails = [
    ...new Set(invites.map((inv) => normalizeEmail(inv && inv.email)).filter(isPlausibleEmail))
  ];
  const staffFlags = await Promise.all(uniqueEmails.map((email) => isStaffEmail(email)));
  const staffEmails = new Set(uniqueEmails.filter((_, i) => staffFlags[i]));

  const created = [];
  const results = await db().runTransaction(async (tx) => {
    const org = requireOrg(await tx.get(orgRef(orgId)));
    if (org.status !== 'active') throw new OrgError('org-inactive');
    let actorRole = 'owner';
    if (!skipActorCheck) actorRole = requireActorRole(await tx.get(memberRef(orgId, actorUid)));
    const state = await readSeatState(tx, orgId);
    const contacts = await tx.get(orgRef(orgId).collection('contacts'));
    const memberEmails = new Set(contacts.docs.map((d) => d.data().email));
    const pendingEmails = new Set(
      state.invitations.filter((inv) => invitationState(inv) === 'pending').map((inv) => inv.email)
    );
    let seatsUsed = countSeatsUsed(state);
    const out = [];
    for (const invite of invites) {
      const email = normalizeEmail(invite && invite.email);
      const role = invite && invite.role;
      const isStaff = staffEmails.has(email);
      const refusal = inviteRefusal({ actorRole, role });
      if (refusal) throw new OrgError(refusal);
      if (!isPlausibleEmail(email)) {
        out.push({ email, status: 'invalid-email' });
      } else if (memberEmails.has(email)) {
        out.push({ email, status: 'already-member' });
      } else if (pendingEmails.has(email)) {
        out.push({ email, status: 'already-invited' });
      } else if (!org.siteLicense && !isStaff && takesSeat(role) && seatsUsed >= org.seats) {
        out.push({ email, status: 'no-seat-left' });
      } else {
        const ref = db().collection('orgInvitations').doc();
        const invitation = {
          orgId,
          orgName: org.name,
          email,
          role,
          status: 'pending',
          invitedBy: actorUid,
          inviterName,
          createdAt: Timestamp.now(),
          expiresAt: Timestamp.fromMillis(invitationExpiry()),
          lastSentAt: Timestamp.now(),
          sendCount: 1,
          byStaff: skipActorCheck,
          ...(isStaff && { isStaff: true })
        };
        tx.set(ref, invitation);
        created.push({ id: ref.id, invitation });
        pendingEmails.add(email);
        if (takesSeat(role) && !isStaff) seatsUsed++;
        out.push({ email, status: 'invited', invitationId: ref.id });
      }
    }
    return out;
  });

  // Emails go out after the commit, so a failed send never loses the
  // invitation: the manager can resend it.
  for (const { id, invitation } of created) {
    const sent = await sendInvitationEmail(id, invitation);
    const result = results.find((r) => r.invitationId === id);
    if (result) result.emailSent = sent;
  }
  return results;
}

/** Re-send an invitation and give it a fresh expiry. */
async function resendInvitation({ actorUid, invitationId }) {
  const invitation = await db().runTransaction(async (tx) => {
    const snapshot = await tx.get(invitationRef(invitationId));
    if (!snapshot.exists) throw new OrgError('invitation-not-found');
    const inv = snapshot.data();
    const actorRole = requireActorRole(await tx.get(memberRef(inv.orgId, actorUid)));
    const refusal = inviteRefusal({ actorRole, role: inv.role });
    if (refusal) throw new OrgError(refusal);
    const state = invitationState(inv);
    if (state !== 'pending' && state !== 'expired') throw new OrgError('invitation-closed');
    if (state === 'expired' && takesSeat(inv.role) && !inv.isStaff) {
      // An expired invitation gave its seat back: take one again.
      const org = requireOrg(await tx.get(orgRef(inv.orgId)));
      if (!org.siteLicense && !hasFreeSeat(org, await readSeatState(tx, inv.orgId))) {
        throw new OrgError('no-seat-left');
      }
    }
    const update = {
      expiresAt: Timestamp.fromMillis(invitationExpiry()),
      lastSentAt: Timestamp.now(),
      sendCount: (inv.sendCount || 1) + 1
    };
    tx.update(invitationRef(invitationId), update);
    return { ...inv, ...update };
  });
  const emailSent = await sendInvitationEmail(invitationId, invitation);
  return { invitationId, emailSent };
}

async function revokeInvitation({ actorUid, invitationId }) {
  await db().runTransaction(async (tx) => {
    const snapshot = await tx.get(invitationRef(invitationId));
    if (!snapshot.exists) throw new OrgError('invitation-not-found');
    const inv = snapshot.data();
    const actorRole = requireActorRole(await tx.get(memberRef(inv.orgId, actorUid)));
    const refusal = inviteRefusal({ actorRole, role: inv.role });
    if (refusal) throw new OrgError(refusal);
    if (inv.status !== 'pending') throw new OrgError('invitation-closed');
    tx.update(invitationRef(invitationId), {
      status: 'revoked',
      respondedAt: FieldValue.serverTimestamp(),
      revokedBy: actorUid
    });
  });
  return { invitationId };
}

/**
 * The invitee's checks, shared by accept and decline: the invitation is
 * pending and was sent to this account's verified email.
 */
const checkInvitee = (inv, who) => {
  const state = invitationState(inv);
  if (state === 'expired') throw new OrgError('invitation-expired');
  if (state !== 'pending') throw new OrgError('invitation-closed');
  if (inv.email !== who.email) throw new OrgError('wrong-account');
  if (!who.emailVerified) throw new OrgError('email-not-verified');
};

async function acceptInvitation({ uid, invitationId }) {
  const who = await describeUser(uid);
  return db().runTransaction(async (tx) => {
    const snapshot = await tx.get(invitationRef(invitationId));
    if (!snapshot.exists) throw new OrgError('invitation-not-found');
    const inv = snapshot.data();
    checkInvitee(inv, who);
    const org = requireOrg(await tx.get(orgRef(inv.orgId)));
    if (org.status !== 'active') throw new OrgError('org-inactive');
    const existing = await tx.get(memberRef(inv.orgId, uid));
    const current = await readUserOrgsData(tx, uid);
    if (!existing.exists) {
      if (takesSeat(inv.role) && !who.isStaff && !org.siteLicense) {
        // This invitation already holds a seat, unless the seat count was
        // lowered since: count everyone else, then check one more fits.
        const state = await readSeatState(tx, inv.orgId);
        const others = {
          members: state.members,
          invitations: state.invitations.filter((i) => i.id !== invitationId)
        };
        if (!hasFreeSeat(org, others)) throw new OrgError('no-seat-left');
      }
      tx.set(memberRef(inv.orgId, uid), {
        uid,
        role: inv.role,
        ...(who.isStaff && { isStaff: true }),
        joinedAt: FieldValue.serverTimestamp(),
        invitedBy: inv.invitedBy || null,
        via: 'invitation'
      });
      tx.set(contactRef(inv.orgId, uid), {
        uid,
        email: who.email,
        displayName: who.displayName
      });
      tx.set(userOrgsRef(uid), userOrgsPatch(inv.orgId, inv.role, current), {
        merge: true
      });
      tx.delete(departedRef(inv.orgId, uid));
    }
    tx.update(invitationRef(invitationId), {
      status: 'accepted',
      respondedAt: FieldValue.serverTimestamp(),
      acceptedBy: uid
    });
    return {
      orgId: inv.orgId,
      orgName: org.name,
      role: existing.exists ? existing.data().role : inv.role,
      alreadyMember: existing.exists
    };
  });
}

async function declineInvitation({ uid, invitationId }) {
  const who = await describeUser(uid);
  await db().runTransaction(async (tx) => {
    const snapshot = await tx.get(invitationRef(invitationId));
    if (!snapshot.exists) throw new OrgError('invitation-not-found');
    checkInvitee(snapshot.data(), who);
    tx.update(invitationRef(invitationId), {
      status: 'declined',
      respondedAt: FieldValue.serverTimestamp()
    });
  });
  return { invitationId };
}

// ---------------------------------------------------------------------------
// Members
// ---------------------------------------------------------------------------

async function changeMemberRole({ actorUid, orgId, targetUid, role }) {
  const authStaff = (await describeUser(targetUid).catch(() => null))?.isStaff === true;
  await db().runTransaction(async (tx) => {
    const org = requireOrg(await tx.get(orgRef(orgId)));
    const actorRole = requireActorRole(await tx.get(memberRef(orgId, actorUid)));
    const target = await tx.get(memberRef(orgId, targetUid));
    if (!target.exists) throw new OrgError('member-not-found');
    const targetRole = target.data().role;
    if (targetRole === role) return;
    const isStaff = authStaff || target.data().isStaff === true;
    const current = await readUserOrgsData(tx, targetUid);
    const state = await readSeatState(tx, orgId);
    const refusal = roleChangeRefusal({
      actorRole,
      targetRole,
      newRole: role,
      ownerCount: ownerCount(state.members)
    });
    if (refusal) throw new OrgError(refusal);
    // A viewer moving to a seat role needs a free seat (3DStreet staff take none).
    if (!isStaff && !takesSeat(targetRole) && takesSeat(role) && !hasFreeSeat(org, state)) {
      throw new OrgError('no-seat-left');
    }
    tx.update(memberRef(orgId, targetUid), { role, ...(isStaff && { isStaff: true }) });
    tx.set(userOrgsRef(targetUid), userOrgsPatch(orgId, role, current), {
      merge: true
    });
  });
  return { orgId, uid: targetUid, role };
}

/** Remove a member, or leave (actor === target). */
async function removeMember({ actorUid, orgId, targetUid }) {
  await db().runTransaction(async (tx) => {
    requireOrg(await tx.get(orgRef(orgId)));
    const actorRole = requireActorRole(await tx.get(memberRef(orgId, actorUid)));
    const target = await tx.get(memberRef(orgId, targetUid));
    if (!target.exists) throw new OrgError('member-not-found');
    const current = await readUserOrgsData(tx, targetUid);
    const state = await readSeatState(tx, orgId);
    const refusal = removalRefusal({
      actorUid,
      actorRole,
      targetUid,
      targetRole: target.data().role,
      ownerCount: ownerCount(state.members)
    });
    if (refusal) throw new OrgError(refusal);
    tx.delete(memberRef(orgId, targetUid));
    tx.delete(contactRef(orgId, targetUid));
    // Domain auto-join skips them until they accept an invitation.
    tx.set(departedRef(orgId, targetUid), {
      uid: targetUid,
      removedBy: actorUid,
      at: FieldValue.serverTimestamp()
    });
    tx.set(userOrgsRef(targetUid), userOrgsPatch(orgId, null, current), {
      merge: true
    });
  });
  return { orgId, uid: targetUid };
}

async function renameOrg({ actorUid, orgId, name }) {
  if (!isValidOrgName(name)) throw new OrgError('invalid-name');
  const normalized = normalizeOrgName(name);
  await db().runTransaction(async (tx) => {
    requireOrg(await tx.get(orgRef(orgId)));
    const actorRole = requireActorRole(await tx.get(memberRef(orgId, actorUid)));
    if (!['owner', 'admin'].includes(actorRole)) throw new OrgError('not-manager');
    tx.update(orgRef(orgId), { name: normalized, updatedAt: FieldValue.serverTimestamp() });
  });
  return { orgId, name: normalized };
}

/**
 * Owners and admins set what members may edit (`memberEditScope`),
 * whether they may copy scenes to Personal, and whether members see each
 * other's email addresses (`membersSeeEmails`), and whether members may make
 * team scenes public or unlisted (`membersCanPublish`), and which AI models
 * the team's seats may use (`allowedAiModels`, ai-model-policy.js). The domains stay staff-set
 * (orgUpdate): staff verify them.
 */
async function updateOrgSettings({
  actorUid,
  orgId,
  memberEditScope,
  memberCopyToPersonal,
  membersSeeEmails,
  membersCanPublish,
  allowedAiModels
}) {
  const fields = {};
  if (memberEditScope !== undefined) {
    if (!MEMBER_EDIT_SCOPES.includes(memberEditScope)) throw new OrgError('invalid-setting');
    fields.memberEditScope = memberEditScope;
  }
  if (memberCopyToPersonal !== undefined) {
    if (typeof memberCopyToPersonal !== 'boolean') throw new OrgError('invalid-setting');
    fields.memberCopyToPersonal = memberCopyToPersonal;
  }
  // Off (missing) by default: members see each other's @usernames only.
  if (membersSeeEmails !== undefined) {
    if (typeof membersSeeEmails !== 'boolean') throw new OrgError('invalid-setting');
    fields.membersSeeEmails = membersSeeEmails;
  }
  // Off (missing) by default: only owners and admins publish team scenes.
  if (membersCanPublish !== undefined) {
    if (typeof membersCanPublish !== 'boolean') throw new OrgError('invalid-setting');
    fields.membersCanPublish = membersCanPublish;
  }
  // Missing by default: every model. Once set, a model not in it is off, so
  // one added later starts off.
  if (allowedAiModels !== undefined) {
    if (!isValidAllowedAiModels(allowedAiModels)) throw new OrgError('invalid-setting');
    fields.allowedAiModels = [...new Set(allowedAiModels)];
  }
  if (typeof orgId !== 'string' || !orgId || !Object.keys(fields).length) {
    throw new OrgError('invalid-argument');
  }
  await db().runTransaction(async (tx) => {
    requireOrg(await tx.get(orgRef(orgId)));
    const actorRole = requireActorRole(await tx.get(memberRef(orgId, actorUid)));
    if (!['owner', 'admin'].includes(actorRole)) throw new OrgError('not-manager');
    tx.update(orgRef(orgId), { ...fields, updatedAt: FieldValue.serverTimestamp() });
  });
  return { orgId, ...fields };
}

// ---------------------------------------------------------------------------
// Domain auto-join and entitlement
// ---------------------------------------------------------------------------

/**
 * Deletes an empty team (staff, #admin/teams): one with no members but
 * 3DStreet staff, no scenes and no library assets, e.g. a test team or one
 * created twice. Removes the team and its subcollections, its invitations,
 * wallet and contract, and the staff members' userOrgs entries (an active
 * team goes back to Personal). Anything with content stays: inactivate it.
 */
async function deleteOrg({ orgId }) {
  if (typeof orgId !== 'string' || !orgId) throw new OrgError('org-not-found');
  const ref = orgRef(orgId);
  requireOrg(await ref.get());
  const members = (await ref.collection('members').get()).docs.map((d) => d.data());
  if (members.some((m) => m.isStaff !== true)) throw new OrgError('team-has-members');
  const [scenes, assets] = await Promise.all([
    db().collection('scenes').where('orgId', '==', orgId).limit(1).get(),
    ref.collection('assets').limit(1).get()
  ]);
  if (!scenes.empty) throw new OrgError('team-has-scenes');
  if (!assets.empty) throw new OrgError('team-has-assets');

  const invitations = await db().collection('orgInvitations').where('orgId', '==', orgId).get();
  await db().runTransaction(async (tx) => {
    const current = await Promise.all(members.map((m) => readUserOrgsData(tx, m.uid)));
    members.forEach((m, i) =>
      tx.set(userOrgsRef(m.uid), userOrgsPatch(orgId, null, current[i]), { merge: true })
    );
    for (const inv of invitations.docs) tx.delete(inv.ref);
    tx.delete(db().collection('orgContracts').doc(orgId));
  });
  await db().recursiveDelete(db().collection('orgWallets').doc(orgId));
  await db().recursiveDelete(ref);
  return { orgId };
}

/**
 * Join the active orgs that claim the user's verified email domain or a
 * parent of it (cs.univ.edu joins a team on univ.edu), as a member while
 * seats last (always, with a site license), except one they left or were
 * removed from. Replaces the ALLOWED_PRO_TEAM_DOMAINS secret for the
 * customers moved into orgs. Returns the orgIds joined.
 */
async function autoJoinDomainOrgs(uid) {
  const who = await describeUser(uid);
  const suffixes = domainSuffixes(emailDomain(who.email));
  if (!suffixes.length || !who.emailVerified) return [];
  const orgs = await db()
    .collection('orgs')
    .where('domains', 'array-contains-any', suffixes)
    .where('status', '==', 'active')
    .get();
  const joined = [];
  for (const doc of orgs.docs) {
    const [existing, departed] = await Promise.all([
      memberRef(doc.id, uid).get(),
      departedRef(doc.id, uid).get()
    ]);
    if (existing.exists || departed.exists) continue;
    try {
      const added = await addMember({
        orgId: doc.id,
        uid,
        role: 'member',
        via: 'domain'
      });
      // Not added: a concurrent call did, and reports it.
      if (added) joined.push(doc.id);
    } catch (error) {
      // No seat left: the org's managers can free one or ask for more.
      if (!(error instanceof OrgError)) throw error;
      console.warn(`autoJoinDomainOrgs: ${uid} not added to ${doc.id}: ${error.reason}`);
    }
  }
  return joined;
}

/**
 * The user's orgs: [{ orgId, role, name, plan, status, memberEditScope,
 * memberCopyToPersonal, membersCanPublish, allowedAiModels (null = all),
 * isStaff }]. Reads userOrgs, then each org doc and
 * the user's member entry (isStaff: there as 3DStreet staff, so the team
 * pays their AI only while it's their active team, team-wallet.js).
 */
async function readUserOrgs(uid) {
  const snapshot = await userOrgsRef(uid).get();
  const roles = (snapshot.exists && snapshot.data().orgs) || {};
  const entries = Object.entries(roles);
  const [docs, members] = await Promise.all([
    Promise.all(entries.map(([orgId]) => orgRef(orgId).get())),
    Promise.all(entries.map(([orgId]) => memberRef(orgId, uid).get()))
  ]);
  return entries
    .map(([orgId, role], i) =>
      docs[i].exists
        ? {
            orgId,
            role,
            name: docs[i].data().name,
            plan: docs[i].data().plan,
            status: docs[i].data().status,
            memberEditScope: memberEditScopeOf(docs[i].data()),
            memberCopyToPersonal: docs[i].data().memberCopyToPersonal === true,
            membersCanPublish: docs[i].data().membersCanPublish === true,
            allowedAiModels: docs[i].data().allowedAiModels || null,
            isStaff: members[i].exists && members[i].data().isStaff === true
          }
        : null
    )
    .filter(Boolean);
}

/**
 * The plan the user gets from their orgs ('MAX' | 'PRO' | null). A read
 * failure resolves to null: org Pro fails closed, like the pass.
 */
async function readOrgPlan(uid) {
  try {
    const orgs = await readUserOrgs(uid);
    return planFromMemberships(orgs.map((o) => ({ role: o.role, org: o })));
  } catch (error) {
    console.error(`readOrgPlan failed for ${uid}:`, error);
    return null;
  }
}

// ---------------------------------------------------------------------------
// Callables
// ---------------------------------------------------------------------------

const requireAuth = (context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'Sign in first.');
  }
  assertAppCheck(context);
  return context.auth.uid;
};

const requireStaff = (context) => {
  const uid = requireAuth(context);
  if (context.auth.token.admin !== true) {
    throw new functions.https.HttpsError('permission-denied', 'Staff only.');
  }
  return uid;
};

const callable = (handler, { secrets = [], timeoutSeconds } = {}) =>
  functions
    .runWith({ secrets, ...(timeoutSeconds && { timeoutSeconds }) })
    .https.onCall(async (data, context) => {
      try {
        return await handler(data || {}, context);
      } catch (error) {
        if (error instanceof functions.https.HttpsError) throw error;
        throw toHttpsError(error);
      }
    });

const inviterNameFor = async (uid) => {
  try {
    const user = await getAuth().getUser(uid);
    return user.displayName || user.email || null;
  } catch {
    return null;
  }
};

const orgCreate = callable(
  (data, context) =>
    createOrg({ ...data, actorUid: requireStaff(context) }),
  { secrets: ['POSTMARK_API_KEY'] }
);

const orgUpdate = callable((data, context) => {
  requireStaff(context);
  return updateOrg({ orgId: data.orgId, patch: data.patch });
});

const orgDelete = callable((data, context) => {
  requireStaff(context);
  return deleteOrg({ orgId: data.orgId });
});

const orgRename = callable((data, context) =>
  renameOrg({ actorUid: requireAuth(context), orgId: data.orgId, name: data.name })
);

const orgUpdateSettings = callable((data, context) =>
  updateOrgSettings({
    actorUid: requireAuth(context),
    orgId: data.orgId,
    memberEditScope: data.memberEditScope,
    memberCopyToPersonal: data.memberCopyToPersonal,
    membersSeeEmails: data.membersSeeEmails,
    membersCanPublish: data.membersCanPublish,
    allowedAiModels: data.allowedAiModels
  })
);

const orgInvite = callable(
  async (data, context) => {
    const actorUid = requireAuth(context);
    return {
      results: await createInvitations({
        orgId: data.orgId,
        actorUid,
        inviterName: await inviterNameFor(actorUid),
        invites: data.invites
      })
    };
  },
  { secrets: ['POSTMARK_API_KEY'] }
);

const orgResendInvitation = callable(
  (data, context) =>
    resendInvitation({ actorUid: requireAuth(context), invitationId: data.invitationId }),
  { secrets: ['POSTMARK_API_KEY'] }
);

const orgRevokeInvitation = callable((data, context) =>
  revokeInvitation({ actorUid: requireAuth(context), invitationId: data.invitationId })
);

const orgAcceptInvitation = callable((data, context) =>
  acceptInvitation({ uid: requireAuth(context), invitationId: data.invitationId })
);

const orgDeclineInvitation = callable((data, context) =>
  declineInvitation({ uid: requireAuth(context), invitationId: data.invitationId })
);

const orgChangeRole = callable((data, context) =>
  changeMemberRole({
    actorUid: requireAuth(context),
    orgId: data.orgId,
    targetUid: data.uid,
    role: data.role
  })
);

const orgRemoveMember = callable((data, context) =>
  removeMember({ actorUid: requireAuth(context), orgId: data.orgId, targetUid: data.uid })
);

module.exports = {
  priceTerms,
  OrgError,
  callable,
  requireAuth,
  publicNameOf,
  createOrg,
  updateOrg,
  addMember,
  createInvitations,
  resendInvitation,
  revokeInvitation,
  acceptInvitation,
  declineInvitation,
  changeMemberRole,
  removeMember,
  renameOrg,
  updateOrgSettings,
  deleteOrg,
  autoJoinDomainOrgs,
  readUserOrgs,
  readOrgPlan,
  orgCreate,
  orgUpdate,
  orgDelete,
  orgRename,
  orgUpdateSettings,
  orgInvite,
  orgResendInvitation,
  orgRevokeInvitation,
  orgAcceptInvitation,
  orgDeclineInvitation,
  orgChangeRole,
  orgRemoveMember
};

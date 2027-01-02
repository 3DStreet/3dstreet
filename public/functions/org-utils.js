/**
 * Organizations (teams, #1267 Phase 1) — the pure rules, no Firebase.
 * The Firestore side and the callables are in orgs.js; see docs/orgs.md.
 *
 * Roles, from most to least powerful:
 *   owner  — everything, including billing-level changes; an org always keeps
 *            at least one owner
 *   admin  — manages members and invitations, renames the org; can't touch
 *            owners or make owners
 *   member — uses the org's plan (Pro or Max) and, from Phase 2, edits its
 *            scenes
 *   viewer — read-only from Phase 2; takes no seat and gets no plan
 */

const ROLES = ['owner', 'admin', 'member', 'viewer'];
const MANAGER_ROLES = ['owner', 'admin'];
// Roles that take a paid seat and get the org's plan.
const SEAT_ROLES = ['owner', 'admin', 'member'];
const ORG_PLANS = ['PRO', 'MAX'];
// active: in good standing; inactive: read-only until renewed (docs/orgs.md).
const ORG_STATUSES = ['active', 'inactive'];

// What members (not owners or admins) may edit (Kieran's review, docs/orgs.md):
// 'all' team scenes and library assets, or only the 'own' ones they created
// or added. Missing on an org = 'all'.
const MEMBER_EDIT_SCOPES = ['all', 'own'];
const DEFAULT_MEMBER_EDIT_SCOPE = 'all';

const INVITATION_TTL_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_ORG_NAME_LENGTH = 80;
const MAX_INVITES_PER_CALL = 50;

const isRole = (role) => ROLES.includes(role);
const canManageOrg = (role) => MANAGER_ROLES.includes(role);
const takesSeat = (role) => SEAT_ROLES.includes(role);

const memberEditScopeOf = (org) =>
  MEMBER_EDIT_SCOPES.includes(org?.memberEditScope)
    ? org.memberEditScope
    : DEFAULT_MEMBER_EDIT_SCOPE;

/**
 * Can `role` edit a team scene or library asset that `creatorUid` created
 * (or added), in an org whose settings are `org`? Owners and admins edit
 * everything; members everything or only their own; viewers nothing.
 */
const canEditTeamItem = ({ role, org, creatorUid, uid }) =>
  canManageOrg(role) ||
  (role === 'member' &&
    (memberEditScopeOf(org) === 'all' || (!!uid && creatorUid === uid)));

/**
 * Who may open a team scene beyond the team (public or unlisted): owners
 * and admins; members only when the team allows it (`membersCanPublish`,
 * off by default).
 */
const mayPublishTeamScene = (role, org) =>
  canManageOrg(role) ||
  (role === 'member' && !!org && org.membersCanPublish === true);

// A team's AI model list (`allowedAiModels`): model ids as in
// src/shared/constants/aiModels.js. Ids this deploy doesn't know are fine.
const MAX_ALLOWED_AI_MODELS = 200;
const AI_MODEL_ID_PATTERN = /^[a-z0-9][a-z0-9._/-]{0,79}$/i;
const isValidAllowedAiModels = (ids) =>
  Array.isArray(ids) &&
  ids.length <= MAX_ALLOWED_AI_MODELS &&
  ids.every((id) => typeof id === 'string' && AI_MODEL_ID_PATTERN.test(id));

/**
 * The AI models a user may use (#2370): null for all of them, else the ids
 * that every team restricting them allows. Those are the active teams where
 * they hold a seat, whichever one they work in, so switching team or to
 * Personal changes nothing. A team they're in as 3DStreet staff counts only
 * while it's their active team, as for who pays (resolveBillingOrg).
 * Mirrored in src/shared/utils/aiModelPolicy.js.
 * @param {Array<{ orgId, role, status, isStaff, allowedAiModels }>} orgs
 */
const allowedAiModelsOf = (orgs = [], activeOrgId = null) =>
  orgs
    .filter(
      (org) =>
        takesSeat(org.role) &&
        org.status === 'active' &&
        (!org.isStaff || org.orgId === activeOrgId) &&
        Array.isArray(org.allowedAiModels)
    )
    .reduce(
      (allowed, org) =>
        allowed ? allowed.filter((id) => org.allowedAiModels.includes(id)) : org.allowedAiModels,
      null
    );

const normalizeEmail = (email) =>
  typeof email === 'string' ? email.trim().toLowerCase() : '';

// Deliberately simple: one @, something on each side, a dot in the domain.
// Delivery is the real test; this only catches typos and pasted junk.
const isPlausibleEmail = (email) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(email));

const emailDomain = (email) => {
  const normalized = normalizeEmail(email);
  const at = normalized.lastIndexOf('@');
  return at > 0 ? normalized.slice(at + 1) : '';
};

/**
 * The domains a team can claim for an email domain: itself and each parent
 * with at least two labels, so cs.univ.edu matches a team on univ.edu.
 */
const domainSuffixes = (domain) => {
  const labels = domain ? domain.split('.') : [];
  return labels.slice(0, -1).map((_, i) => labels.slice(i).join('.'));
};

/** Whether `email` is on one of the team's domains, subdomains included. */
const isOnOrgDomain = (org, email) =>
  domainSuffixes(emailDomain(email)).some((d) => (org.domains || []).includes(d));

const normalizeOrgName = (name) =>
  typeof name === 'string' ? name.trim().replace(/\s+/g, ' ') : '';

const isValidOrgName = (name) => {
  const normalized = normalizeOrgName(name);
  return normalized.length > 0 && normalized.length <= MAX_ORG_NAME_LENGTH;
};

/**
 * Seats taken: non-staff members in a seat role plus pending, unexpired
 * invitations for a seat role (an invitation reserves its seat until it
 * expires). 3DStreet staff (`isStaff: true`) take no customer seat.
 */
const countSeatsUsed = ({ members = [], invitations = [], nowMs = Date.now() }) =>
  members.filter((m) => m.isStaff !== true && takesSeat(m.role)).length +
  invitations.filter(
    (inv) =>
      inv.isStaff !== true &&
      takesSeat(inv.role) &&
      invitationState(inv, nowMs) === 'pending'
  ).length;

/**
 * Whether one more seat fits. A site license (docs/orgs.md) has no seat cap,
 * so callers can skip reading `state` for it.
 */
const hasFreeSeat = (org, state) =>
  org.siteLicense === true || countSeatsUsed(state) < org.seats;


/** Stored status, with an expired pending invitation reported as 'expired'. */
const invitationState = (invitation, nowMs = Date.now()) => {
  if (!invitation) return 'missing';
  if (invitation.status !== 'pending') return invitation.status;
  const expiresAtMs = toMillis(invitation.expiresAt);
  return expiresAtMs !== null && expiresAtMs <= nowMs ? 'expired' : 'pending';
};

const toMillis = (value) => {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return value;
  if (typeof value.toMillis === 'function') return value.toMillis();
  if (value instanceof Date) return value.getTime();
  return null;
};

/**
 * Whether `actorRole` may give `targetRole`'s member the role `newRole`.
 * Returns null when allowed, else a reason. `ownerCount` is the org's owners.
 */
const roleChangeRefusal = ({ actorRole, targetRole, newRole, ownerCount }) => {
  if (!isRole(newRole)) return 'invalid-role';
  if (!canManageOrg(actorRole)) return 'not-manager';
  // Admins manage admins, members and viewers; owners are the owners' call.
  if (actorRole !== 'owner' && (targetRole === 'owner' || newRole === 'owner')) {
    return 'owner-only';
  }
  if (targetRole === 'owner' && newRole !== 'owner' && ownerCount <= 1) {
    return 'last-owner';
  }
  return null;
};

/**
 * Whether `actorUid` (role `actorRole`) may remove `targetUid` (role
 * `targetRole`). Anyone may leave (remove themselves), except the last owner.
 */
const removalRefusal = ({ actorUid, actorRole, targetUid, targetRole, ownerCount }) => {
  // Permission first, so a member removing the only owner hears "not
  // allowed", not "last owner".
  if (actorUid !== targetUid) {
    if (!canManageOrg(actorRole)) return 'not-manager';
    if (targetRole === 'owner' && actorRole !== 'owner') return 'owner-only';
  }
  if (targetRole === 'owner' && ownerCount <= 1) return 'last-owner';
  return null;
};

/** Whether `actorRole` may invite someone as `role`. Null when allowed. */
const inviteRefusal = ({ actorRole, role }) => {
  if (!isRole(role)) return 'invalid-role';
  if (!canManageOrg(actorRole)) return 'not-manager';
  if (role === 'owner' && actorRole !== 'owner') return 'owner-only';
  return null;
};

/**
 * The plan a user gets from their orgs: the best plan among active orgs
 * where they hold a seat role ('MAX' > 'PRO'), or null. `memberships` is a
 * list of { role, org: { plan, status } }.
 */
const planFromMemberships = (memberships = []) => {
  let best = null;
  for (const { role, org } of memberships) {
    if (!org || org.status !== 'active' || !takesSeat(role)) continue;
    if (org.plan === 'MAX') return 'MAX';
    if (org.plan === 'PRO') best = 'PRO';
  }
  return best;
};

/** The higher of two plans ('MAX' > 'PRO' > anything else / null). */
const higherPlan = (a, b) => {
  if (a === 'MAX' || b === 'MAX') return 'MAX';
  if (a === 'PRO' || b === 'PRO') return 'PRO';
  return a || b || null;
};

const invitationExpiry = (nowMs = Date.now()) => nowMs + INVITATION_TTL_DAYS * DAY_MS;

module.exports = {
  ROLES,
  MANAGER_ROLES,
  SEAT_ROLES,
  ORG_PLANS,
  ORG_STATUSES,
  MEMBER_EDIT_SCOPES,
  INVITATION_TTL_DAYS,
  MAX_ORG_NAME_LENGTH,
  MAX_INVITES_PER_CALL,
  isRole,
  canManageOrg,
  takesSeat,
  memberEditScopeOf,
  canEditTeamItem,
  mayPublishTeamScene,
  isValidAllowedAiModels,
  allowedAiModelsOf,
  normalizeEmail,
  isPlausibleEmail,
  emailDomain,
  domainSuffixes,
  isOnOrgDomain,
  normalizeOrgName,
  isValidOrgName,
  countSeatsUsed,
  hasFreeSeat,
  invitationState,
  roleChangeRefusal,
  removalRefusal,
  inviteRefusal,
  planFromMemberships,
  higherPlan,
  invitationExpiry
};

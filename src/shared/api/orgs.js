/**
 * Organizations (teams, #1267 Phase 1), client side. Reads go straight to
 * Firestore (firestore.rules: members read their org, managers and the
 * invitee read invitations); every change goes through the org callables in
 * public/functions/orgs.js. See docs/orgs.md.
 */
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { auth, db, functions } from '@shared/services/firebase';
import { isUserPro } from '@shared/auth/api/user';

const call = async (name, data, options) =>
  (await httpsCallable(functions, name, options)(data)).data;

// Moving a scene into a team, or copying its assets there, copies files on
// the server (orgMoveScene / orgCopySceneAssets run up to 300 s): wait as
// long, not the SDK's default 70 s.
const ASSET_COPY_TIMEOUT = { timeout: 300 * 1000 };

/** The refusal reason of an org callable error (see orgs.js), or null. */
export const orgErrorReason = (error) => error?.details?.reason || null;

export const getOrg = async (orgId) => {
  const snapshot = await getDoc(doc(db, 'orgs', orgId));
  return snapshot.exists() ? { orgId, ...snapshot.data() } : null;
};

/** Renewal and contract link for a team. Readable by owners/managers & staff. */
export const getOrgContract = async (orgId) => {
  const snapshot = await getDoc(doc(db, 'orgContracts', orgId));
  return snapshot.exists() ? { orgId, ...snapshot.data() } : null;
};

/** The members of an org (role, joinedAt, ...): its seat holders only. */
export const listMembers = async (orgId) =>
  (await getDocs(collection(db, 'orgs', orgId, 'members'))).docs.map((d) =>
    d.data()
  );

/**
 * Members' emails and account names ({ uid, email, displayName }): owners
 * and admins, or members when the team shows emails (membersSeeEmails).
 */
export const listMemberContacts = async (orgId) =>
  (await getDocs(collection(db, 'orgs', orgId, 'contacts'))).docs.map((d) =>
    d.data()
  );

/** Pending invitations of an org (expired ones included). Managers only. */
export const listOrgInvitations = async (orgId) =>
  (
    await getDocs(
      query(
        collection(db, 'orgInvitations'),
        where('orgId', '==', orgId),
        where('status', '==', 'pending')
      )
    )
  ).docs.map((d) => ({ id: d.id, ...d.data() }));

/**
 * An invitation, as its invitee or an org manager. Throws
 * permission-denied for anyone else (e.g. signed in with another email).
 */
export const getInvitation = async (invitationId) => {
  const snapshot = await getDoc(doc(db, 'orgInvitations', invitationId));
  return snapshot.exists() ? { id: invitationId, ...snapshot.data() } : null;
};

/** The signed-in user's pending invitations (by their email). */
export const listMyInvitations = async (email) => {
  if (!email) return [];
  return (
    await getDocs(
      query(
        collection(db, 'orgInvitations'),
        where('email', '==', email.trim().toLowerCase()),
        where('status', '==', 'pending')
      )
    )
  ).docs.map((d) => ({ id: d.id, ...d.data() }));
};

export const inviteMembers = (orgId, invites) =>
  call('orgInvite', { orgId, invites });
export const resendInvitation = (invitationId) =>
  call('orgResendInvitation', { invitationId });
export const revokeInvitation = (invitationId) =>
  call('orgRevokeInvitation', { invitationId });
export const acceptInvitation = (invitationId) =>
  call('orgAcceptInvitation', { invitationId });
export const declineInvitation = (invitationId) =>
  call('orgDeclineInvitation', { invitationId });
export const changeMemberRole = (orgId, uid, role) =>
  call('orgChangeRole', { orgId, uid, role });
export const removeMember = (orgId, uid) =>
  call('orgRemoveMember', { orgId, uid });
export const renameOrg = (orgId, name) => call('orgRename', { orgId, name });

/**
 * Owners and admins: what members may edit (`memberEditScope`: 'all' |
 * 'own') and whether they copy scenes to Personal (`memberCopyToPersonal`).
 * Pass only the settings to change.
 */
export const updateOrgSettings = (orgId, settings) =>
  call('orgUpdateSettings', { orgId, ...settings });

// Projects and team scenes (#1267 Phase 2, docs/team-scenes.md).
export const listProjects = async (orgId) =>
  (await getDocs(collection(db, 'orgs', orgId, 'projects'))).docs
    .map((d) => ({ projectId: d.id, ...d.data() }))
    .sort((a, b) => a.name.localeCompare(b.name));
export const createProject = (orgId, name) =>
  call('orgCreateProject', { orgId, name });
export const renameProject = (orgId, projectId, name) =>
  call('orgRenameProject', { orgId, projectId, name });
/** Delete an empty project (refused with 'project-not-empty' otherwise). */
export const deleteProject = (orgId, projectId) =>
  call('orgDeleteProject', { orgId, projectId });
/**
 * Move a scene into a team project, or between its team's projects. Into a
 * team, the author's assets in it are copied to the team's library: the
 * result's `assets` ([{ fromAssetId, fromOwnerUid, assetId, url, type }]),
 * `copied`, `reused` and `skipped` say which.
 */
export const moveScene = (sceneId, orgId, projectId = null) =>
  call('orgMoveScene', { sceneId, orgId, projectId }, ASSET_COPY_TIMEOUT);
/**
 * A team scene still placing its creator's personal assets (moved in
 * before moves carried them): copy those to the team's library. Same
 * result fields as moveScene; the scene itself is left to the caller.
 */
export const copySceneAssets = (sceneId) =>
  call('orgCopySceneAssets', { sceneId }, ASSET_COPY_TIMEOUT);

/**
 * Copy a team scene the user created to their own scenes; the team keeps
 * the original. Without Pro the copy is public: refused ('would-be-public')
 * unless acceptPublic.
 */
export const copySceneToPersonal = (sceneId, acceptPublic = false) =>
  call('orgCopySceneToPersonal', { sceneId, acceptPublic });

const toMillis = (value) =>
  typeof value?.toMillis === 'function' ? value.toMillis() : null;

/** 'pending' | 'expired', from an invitation's expiresAt. */
export const invitationState = (invitation, nowMs = Date.now()) => {
  const expiresAtMs = toMillis(invitation?.expiresAt);
  return expiresAtMs !== null && expiresAtMs <= nowMs ? 'expired' : 'pending';
};

export const invitationExpiresAtMs = (invitation) =>
  toMillis(invitation?.expiresAt);

export const MEMBERSHIP_CHANGED_EVENT = '3dstreet-membership-changed';

/** The currentUser fields that come from the user's Pro status. */
export const membershipFields = (status) => ({
  isPro: status.isPro,
  isProTeam: status.isProTeam,
  teamDomain: status.teamDomain,
  teamName: status.teamName ?? null,
  plan: status.plan ?? null,
  orgPlan: status.orgPlan ?? null,
  orgs: status.orgs ?? [],
  activeOrgId: status.activeOrgId ?? null,
  isProPass: !!status.isProPass,
  proUntil: status.proUntil ?? null
});

/**
 * Re-read the user's Pro status (plan, orgs) into the auth context after a
 * membership change, so the plan badge and every Pro gate update without a
 * reload. `setCurrentUser` is the auth context's setter.
 */
export const refreshMembershipStatus = async (setCurrentUser) => {
  const firebaseUser = auth.currentUser;
  if (!firebaseUser) return null;
  const status = await isUserPro(firebaseUser);
  setCurrentUser((prev) => ({ ...prev, ...membershipFields(status) }));
  // Other auth contexts on the page (the generator's token counter is its
  // own React root) apply it too: see AuthProvider.
  window.dispatchEvent(
    new CustomEvent(MEMBERSHIP_CHANGED_EVENT, {
      detail: { uid: firebaseUser.uid, status }
    })
  );
  window.dispatchEvent(new Event('planChanged'));
  window.dispatchEvent(new Event('tokenCountChanged'));
  return status;
};

// Team AI token wallets (#1267 Phase 3, docs/team-wallet.md).
/**
 * Switch the user's active team (orgId) or to Personal (null). The active
 * team pays their AI generations when they hold a seat in it.
 */
export const setActiveOrg = (orgId) => call('orgSetActive', { orgId });
/** Owners and admins: per-member monthly cap (null = none). */
export const setMemberMonthlyCap = (orgId, memberMonthlyCap) =>
  call('orgSetMemberCap', { orgId, memberMonthlyCap });
/** The team's wallet and this month's usage. */
export const getTeamWallet = async (orgId, month) => {
  const [wallet, usage] = await Promise.all([
    getDoc(doc(db, 'orgWallets', orgId)),
    getDoc(doc(db, 'orgWallets', orgId, 'usage', month))
  ]);
  return {
    wallet: wallet.exists() ? wallet.data() : {},
    usage: usage.exists() ? usage.data() : {}
  };
};

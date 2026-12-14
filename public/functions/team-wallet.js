/**
 * Team AI token wallets (#1267 Phase 3, docs/team-wallet.md). Pure rules in
 * wallet-utils.js.
 *
 * Data (Admin SDK writes only):
 *   orgWallets/{orgId}                { genToken, monthlyTokenBudget,
 *                                       memberMonthlyCap (null = none),
 *                                       customBudget (staff set the budget),
 *                                       lastRefill: 'YYYY-M', updatedAt }
 *   orgWallets/{orgId}/usage/{month}  { total, members: { [uid]: tokens } }
 *   userOrgs/{uid}.activeOrgId        the user's active team (the team
 *                                     switcher), or null (Personal)
 *
 * The active team pays the user's AI generations. Who pays is checked at
 * charge time: the user must hold a seat in the active team (owner, admin,
 * member); otherwise (Personal, a viewer) the charge falls back to the user's
 * personal tokens. An inactive team pays nothing, and the charge is refused
 * rather than falling back. A job charged to a team records chargedOrgId and chargedMonth, so its refund goes back to that
 * wallet and that month's usage.
 */

const functions = require('firebase-functions/v1');
const admin = require('firebase-admin');
const { FieldValue } = require('firebase-admin/firestore');
const { OrgError, priceTerms, callable, requireAuth } = require('./orgs.js');
const { takesSeat, canManageOrg } = require('./org-utils.js');
const {
  monthKey,
  refillWallet,
  memberAvailable,
  walletChargeRefusal,
  isValidCap,
  isValidGrant,
  MAX_TOKEN_GRANT
} = require('./wallet-utils.js');

const db = () => admin.firestore();
const walletRef = (orgId) => db().collection('orgWallets').doc(orgId);
const usageRef = (orgId, key) => walletRef(orgId).collection('usage').doc(key);
const userOrgsRef = (uid) => db().collection('userOrgs').doc(uid);

const ORG_INACTIVE_MESSAGE =
  'Your team is inactive, so it can not pay for AI generations. Switch to Personal in the profile menu to use your own tokens.';

/**
 * The team paying `uid`'s generations: a team pays wherever its seat
 * holders work, so their own tokens pay only without one. Their active team
 * when they hold a seat in it; with Personal (or a viewer's team) active,
 * the first of their other active teams where they hold a seat (by id), so
 * it's the same one every time, never one they're in as 3DStreet staff
 * (isStaff): a customer's team pays staff's AI only while it's active. Refuses when the active team is inactive:
 * their own tokens pay only once they switch to Personal, never silently.
 * Reads through `tx` when given (inside a charge), else directly.
 */
async function resolveBillingOrg(uid, tx = null) {
  const get = (ref) => (tx ? tx.get(ref) : ref.get());
  const userOrgs = await get(userOrgsRef(uid));
  const data = userOrgs.exists ? userOrgs.data() : {};
  const roles = data.orgs || {};
  const activeOrgId = data.activeOrgId || null;
  const seatOrgIds = Object.keys(roles)
    .filter((orgId) => takesSeat(roles[orgId]))
    .sort();
  const candidates = seatOrgIds.includes(activeOrgId)
    ? [activeOrgId]
    : seatOrgIds;
  for (const orgId of candidates) {
    const [org, member] = await Promise.all([
      get(db().collection('orgs').doc(orgId)),
      get(db().collection('orgs').doc(orgId).collection('members').doc(uid))
    ]);
    if (!org.exists || !member.exists || !takesSeat(member.data().role)) continue;
    if (orgId !== activeOrgId && member.data().isStaff === true) continue;
    if (org.data().status === 'active') return orgId;
    if (orgId === activeOrgId) {
      throw new functions.https.HttpsError('failed-precondition', ORG_INACTIVE_MESSAGE, {
        reason: 'org-inactive',
        orgId
      });
    }
  }
  return null;
}

/**
 * What `uid` can spend right now, for the pre-flight checks before a job:
 * { orgId, available } from their billing team's wallet, or
 * { orgId: null, available: personalBalance }. Refuses like
 * resolveBillingOrg.
 */
async function spendableGenTokens(uid, personalBalance) {
  try {
    const orgId = await resolveBillingOrg(uid);
    if (!orgId) return { orgId: null, available: personalBalance || 0 };
    const key = monthKey();
    const [wallet, usage] = await Promise.all([walletRef(orgId).get(), usageRef(orgId, key).get()]);
    const refilled = refillWallet(wallet.exists ? wallet.data() : {}, key);
    const usedThisMonth = (usage.exists && usage.data().members?.[uid]) || 0;
    return { orgId, available: memberAvailable({ wallet: refilled, usedThisMonth }) };
  } catch (error) {
    if (error instanceof functions.https.HttpsError) throw error;
    console.error(`spendableGenTokens failed for ${uid}:`, error);
    return { orgId: null, available: personalBalance || 0 };
  }
}

const WALLET_REFUSAL_MESSAGES = {
  'member-cap': "You've reached your monthly AI token limit for this team.",
  'wallet-empty': "Your team's AI tokens are used up for this month."
};

/**
 * Inside the caller's transaction (all reads first, as Firestore requires):
 * read the wallet and this month's usage, refill, check the member's cap.
 * Returns a `commit()` that writes the charge, or throws a
 * resource-exhausted HttpsError with details.reason.
 */
async function prepareWalletCharge(tx, { orgId, uid, cost }) {
  const key = monthKey();
  const [wallet, usage] = await Promise.all([tx.get(walletRef(orgId)), tx.get(usageRef(orgId, key))]);
  const refilled = refillWallet(wallet.exists ? wallet.data() : {}, key);
  const usedThisMonth = (usage.exists && usage.data().members?.[uid]) || 0;
  const reason = walletChargeRefusal({ wallet: refilled, usedThisMonth, cost });
  if (reason) {
    throw new functions.https.HttpsError('resource-exhausted', WALLET_REFUSAL_MESSAGES[reason], {
      reason,
      orgId
    });
  }
  const tokensBefore = refilled.genToken;
  const tokensAfter = tokensBefore - cost;
  return {
    tokensBefore,
    tokensAfter,
    // What this member can still spend (their cap, or the wallet), which is
    // what clients show as "tokens remaining".
    memberAvailableAfter: memberAvailable({
      wallet: { ...refilled, genToken: tokensAfter },
      usedThisMonth: usedThisMonth + cost
    }),
    monthKey: key,
    commit: () => {
      tx.set(
        walletRef(orgId),
        { genToken: tokensAfter, lastRefill: refilled.lastRefill, updatedAt: FieldValue.serverTimestamp() },
        { merge: true }
      );
      tx.set(
        usageRef(orgId, key),
        { total: FieldValue.increment(cost), members: { [uid]: FieldValue.increment(cost) } },
        { merge: true }
      );
    }
  };
}

/**
 * Inside the caller's transaction, before its writes: what `uid` can spend
 * once the refund of `cost` lands (for "tokens remaining" after a refund).
 */
async function memberAvailableAfterRefund(tx, { orgId, uid, cost, chargedMonth }) {
  const key = monthKey();
  const [wallet, usage] = await Promise.all([tx.get(walletRef(orgId)), tx.get(usageRef(orgId, key))]);
  const refilled = refillWallet(wallet.exists ? wallet.data() : {}, key);
  const used = (usage.exists && usage.data().members?.[uid]) || 0;
  return memberAvailable({
    wallet: { ...refilled, genToken: (refilled.genToken || 0) + cost },
    usedThisMonth: chargedMonth === key ? Math.max(0, used - cost) : used
  });
}

/**
 * Inside the caller's transaction (reads done): give a refunded charge back
 * to the wallet, and take it off the month's usage it was counted in.
 */
function refundToWallet(tx, { orgId, uid, cost, chargedMonth }) {
  tx.set(
    walletRef(orgId),
    { genToken: FieldValue.increment(cost), updatedAt: FieldValue.serverTimestamp() },
    { merge: true }
  );
  if (chargedMonth) {
    tx.set(
      usageRef(orgId, chargedMonth),
      { total: FieldValue.increment(-cost), members: { [uid]: FieldValue.increment(-cost) } },
      { merge: true }
    );
  }
}

/**
 * Switch the user's active team (the team switcher): a team they belong to,
 * in any role, or null for Personal. It sets the defaults for new work and,
 * with a seat in more than one team, which one pays (resolveBillingOrg).
 */
async function setActiveOrg({ uid, orgId }) {
  if (orgId !== null && (typeof orgId !== 'string' || !orgId)) throw new OrgError('invalid-argument');
  if (orgId) {
    const member = await db().collection('orgs').doc(orgId).collection('members').doc(uid).get();
    if (!member.exists) throw new OrgError('not-member');
  }
  await userOrgsRef(uid).set(
    { activeOrgId: orgId, updatedAt: FieldValue.serverTimestamp() },
    { merge: true }
  );
  return { activeOrgId: orgId };
}

/** The user's active team if they still belong to it, else null. */
async function readActiveOrgId(uid) {
  const userOrgs = await userOrgsRef(uid).get();
  const data = userOrgs.exists ? userOrgs.data() : {};
  const orgId = data.activeOrgId || null;
  return orgId && data.orgs && data.orgs[orgId] ? orgId : null;
}

/** Owners and admins set the per-member monthly cap (null = none). */
async function setMemberCap({ actorUid, orgId, memberMonthlyCap }) {
  if (!isValidCap(memberMonthlyCap)) throw new OrgError('invalid-argument');
  const member = await db().collection('orgs').doc(orgId).collection('members').doc(actorUid).get();
  if (!member.exists) throw new OrgError('not-member');
  if (!canManageOrg(member.data().role)) throw new OrgError('not-manager');
  await walletRef(orgId).set(
    { memberMonthlyCap, updatedAt: FieldValue.serverTimestamp() },
    { merge: true }
  );
  return { orgId, memberMonthlyCap };
}

/**
 * Staff: change a team's annual price and/or monthly budget, and/or add tokens
 * on top (a purchase). Price-first (docs/team-wallet.md#price): a new price
 * resets the budget to what it buys unless a lower budget comes with it; a
 * budget alone may not exceed what the team's stored price buys. The price is
 * kept on its contract (orgContracts, read by staff and the team's owners).
 * null means unchanged, like undefined: the callable client sends an omitted
 * value as null. Grants are logged in tokenLog.
 */
async function updateWallet({ orgId, annualPriceUsd = null, monthlyTokenBudget = null, addTokens = null, actorUid }) {
  const setsPrice = annualPriceUsd !== null;
  const setsBudget = setsPrice || monthlyTokenBudget !== null;
  const addsTokens = addTokens !== null;
  if (addsTokens && !isValidGrant(addTokens)) {
    throw new OrgError(addTokens > MAX_TOKEN_GRANT ? 'over-grant-cap' : 'invalid-argument');
  }
  const contractRef = db().collection('orgContracts').doc(orgId);
  const [org, contract] = await Promise.all([db().collection('orgs').doc(orgId).get(), contractRef.get()]);
  if (!org.exists) throw new OrgError('org-not-found');
  const price = setsPrice ? annualPriceUsd : contract.data()?.annualPriceUsd;
  const budget = setsBudget
    ? priceTerms({
        plan: org.data().plan,
        seats: org.data().seats,
        annualPriceUsd: price,
        monthlyTokenBudget,
        memberMonthlyCap: null // owners set it (setMemberCap); not checked here
      }).budget
    : null;
  const batch = db().batch();
  batch.set(
    walletRef(orgId),
    {
      ...(setsBudget && { monthlyTokenBudget: budget, customBudget: true }),
      ...(addsTokens && { genToken: FieldValue.increment(addTokens) }),
      updatedAt: FieldValue.serverTimestamp()
    },
    { merge: true }
  );
  if (setsPrice) batch.set(contractRef, { annualPriceUsd }, { merge: true });
  if (addsTokens) {
    batch.set(db().collection('tokenLog').doc(), {
      orgId,
      userId: actorUid || null,
      type: 'purchase',
      tokenCost: addTokens,
      source: 'staff-org-grant',
      createdAt: FieldValue.serverTimestamp()
    });
  }
  await batch.commit();
  return {
    orgId,
    ...(setsPrice && { annualPriceUsd }),
    ...(setsBudget && { monthlyTokenBudget: budget }),
    ...(addsTokens && { addTokens })
  };
}

const requireStaff = (context) => {
  const uid = requireAuth(context);
  if (context.auth.token.admin !== true) {
    throw new functions.https.HttpsError('permission-denied', 'Staff only.');
  }
  return uid;
};

const orgSetActive = callable((data, context) =>
  setActiveOrg({ uid: requireAuth(context), orgId: data.orgId || null })
);

const orgSetMemberCap = callable((data, context) =>
  setMemberCap({
    actorUid: requireAuth(context),
    orgId: data.orgId,
    memberMonthlyCap: data.memberMonthlyCap === undefined ? null : data.memberMonthlyCap
  })
);

const orgUpdateWallet = callable((data, context) =>
  updateWallet({
    actorUid: requireStaff(context),
    orgId: data.orgId,
    annualPriceUsd: data.annualPriceUsd,
    monthlyTokenBudget: data.monthlyTokenBudget,
    addTokens: data.addTokens
  })
);

module.exports = {
  resolveBillingOrg,
  spendableGenTokens,
  prepareWalletCharge,
  refundToWallet,
  memberAvailableAfterRefund,
  setActiveOrg,
  readActiveOrgId,
  setMemberCap,
  updateWallet,
  orgSetActive,
  orgSetMemberCap,
  orgUpdateWallet
};

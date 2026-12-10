/**
 * A team's renewal and contract reference, and the staff team list
 * (#1267, docs/orgs.md#contract-terms). Pure rules in contract-utils.js.
 *
 * Data (Admin SDK writes only; staff and team owners/managers read,
 * firestore.rules):
 *   orgContracts/{orgId}  { paidThrough, autoRenew,
 *                           billingContact { name, email },
 *                           contractUrl, autoInactivatedFor,
 *                           updatedAt, updatedBy }
 */

const admin = require('firebase-admin');
const { FieldValue, Timestamp } = require('firebase-admin/firestore');
const { OrgError, callable, requireAuth } = require('./orgs.js');
const { contractPatch } = require('./contract-utils.js');

const db = () => admin.firestore();
const contractRef = (orgId) => db().collection('orgContracts').doc(orgId);

const requireStaff = (context) => {
  const uid = requireAuth(context);
  if (context.auth.token.admin !== true) throw new OrgError('staff-only');
  return uid;
};

const requireOrgId = (orgId) => {
  if (typeof orgId !== 'string' || !/^[A-Za-z0-9_-]+$/.test(orgId)) {
    throw new OrgError('invalid-argument');
  }
  return orgId;
};

const toMs = (value) => (value && typeof value.toMillis === 'function' ? value.toMillis() : value ?? null);

/** Firestore data with its Timestamps as ms, for the callable's JSON. */
const plain = (data) =>
  data && Object.fromEntries(Object.entries(data).map(([key, value]) => [key, toMs(value)]));

/**
 * Staff: change renewal/contract fields (null clears a field except
 * autoRenew). When `paidThrough` changes, clears any prior
 * `autoInactivatedFor` marker; when it moves into the future on an inactive
 * team, reactivates the team automatically (everything comes back on renewal).
 */
async function updateContract({ orgId, patch, actorUid, nowMs = Date.now() }) {
  requireOrgId(orgId);
  const { fields, refusal } = contractPatch(patch);
  if (refusal) throw new OrgError(refusal);
  if (!Object.keys(fields).length) throw new OrgError('invalid-argument');

  return db().runTransaction(async (tx) => {
    const orgRef = db().collection('orgs').doc(orgId);
    const [orgSnap, contractSnap] = await Promise.all([tx.get(orgRef), tx.get(contractRef(orgId))]);
    if (!orgSnap.exists) throw new OrgError('org-not-found');

    const prevPaidThrough = toMs(contractSnap.exists ? contractSnap.data().paidThrough : null);
    const nextPaidThrough = 'paidThrough' in fields ? fields.paidThrough : prevPaidThrough;
    const paidThroughChanged = 'paidThrough' in fields && nextPaidThrough !== prevPaidThrough;

    const writeFields = { ...fields };
    if (typeof writeFields.paidThrough === 'number') {
      writeFields.paidThrough = Timestamp.fromMillis(writeFields.paidThrough);
    }

    tx.set(
      contractRef(orgId),
      {
        ...writeFields,
        ...(paidThroughChanged && { autoInactivatedFor: FieldValue.delete() }),
        updatedAt: FieldValue.serverTimestamp(),
        updatedBy: actorUid
      },
      { merge: true }
    );

    const reactivated =
      orgSnap.data().status === 'inactive' &&
      typeof fields.paidThrough === 'number' &&
      fields.paidThrough > nowMs;
    if (reactivated) {
      tx.update(orgRef, { status: 'active', updatedAt: FieldValue.serverTimestamp() });
    }
    return { orgId, reactivated };
  });
}

/**
 * Staff: every team with its contract, wallet and member count, newest
 * first. Small numbers of teams (staff-assisted): one read each.
 */
async function listTeams() {
  const orgs = await db().collection('orgs').get();
  const teams = await Promise.all(
    orgs.docs.map(async (doc) => {
      const [contract, wallet, members, projects] = await Promise.all([
        contractRef(doc.id).get(),
        db().collection('orgWallets').doc(doc.id).get(),
        doc.ref.collection('members').count().get(),
        doc.ref.collection('projects').get()
      ]);
      return {
        orgId: doc.id,
        ...plain(doc.data()),
        memberCount: members.data().count,
        contract: plain(contract.exists ? contract.data() : null),
        wallet: plain(wallet.exists ? wallet.data() : null),
        projects: projects.docs
          .map((p) => ({ projectId: p.id, name: p.data().name || p.id }))
          .sort((a, b) => a.name.localeCompare(b.name))
      };
    })
  );
  return teams.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

const orgUpdateContract = callable((data, context) =>
  updateContract({ orgId: data.orgId, patch: data.patch, actorUid: requireStaff(context) })
);

const orgListTeams = callable(async (data, context) => {
  requireStaff(context);
  return { teams: await listTeams() };
});

module.exports = {
  updateContract,
  listTeams,
  orgUpdateContract,
  orgListTeams
};

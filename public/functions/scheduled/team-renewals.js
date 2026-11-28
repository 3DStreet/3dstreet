/**
 * Daily team contract renewal warnings and auto-inactivation
 * (docs/orgs.md#contract-terms):
 *
 *   - 90 / 30 / 7 days before `orgContracts/{orgId}.paidThrough`: sends a
 *     renewal warning through `sendLifecycleEmail` to the team's owners &
 *     admins, its billingContact (when set), and 3DStreet staff.
 *   - On/after `paidThrough`: flips an active team to `status: 'inactive'`
 *     (read-only), records `autoInactivatedFor: YYYY-MM-DD` on the contract,
 *     and sends the inactive notice to the same recipients. If staff manually
 *     reactivate the team for that same `paidThrough` date, subsequent runs
 *     won't re-inactivate it.
 *
 * Two entry points:
 *   - checkTeamRenewals   : daily pubsub schedule (08:00 PT), jobHealth tracked
 *   - triggerTeamRenewals : admin-only callable, dryRun=true by default
 */

const functions = require('firebase-functions/v1');
const admin = require('firebase-admin');
const { FieldValue } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');
const { assertAppCheck } = require('../app-check.js');
const { withJobHealth } = require('./job-health.js');
const { sendLifecycleEmail } = require('../email/lifecycle-email.js');
const TEMPLATES = require('../email/templates.js');
const { normalizeEmail } = require('../org-utils.js');
const {
  DAY_MS,
  evaluateContractRenewal,
  parseStaffEmails,
  addressLogKey
} = require('../contract-utils.js');
const { appBaseForProject } = require('../pass-code-utils.js');

const DEFAULT_STAFF_EMAIL = 'team@3dstreet.com';

const toMs = (value) =>
  value && typeof value.toMillis === 'function' ? value.toMillis() : value ?? null;

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const formatMoney = (price) => {
  if (!price || !Number.isInteger(price.amount)) return 'published price';
  const amount = (price.amount / 100).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  return `${amount} ${(price.currency || 'usd').toUpperCase()}/${price.interval || 'year'}`;
};

const formatDay = (ms) => (ms ? new Date(ms).toISOString().slice(0, 10) : '—');

/**
 * Staff-only English summary email sent through sendLifecycleEmail. Includes
 * contract terms (billingSource, agreed price, billingContact, PO reference)
 * and a link straight to #admin/teams.
 */
const STAFF_RENEWAL_TEMPLATE = {
  getSubject: (_name, d) =>
    d.notice === 'inactive'
      ? `[3DStreet teams] ${d.orgName} is now inactive (paid through ${d.paidThroughDay})`
      : `[3DStreet teams] ${d.orgName} renews in ${d.daysLeft}d (${d.paidThroughDay})`,
  getTextBody: (_name, d) => {
    const headline =
      d.notice === 'inactive'
        ? `${d.orgName} reached its paid-through date (${d.paidThroughDay}) and was set to inactive (read-only).`
        : `${d.orgName} is paid through ${d.paidThroughDay} (${d.daysLeft} days left).`;
    const contact = d.billingContact
      ? [d.billingContact.name, d.billingContact.email].filter(Boolean).join(' <') +
        (d.billingContact.name ? '>' : '')
      : 'none';
    const license = d.siteLicense ? 'site license' : `${d.seats} seats`;
    return `${headline}

Team: ${d.orgName} (${d.orgId})
Plan: ${d.plan} (${license})
Billing: ${d.billingSource || 'unset'} · ${formatMoney(d.price)} · auto-renew ${d.autoRenew ? 'on' : 'off'}
Paid through: ${formatDay(d.paidThroughMs)}
Billing contact: ${contact}
Invoice / PO: ${d.invoiceReference || '—'}

Manage teams: ${d.appBase}/#admin/teams`;
  },
  getHtmlBody: (_name, d) => {
    const headline =
      d.notice === 'inactive'
        ? `<strong>${escapeHtml(d.orgName)}</strong> reached its paid-through date (<strong>${escapeHtml(d.paidThroughDay)}</strong>) and was set to <strong>inactive</strong> (read-only).`
        : `<strong>${escapeHtml(d.orgName)}</strong> is paid through <strong>${escapeHtml(d.paidThroughDay)}</strong> (${escapeHtml(d.daysLeft)} days left).`;
    const contact = d.billingContact
      ? [d.billingContact.name, d.billingContact.email].filter(Boolean).join(' · ')
      : 'none';
    const license = d.siteLicense ? 'site license' : `${d.seats} seats`;
    const rows = [
      ['Team', `${d.orgName} (${d.orgId})`],
      ['Plan', `${d.plan} (${license})`],
      [
        'Billing',
        `${d.billingSource || 'unset'} · ${formatMoney(d.price)} · auto-renew ${d.autoRenew ? 'on' : 'off'}`
      ],
      ['Paid through', formatDay(d.paidThroughMs)],
      ['Billing contact', contact],
      ['Invoice / PO', d.invoiceReference || '—']
    ]
      .map(
        ([k, v]) =>
          `<tr><td style="padding:4px 10px 4px 0;color:#666;">${escapeHtml(k)}</td><td style="padding:4px 0;">${escapeHtml(v)}</td></tr>`
      )
      .join('');
    return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"></head>
<body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;line-height:1.5;color:#222;max-width:600px;margin:0 auto;padding:20px;">
  <p>${headline}</p>
  <table style="border-collapse:collapse;margin:16px 0;">${rows}</table>
  <p><a href="${escapeHtml(d.appBase)}/#admin/teams" style="color:#6366f1;">Open #admin/teams</a></p>
</body>
</html>`;
  }
};

const tallyResult = (summary, result) => {
  if (result.action === 'sent') {
    summary.sent++;
  } else if (result.action === 'would-send') {
    summary.sent++;
    summary.wouldSend.push({ to: result.to, subject: result.subject });
  } else {
    const key = result.action === 'error' ? 'error' : result.reason || result.action;
    summary.skipped[key] = (summary.skipped[key] || 0) + 1;
    if (result.action === 'error') summary.errors++;
  }
};

/**
 * Transactionally mark an active org inactive for `expectedPaidThroughDay`.
 * Re-reads both docs inside the transaction so a concurrent payment that
 * extended `paidThrough` is never overwritten. Returns whether it changed.
 */
async function inactivateOrgForTerm(db, { orgId, expectedPaidThroughDay, nowMs }) {
  const orgRef = db.collection('orgs').doc(orgId);
  const contractRef = db.collection('orgContracts').doc(orgId);
  return db.runTransaction(async (tx) => {
    const [orgSnap, contractSnap] = await Promise.all([tx.get(orgRef), tx.get(contractRef)]);
    if (!orgSnap.exists || !contractSnap.exists) return false;
    const org = orgSnap.data();
    const contract = contractSnap.data();
    const evalNow = evaluateContractRenewal({
      status: org.status,
      paidThroughMs: toMs(contract.paidThrough),
      autoInactivatedFor: contract.autoInactivatedFor || null,
      nowMs
    });
    if (!evalNow.inactivate || evalNow.paidThroughDay !== expectedPaidThroughDay) {
      return false;
    }
    const now = FieldValue.serverTimestamp();
    tx.update(orgRef, { status: 'inactive', updatedAt: now });
    tx.set(
      contractRef,
      { autoInactivatedFor: expectedPaidThroughDay, updatedAt: now },
      { merge: true }
    );
    return true;
  });
}

/**
 * Scan every team contract once, inactivating teams past `paidThrough` and
 * sending 90/30/7-day renewal warnings and inactivation notices through
 * sendLifecycleEmail. Exported for emulator tests and shared by the daily cron
 * and admin trigger callable.
 */
async function runTeamRenewals(
  db,
  { dryRun = false, nowMs = Date.now(), staffEmails = null } = {}
) {
  const resolvedStaff =
    staffEmails ?? parseStaffEmails(process.env.TEAM_RENEWAL_STAFF_EMAIL || DEFAULT_STAFF_EMAIL);
  const appBase = appBaseForProject(process.env.GCLOUD_PROJECT);
  const summary = {
    dryRun,
    teamsChecked: 0,
    inactivated: 0,
    wouldInactivate: [],
    sent: 0,
    wouldSend: [],
    skipped: {},
    errors: 0
  };

  const contractsSnap = await db.collection('orgContracts').get();
  for (const contractDoc of contractsSnap.docs) {
    const orgId = contractDoc.id;
    const contract = contractDoc.data();
    const paidThroughMs = toMs(contract.paidThrough);
    if (!paidThroughMs) continue;

    const orgSnap = await db.collection('orgs').doc(orgId).get();
    if (!orgSnap.exists) continue;
    const org = orgSnap.data();
    summary.teamsChecked++;

    const evaluation = evaluateContractRenewal({
      status: org.status,
      paidThroughMs,
      autoInactivatedFor: contract.autoInactivatedFor || null,
      nowMs
    });

    if (evaluation.inactivate) {
      if (dryRun) {
        summary.wouldInactivate.push({ orgId, orgName: org.name, paidThrough: evaluation.paidThroughDay });
      } else {
        const changed = await inactivateOrgForTerm(db, {
          orgId,
          expectedPaidThroughDay: evaluation.paidThroughDay,
          nowMs
        });
        if (!changed) continue;
        summary.inactivated++;
      }
    }

    if (!evaluation.notice) continue;

    const dedupeKey = `${orgId}:${evaluation.paidThroughDay}:${evaluation.notice}`;
    const isInactiveNotice = evaluation.notice === 'inactive';
    const customerEmailId = isInactiveNotice ? 'orgInactive' : 'orgRenewalWarning';
    const customerTemplate = isInactiveNotice ? TEMPLATES.orgInactive : TEMPLATES.orgRenewalWarning;
    const staffEmailId = isInactiveNotice ? 'orgInactiveStaff' : 'orgRenewalStaff';

    const customerData = {
      orgName: org.name,
      plan: org.plan,
      daysLeft: evaluation.daysLeft,
      paidThroughMs,
      autoRenew: contract.autoRenew === true,
      invoiceReference: contract.invoiceReference || null,
      appBase
    };

    const seenEmails = new Set();
    const managersSnap = await db
      .collection('orgs')
      .doc(orgId)
      .collection('members')
      .where('role', 'in', ['owner', 'admin'])
      .get();

    for (const memberDoc of managersSnap.docs) {
      const m = memberDoc.data();
      // 3DStreet staff receive the richer staff summary instead.
      if (m.isStaff === true) continue;
      if (m.email) seenEmails.add(normalizeEmail(m.email));
      const result = await sendLifecycleEmail({
        db,
        uid: m.uid || memberDoc.id,
        emailId: customerEmailId,
        category: 'transactional',
        stream: 'outbound',
        template: customerTemplate,
        data: customerData,
        dedupeKey,
        dryRun
      });
      tallyResult(summary, result);
    }

    // Finance / AP contact on the contract (may or may not have a 3DStreet account).
    const billingEmail = normalizeEmail(contract.billingContact?.email);
    if (billingEmail && !seenEmails.has(billingEmail)) {
      seenEmails.add(billingEmail);
      const authUser = await getAuth()
        .getUserByEmail(billingEmail)
        .catch(() => null);
      const result = await sendLifecycleEmail({
        db,
        uid: authUser ? authUser.uid : addressLogKey(billingEmail),
        ...(authUser
          ? {}
          : {
              to: { email: billingEmail, displayName: contract.billingContact?.name || null },
              locale: 'en'
            }),
        emailId: customerEmailId,
        category: 'transactional',
        stream: 'outbound',
        template: customerTemplate,
        data: customerData,
        dedupeKey,
        dryRun
      });
      tallyResult(summary, result);
    }

    const staffData = {
      orgId,
      orgName: org.name,
      plan: org.plan,
      seats: org.seats,
      siteLicense: org.siteLicense === true,
      billingSource: contract.billingSource || null,
      price: contract.price || null,
      paidThroughMs,
      paidThroughDay: evaluation.paidThroughDay,
      autoRenew: contract.autoRenew === true,
      billingContact: contract.billingContact || null,
      invoiceReference: contract.invoiceReference || null,
      notice: evaluation.notice,
      daysLeft: evaluation.daysLeft,
      appBase
    };

    for (const staffEmail of resolvedStaff) {
      const result = await sendLifecycleEmail({
        db,
        uid: addressLogKey(staffEmail),
        to: { email: staffEmail, displayName: null },
        emailId: staffEmailId,
        category: 'transactional',
        stream: 'outbound',
        template: STAFF_RENEWAL_TEMPLATE,
        data: staffData,
        locale: 'en',
        dedupeKey,
        dryRun
      });
      tallyResult(summary, result);
    }
  }

  return summary;
}

const checkTeamRenewals = functions
  .runWith({
    timeoutSeconds: 300,
    memory: '256MB',
    secrets: ['POSTMARK_API_KEY']
  })
  .pubsub.schedule('0 8 * * *')
  .timeZone('America/Los_Angeles')
  .onRun(
    withJobHealth(
      'checkTeamRenewals',
      {
        schedule: '0 8 * * *',
        timeZone: 'America/Los_Angeles',
        expectedIntervalMs: DAY_MS,
        degradedKeys: ['errors']
      },
      async () => {
        const results = await runTeamRenewals(admin.firestore(), {});
        console.log('checkTeamRenewals complete:', JSON.stringify(results));
        return { success: true, ...results };
      }
    )
  );

const triggerTeamRenewals = functions
  .runWith({
    timeoutSeconds: 300,
    memory: '256MB',
    secrets: ['POSTMARK_API_KEY']
  })
  .https.onCall(async (data, context) => {
    assertAppCheck(context);
    if (!context.auth) {
      throw new functions.https.HttpsError('unauthenticated', 'User must be authenticated.');
    }
    if (!context.auth.token.admin) {
      throw new functions.https.HttpsError('permission-denied', 'Admin access required.');
    }
    const dryRun = data?.dryRun ?? true;
    const results = await runTeamRenewals(admin.firestore(), { dryRun });
    console.log(`triggerTeamRenewals (dryRun=${dryRun}):`, JSON.stringify(results));
    return { success: true, ...results };
  });

module.exports = {
  runTeamRenewals,
  checkTeamRenewals,
  triggerTeamRenewals,
  STAFF_RENEWAL_TEMPLATE
};

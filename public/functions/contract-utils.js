/**
 * A team's contract terms (#1267, docs/orgs.md#contract-terms): the pure
 * rules, no Firebase. The Firestore side is in org-contracts.js.
 *
 * Staff record what a customer agreed to: how they pay, the price (which
 * overrides the published one), until when they've paid, and who gets the
 * invoices. The team's token budget override stays on its wallet
 * (orgWallets.customBudget, docs/team-wallet.md).
 */

const { isPlausibleEmail, normalizeEmail } = require('./org-utils.js');

// stripe: a subscription (P3); invoice: billed by hand; comp: free of charge.
const BILLING_SOURCES = ['stripe', 'invoice', 'comp'];
const PRICE_INTERVALS = ['month', 'year'];
const DAY_MS = 24 * 60 * 60 * 1000;
const RENEWAL_WARNING_DAYS = [90, 30, 7];
// Window to retry the "became inactive" notice if email delivery transiently
// failed on the inactivation run.
const INACTIVE_NOTICE_RETRY_DAYS = 7;
const CONTRACT_FIELDS = [
  'billingSource',
  'price',
  'paidThrough',
  'autoRenew',
  'billingContact',
  'invoiceReference',
  'notes'
];

const isAmount = (value) => Number.isInteger(value) && value >= 0 && value <= 100000000;
const isCurrency = (value) => typeof value === 'string' && /^[a-z]{3}$/.test(value);
const isDateMs = (value) => Number.isInteger(value) && value > 0;
const text = (value, max) => {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length <= max ? trimmed || null : undefined;
};

/**
 * The validated contract fields of a staff patch: each value checked, null
 * clears a field, dates are ms. Returns { fields } or { refusal } with
 * 'unknown-field' or 'invalid-contract'.
 */
const contractPatch = (patch = {}) => {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return { refusal: 'invalid-contract' };
  if (Object.keys(patch).some((key) => !CONTRACT_FIELDS.includes(key))) return { refusal: 'unknown-field' };
  const fields = {};
  for (const [key, value] of Object.entries(patch)) {
    let ok = true;
    let next = value;
    if (value === null) {
      ok = key !== 'billingSource' && key !== 'autoRenew';
    } else if (key === 'billingSource') {
      ok = BILLING_SOURCES.includes(value);
    } else if (key === 'autoRenew') {
      ok = typeof value === 'boolean';
    } else if (key === 'paidThrough') {
      ok = isDateMs(value);
    } else if (key === 'price') {
      ok =
        isAmount(value.amount) &&
        isCurrency(value.currency) &&
        PRICE_INTERVALS.includes(value.interval);
      next = ok ? { amount: value.amount, currency: value.currency, interval: value.interval } : null;
    } else if (key === 'billingContact') {
      const name = text(value.name ?? '', 120);
      const email = normalizeEmail(value.email);
      ok = name !== undefined && isPlausibleEmail(email);
      next = { name, email };
    } else {
      next = text(value, key === 'notes' ? 5000 : 200);
      ok = next !== undefined;
    }
    if (!ok) return { refusal: 'invalid-contract' };
    fields[key] = next;
  }
  return { fields };
};

/**
 * A payment staff record: { amount, currency, paidAt, paidThrough, reference }
 * (dates in ms). Returns { payment } or { refusal: 'invalid-payment' }.
 * Paying extends the contract to `paidThrough`.
 */
const paymentRecord = ({ amount, currency, paidAt, paidThrough, reference } = {}) => {
  const ref = reference == null ? null : text(reference, 200);
  if (
    !isAmount(amount) ||
    !isCurrency(currency) ||
    !isDateMs(paidAt) ||
    !isDateMs(paidThrough) ||
    ref === undefined
  ) {
    return { refusal: 'invalid-payment' };
  }
  return { payment: { amount, currency, paidAt, paidThrough, reference: ref } };
};

/** UTC YYYY-MM-DD key for a paidThrough timestamp (ms). */
const paidThroughDay = (ms) => new Date(ms).toISOString().slice(0, 10);

/**
 * Evaluate a team's contract against `nowMs` for daily renewal warnings
 * (90/30/7 days) and auto-inactivation on `paidThrough`.
 *
 * When the job auto-inactivates a team it records `autoInactivatedFor`
 * (`paidThroughDay`) on the contract; if staff manually reactivate the team
 * for that same term without changing `paidThrough`, the next run won't
 * re-inactivate it.
 *
 * Returns { inactivate, notice, daysLeft, paidThroughDay } where `notice` is
 * '90d' | '30d' | '7d' | 'inactive' | null.
 */
const evaluateContractRenewal = ({
  status,
  paidThroughMs,
  autoInactivatedFor = null,
  nowMs = Date.now()
} = {}) => {
  if (!isDateMs(paidThroughMs)) {
    return { inactivate: false, notice: null, daysLeft: null, paidThroughDay: null };
  }
  const day = paidThroughDay(paidThroughMs);
  const remainingMs = paidThroughMs - nowMs;
  const daysLeft = Math.ceil(remainingMs / DAY_MS);

  if (status === 'inactive') {
    // Retry window for the auto-inactivation email only; manually inactivated
    // teams (autoInactivatedFor !== day) get no automatic notices.
    const retryInactiveNotice =
      autoInactivatedFor === day &&
      nowMs >= paidThroughMs &&
      nowMs < paidThroughMs + INACTIVE_NOTICE_RETRY_DAYS * DAY_MS;
    return {
      inactivate: false,
      notice: retryInactiveNotice ? 'inactive' : null,
      daysLeft,
      paidThroughDay: day
    };
  }

  if (nowMs >= paidThroughMs) {
    // Staff manually reactivated this team for the same paidThrough term.
    if (autoInactivatedFor === day) {
      return { inactivate: false, notice: null, daysLeft, paidThroughDay: day };
    }
    return { inactivate: true, notice: 'inactive', daysLeft, paidThroughDay: day };
  }

  if (daysLeft <= 7) return { inactivate: false, notice: '7d', daysLeft, paidThroughDay: day };
  if (daysLeft <= 30) return { inactivate: false, notice: '30d', daysLeft, paidThroughDay: day };
  if (daysLeft <= 90) return { inactivate: false, notice: '90d', daysLeft, paidThroughDay: day };
  return { inactivate: false, notice: null, daysLeft, paidThroughDay: day };
};

/** Parse comma/whitespace-separated staff recipient emails. */
const parseStaffEmails = (raw) => {
  if (typeof raw !== 'string') return [];
  return [
    ...new Set(
      raw
        .split(/[\s,;]+/)
        .map(normalizeEmail)
        .filter(isPlausibleEmail)
    )
  ];
};

/** Stable emailLog document ID for a recipient without a Firebase Auth uid. */
const addressLogKey = (email) => `address:${normalizeEmail(email).replace(/\//g, '_')}`;

module.exports = {
  BILLING_SOURCES,
  PRICE_INTERVALS,
  DAY_MS,
  RENEWAL_WARNING_DAYS,
  INACTIVE_NOTICE_RETRY_DAYS,
  CONTRACT_FIELDS,
  contractPatch,
  paymentRecord,
  paidThroughDay,
  evaluateContractRenewal,
  parseStaffEmails,
  addressLogKey
};

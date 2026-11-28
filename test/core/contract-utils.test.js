/* global describe, it */

/**
 * A team's contract terms (docs/orgs.md#contract-terms): staff patches and
 * payments are validated field by field.
 */

const assert = require('assert');
const {
  DAY_MS,
  contractPatch,
  paymentRecord,
  paidThroughDay,
  evaluateContractRenewal,
  parseStaffEmails,
  addressLogKey
} = require('../../public/functions/contract-utils.js');

describe('contract-utils', () => {
  it('accepts each field, trims text and clears with null', () => {
    const { fields } = contractPatch({
      billingSource: 'invoice',
      price: { amount: 200000, currency: 'usd', interval: 'year', extra: 1 },
      paidThrough: 1800000000000,
      autoRenew: false,
      billingContact: { name: ' Ana ', email: 'AP@Metro.test' },
      invoiceReference: ' PO-123 ',
      notes: null
    });
    assert.deepStrictEqual(fields, {
      billingSource: 'invoice',
      price: { amount: 200000, currency: 'usd', interval: 'year' },
      paidThrough: 1800000000000,
      autoRenew: false,
      billingContact: { name: 'Ana', email: 'ap@metro.test' },
      invoiceReference: 'PO-123',
      notes: null
    });
  });

  it('refuses unknown fields and bad values', () => {
    assert.strictEqual(
      contractPatch({ paidUntil: 1 }).refusal,
      'unknown-field'
    );
    for (const patch of [
      { billingSource: 'cash' },
      { billingSource: null },
      { price: { amount: 1.5, currency: 'usd', interval: 'year' } },
      { price: { amount: 100, currency: 'USD', interval: 'year' } },
      { price: { amount: 100, currency: 'usd', interval: 'week' } },
      { paidThrough: '2027-01-01' },
      { autoRenew: 'yes' },
      { billingContact: { name: 'Ana', email: 'nope' } },
      { invoiceReference: 'x'.repeat(201) }
    ]) {
      assert.strictEqual(contractPatch(patch).refusal, 'invalid-contract');
    }
  });

  it('checks a payment', () => {
    const payment = {
      amount: 200000,
      currency: 'usd',
      paidAt: 1760000000000,
      paidThrough: 1800000000000,
      reference: 'INV-7'
    };
    assert.deepStrictEqual(paymentRecord(payment).payment, payment);
    assert.strictEqual(
      paymentRecord({ ...payment, reference: undefined }).payment.reference,
      null
    );
    assert.strictEqual(
      paymentRecord({ ...payment, amount: -1 }).refusal,
      'invalid-payment'
    );
    assert.strictEqual(
      paymentRecord({ ...payment, paidThrough: undefined }).refusal,
      'invalid-payment'
    );
  });

  describe('evaluateContractRenewal', () => {
    const PAID = Date.UTC(2027, 5, 1); // 2027-06-01
    const DAY = '2027-06-01';

    it('returns nothing when paidThrough is missing or more than 90 days away', () => {
      assert.deepStrictEqual(
        evaluateContractRenewal({
          status: 'active',
          paidThroughMs: null,
          nowMs: PAID - 10 * DAY_MS
        }),
        {
          inactivate: false,
          notice: null,
          daysLeft: null,
          paidThroughDay: null
        }
      );
      assert.strictEqual(
        evaluateContractRenewal({
          status: 'active',
          paidThroughMs: PAID,
          nowMs: PAID - 91 * DAY_MS
        }).notice,
        null
      );
    });

    it('picks the 90, 30 and 7 day warning buckets', () => {
      assert.deepStrictEqual(
        evaluateContractRenewal({
          status: 'active',
          paidThroughMs: PAID,
          nowMs: PAID - 90 * DAY_MS
        }),
        { inactivate: false, notice: '90d', daysLeft: 90, paidThroughDay: DAY }
      );
      assert.strictEqual(
        evaluateContractRenewal({
          status: 'active',
          paidThroughMs: PAID,
          nowMs: PAID - 31 * DAY_MS
        }).notice,
        '90d'
      );
      assert.strictEqual(
        evaluateContractRenewal({
          status: 'active',
          paidThroughMs: PAID,
          nowMs: PAID - 30 * DAY_MS
        }).notice,
        '30d'
      );
      assert.strictEqual(
        evaluateContractRenewal({
          status: 'active',
          paidThroughMs: PAID,
          nowMs: PAID - 7 * DAY_MS
        }).notice,
        '7d'
      );
      assert.strictEqual(
        evaluateContractRenewal({
          status: 'active',
          paidThroughMs: PAID,
          nowMs: PAID - 1 * DAY_MS
        }).notice,
        '7d'
      );
    });

    it('inactivates on or after paidThrough, unless staff reactivated the same term', () => {
      assert.deepStrictEqual(
        evaluateContractRenewal({
          status: 'active',
          paidThroughMs: PAID,
          nowMs: PAID
        }),
        {
          inactivate: true,
          notice: 'inactive',
          daysLeft: 0,
          paidThroughDay: DAY
        }
      );
      // Staff flipped status back to active without extending paidThrough:
      // never fight staff by re-inactivating the same term.
      assert.deepStrictEqual(
        evaluateContractRenewal({
          status: 'active',
          paidThroughMs: PAID,
          autoInactivatedFor: DAY,
          nowMs: PAID + 2 * DAY_MS
        }),
        { inactivate: false, notice: null, daysLeft: -2, paidThroughDay: DAY }
      );
      // Next term (different paidThrough) arms auto-inactivation again.
      const NEXT = Date.UTC(2028, 5, 1);
      assert.strictEqual(
        evaluateContractRenewal({
          status: 'active',
          paidThroughMs: NEXT,
          autoInactivatedFor: DAY,
          nowMs: NEXT
        }).inactivate,
        true
      );
    });

    it('retries the inactive notice briefly for auto-inactivated teams only', () => {
      assert.strictEqual(
        evaluateContractRenewal({
          status: 'inactive',
          paidThroughMs: PAID,
          autoInactivatedFor: DAY,
          nowMs: PAID + 2 * DAY_MS
        }).notice,
        'inactive'
      );
      assert.strictEqual(
        evaluateContractRenewal({
          status: 'inactive',
          paidThroughMs: PAID,
          autoInactivatedFor: DAY,
          nowMs: PAID + 8 * DAY_MS
        }).notice,
        null
      );
      // Manually inactivated before or after paidThrough: no auto notices.
      assert.strictEqual(
        evaluateContractRenewal({
          status: 'inactive',
          paidThroughMs: PAID,
          autoInactivatedFor: null,
          nowMs: PAID - 7 * DAY_MS
        }).notice,
        null
      );
      assert.strictEqual(
        evaluateContractRenewal({
          status: 'inactive',
          paidThroughMs: PAID,
          autoInactivatedFor: null,
          nowMs: PAID + DAY_MS
        }).notice,
        null
      );
    });
  });

  it('parses staff email lists and builds emailLog address keys', () => {
    assert.deepStrictEqual(
      parseStaffEmails(
        ' Team@3dstreet.com, ops@3dstreet.com; bad, team@3dstreet.com '
      ),
      ['team@3dstreet.com', 'ops@3dstreet.com']
    );
    assert.deepStrictEqual(parseStaffEmails(null), []);
    assert.strictEqual(paidThroughDay(Date.UTC(2027, 0, 5)), '2027-01-05');
    assert.strictEqual(
      addressLogKey(' AP@Metro.test '),
      'address:ap@metro.test'
    );
  });
});

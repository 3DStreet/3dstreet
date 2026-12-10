/* global describe, it */

/**
 * Team AI token wallets (#1267 Phase 3): monthly top-up, member caps.
 */

const assert = require('assert');
const {
  monthKey,
  defaultMonthlyBudget,
  siteLicenseMemberCap,
  budgetChange,
  refillWallet,
  memberAvailable,
  walletChargeRefusal,
  isValidCap,
  isValidGrant,
  isValidPrice,
  tokensForPrice,
  defaultMemberCap,
  defaultTeamStorageGb
} = require('../../public/functions/wallet-utils.js');

describe('wallet-utils', () => {
  it('keys months like the personal refill (0-based month)', () => {
    assert.strictEqual(monthKey(new Date(2026, 10, 20)), '2026-10');
  });

  it('defaults the budget to the plan allowance per seat', () => {
    assert.strictEqual(defaultMonthlyBudget('PRO', 10), 1000);
    assert.strictEqual(defaultMonthlyBudget('MAX', 3), 1500);
    assert.strictEqual(defaultMonthlyBudget('FREE', 3), 0);
    assert.strictEqual(siteLicenseMemberCap('PRO'), 100);
    assert.strictEqual(siteLicenseMemberCap('MAX'), 500);
  });

  describe('price-first teams', () => {
    it('buys tokens at pack price, per month', () => {
      assert.strictEqual(tokensForPrice(2500), 2083);
      assert.strictEqual(tokensForPrice(9000), 7500);
      for (const usd of [1, 7, 999, 6500]) {
        // Never more than the price is worth at $0.10 a token.
        assert.ok(tokensForPrice(usd) * 12 <= usd * 10, String(usd));
      }
    });

    it('takes whole-dollar prices up to the typo guard', () => {
      assert.strictEqual(isValidPrice(1), true);
      assert.strictEqual(isValidPrice(100000), true);
      for (const bad of [0, -1, 99.5, 100001, '2500', null]) {
        assert.strictEqual(isValidPrice(bad), false, String(bad));
      }
    });

    it('shares tokens per member: even split, else one subscription, never above the team', () => {
      assert.strictEqual(defaultMemberCap('MAX', 15, 7500), 500);
      assert.strictEqual(defaultMemberCap('PRO', 80, 541), 6);
      assert.strictEqual(defaultMemberCap('PRO', null, 2083), 100);
      assert.strictEqual(defaultMemberCap('MAX', null, 2083), 500);
      assert.strictEqual(defaultMemberCap('PRO', null, 0), 0);
    });

    it('defaults team storage to 100 GB, or more with many seats', () => {
      assert.strictEqual(defaultTeamStorageGb('PRO', null), 100);
      assert.strictEqual(defaultTeamStorageGb('PRO', 15), 100);
      assert.strictEqual(defaultTeamStorageGb('MAX', 8), 200);
    });

    it('caps a grant at 10,000 tokens', () => {
      assert.strictEqual(isValidGrant(10000), true);
      for (const bad of [10001, 0, 1.5]) {
        assert.strictEqual(isValidGrant(bad), false, String(bad));
      }
    });
  });

  describe('budgetChange', () => {
    const change = (wallet, plan = 'MAX', seats = 5) =>
      budgetChange({ wallet, plan, seats, key: '2026-10' });

    it('adds an increase right away after the top-up, else leaves it to the top-up', () => {
      const wallet = { monthlyTokenBudget: 300, lastRefill: '2026-10' };
      assert.deepStrictEqual(change(wallet), { budget: 2500, addNow: 2200 });
      for (const lastRefill of ['2026-9', null]) {
        assert.deepStrictEqual(change({ ...wallet, lastRefill }), {
          budget: 2500,
          addNow: 0
        });
      }
    });

    it('takes nothing back on a decrease', () => {
      const wallet = { monthlyTokenBudget: 5000, lastRefill: '2026-10' };
      assert.deepStrictEqual(change(wallet, 'MAX', 2), {
        budget: 1000,
        addNow: 0
      });
    });

    it('leaves a custom or unchanged budget alone', () => {
      assert.strictEqual(
        change({ monthlyTokenBudget: 3000, customBudget: true }),
        null
      );
      assert.strictEqual(change({ monthlyTokenBudget: 2500 }), null);
    });
  });

  describe('refillWallet', () => {
    const wallet = {
      genToken: 40,
      monthlyTokenBudget: 1000,
      lastRefill: '2026-9'
    };

    it('tops up to the budget once in a new month', () => {
      const refilled = refillWallet(wallet, '2026-10');
      assert.strictEqual(refilled.genToken, 1000);
      assert.strictEqual(refilled.lastRefill, '2026-10');
      assert.deepStrictEqual(refillWallet(refilled, '2026-10'), refilled);
    });

    it('keeps tokens bought above the budget', () => {
      assert.strictEqual(
        refillWallet({ ...wallet, genToken: 1500 }, '2026-10').genToken,
        1500
      );
    });

    it('does nothing within the same month', () => {
      assert.strictEqual(refillWallet(wallet, '2026-9').genToken, 40);
    });

    it('starts an unused wallet at its budget', () => {
      assert.strictEqual(
        refillWallet({ monthlyTokenBudget: 200 }, '2026-10').genToken,
        200
      );
    });
  });

  describe('member limits', () => {
    const wallet = { genToken: 300, memberMonthlyCap: 50 };

    it('limits what a member can spend to the rest of their cap', () => {
      assert.strictEqual(memberAvailable({ wallet, usedThisMonth: 45 }), 5);
      assert.strictEqual(memberAvailable({ wallet, usedThisMonth: 60 }), 0);
      assert.strictEqual(
        memberAvailable({ wallet: { genToken: 20, memberMonthlyCap: 50 } }),
        20
      );
      assert.strictEqual(
        memberAvailable({ wallet: { genToken: 300, memberMonthlyCap: null } }),
        300
      );
    });

    it('refuses over the cap first, then an empty wallet', () => {
      assert.strictEqual(
        walletChargeRefusal({ wallet, usedThisMonth: 48, cost: 5 }),
        'member-cap'
      );
      assert.strictEqual(
        walletChargeRefusal({
          wallet: { genToken: 3, memberMonthlyCap: null },
          cost: 5
        }),
        'wallet-empty'
      );
      assert.strictEqual(
        walletChargeRefusal({ wallet, usedThisMonth: 10, cost: 5 }),
        null
      );
    });

    it('validates caps', () => {
      assert.ok(isValidCap(null));
      assert.ok(isValidCap(0));
      assert.ok(!isValidCap(-1));
      assert.ok(!isValidCap(2.5));
    });
  });
});

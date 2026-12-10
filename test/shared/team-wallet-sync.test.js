/**
 * The client's team wallet math (src/shared/utils/teamWallet.js) must match
 * the server's (public/functions/wallet-utils.js), or the app would show a
 * balance the server then refuses.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import * as client from '@shared/utils/teamWallet.js';

const require = createRequire(import.meta.url);
const server = require('../../public/functions/wallet-utils.js');

const wallets = [
  {},
  { genToken: 40, monthlyTokenBudget: 1000, lastRefill: '2026-9' },
  { genToken: 1500, monthlyTokenBudget: 1000, lastRefill: '2026-9' },
  { genToken: 40, monthlyTokenBudget: 1000, lastRefill: '2026-10' },
  { genToken: 300, memberMonthlyCap: 50, monthlyTokenBudget: 0 },
  { genToken: -5, memberMonthlyCap: null }
];

describe('team wallet client/server sync', () => {
  it('keys months the same way', () => {
    const date = new Date(2026, 10, 20);
    expect(client.monthKey(date)).toBe(server.monthKey(date));
  });

  it('refills and limits members the same way', () => {
    for (const wallet of wallets) {
      expect(client.refillWallet(wallet, '2026-10')).toEqual(
        server.refillWallet(wallet, '2026-10')
      );
      for (const usedThisMonth of [0, 45, 60]) {
        expect(client.memberAvailable({ wallet, usedThisMonth })).toBe(
          server.memberAvailable({ wallet, usedThisMonth })
        );
      }
    }
  });
});

describe('billingOrgOf', () => {
  it('is the active team only when it is active and the user holds a seat', async () => {
    const { billingOrgOf } = await import('@shared/utils/teamWallet.js');
    const user = (role, status = 'active', activeOrgId = 'o1') => ({
      activeOrgId,
      orgs: [{ orgId: 'o1', role, status }]
    });
    expect(billingOrgOf(user('member'))).toBe('o1');
    expect(billingOrgOf(user('owner'))).toBe('o1');
    expect(billingOrgOf(user('viewer'))).toBe(null);
    expect(billingOrgOf(user('member', 'inactive'))).toBe(null);
    // A team pays wherever its seat holders work, Personal included.
    expect(billingOrgOf(user('member', 'active', null))).toBe('o1');
    expect(billingOrgOf(user('member', 'active', 'gone'))).toBe('o1');
    expect(billingOrgOf(user('member', 'inactive', null))).toBe(null);
    expect(billingOrgOf(null)).toBe(null);
  });

  it('with several teams: the active one, else the first active seat by id', async () => {
    const { billingOrgOf } = await import('@shared/utils/teamWallet.js');
    const orgs = [
      { orgId: 'b', role: 'member', status: 'active' },
      { orgId: 'a', role: 'viewer', status: 'active' },
      { orgId: 'c', role: 'owner', status: 'active' },
      { orgId: 'aa', role: 'member', status: 'inactive' }
    ];
    expect(billingOrgOf({ activeOrgId: 'c', orgs })).toBe('c');
    expect(billingOrgOf({ activeOrgId: null, orgs })).toBe('b');
    expect(billingOrgOf({ activeOrgId: 'a', orgs })).toBe('b');
    expect(billingOrgOf({ activeOrgId: 'aa', orgs })).toBe(null);
    // Staff on a customer's team: it pays only while it's their active team.
    const staff = [
      { orgId: 'a', role: 'owner', status: 'active', isStaff: true }
    ];
    expect(billingOrgOf({ activeOrgId: null, orgs: staff })).toBe(null);
    expect(billingOrgOf({ activeOrgId: 'a', orgs: staff })).toBe('a');
  });

  it('is refused, not personal, for a seat in an inactive active team', async () => {
    const { inactiveBillingOrgOf } =
      await import('@shared/utils/teamWallet.js');
    const user = (role, status, activeOrgId = 'o1') => ({
      activeOrgId,
      orgs: [{ orgId: 'o1', role, status }]
    });
    expect(inactiveBillingOrgOf(user('member', 'inactive'))).toBe('o1');
    expect(inactiveBillingOrgOf(user('viewer', 'inactive'))).toBe(null);
    expect(inactiveBillingOrgOf(user('member', 'active'))).toBe(null);
    expect(inactiveBillingOrgOf(user('member', 'inactive', null))).toBe(null);
    expect(inactiveBillingOrgOf(null)).toBe(null);
  });
});

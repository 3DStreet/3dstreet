/**
 * Team AI token wallets (#1267 Phase 3, docs/team-wallet.md) — the pure
 * rules, no Firebase. The Firestore side is in team-wallet.js.
 *
 * A team's wallet (orgWallets/{orgId}) holds genTokens that its members
 * spend instead of their own while it's their active team and they hold a
 * seat in it (userOrgs/{uid}.activeOrgId). Each month it is topped up to the team's
 * monthlyTokenBudget (like a personal refill: tokens added on top are part of
 * the balance, so they only raise it above the budget until spent), so the team's AI cost per month is capped by its budget. An optional
 * memberMonthlyCap limits what one member spends per month.
 */

const { computeMonthlyRefill } = require('./token-packs.js');

// Per-seat monthly allowance a new team's budget defaults to: the same
// tokens its members would get from a personal subscription to its plan.
const BUDGET_PER_SEAT = { PRO: 100, MAX: 500 };

/** 'YYYY-M' (month 0-based), the key the personal refill already uses. */
const monthKey = (date = new Date()) => `${date.getFullYear()}-${date.getMonth()}`;

/**
 * A site license's default limit per member per month (owners change it):
 * what one personal subscription to its plan gives, so one member can't
 * spend the whole shared budget.
 */
const siteLicenseMemberCap = (plan) => BUDGET_PER_SEAT[plan] || BUDGET_PER_SEAT.PRO;

const defaultMonthlyBudget = (plan, seats) => (BUDGET_PER_SEAT[plan] || 0) * (seats || 0);

/**
 * What changes in a wallet when its team's plan or seats change: { budget,
 * addNow }, or null for nothing. The budget follows the plan and seats unless
 * staff set a custom one. An increase is also added right away when this
 * month's top-up already happened (else the top-up brings it); a decrease
 * waits for the next month, taking nothing back.
 */
const budgetChange = ({ wallet = {}, plan, seats, key = monthKey() }) => {
  if (wallet.customBudget) return null;
  const budget = defaultMonthlyBudget(plan, seats);
  const before = wallet.monthlyTokenBudget || 0;
  if (budget === before) return null;
  return {
    budget,
    addNow: wallet.lastRefill === key ? Math.max(0, budget - before) : 0
  };
};

/**
 * The wallet after this month's top-up: genToken raised to monthlyTokenBudget
 * the first time the wallet is used in a new month, else unchanged.
 */
const refillWallet = (wallet = {}, key = monthKey()) => {
  if (wallet.lastRefill === key) return { ...wallet };
  return {
    ...wallet,
    genToken: computeMonthlyRefill(wallet.genToken, wallet.monthlyTokenBudget || 0),
    lastRefill: key
  };
};

/**
 * What `uid` may still spend from the wallet this month: its balance, capped
 * by what's left of the member's monthly cap (null = no cap).
 */
const memberAvailable = ({ wallet = {}, usedThisMonth = 0 }) => {
  const balance = Math.max(0, wallet.genToken || 0);
  const cap = wallet.memberMonthlyCap;
  if (cap === null || cap === undefined) return balance;
  return Math.max(0, Math.min(balance, cap - usedThisMonth));
};

/**
 * Null when `uid` can spend `cost` from the (refilled) wallet, else the
 * reason: 'member-cap' (their monthly cap is reached) or 'wallet-empty'.
 */
const walletChargeRefusal = ({ wallet = {}, usedThisMonth = 0, cost }) => {
  const cap = wallet.memberMonthlyCap;
  if (cap !== null && cap !== undefined && usedThisMonth + cost > cap) return 'member-cap';
  if ((wallet.genToken || 0) < cost) return 'wallet-empty';
  return null;
};

const isValidCap = (cap) => cap === null || (Number.isInteger(cap) && cap >= 0 && cap <= 1000000);
const isValidBudget = (budget) => Number.isInteger(budget) && budget >= 0 && budget <= 10000000;

/*
 * Price-first team setup (docs/team-wallet.md#price). Staff enter what a team
 * pays a year; its tokens follow from that at pack price and can be lowered,
 * never raised past what the price buys. Mirrored for the staff form in
 * src/editor/components/admin/StaffTeamsModal.jsx.
 */
const TOKENS_PER_USD = 10; // pack price, $0.10 a token (token-packs.js)
// Rejects an obviously mistyped price, such as an extra zero.
const MAX_ANNUAL_PRICE_USD = 100000;
const MAX_TOKEN_GRANT = 10000; // one "add tokens now"
const DEFAULT_TEAM_STORAGE_GB = 100;
const STORAGE_GB_PER_SEAT = { PRO: 5, MAX: 25 };

const isValidPrice = (usd) => Number.isInteger(usd) && usd >= 1 && usd <= MAX_ANNUAL_PRICE_USD;
/** What an annual price buys each month at pack price. */
const tokensForPrice = (usd) => Math.floor((usd * TOKENS_PER_USD) / 12);
/**
 * A member's monthly share when staff leave it blank: an even split of the
 * team's tokens with a seat limit, else one personal subscription's worth,
 * never more than the team has.
 */
const defaultMemberCap = (plan, seats, budget) =>
  seats ? Math.floor(budget / seats) : Math.min(siteLicenseMemberCap(plan), budget);
/** The team library's storage when staff leave it blank. */
const defaultTeamStorageGb = (plan, seats) =>
  Math.max(DEFAULT_TEAM_STORAGE_GB, (STORAGE_GB_PER_SEAT[plan] || STORAGE_GB_PER_SEAT.PRO) * (seats || 0));
const isValidGrant = (tokens) => Number.isInteger(tokens) && tokens > 0 && tokens <= MAX_TOKEN_GRANT;

module.exports = {
  BUDGET_PER_SEAT,
  monthKey,
  defaultMonthlyBudget,
  siteLicenseMemberCap,
  budgetChange,
  refillWallet,
  memberAvailable,
  walletChargeRefusal,
  isValidCap,
  isValidBudget,
  TOKENS_PER_USD,
  MAX_ANNUAL_PRICE_USD,
  MAX_TOKEN_GRANT,
  isValidPrice,
  tokensForPrice,
  defaultMemberCap,
  defaultTeamStorageGb,
  isValidGrant
};

# Team AI token wallets (#1267 Phase 3)

A team ([orgs.md](orgs.md)) pays its members' AI generations from one
wallet, so what the team spends stays within the budget it pays for.

## Who pays

- The user's **active team** pays: `userOrgs/{uid}.activeOrgId`, picked in
  the team switcher of the profile menu (any team they belong to, or
  Personal = null) with `orgSetActive`. The out-of-tokens modal's "Use my
  own tokens instead" switches to Personal.
- It's re-checked at every charge (`resolveBillingOrg`): the active team
  pays while the user holds a seat in it (owner, admin, member). Personal or
  a viewer's team: their own tokens pay. An inactive team pays nothing, and
  the charge is refused (`org-inactive`) instead of falling back: their own
  tokens pay only once they switch to Personal.
- Joining a first team makes it active, unless the user already picked a
  workspace; after that only they switch. Leaving the active team goes back
  to Personal (`userOrgsPatch` in `orgs.js`): the `activeOrgId` key is
  removed, while picking Personal stores null. A role change keeps it.
- A team seat no longer refills personal tokens each month.

## The wallet

`orgWallets/{orgId}` = { genToken, monthlyTokenBudget, customBudget, memberMonthlyCap
(null = no limit), lastRefill: 'YYYY-M' (month 0-based) } and
`orgWallets/{orgId}/usage/{YYYY-M}` = { total, members: { [uid]: tokens } }.

- **Monthly budget:** on the first charge of a month the balance is topped
  up to `monthlyTokenBudget` (never lowered). Like a personal refill, tokens
  added on top are part of the same balance: they aren't kept apart, so a
  top-up adds only what's missing to reach the budget.
  It's set by the team's price (below) and so `customBudget`: plan and seat
  changes leave it alone. (A wallet without a price, from before pricing,
  still follows the plan's allowance per seat through `budgetChange` in
  `updateOrg`: an increase is added right away, a decrease waits for the
  next month.)
- **Limit per member:** `memberMonthlyCap` is set when the team is created
  (below); owners and admins change it (`orgSetMemberCap`, team settings →
  AI tokens), which also lists each member's usage this month.

## Price

Staff set a team up from what it pays a year (`annualPriceUsd`, kept on
`orgContracts/{orgId}`, read by staff and the team's owners), and the rest
follows from it (`wallet-utils.js`; the staff form previews the same math):

- **Tokens:** the monthly budget is what the price buys at pack price
  (`tokensForPrice`: price × 10 ÷ 12, so $2,500 a year → 2,083 a month).
  Staff can lower it (0 = no AI), never raise it past what the price buys
  (`over-price`); to give more, raise the price. A new price resets the
  budget to what it buys unless a lower one comes with it. The price is
  only checked against a typo guard (`MAX_ANNUAL_PRICE_USD`, $100,000).
- **Per member:** blank defaults to an even share with a seat limit
  (budget ÷ seats), else one personal subscription's month (Pro 100, Max
  500), never more than the team has (`defaultMemberCap`).
- **Storage:** the team library defaults to 100 GB, or the plan's storage
  per seat when that's more (`defaultTeamStorageGb`).
- **Grants:** "add tokens now" adds at most `MAX_TOKEN_GRANT` (10,000) at a
  time (`over-grant-cap`).

`orgCreate` takes `annualPriceUsd` (required), `seats` (null = no seat
limit) and optional `monthlyTokenBudget`, `memberMonthlyCap` and
`storageLimitGb`; `orgUpdateWallet` takes `annualPriceUsd`,
`monthlyTokenBudget` and `addTokens`
(`adminTools.updateTeamWallet(orgId, { annualPriceUsd, monthlyTokenBudget, addTokens })`).
Members never see the price: what they see is still the wallet.

- Members read their team's wallet and usage (the app shows what they can
  still spend); only functions write them.

## Charging and refunds

`chargeGenerationTokens` (`token-management.js`) resolves who pays inside
its transaction. For a team, `prepareWalletCharge` refills, refuses with
`resource-exhausted` and `details.reason` `member-cap` or `wallet-empty`,
then charges the wallet and counts the usage; the job records
`chargedOrgId` and `chargedMonth`. Refunds (`refundSplatToken`,
`refundFalJobInline`) give those tokens back to that wallet and that
month. The pre-flight checks before a job use `spendableGenTokens`, and
`tokenLog` entries carry `orgId`.

## Client

`AuthProvider` follows the billing team's wallet and month usage and
exposes an effective `tokenProfile`: `genToken` is what the member can
still spend from the team, `personalGenToken` their own balance, and
`billing` = { orgId, teamName, balance, monthlyTokenBudget,
memberMonthlyCap, usedThisMonth }. Everything that reads `genToken`
(token counts, the generator's checks) follows. The math mirrors the
server's (`src/shared/utils/teamWallet.js` ↔ `wallet-utils.js`, checked by
`test/shared/team-wallet-sync.test.js`). The token card and the buy-tokens
modal explain team-paid tokens instead of selling packs.

## Tests

- `test/core/wallet-utils.test.js`: refill, member limit, refusals.
- `test/rules/team-wallet.emulator.test.js`: charges, limit, empty wallet,
  fallback to own tokens, refunds, keeping who pays in sync, settings.
- `test/rules/orgs.rules.test.js`: wallet and usage read rules.

## Teams created before wallets

Only test data (teams weren't released before wallets): such a team has no
wallet, so its budget is 0 and team charges are refused (`wallet-empty`)
until staff set one with `orgUpdateWallet`. Its members pick it in the
team switcher.

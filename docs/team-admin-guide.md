# Teams Admin Guide & Domain Migration Runbook

Operational guide for 3DStreet Admins managing teams (organizations), contracts,
wallets, renewals, bulk transfers, and legacy domain migrations. For technical
architecture, data schemas, and security rules, see [orgs.md](orgs.md),
[team-scenes.md](team-scenes.md), [team-wallet.md](team-wallet.md), and
[team-assets.md](team-assets.md).

## Opening the Admin UI

Requires a Firebase Auth account with the `{ admin: true }` custom claim:

- **Hub:** `https://3dstreet.app/#admin` (or click **Admin** in the Profile menu, shown only when signed in with the `admin` claim)
- **Teams:** `#admin/teams` — create teams, edit terms, renewal/contract reference, tokens, and run bulk transfers
- **Feed:** `#admin/feed`, a live feed of what people create, replacing the public Discord posts for anything private or team-paid. Today it lists AI generation jobs (`images`, `videos`, `meshes`, `splats`) across all users, with filters and visibility badges.
- **System Health:** `#admin/health` — heartbeats and run summaries for scheduled jobs, including `checkTeamRenewals`

All actions are also exposed on `window.adminTools` in the browser console (`src/shared/services/firebase.js`), calling the same admin-gated Cloud Functions.

---

## Creating a team

Open `#admin/teams` → **New team**:

1. **Name & Plan:** Team name (up to 80 chars) and plan (`PRO` or `MAX`).
2. **Owner email:**
   - Enter the customer's owner email: if they already have an account they are added immediately as Owner; otherwise an Owner invitation email is sent.
   - **Leave blank** to set yourself (the creating 3DStreet Admin) as the initial Owner. Because 3DStreet Admin accounts carry `isStaff: true`, you take **0 customer seats**. This is the easiest workflow when preparing projects and bulk-transferring scenes before handing the team over to the customer.
3. **License type:**
   - **Seats:** Set the seat count. Leave **Monthly token budget** and **Storage limit** blank to derive them automatically from plan × seats (`PRO`: 100 tokens & 5 GB/seat; `MAX`: 500 tokens & 25 GB/seat).
   - **Site license:** No seat cap; everyone with a verified email on the team's `domains` joins as a Member. Both **Monthly token budget** and **Storage limit (GB)** are **required** (never derived from seats). The per-member monthly AI token cap starts at one personal allowance (`PRO`: 100, `MAX`: 500); team Owners and Managers can adjust it in Settings.
4. **Domains (optional):** Comma/space-separated email domains for automatic domain join (e.g. `example.edu`). Subdomains (`dept.example.edu`) match automatically.

### Converting a seat team to a site license (or back)

- **Seats → Site license:** First save a custom **Monthly budget** under **Tokens** (or pass `monthlyTokenBudget` to `adminTools.updateTeamWallet`), then under **Terms** switch **License** to `site license` and enter a **Storage limit (GB)**. If the team has no per-member cap yet, it automatically receives the default cap for its plan.
- **Site license → Seats:** Switch **License** to `seats` and enter a seat count. Existing members are never removed; new invites/acceptances wait until seats are free.

---

## Renewals and contract link

Each team's minimal renewal record lives in `orgContracts/{orgId}` (readable by 3DStreet Admins and the team's Owners; edited under **Renewal & contract** on `#admin/teams`). Pricing, invoices, and payment history stay in our external billing tools rather than Firebase:

- **Fields:** `paidThrough` (UTC date), `autoRenew`, `billingContact` (name + email for finance/AP), and an optional `contractUrl` (`https://...` link to the signed agreement/order form, surfaced as a **View contract** link to team Owners in Settings → Usage and billing alongside the paid-through date).
- **Recording a renewal:** Update **Paid through** under **Renewal & contract** to the new end date. Advancing `paidThrough` clears any prior `autoInactivatedFor` marker, and setting a future `paidThrough` date on an `inactive` team automatically reactivates it back to `active`.
- **Automated renewal warnings & inactivation (`checkTeamRenewals`, daily 08:00 PT):**
  - **90, 30, and 7 days before `paidThrough`:** Sends localized renewal warnings through `sendLifecycleEmail` (outbound transactional stream, deduped once per window per term) to non-staff team Owners, `billingContact`, and staff (`TEAM_RENEWAL_STAFF_EMAIL`, defaulting to `team@3dstreet.com`).
  - **On or after `paidThrough`:** Sets an active team to `status: 'inactive'` (read-only), stamps `autoInactivatedFor: YYYY-MM-DD`, and sends the inactive notice to the same recipients.
  - **Manual override when payment is in transit:** Either bump `paidThrough` out (e.g. +30 days) under **Renewal & contract**, or flip `status` back to `active` under **Terms** — because `autoInactivatedFor` is recorded for that `paidThrough` date, the next day's cron will **not** re-inactivate the team for that same term.
  - **Dry-run on demand:** `await adminTools.triggerTeamRenewals()` (defaults to `dryRun: true`; pass `{ dryRun: false }` to execute).

---

## Managing tokens and wallet

Under **Tokens** on `#admin/teams`:

- **Monthly budget:** Automatically tracks `plan × seats` unless set to a custom value (`customBudget: true`). Increases take effect immediately (adding the difference to the current balance); decreases take effect at the next monthly refill. On seat teams, click **Budget back to plan and seats** to return to the formula.
- **Add tokens now:** Adds one-off tokens immediately to the wallet balance (logged in `tokenLog` with `source: 'staff-org-grant'`). Like personal top-ups, they share the same balance as the monthly refill.
- **Per-member cap:** Controlled by the team's Owners and Managers in Settings → Usage and billing.

---

## Inactivating and reactivating a team

Set **Status** to `inactive` under **Terms** (or let `checkTeamRenewals` inactivate on `paidThrough`):

- **What keeps working:** All members stay in the team; every team scene (including team-only scenes) can still be opened and viewed; **Copy to Personal** still works when enabled.
- **What pauses:** Editing or creating team scenes, changing scene sharing/visibility, deleting scenes, uploading or editing library assets, sending/accepting invitations, domain auto-join, plan entitlement from the team seat, and team AI token charges (refused with `org-inactive` — never silently falls back to personal tokens; members must switch to Personal in the profile menu to spend their own tokens).
- **Reactivating:** Setting a future **Paid through** date under **Renewal & contract** automatically restores `status: 'active'`, or flip **Status** back to `active` under **Terms**. Everything returns immediately.

---

## Bulk transfer (onboarding existing scenes & assets)

Use **Bulk transfer into team** on `#admin/teams` to migrate personal scenes (and their referenced personal uploaded assets) into an active team. You can run transfers from multiple source accounts into the same team (e.g. a client's personal account, then your own prep scenes).

1. Select the target team on `#admin/teams` and scroll to **Bulk transfer into team**.
2. Enter the **Source email** (or **Source UID**), pick an optional **Target project** from the dropdown, and leave **Copy referenced personal assets** checked unless you want to skip assets.
   - Optionally paste specific scene URLs (`/scenes/<id>`) or IDs to limit the query before loading.
3. Click **Load & preview scenes** (`dryRun: true` — makes no changes):
   - Filter by title, open any scene in a new tab to verify it, and check/uncheck which scenes to include.
   - Confirm **After move** visibility: moving **never changes visibility** (`public` stays `public`, `unlisted` stays `unlisted`, `private` becomes `team-only`).
   - Check the **Assets** table (`copy`, `reuse` if already copied into this team, or `missing`) and verify **Storage** fits within the team's limit.
4. Enter a **Written approval reference** (e.g. email date or ticket link confirming authorization to transfer the user's scenes).
5. Click **Run transfer**.
   - Referenced personal assets are copied into the team library (originals remain untouched in the author's personal library) and scene JSON asset references are repointed to `org:<orgId>`.
   - An audit log and pre-transfer snapshots are saved in `orgTransfers/{transferId}` (admin-only read).
6. **Undo:** Under **Recent transfers**, click **Undo** on any completed transfer to restore moved scenes back to personal with their pre-transfer asset references and soft-delete the team asset copies created by that transfer. Scenes the team has edited since (when their asset references were rewritten) stay in the team, with the asset copies they use, and are listed after the undo so you can move them by hand.

### Converting a personal Stripe subscription to a team (interim manual process)

Automated Stripe subscription conversion (preserving an existing Stripe subscription on an org) is deferred until self-service team billing lands. Until then:

1. Create the team in `#admin/teams` and set its **Paid through** date, billing contact, and optional **Contract URL**.
2. Run **Bulk transfer** to move their personal scenes and referenced assets into the team.
3. If they have leftover purchased personal AI tokens to carry over, add them under **Tokens → Add tokens now**.
4. Cancel or credit the personal subscription in the Stripe dashboard so they are not double-billed once their team seat provides Pro/Max.

---

## Domain migration runbook (`ALLOWED_PRO_TEAM_DOMAINS` → Team)

Use this checklist to move an existing customer off the legacy `ALLOWED_PRO_TEAM_DOMAINS` secret into a managed team without interrupting anyone's Pro access.

### 1. Audit active users on the domain

- Count how many accounts currently use the domain (including subdomains such as `dept.example.edu`) so you know whether a seat team or site license fits.
- **Warning:** On a seat-capped team, anyone who signs in after seats are full will **not** join and will **lose Pro** once the domain is removed from `ALLOWED_PRO_TEAM_DOMAINS`. If the contract covers a whole domain (e.g. a university department or school), use a **site license**.

### 2. Create the team in `#admin/teams`

- **If site license:**
  - Set **License** to `site license`, choose `PRO` or `MAX`, and provide both **Monthly token budget** and **Storage limit (GB)**.
  - Confirm the default per-member monthly cap (`PRO`: 100, `MAX`: 500) matches the agreement; Owners/Managers can adjust it later in Settings.
- **If seat team:**
  - Set **Seats** ≥ current active users plus headroom.
- Set **Domains** to the verified customer domain(s) (e.g. `example.edu`; subdomains match automatically). Everyone joining by domain joins as a **Member**.
- Leave **Owner email** blank if you want to finish setup first, or enter the primary customer contact's email to add/invite them as Owner immediately.
- Fill in **Renewal & contract** (`paidThrough`, `autoRenew`, `billingContact`, and optional `contractUrl`).
- If the customer wants members restricted to editing only their own scenes (e.g. a class), have an Owner/Manager set **What members can edit** → *Only scenes they created* in Settings → Manage team (and optionally enable **Copy to Personal** for students).

### 3. Verify before removing from `ALLOWED_PRO_TEAM_DOMAINS`

- While the domain is still in `ALLOWED_PRO_TEAM_DOMAINS`, existing users keep legacy domain Pro even before signing in again.
- Confirm that signing in with a verified email on the domain triggers `autoJoinDomainOrgs` (`checkUserProStatus`), adds the user as a `member` of the new team, shows the one-time *"Joined {team}"* notice, and switches their active workspace to the team.
- Confirm any customer Owners/Managers have accepted their invitations and can see Settings → Manage team and Usage and billing.

### 4. Remove the domain from `ALLOWED_PRO_TEAM_DOMAINS`

- Update the `ALLOWED_PRO_TEAM_DOMAINS` Firebase secret to remove the migrated domain (keep all other unmigrated domains intact) and deploy the functions that read it.

### 5. Post-cutover verification

- Sign in (or inspect `checkUserProStatus`) with a domain user (and a subdomain user if applicable):
  - `orgPlan` returns `PRO` or `MAX` and `orgs` lists the new team as `active`.
  - Plan badge shows `PRO · {Team}` or `MAX · {Team}`.
  - AI generation charges the team wallet (`orgWallets/{orgId}`) rather than personal tokens.
  - Personal billing no longer shows *"Plan: Pro (from {domain})"*.
- If any user unexpectedly loses Pro (for example, unverified email or full seat cap), either have them verify their email / raise the seat cap, or temporarily re-add the domain to `ALLOWED_PRO_TEAM_DOMAINS` while resolving.

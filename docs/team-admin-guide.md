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

Open `#admin/teams` (a list of teams; click one to open its page) → **+ New team**:

Only the name and the **annual price** are required; everything else has a default that follows from the price.

1. **Team name** and **Owner email:**
   - Enter the customer's owner email: if they already have an account they are added immediately as Owner; otherwise an Owner invitation email is sent.
   - **Leave blank** to set yourself (the creating 3DStreet Admin) as the initial Owner. Because 3DStreet Admin accounts carry `isStaff: true`, you take **0 customer seats**. This is the easiest workflow when preparing projects and bulk-transferring scenes before handing the team over to the customer; invite the customer as Owner afterwards.
2. **Who joins:**
   - **Plan** (`PRO` or `MAX`): the features members get and each member's **personal** storage (Pro 5 GB, Max 25 GB). Their AI comes from the team's tokens, not the plan.
   - **Email domains** (optional): verified emails on these join automatically (subdomains match). Owners and Managers can always invite anyone as well.
   - **Seat limit** (optional): blank means no limit. With a number, domain joins and invitations stop when the team is full.
3. **Price and allowances:**
   - **Annual price (USD)**, required: what they pay a year, in USD as invoiced (convert other currencies at the invoice rate). With a seat limit, the hint shows the list price (Pro $84, Max $600 per seat a year) with **Use it** to fill it in.
   - **Team tokens a month:** blank = what the price buys at pack price ($0.10 a token: $2,500 a year → 2,083 a month), shared by the whole team. You can lower it (0 = no AI), never raise it past what the price buys; to give more, raise the price.
   - **Limit per member a month:** blank = an even share with a seat limit (tokens ÷ seats), else one subscription's worth (Pro 100, Max 500). Owners and Managers can change it in Settings.
   - **Team storage (GB):** the shared team library only (members' personal libraries don't count). Blank = 100 GB, or more with many seats.
4. The summary line shows the price, plan, seats, tokens and storage before you click **Create team**.

### Removing or adding a seat limit

Under **Terms** on the team's page, clear **Seat limit** for no limit, or enter one. Existing members are never removed; when a team is over its limit, new invitations and joins wait until seats are free.

---

## Renewals and contract link

Each team's minimal renewal record lives in `orgContracts/{orgId}` (readable by 3DStreet Admins and the team's Owners; edited under **Renewal & contract** on `#admin/teams`). Pricing, invoices, and payment history stay in our external billing tools rather than Firebase:

- **Fields:** `paidThrough` (UTC date), `autoRenew`, `billingContact` (name + email for finance/AP), and an optional `contractUrl` (`https://...` link to the signed agreement/order form, surfaced as a **View contract** link to team Owners on the team's page in Settings alongside the paid-through date).
- **Recording a renewal:** Update **Paid through** under **Renewal & contract** to the new end date. Advancing `paidThrough` clears any prior `autoInactivatedFor` marker, and setting a future `paidThrough` date on an `inactive` team automatically reactivates it back to `active`.
- **Automated renewal warnings & inactivation (`checkTeamRenewals`, daily 08:00 PT):**
  - **90, 30, and 7 days before `paidThrough`:** Sends localized renewal warnings through `sendLifecycleEmail` (outbound transactional stream, deduped once per window per term) to non-staff team Owners, `billingContact`, and staff (`TEAM_RENEWAL_STAFF_EMAIL`, defaulting to `team@3dstreet.com`).
  - **On or after `paidThrough`:** Sets an active team to `status: 'inactive'` (read-only), stamps `autoInactivatedFor: YYYY-MM-DD`, and sends the inactive notice to the same recipients.
  - **Manual override when payment is in transit:** Either bump `paidThrough` out (e.g. +30 days) under **Renewal & contract**, or flip `status` back to `active` under **Terms** — because `autoInactivatedFor` is recorded for that `paidThrough` date, the next day's cron will **not** re-inactivate the team for that same term.
  - **Dry-run on demand:** `await adminTools.triggerTeamRenewals()` (defaults to `dryRun: true`; pass `{ dryRun: false }` to execute).

---

## Managing tokens and wallet

Under **Price and tokens** on the team's page:

- **Annual price:** changing it resets the team's tokens to what the new price buys. Seat and plan changes never change the tokens.
- **Team tokens a month:** can be lowered (0 = no AI), never raised past what the price buys (the server refuses, from the page or the console).
- **Add tokens now:** Adds at most 10,000 one-off tokens at a time immediately to the wallet balance, e.g. a top-up a team asked for (logged in `tokenLog` with `source: 'staff-org-grant'`). Like personal top-ups, they share the same balance as the monthly refill.
- **Per-member cap:** Controlled by the team's Owners and Managers on the team's page in Settings.

---

## Inactivating and reactivating a team

Set **Status** to `inactive` under **Terms** (or let `checkTeamRenewals` inactivate on `paidThrough`):

- **What keeps working:** All members stay in the team; every team scene (including team-only scenes) can still be opened and viewed; **Copy to Personal** still works when enabled.
- **What pauses:** Editing or creating team scenes, changing scene sharing/visibility, deleting scenes, uploading or editing library assets, sending/accepting invitations, domain auto-join, plan entitlement from the team seat, and team AI token charges (refused with `org-inactive` — never silently falls back to personal tokens; members must switch to Personal in the profile menu to spend their own tokens).
- **Reactivating:** Setting a future **Paid through** date under **Renewal & contract** automatically restores `status: 'active'`, or flip **Status** back to `active` under **Terms**. Everything returns immediately.

---

## Deleting a team

At the bottom of a team's page, **Delete team** removes a team that is empty: no members but 3DStreet staff, no scenes, and no library assets (deleted assets count until the weekly purge removes them, 30 days after deletion). Use it for test teams or a team created twice. Type the team's name to confirm. It also deletes the team's invitations, token wallet and contract record, and takes the team out of the staff members' team lists. The server (`orgDelete`) refuses anything else; a team with content is set to **Inactive** instead.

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
3. If they have leftover purchased personal AI tokens to carry over, add them with **Add tokens now** under **Price and tokens**.
4. Cancel or credit the personal subscription in the Stripe dashboard so they are not double-billed once their team seat provides Pro/Max.

---

## Domain migration runbook (`ALLOWED_PRO_TEAM_DOMAINS` → Team)

Use this checklist to move an existing customer off the legacy `ALLOWED_PRO_TEAM_DOMAINS` secret into a managed team without interrupting anyone's Pro access.

### 1. Audit active users on the domain

- Count how many accounts currently use the domain (including subdomains such as `dept.example.edu`) so you know whether a seat limit fits.
- **Warning:** On a seat-capped team, anyone who signs in after seats are full will **not** join and will **lose Pro** once the domain is removed from `ALLOWED_PRO_TEAM_DOMAINS`. If the contract covers a whole domain (e.g. a university department or school), leave **Seat limit** blank.

### 2. Create the team in `#admin/teams`

- Enter the **Annual price** from the contract; tokens and storage follow from it.
- **Whole domain:** leave **Seat limit** blank, and confirm the default per-member monthly limit (`PRO`: 100, `MAX`: 500) matches the agreement; Owners/Managers can adjust it later in Settings.
- **Seat-capped:** set **Seat limit** ≥ current active users plus headroom.
- Set **Domains** to the verified customer domain(s) (e.g. `example.edu`; subdomains match automatically). Everyone joining by domain joins as a **Member**.
- Leave **Owner email** blank if you want to finish setup first, or enter the primary customer contact's email to add/invite them as Owner immediately.
- Fill in **Renewal & contract** (`paidThrough`, `autoRenew`, `billingContact`, and optional `contractUrl`).
- If the customer wants members restricted to editing only their own scenes (e.g. a class), have an Owner/Manager set **What members can edit** → _Only the scenes and assets they created_ on the team's page in Settings (and optionally turn on **Members can copy the scenes they created to Personal** for students). Members can't share team scenes outside the team unless **Members can make scenes public** is on (off by default).
- If the customer allows only some AI models or providers, have an Owner/Manager uncheck the others under **AI models** on the same page. It applies to everyone with a seat, also in their personal scenes; unchecking the Console's model turns the assistant off. From the first change on, models we add later start unchecked, so tell the customer to look there when they want a new one. Accounts outside the team aren't covered.

### 3. Verify before removing from `ALLOWED_PRO_TEAM_DOMAINS`

- While the domain is still in `ALLOWED_PRO_TEAM_DOMAINS`, existing users keep legacy domain Pro even before signing in again.
- Confirm that signing in with a verified email on the domain triggers `autoJoinDomainOrgs` (`checkUserProStatus`), adds the user as a `member` of the new team, shows the one-time _"Joined {team}"_ notice, and switches their active workspace to the team.
- Confirm any customer Owners/Managers have accepted their invitations and can see the team's page in Settings.

### 4. Remove the domain from `ALLOWED_PRO_TEAM_DOMAINS`

- Update the `ALLOWED_PRO_TEAM_DOMAINS` Firebase secret to remove the migrated domain (keep all other unmigrated domains intact) and deploy the functions that read it.

### 5. Post-cutover verification

- Sign in (or inspect `checkUserProStatus`) with a domain user (and a subdomain user if applicable):
  - `orgPlan` returns `PRO` or `MAX` and `orgs` lists the new team as `active`.
  - Plan badge shows `PRO · {Team}` or `MAX · {Team}`.
  - AI generation charges the team wallet (`orgWallets/{orgId}`) rather than personal tokens.
  - Personal billing no longer shows _"Plan: Pro (from {domain})"_.
- If any user unexpectedly loses Pro (for example, unverified email or full seat cap), either have them verify their email / raise the seat cap, or temporarily re-add the domain to `ALLOWED_PRO_TEAM_DOMAINS` while resolving.

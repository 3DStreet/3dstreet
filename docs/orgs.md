# Teams (organizations in the code, #1267 Phase 1)

A team (`org` in the code; never "organization" in the UI) has a plan (`PRO` or `MAX`), a number of
seats, and members with a role. This page covers membership and the plan it
gives; team-owned scenes, projects and the edit lock are in
[team-scenes.md](team-scenes.md). For day-to-day admin operations and the
domain migration runbook, see [team-admin-guide.md](team-admin-guide.md). User documentation:
[Teams](https://www.3dstreet.com/docs/key-features/teams) (source in the
`3dstreet-docs` repo); update it when the behavior here changes. Problems found
in use are in [teams-issues-log.md](teams-issues-log.md).

## Roles

| Role (stored) | UI label | Takes a seat | Gets the org's plan | Can manage                             |
| ------------- | -------- | ------------ | ------------------- | -------------------------------------- |
| `owner`       | Owner    | yes          | yes                 | members, invitations, owners, name     |
| `admin`       | Manager  | yes          | yes                 | members, invitations, name; not owners |
| `member`      | Member   | yes          | yes                 | nothing; can leave                     |
| `viewer`      | Viewer   | no           | no                  | nothing; can leave                     |

- An org always keeps at least one owner: the last owner can't leave, be
  removed or be demoted.
- Admins can't invite owners, make someone an owner, or change or remove an
  owner.
- A viewer moving to a seat role needs a free seat.

## What members can edit

`orgs/{orgId}.memberEditScope` (missing = `all`), set by owners and admins in
Team settings ("What members can edit", `orgUpdateSettings`):

- `all`: members edit every team scene (one at a time, with the edit lock)
  and rename or replace every library asset. Fits a city department.
- `own`: members open and view every team scene but edit only the scenes
  they created, and rename or replace only the assets they added. Saving
  another member's scene makes their own copy in the team. Fits a class.

Owners and admins edit everything either way; viewers nothing. Removing a
library asset was already limited to managers and the member who added it.

**Who publishes** (`orgs/{orgId}.membersCanPublish`, missing = off, "Members
can make scenes public"): only owners and admins make a team scene public or
unlisted, unless it's on. Members still make the scenes they may edit
team-only and toggle remixing. With it off, a member's new team scenes and
copies are team-only, and a public scene a member moves into the team
becomes team-only. Enforced by the rules (team scene create),
`setSceneVisibility` and `orgMoveScene` (`mayPublishTeamScene` in
`org-utils.js`), and the client (`mayPublishTeamScene` in
`teamPermissions.js`; Share shows Public and Unlisted unavailable).

Enforced in three places that must agree: the Firestore rules
(`canEditTeamItem`: taking the edit lock and saving a scene, updating a
library asset), the callables (`canEditTeamItem` in `org-utils.js`: moving a
scene between projects, replacing an asset's file) and the client
(`src/shared/utils/teamPermissions.js`, drift test
`test/shared/teamPermissions-sync.test.js`; `canEditTeamScene` in
`src/editor/lib/sceneAccess.js`). The client reads the setting from
`currentUser.orgs` (`readUserOrgs`), so a member's open tab sees a change
after a reload; the rules apply it at once (a lock taken before no longer
saves).

Known gap: Storage rules can read only two Firestore documents per check,
and a scene's files already use both (scene, membership). A member can
still overwrite another member's scene thumbnail or screenshot under `own`.

## AI models

`orgs/{orgId}.allowedAiModels` (missing = every model), set by owners and
admins in Team settings ("AI models", `orgUpdateSettings`): the ids of the
models the team's owners, admins and members may use (#2370). Members see the
list but can't change it.

- It is an allowlist once saved: a model added to 3DStreet later, or a retired
  one the server still accepts, is off until someone checks it. The first
  change saves every known id but the one unchecked.
- It follows the person, not the scene: it holds in personal scenes too, and
  whichever team is active. With seats in several teams, only what all of them
  allow. Only active teams count; a team joined as 3DStreet staff counts only
  while it's the active one, as for who pays. Viewers hold no seat and aren't
  restricted.
- The whole list is saved at each change, so of two managers editing at the
  same moment, the last one wins.

The rule is `allowedAiModelsOf`, in `org-utils.js` and mirrored in
`src/shared/utils/aiModelPolicy.js` (drift test
`test/shared/ai-model-policy-sync.test.js`). Every callable that runs a model
calls `assertAiModelAllowed` (`public/functions/ai-model-policy.js`) before
any charge or provider call, and refuses with `permission-denied`, reason
`ai-model-not-allowed`; asking again for a job that already exists still
returns it. The pickers hide what isn't allowed, take an allowed model instead
of a blocked default, and say the team turned AI off when none is left. On a
refusal (a page opened before the change) the client reads its teams again.

The settings list is `AI_MODEL_USES` in `src/shared/constants/aiModels.js`.
Its ids are the picker's, except that the Console's model is `gemini-flash`
whatever its version, and vid2scene's quality tiers are one model (`policyId`
in `replicate-models.js`). **A new model must be in that list** (image and
video models are, from their `maker` in `replicateModels.js`;
`test/generator/ai-models-sync.test.js` guards it).

## Seats

Seats used = non-staff members in a seat role + pending, unexpired invitations
for a seat role (3DStreet staff accounts with the `admin` claim carry
`isStaff: true` and never take a customer seat, and can be invited to full seat
teams). Inviting, accepting and
promoting a viewer are refused with `no-seat-left` when the org is full. If
staff lower the seat count below the members, nobody is removed; new
invitations and acceptances are refused until seats free up. Only managers see
the count (members can't read invitations).

### Site license

A team with no seat limit (`seats: null` on `orgCreate`, shown to staff as
a blank **Seat limit**) is stored as `siteLicense: true`: no seat cap, and
everyone on its domains joins as a member. It needs a token budget and a
storage limit that don't come from seats; a priced team always has both
(docs/team-wallet.md#price), else `site-license-terms`. Like every team,
owners and managers can also invite anyone, on its domains or not. It's the team version of the `ALLOWED_PRO_TEAM_DOMAINS`
allowlist, with shared scenes, a library, a wallet, managers and removal. Back to seats (`siteLicense: false`
with `seats`) removes nobody. `storageLimitGb` also overrides a seat team's
storage; null goes back to per seat. Check seats with `hasFreeSeat`
(`org-utils.js`), never `seats` directly.

## Invitations

- Managers invite by email with a role (up to 50 addresses per call). Each
  address gets a result: `invited`, `already-member`, `already-invited`,
  `invalid-email` or `no-seat-left`.
- The invitation email (`orgInvitation` in
  `public/functions/email/templates.js`, en/es/pt-BR/fr) goes to an address,
  not a user, so it skips `sendLifecycleEmail`. Its language is the invitee's
  when they have an account, else the inviter's. Sending is best-effort: the
  invitation exists even if the email fails (`emailSent: false`), and
  managers can resend.
- The link is `<app>/?utm_…#invite=<id>` (`src/tested/org-invite-link.js`),
  pointing at the project's own app (`appBaseForProject`), so staging
  invitations open staging. It opens `InvitationModal`; signed-out visitors
  sign in first and come back to it.
- Accepting requires signing in with the invited email, verified. Invitations
  expire after 7 days; an expired one can be resent (new expiry, and a seat
  again). Invitees also find their pending invitations in Settings > Teams.

## Domain auto-join

The lookup (`domains` array-contains-any + `status ==`) needs the composite
index on `orgs` in `public/firestore.indexes.json`; the emulator doesn't
enforce indexes, so the tests can't catch a missing one.

An org's `domains` (set by staff) make users with a verified email on those
domains, or subdomains of them (`cs.univ.edu` joins a team on `univ.edu`,
`isOnOrgDomain`), join it as members when they sign in
(`autoJoinDomainOrgs`, run by `checkUserProStatus`), while seats last
(always, with a site license). Managers can still invite viewers. Turning auto-join off is staff removing the
domains, since staff verify them. Someone who left or was removed
(`orgs/{orgId}/departed/{uid}`) is not joined again until they accept an
invitation. The call that adds them returns
`joinedOrgIds`, once, and the editor or generator shows a notice
(`src/shared/utils/teamsJoined.js`). This replaces the
`ALLOWED_PRO_TEAM_DOMAINS` secret for customers moved into orgs; the secret
still works for the others.

## Plan and entitlement

A seat (owner, admin, member) in an active org gives the org's plan,
everywhere Pro or the plan is checked: `hasProEntitlement` (`orgPlan`),
`isUserProInternal`, `checkUserProStatus` (which also returns `orgPlan` and
`orgs`), the storage quota (`asset-quota.js`) and pass codes (an org seat
is already Pro). The best plan wins across the user's orgs and their own
subscription. An inactive org gives nothing.

A seat does not refill the member's personal AI tokens: the team pays their
generations from its wallet, within its monthly budget
([team-wallet.md](team-wallet.md)).

On the client, `currentUser.orgs`, `orgPlan` and `teamName` come from
`src/shared/auth/api/user.js`. `teamDomain` is Pro from the
`ALLOWED_PRO_TEAM_DOMAINS` secret (`isDomainPro`), kept alongside a seat.
`plan` stays the user's own subscription
(billing UI keys off it); labels use `orgPlan` for Max and `teamName` for the
team label.

## Data

All written by the callables in `public/functions/orgs.js` (Admin SDK); the
rules in `firestore.rules` only allow reads.

| Document                      | Fields                                                                                                                                                                                                                                                                                                                                                                                                 | Readable by                                               |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------- |
| `orgs/{orgId}`                | name, plan, seats (null = no seat limit), siteLicense (true = no seat limit), storageLimitGb (null = per seat, only on teams from before pricing), status (`active`, `inactive`), domains, memberEditScope (`all`, `own`), memberCopyToPersonal (missing = off), membersSeeEmails (missing = off), membersCanPublish (missing = off), allowedAiModels (missing = all), createdAt, createdBy, updatedAt | members                                                   |
| `orgs/{orgId}/members/{uid}`  | uid, role, isStaff (true for 3DStreet staff; takes no seat), joinedAt, invitedBy, via (`invitation`, `domain`, `staff`)                                                                                                                                                                                                                                                                                | owners, admins and members; a viewer only their own       |
| `orgs/{orgId}/contacts/{uid}` | uid, email, displayName: apart from members so the rules can guard them                                                                                                                                                                                                                                                                                                                                | owners, admins, the person; members when membersSeeEmails |
| `orgs/{orgId}/departed/{uid}` | uid, removedBy, at: left or was removed; cleared on joining again                                                                                                                                                                                                                                                                                                                                      | nobody (functions only)                                   |
| `orgInvitations/{id}`         | orgId, orgName, email (lowercase), role, status (`pending`, `accepted`, `declined`, `revoked`), invitedBy, inviterName, createdAt, expiresAt, lastSentAt, sendCount                                                                                                                                                                                                                                    | the invitee (verified email) and the org's managers       |
| `userOrgs/{uid}`              | orgs: { [orgId]: role }, activeOrgId (the team switcher, null = Personal; [team-wallet.md](team-wallet.md))                                                                                                                                                                                                                                                                                            | the user                                                  |

Every membership change updates `userOrgs` in the same transaction.

**Who sees whom.** Viewers see the team's name and their own role, nothing
of its members, usage or wallet (`orgWallets` is seat holders only). Members
see each other as public @usernames; owners and admins always see names and
emails, and members do too when a manager turns on `membersSeeEmails`. Names
written where others read them (a scene's `editLock.name`, a team asset's
`addedByName`) are the @username (`publicNameOf`), never an email.

## Callables

| Callable                                                 | Who                                 | Does                                                                                                            |
| -------------------------------------------------------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `orgCreate`                                              | admin (`admin` claim)               | create an org; adds/invites `ownerEmail` (or adds the creating admin as a free staff owner when omitted)        |
| `orgUpdate`                                              | staff                               | name, plan, seats, status, domains, siteLicense, storageLimitGb                                                 |
| `orgDelete`                                              | staff                               | an empty team only (no members but staff, no scenes, no library assets); also its invitations, wallet, contract |
| `orgRename`                                              | owner, admin                        | rename                                                                                                          |
| `orgUpdateSettings`                                      | owner, admin                        | memberEditScope, memberCopyToPersonal, membersSeeEmails, membersCanPublish, allowedAiModels                     |
| `orgInvite`                                              | owner, admin                        | invite emails with a role                                                                                       |
| `orgResendInvitation`, `orgRevokeInvitation`             | owner, admin                        |                                                                                                                 |
| `orgAcceptInvitation`, `orgDeclineInvitation`            | the invitee                         |                                                                                                                 |
| `orgChangeRole`                                          | owner, admin                        |                                                                                                                 |
| `orgRemoveMember`                                        | owner, admin; anyone for themselves | remove or leave                                                                                                 |
| `orgUpdateContract`                                      | staff                               | renewal date, auto-renew, billing contact, contract URL ([Contract terms](#contract-terms))                     |
| `orgListTeams`                                           | staff                               | every team with its renewal contract, wallet, member count and projects                                         |
| `orgBulkTransfer`, `orgUndoTransfer`, `orgListTransfers` | staff                               | preview/run/undo bulk transfer of personal scenes and assets ([Bulk transfer](#bulk-transfer))                  |

Refusals are `HttpsError`s with `details.reason` (`not-manager`,
`owner-only`, `last-owner`, `no-seat-left`, `wrong-account`,
`invitation-expired`, ...), mapped to messages in
`src/shared/settings/team/orgMessages.js`.

Staff manage teams on the staff page ([Staff page](#staff-page)), or from the
browser console while signed in with an admin account: `adminTools.createOrg({ name, plan, seats, ownerEmail,
domains, annualPriceUsd, monthlyTokenBudget, memberMonthlyCap, storageLimitGb })` and `adminTools.updateOrg(orgId, patch)`
(`src/shared/services/firebase.js`).

## Contract terms

Minimal operational renewal fields live in `orgContracts/{orgId}` (readable by
staff and the team's owners; written only by `orgUpdateContract` in
`org-contracts.js`, validated by `contract-utils.js`): `paidThrough`,
`autoRenew`, `billingContact` { name, email }, and an optional `contractUrl`
(`https://...` link to the signed contract stored outside Firebase, shown to
team owners on the team's page in Settings). Pricing, invoices,
and payment records stay in external billing tools rather than Firebase. The
token budget override stays on the wallet ([team-wallet.md](team-wallet.md)).

Updating `paidThrough` clears any prior `autoInactivatedFor` marker; setting a
future `paidThrough` on an inactive team automatically reactivates it.

Daily renewal job (`checkTeamRenewals` + admin `triggerTeamRenewals` in
`public/functions/scheduled/team-renewals.js`, pure rules in
`contract-utils.js`):

- **90 / 30 / 7 days before `paidThrough`**: sends `orgRenewalWarning` through
  `sendLifecycleEmail` (outbound transactional stream, deduped once per bucket
  per `paidThrough` date) to non-staff owners, `billingContact`, and
  staff (`TEAM_RENEWAL_STAFF_EMAIL`, defaulting to `team@3dstreet.com`).
- **On/after `paidThrough`**: sets an active team to `status: 'inactive'`
  (read-only), stamps `autoInactivatedFor` on `orgContracts/{orgId}`, and sends
  `orgInactive` to the same recipients. If staff manually flip `status` back to
  `active` for that same `paidThrough` date, subsequent runs respect the
  override and will not re-inactivate it.

## Bulk transfer

Staff can move personal scenes (all personal scenes of a user, or specific
scene IDs) into an active team and optional project via `orgBulkTransfer`
(`public/functions/org-transfers.js`, pure rules in `org-transfer-utils.js`,
also available on `#admin/teams`):

- **Preview first (`dryRun: true`)**: lists every scene to move with its
  current and resulting visibility (`public` stays `public`, `unlisted` stays
  `unlisted`, `private` becomes team-only — moving never makes a public scene
  private), any skipped scenes, referenced personal assets (`copy`, `reuse`, or
  `missing`), and whether the team's library storage fits.
- **Asset copies**: when `includeAssets` is true (default), referenced personal
  assets are copied into `orgs/{orgId}/assets` (reusing any prior team copy of
  the same source asset) and scene references (`data-asset-id`,
  `data-asset-owner-uid`, served URL) are repointed to `org:<orgId>`. Original
  personal assets are untouched.
- **Approval, audit & undo**: executing (`dryRun: false`) requires a written
  approval reference (`approvalRef`), writes a staff-only audit record in
  `orgTransfers/{transferId}` (plus pre-transfer `scene.data` snapshots in
  `sceneSnapshots/{sceneId}` when rewritten), and can be reversed with
  `orgUndoTransfer` (restores scenes to personal and soft-deletes the team
  asset copies created by that transfer). A rewritten scene edited in the
  team since the transfer stays in the team with the copies it uses
  (`keptScenes`): restoring its snapshot would discard that work.

## Staff page

`#admin/teams` in the editor (`src/editor/components/admin/StaffTeamsModal.jsx`,
loaded only when opened, like `#admin/health`; `AdminPages.jsx`) lists every
team; each team has its own page (terms with its seat limit, price and
tokens, renewal/contract reference, bulk transfers) and **+ New team** opens
the price-first create form (docs/team-wallet.md#price), all through the
staff callables. It's staff-only, so
its text is English and not in the i18n catalogs.

## UI

- Settings ([settings.md](settings.md)): Profile lists pending invitations
  (View invitation → `InvitationModal`); each team has one page, named for
  it (`TeamSection`): its name (rename), then usage and billing (plan,
  seats, renewal, storage, AI tokens), members and roles (leave), what
  members can edit (`TeamPermissionsSection`), the invite form and pending
  invitations (resend, revoke). Managers see the seats.
- The profile menu's team switcher picks the active team.
- The plan badge shows the active team's plan and name, or "VIEWER" instead of
  the plan for its viewers, who get no plan from it.

## Tests

- `test/core/org-utils.test.js`: the pure rules (roles, seats, plan).
- `test/rules/orgs.emulator.test.js`: the transactions against the emulators.
- `test/rules/orgs.rules.test.js`: the Firestore rules.
- `test/core/contract-utils.test.js`, `test/rules/org-contracts.emulator.test.js`,
  `test/rules/team-renewals.emulator.test.js`: renewal fields, contract URL,
  renewal warnings and auto-inactivation.
- `test/core/org-transfer-utils.test.js`,
  `test/rules/org-transfers.emulator.test.js`: bulk transfer preview, asset
  copy/rewrite, audit log and undo.

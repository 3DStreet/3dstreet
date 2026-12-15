# Teams issues log

Running log of issues found using Teams after the prod launch (#2181,
deployed 2026-12-13). Add new entries at the bottom; move an entry to
**Fixed** with the PR number once resolved.

## Open

### 1. Permission error saving a new scene in a team (member)

- **Seen:** 2026-12-14
- **Who:** a member (not owner/admin) of a newly added team
- **Steps:** create a new scene from scratch with the team selected, save
- **Result:** error, permissions not found (exact message TBD)
- **Expected:** scene saves as a team scene
- **Sentry (checked 2026-12-14):** nothing logged. `handleSave` in
  `Save.component.jsx` catches the error, shows a toast and calls
  `console.error`; it never called `Sentry.captureException`, so no failed
  save reached Sentry
- **Cause:** not found yet. The create rule allows an active team's members,
  so check, in order: a device clock more than a minute fast (the new scene's
  edit lock expires 2 minutes ahead by the device clock, the rule allows 3),
  a tab opened before the Teams deploy, and the team's status
- **Logging fixed in 2026.12.0:** none of the app's error toasts reported to
  Sentry. Now every `console.error` that carries an error does, except expected
  refusals, and failed saves also carry the error code, save mode and team role
- **Next:** reproduce on 2026.12.0, then filter Sentry by
  `action:save_scene`

### 2. Generator queues assets in My Assets when a team is selected

- **Seen:** 2026-12-14
- **Steps:** in the generator, select a team, start a generation
- **Result:** the queued (in-progress) asset appears in My Assets
- **Expected:** it appears in the selected team's assets

### 3. Finished generated assets need a manual move into the team

- **Seen:** 2026-12-14
- **Steps:** as in #2, wait for the generation to finish
- **Result:** the finished asset lives in My Assets; it has to be moved to
  the team by hand
- **Expected:** generated from a team context, it is saved straight into
  team assets
- **Cause (#2 and #3):** confirmed in code. The functions save every result to
  `users/{uid}/assets` (`replicate.js`, `fal-3d.js`) and nothing sends the
  selected team. The job knows who paid (`chargedOrgId`), but not which
  library to save to
- **Fix:** send the selected team with the job, check the seat on the server,
  and save the file and doc under `orgs/{orgId}/assets`, counted against the
  team's storage

## Fixed

(none yet)

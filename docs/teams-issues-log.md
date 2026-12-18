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

## Fixed

### 2 and 3. Generated assets went to My Assets instead of the team (#2203)

- **Seen:** 2026-12-14
- **Steps:** in the generator, select a team, start a generation
- **Result:** the queued card showed in My Assets, and the finished asset was
  saved there and had to be added to the team by hand
- **Cause:** the functions saved every result to `users/{uid}/assets`, and
  nothing sent the selected team
- **Fix:** the selected team goes with the job, the server checks the seat,
  and the queued card and the finished asset are in that team's library
  ([team-assets.md](team-assets.md#ai-generations)). Needs both the functions
  and the hosting deploy. Assets generated before it stay in My Assets

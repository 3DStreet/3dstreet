# Team asset library (#1267 Phase 4)

A team ([orgs.md](orgs.md)) has a library of models, splats and images that
it owns, like its scenes ([team-scenes.md](team-scenes.md)): a member
leaving never takes an asset away from the team's scenes.

## Who does what

|                              | Owner, admin | Member              | Viewer |
| ---------------------------- | ------------ | ------------------- | ------ |
| See and place library assets | yes          | yes                 | yes    |
| Upload into the library      | yes          | yes                 | no     |
| Add one of their own assets  | yes          | yes                 | no     |
| Rename, edit attribution     | yes          | yes¹                | no     |
| Replace an asset's file      | yes          | yes¹                | no     |
| Remove an asset              | yes          | the ones they added | no     |

¹ Only the ones they added when the team's `memberEditScope` is `own`
([orgs.md](orgs.md#what-members-can-edit)).

- **Uploading** (the Assets panel's Upload with the team's library shown,
  or dropping a file in a team scene): the client writes the files to
  `orgs/{orgId}/assets/{assetId}/` and the doc to `orgs/{orgId}/assets`
  (`assetsService.addAsset` with `orgId`; `uploadAsset` and
  `uploadAndPlaceAsset` take `orgId`). The rules let seats create them, the
  doc naming its team and uploader (`addedBy`), every path in the asset's
  folder; Storage files are create-only. The preflight is
  `getUploadQuota({ orgId })` (the team's storage and plan). A splat is
  converted like a personal one: `onTeamSplatAssetCreated` queues the job in
  the uploader's `generationJobs` with `orgId`, and the converter writes the
  `.rad` into the asset's folder and patches the team doc.
- **Adding one's own asset** (`orgAddAsset`, "Add to {team}'s library" in an
  asset's details): the server copies the member's asset files (original,
  optimized variant or streaming RAD, thumbnail) into
  `orgs/{orgId}/assets/{assetId}/{copyId}/`, each with its own download
  token, and writes the team asset doc with the content fields (type, name,
  size, bounds, attribution, generationMetadata: an AI output keeps its
  prompt, model and source scene). Nothing is uploaded, optimized or converted
  again, and the member's own asset stays. A splat still being converted is
  refused until the conversion is done.
- **Renaming and attribution**: seats edit `name` and `attribution` (and add
  a missing thumbnail) from the asset's details; the rules allow only those
  fields.
- **Replacing** (`orgReplaceAssetFile`, "Replace file", then one of the
  member's assets of the same type): same copy into a new folder; the team
  asset keeps its id and name, so every scene using it gets the new file on
  its next load. Earlier files stay, for scenes opened by people outside
  the team (who can't read the team doc and use the saved URL).
- **Removing** (`orgRemoveAsset`): the team's version of deleting, a soft
  delete, announced with the same `assetDeleted` event (`removeTeamAsset`). The weekly asset GC
  (`scheduled/asset-gc.js`, a collection-group query) purges the current
  files after 30 days.

## AI generations

A generation is saved straight into the library of the team the user works
in: the open team scene's team in the editor, else their active team (the
team switcher), when they hold a seat there
(`src/shared/utils/generationLibrary.js`). Otherwise it goes to My assets.

- The client sends the team as `library_org_id` with the submit. The server
  (`public/functions/generation-library.js`) keeps it on the job as
  `libraryOrgId` only for a seat in an active team, and checks again when
  the result is saved. If the user has left the team or it went inactive,
  the result goes to My assets: a paid generation is never lost. After the
  save, `libraryOrgId` says where the asset is.
- `libraryOrgId` is not `chargedOrgId` (who paid): a team also pays for its
  members' personal work ([team-wallet.md](team-wallet.md)).
- Like personal AI outputs, the result is saved even when the library is
  full, and counts toward the team's storage.
- The Assets panel shows a queued generation in the library it will be saved
  to, only to the user who started it (jobs are private to them).
- `getGenerationJobStatus` returns `assetOwner`, the owner key below. The
  generator's "Open in 3DStreet" and the completion email link with it.
- A team splat is converted by `onTeamSplatAssetCreated`, like an upload.

Snapshots (the editor's capture and the viewer's snapshot button) follow
the same rule: `snapshotLibraryOrgId` in `src/editor/api/snapshot.js` picks
the open scene's team, else the active team, where the user holds a seat.
They upload straight into the library (`addAsset` with `orgId`), and a
refused upload falls back to My assets so the snapshot is kept.

## A team scene uses only its team's assets

A personal asset belongs to one member: in a team scene the others can't
read it and it would leave with the member. So in a team scene
(`src/editor/lib/asset-upload/teamSceneAssets.js`):

- the Assets panel opens the team's library, and uploads go there (also a
  file dropped in the scene); other libraries are shown but not placeable,
  with a line saying why;
- `placeCloudAsset` and `replaceCloudAssetInScene` refuse any other asset,
  with a message;
- Replace in an object's info panel picks from the team's library;
- a personal asset already in the scene is flagged in its info panel. Its
  owner can use "Copy scene's assets to team library" (below) or "Add to
  team library" from its Details to put the team's copy in its place. Other
  editors can replace it with a team asset. An asset the rules won't let the
  viewer read is shown as "Private asset", not as purged: the rules refuse
  another user's private asset and a missing one alike.

## A scene's assets follow it into a team

Moving a personal scene into a team (`orgMoveScene`) copies the author's
assets that the scene places into the team's library, the same way "Add to
team library" does, and points the scene's saved data at the copies
(`repointSceneAssets` in `team-assets-utils.js`: id, owner key and served
URL; placement and size never change). If the scene is open, the editor
repoints it too, so its next save keeps the copies.

- Checked before anything is copied: a refused move copies nothing.
- The copies are made before the move's transaction. A failed copy leaves the
  scene where it was, and a retry reuses what was already copied: the team's
  live copy of an asset (`addedFrom`) is reused, never duplicated.
- The batch must fit the team's storage, or the move is refused
  (`team-storage-full`).
- Assets that can't be copied (deleted, a splat still converting, files
  missing) stay as they are and are listed in the result's `skipped`. The
  editor says how many.
- Only the author's assets are copied. Another member's personal asset in the
  scene is never copied.

Scenes moved in before this keep their personal assets. An editor holding
the scene's lock can run `orgCopySceneAssets` (the info panel's "Copy
scene's assets to team library"): it copies only the caller's own personal
assets that the saved scene places (never another member's, since any editor
can write `scene.data`), and leaves the scene to the caller's editor to
repoint and save. Each copy records `addedBy` and `addedWithScene`.

## Scenes reference team assets by an owner key

`data-asset-owner-uid` holds an **owner key**
(`src/shared/assets/assetOwner.js`): a uid for a personal asset, or
`org:<orgId>` for a team asset. `assetsService` maps it to `users/{uid}` or
`orgs/{orgId}`, so everything that carries an asset's identity
(serialization, `resolveCloudAssetUrls`, the placeholder box, the fallback,
upload status, Replace) works for team assets unchanged. Ownership checks
compare the key with the user's uid, so a team asset is never "mine":
Reoptimize, rename and delete stay personal-only, "Copy to my library" is
offered.

## Storage

The library's limit is the plan's personal storage per seat (Pro 5 GB, Max
25 GB, times the seats), unless staff set `storageLimitGb` (always set for a
site license). `onTeamAssetWritten` keeps
`orgs/{orgId}/meta/usage.bytesUsed` (originals only, like the personal
quota); the add and replace callables refuse past the limit
(`team-storage-full`). Team settings show "Asset library: X of Y".

## UI

- Assets panel (editor and generator): a "My assets / {team}'s library"
  switch when the user is in a team; a team scene opens its team's library
  first. In the editor the switch is the Assets tab's library picker
  (3DStreet Library, My assets, each team's library); the generator keeps
  the body's own select. Upload is the grid's first tile and goes into the library shown
  (seats only for a team); count and storage sit in the panel footer.
- Asset details (`TeamLibraryActions`, in `MeshDetailsModal` and
  `AssetsModal`): "Add to team library" on one's own assets; "Added by",
  "Replace file" and "Remove from library" on a team asset, by role.

## Data and code

- Functions: `public/functions/team-assets.js` (callables, usage trigger),
  pure rules in `team-assets-utils.js`.
- Rules: `orgs/{orgId}/assets` readable by members, created by seats (direct
  upload) and updated by them for name, attribution and thumbnail only;
  `orgs/{orgId}/meta` readable by members, written by functions; Storage
  `orgs/{orgId}/assets/**` readable by members, new files created by seats
  in an asset's folder. The app loads the files through download-token URLs.
- Client: `src/shared/assets/teamLibrary.js` (callables, permissions,
  limit), `hooks/useTeamAssets.js`, `components/TeamLibraryActions.jsx`.
- No new index: the `assets` composite indexes are collection-scoped and
  serve `orgs/{orgId}/assets` too.

## Tests

- `test/core/team-assets-utils.test.js`: limit, copies, permissions, URLs.
- `test/rules/team-assets.emulator.test.js`: add, replace, remove, refusals,
  the upload preflight, a team splat's conversion job, the orphan cleanup
  (Firestore and Storage emulators).
- `test/rules/generation-library.emulator.test.js`: where a finished
  generation is saved, and the fallback to My assets;
  `test/shared/utils/generationLibrary.test.js`: which team the app sends.
- `test/editor/teamSceneAssets.test.js`: which assets a scene accepts.
- `test/rules/orgs.rules.test.js`, `test/rules/team-scenes.rules.test.js`:
  library, usage and file rules.
- `test/shared/assets/assetOwner.test.js`,
  `test/shared/assets/teamLibrary-sync.test.js`.

## Cleanup

The monthly orphan cleanup (`scheduled/asset-orphan-cleanup.js`) also scans
`orgs/`: every file in the folder of a live team asset is kept (a replaced
file may still be in a scene opened outside the team); a folder whose asset
was purged, or an upload whose doc was never written, is reclaimed.

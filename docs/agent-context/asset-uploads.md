# User Asset Upload

[Back to the codebase guide](../../CLAUDE.md). Source paths start at the
repository root; bare filenames name modules within this subsystem.

Drag-and-drop GLB/image upload with client-side optimization, cloud persistence, quota enforcement, and per-entity status UI.

**Persistence — two identity attributes written to saved JSON:**

- `data-asset-id` — Firestore doc id under the owner's subcollection
- `data-asset-owner-uid` — needed to reconstruct the owner-only Firestore path (`users/{ownerUid}/assets/{assetId}`) without auth context (e.g. for anonymous viewers). It is an **owner key**: a uid, or `org:<orgId>` for an asset in a team's library (`orgs/{orgId}/assets`, #1267 Phase 4). Build asset paths with `assetOwnerSegments` (`src/shared/assets/assetOwner.js`), never `'users', ownerUid` — see [team assets](../team-assets.md)

The cloud URL lives in `gltf-model` / `src`. Firebase Storage download tokens allow anonymous viewers to load the file without Firestore access.

**`data-temporary-file` sentinel:** placeholder entities carrying a transient `blob:` URL are marked with this attribute; the scene serializer (`src/json-utils_1.1.js`) skips them. Removed by `src/editor/lib/asset-upload/uploadAndPlaceAsset.js` on success.

**All other metadata** (`size`, `originalFilename`, etc.) lives in Firestore and is fetched on demand — never saved in the scene JSON. That includes `bounds` (`{ min, max }`, model-space meters), written by the optimizer at upload and refreshed by Reoptimize, which the scene loader registers per entity so `model-placeholder` can draw a ghost box before the GLB downloads; the owner's client backfills it for older assets on first load (see [asset loading](../asset-loading.md)).

**Unit auto-scale (#1923):** glTF is in meters by definition, but CAD, FBX and SketchUp exports often arrive in mm or cm, 100 to 1000 times too big, and read as _invisible_ because the camera ends up inside them. `autoScaleModel.js` measures a user model once, when it first loads after an upload or a placement from the library, and outside 1 cm to 300 m reads it in the nearest likely unit (km, m, cm, mm, µm; never decimeters). The correction is an ordinary `scale`, one history entry, with a toast. Scale about the origin, never with `resizeModel`, which would leave a centered model's base underground. Not covered: splats, Replace, feet and inches, and centimeter models under 3 m (they measure under 300 m, so they look plausible).

**PDFs** become an image of one page before the upload starts and are never stored; see [plan layers](../plan-layers.md).

**Cloud Functions:**

- `onAssetWritten` — Firestore trigger, maintains `users/{uid}/meta/usage.bytesUsed` via transaction. Only `size` (original) counts toward quota; `optimizedSourceSize` is excluded (platform cost).
- `getUploadQuota` — callable, reads plan via `getAuth().getUser(uid)` (Admin SDK, always fresh custom claims). Returns `{ bytesUsed, planLimit, planName, allowed }`.

**Plan limits (decimal):** total storage FREE 100 MB · PRO 5 GB · MAX 25 GB (reserved; no users today). Per-file caps are plan-scaled and type-agnostic (`MAX_FILE_BYTES_BY_PLAN` in `public/functions/asset-quota.js`, surfaced as `getUploadQuota().perFileLimit`): FREE 100 MB · PRO 1 GB · MAX 5 GB. Soft-enforced client-side + preflight; `public/storage.rules` holds a flat 5 GB hard ceiling.

**Security rules:**

- `size`, `storagePath`, `userId` immutable after create — prevents quota spoofing
- `optimizedSourcePath` / `optimizedSourceSize` / `optimizedSourceUrl` are owner-mutable and removable (Reoptimize repoints the doc at a new optimized file; Remove optimized drops the fields via `deleteField()`). `optimizedSourcePath` must stay under `users/{uid}/` with no `..` segment on both create and update; it cannot spoof quota because the tally reads `size` only. Never cache a served URL by assetId as if it were permanent.
- A superseded optimized object is not deleted: saved scenes bake the served URL into `gltf-model`. The orphan GC keeps any Storage object tagged `{ assetRole: 'optimized', assetId }` whose doc is still alive and reclaims it after the doc is purged.

**Served URL resolution on scene load:** `resolveCloudAssetUrls` (json-utils) repoints every `splat` and `gltf-model` entity carrying `data-asset-id` + `data-asset-owner-uid` at the doc's current served URL (`optimizedSourceUrl ?? storageUrl`), so Reoptimize / Remove optimized and the async RAD job reach existing scenes on their next load. The baked URL stays as the fallback for a doc that cannot be read.

**Copy to my library (non-owners):** Save As copies scene JSON only; models keep referencing the original owner's assets. `copyAssetToLibrary` (shared/asset-upload/copyAsset.js) downloads the original and runs it through `uploadAsset`, so the copy is quota-counted, optimized by the current pipeline, and carries `copiedFrom: { assetId, ownerUid }` plus the source doc's attribution. GLB only: copying a splat would re-run the paid RAD job. Explicit action, never done implicitly on Save As. Runs live in a module-level registry (`shared/assets/copyRuns.js`, same pattern as `reoptimizeRuns.js`) so a reopened modal shows progress and outcome. When the modal was opened from an entity's info panel, `onCopied` runs `swapCloudAssetInScene` (editor/lib/asset-upload), which repoints every entity referencing the source asset at the copy in one undoable MultiCommand, even if the modal was closed while the copy ran; from the gallery there is nothing to swap.

- Client hard-delete (`deleteDoc`) disallowed; UI soft-deletes (`deleted: true`); GC Cloud Function purges via Admin SDK
- `users/{uid}/meta/usage` owner-readable, write-only via Cloud Functions

**Replace asset (#2142):** the entity info panel's **Replace** button (shown for any cloud asset; it stands alone, without Details, when the asset is `cloud_missing`) opens the shared `AssetPickerModal` (`shared/assets/components/`), which lists only the user's assets of one type, lets them select one and confirm with Replace or Cancel. It loads the whole type up front through `useAssetsOfType` (a Firestore query on the `type`, `deleted`, `createdAt` composite index, which must be deployed before the hosting that uses it) and sorts in memory, newest first by default. The type comes from the entity's components (`getEntityAssetType`), since a missing asset has no doc. `replaceCloudAssetInScene` (editor/lib/asset-upload/swapCloudAsset.js) then repoints every entity referencing the source asset (identity attrs first, then `gltf-model` / `splat.src` / `material.src`; placement, scale, rotation and image plane size are never touched, since fitting the asset is the user's call) in one undoable MultiCommand; `swapCloudAssetInScene` (copy to library) is a GLB-only wrapper around it. The picker is scene-free (`onConfirm(item)`) and the caller words the request with `title` / `confirmLabel`. The generator opens it through `openAssetPicker` / `pickImageFromAssets` (`src/generator/mount-asset-picker.jsx`) from the "Choose from my assets" buttons under the Image tab's source image ("Choose an image to edit") and the Video tab's first frame. `AssetPickerModalView` takes a mock `gallery` for Storybook (`AssetPickerModal.stories.jsx`).

# CLAUDE.md - 3DStreet Codebase Guide

## Project Overview

**3DStreet** is a browser-based urban planning tool built on **A-Frame** and **three.js** for creating 3D street scenes.

**Key Features:** Street templates, Streetmix/StreetPlan import, Google 3D Tiles, WebXR, Firebase cloud storage

**Links:** [App](https://3dstreet.app) | [Website](https://3dstreet.com) | [Docs](https://www.3dstreet.com/docs/) | [GitHub](https://github.com/3DStreet/3dstreet)

**License:** AGPL-3.0 (code) / CC BY-NC 4.0 (assets)

## How to use this guide

This file is the entry point for repository-wide conventions and commands.
**Before planning, changing or reviewing a topic named below, read its linked
guide and follow the relevant onward documentation links.** Apply the trigger
wherever the work lives, including shared code, server functions and tests.
The short summaries here do not replace the detailed rules and exceptions.

These are ordinary Markdown files in this repository: open them explicitly;
do not assume they have been loaded automatically. Keep detailed topic guidance
in those files and maintain its read-before pointer here.

## Architecture

Multi-application monorepo with shared components:

1. **A-Frame Core** (`/src`) - 3D rendering engine, geometry, WebXR (vanilla JS + A-Frame)
2. **React Editor** (`/src/editor`) - UI for scene editing, uses `AFRAME.INSPECTOR` to communicate with A-Frame
3. **Generator** (`/src/generator`) - AI image/video generation tool (fal.ai + Replicate), vanilla JS with React islands
4. **Shared Library** (`/src/shared`) - Auth, navigation, Firebase services (imported via `@shared/*`)
5. **Firebase** (`/public`) - Hosting, cloud functions, Firestore

## Key Directories

```
src/
├── index.js                    # A-Frame entry point
├── store.js                    # Zustand global state
├── assets.js, catalog.json     # Asset loading system
├── aframe-components/          # 30+ custom A-Frame components
├── editor/                     # React Editor
│   ├── components/             # UI components
│   └── lib/                    # Events, History, Commands
├── generator/                  # AI generator app
│   ├── mount-*.js              # React island mounting
│   └── components/             # React islands
├── shared/                     # Shared library (@shared/*)
│   ├── auth/                   # Auth components
│   ├── navigation/             # AppSwitcher
│   ├── services/firebase.js    # Firebase SDK
│   └── utils/                  # Shared utilities
└── tested/                     # Unit-tested modules

public/
├── functions/                  # Firebase Cloud Functions
└── firebase.json               # Firebase config
```

## Key A-Frame Components

**Core Street:**

- `managed-street` - **Preferred**: Manages `street-segment` children, loads from `streetmix-url`, `streetplan-url`, or `json-blob`
- `street` + `streetmix-loader` - **Legacy**, parser retired (#1720): kept registered only so saved classic streets (stored as expanded children) load and their toggles work; a loader that would still rebuild on load becomes a managed street at load (`src/tested/migrate-legacy-streetmix-loader.js`). Never create new ones
- `street-segment` - Individual lane/segment (drive-lane, bike-lane, sidewalk, etc.)
- `intersection` - 4-way intersections (no managed equivalent yet)

**Procedural:** `street-generated-*` (striping, stencil, pedestrians, rail, clones).
Clones, stencils and pedestrians are placed in straight space and numbered in
creation order: a generator's `skip` array holds `"x z"` placement holes for
**per-object detach** (#2011): a clone carries no `data-no-transform`, and its
first edit — gizmo drag, transform field, model change, Delete — detaches it
into a plain `Detached Model` entity via the command-layer router
`routeCloneEdit`; **Detach all** (#2036) does the same for every clone of one
generator and removes the generator (`detachallclones`). Read
[docs/per-object-detach.md](docs/per-object-detach.md) before changing clone
placement or creation order, seeded draws, `autocreated` handling or the
gizmo's no-transform gating.

**Streets and geospatial:** curved street paths, basemaps, OSM buildings and
terrain flattening span components, pure utilities and workers. **Read
[streets and geospatial guidance](docs/agent-context/streets-and-geospatial.md)
before planning, changing or reviewing those features**, including scene-load
migrations. OSM worker code must never import `three`; never raycast a street's
real meshes for terrain flattening. Research notes on external projects
(prior art) live in a separate repo,
[kfarr/3d-geospatial-prior-art](https://github.com/kfarr/3d-geospatial-prior-art),
not here.
**Data layers** (#2090, `geo-layer` entities under `#reference-layers`, e.g.
SF c. 1769): read [docs/geo-data-layers.md](docs/geo-data-layers.md) before
adding a source or layer kind; the proposed source catalog, base map rows and
streaming are in
[docs/geo-data-sources-design.md](docs/geo-data-sources-design.md).
**Plan layers and locked images** (#2278): a PDF page or image pinned to the
map keeps its image entity, plus `plan-layer`, under `#reference-layers`.
"Can this be moved?" is `isTransformLocked`, never an attribute check. Read
[docs/plan-layers.md](docs/plan-layers.md) before touching image placement,
PDF import, `plan-layer` or `transform-lock`.

**Environment:** `street-environment`, `viewer-mode`, `ocean`

**Utilities:** `create-from-json`, `gltf-part`, `screentock`, `measure-line`

**Focus hotspots (#1315):** `focus-hotspot` makes an entity clickable while
playing (click glides the camera in and opens an info panel). Read the
[play mode and viewer guidance](docs/agent-context/play-mode.md) before
touching it. Entry point: `docs/focus-hotspots.md`.

**Shots and the Story tab (#2230, in progress):** a scene's ordered, named
camera views and its play settings are JSON in the `shots` component
on `#street-container`, mirrored into `store.story` and edited only through
`src/editor/lib/shots/shotActions.js` (UI and WebMCP tools alike). Shot 1 is
where the scene opens; with two or more the scene opens live, each shot waits
for Next with the camera fixed, and the last offers Drive or Fly if there is a car or helicopter.
Playing is `src/aframe-components/play/shot-player.js`. `viewer-start` is the
opening view of older scenes only: the Story tab shows it as shot 1, and the
author's first Story edit converts the scene and deletes the entity, never a
load. Never create one. Read
[docs/shots.md](docs/shots.md), the single source of truth for the design, its
open gaps and the current code, before touching shots, Start or the opening
view.

## Play Mode & Viewer

Playing needs no edit permission and persists nothing: play may change the
live scene (traffic, a driven car) but never writes to the source scene.
`?embed=true` is the viewer for iframes (`docs/view-only.md`).
Hide/restore of static street clones must use the refcounted registry in
`src/aframe-components/play/clone-visibility.js`.

**Read [play mode and viewer guidance](docs/agent-context/play-mode.md) before
planning, changing or reviewing play features, simulation clocks, camera/mode
handoffs, traffic, collisions or clone visibility.** This includes editor and
WebXR integration as well as code under `src/aframe-components/play/`.

## Editor (React)

`AFRAME.INSPECTOR` wraps the A-Frame scene, with Events.js and undo/redo commands.
State lives in `src/store.js` (Zustand).

**`Inspector.execute` can refuse:** test for `TRANSFORM_REFUSED`, not a falsy
return; success returns `undefined`. `data-no-transform` is a UI gate, not a
command-layer transform-capability marker.

**Read [editor guidance](docs/agent-context/editor.md) before planning, changing
or reviewing editor commands, transforms, layers, shapes, street gizmos or AI
tool integration**, including callers outside `src/editor/`. AI tool results
carry the toasts a call raised and the scene's cloud persistence state
(#2224); every save goes through `saveScene` in `SceneUtils.js` so the
tracker sees it. Entity tools return ids and poses; the entity
batches (#2235) address entities by id only and never touch the selection.
Agent AI renders (#2231) spend tokens only after the user approves the
exact request in the editor (`src/editor/lib/aiRender/`), one render or a
batch of shots at once (#2267); never submit one without that approval.

**Who gets the editor (#2196):** if the editor is open, the user can edit the
scene; if they can't, they are in the viewer, also while a teammate has a team
scene's edit lock. Never gray out editing controls for this. `EditAccess`
decides, from `viewOnlyReason()`, and sets `store.viewOnly`. Editor and viewer
share one header (`SceneHeader`). Read [docs/view-only.md](docs/view-only.md)
before touching the viewer's top bar, the edit lock, or adding an AI tool.

**Console agent:** the Console's Gemini assistant runs as a loop in the browser
(`src/editor/lib/agent/`) over the same tools and executor as WebMCP, one
`generateEditorChat` call per step; on by default,
`?agent=off` for the older one-shot assistant. Model turns go back unchanged (thought signatures). Read
[docs/console-agent.md](docs/console-agent.md) before touching the loop, its
limits, prompt, approvals or the proxy, and try changes with
[docs/console-agent-qa.md](docs/console-agent-qa.md).

**Console by hand (#2186):** lines starting with `/` are commands with
autocomplete that need no AI; signed out or after `/assistant off`, everything
typed is one (`src/editor/lib/consoleCommands/`, a lazy chunk). A small
in-browser intent model offers commands for sentences it can't read; its
guesses are never run unasked. `/location` only opens the location window. Read
[docs/console-commands.md](docs/console-commands.md) before touching a command,
the suggestions or the model.

**Ray traced render:** the picker's _Ray Traced_ option path traces the view on
the user's GPU, in its own WebGL context (`src/editor/lib/rayTrace/`, lazy
chunk; `three-gpu-pathtracer` is pinned to match three). Read
[docs/ray-traced-render.md](docs/ray-traced-render.md) before touching it or
adding a material type or mesh class it must understand.

## Asset System

**How it works:** `<street-assets>` custom element injects A-Frame mixins from `catalog.json` + legacy hardcoded mixins in `assets.js`

**catalog.json structure:** `{ id, name, src, img, category, attribution, ... }` - loaded on-demand

**UI usage:** the 3DStreet catalog (cards) + Model Dropdown (properties panel) query mixins via `getGroupedMixinOptions()`

**Left panel tabs:** Scene, Story, Assets. The Scene tab has two sections.
**World** holds what every scene has exactly one of, as fixed rows (`WorldRow`):
Geospatial (`#reference-layers`, controls in `GeoSidebar`) and Environment
(`#environment`, controls in `EnvironmentSidebar`). Once located, Geospatial
also lists the scene's one base map as a fixed row (`baseMapSelected` in the
store, not an entity selection). They select like any entity,
with their controls in the right panel's Properties, and can never be moved,
copied or removed (`isContainer`). **Layers** holds everything a user adds; a new
kind of thing that can be added or deleted is a layer, never a World row. The
one exception is geospatial data layers, which geography places: they are listed
under the expandable Geospatial row (`GeoLayerSidebar`).

**Assets tab = Add Layer:** there is no bottom Add Layer panel. The left panel's Assets tab has one library picker (`assetsSource` in the store): **3DStreet Library** shows the catalog (`AddLayerCatalog`, `src/editor/components/elements/AddLayerPanel/`) as folders (one per category, with a back button and path; the open folder is `catalogCategory`), and the other entries show the user's own assets or a team's library (shared `AssetsPanelBody`). The cyan + opens the tab on the catalog; an upload opens it on the library. Card behaviour goes by library, never by file type: a 3DStreet Library card places on click (hover shows the placement arrow); a card in the user's or a team's library opens its details on click and places on drag, and each footer says so. Scene drops (catalog card drags, files, asset cards) are handled by the always-mounted `SceneDropTarget` (Main.jsx), never by the catalog, so they work from any tab.

**Global access:** `STREET.catalog` array

**Loading (#2009):** the scene initializes async (`AFRAME_ASYNC` +
`emitReady()` in `index.html`) and the splash gates only the app shell.
Textures are lazy `<img data-src data-placeholder>` assets: read their URL
with `getAssetImageSrc()` (`src/lazy-textures.js`), never `img.src`; never
enumerate `a-assets img` on mount; every lazy image needs a placeholder
color (or `transparent` for cutouts) shown until it arrives. The sky
background shows a per-preset gradient (`src/sky-placeholder.js`) until its
equirect image downloads. Models show a ghost box of their precomputed
bounds (`npm run assets:bounds` → `src/model-bounds.json`; user assets carry
`bounds` on their Firestore doc) until the GLB lands. Scene asset progress is tracked by the
`asset-load-status` system and shown by non-blocking indicators in the scene
graph. **Read [asset loading](docs/asset-loading.md) before changing scene
init, `<street-assets>`, texture references or load indicators.**

**Asset utilities:** https://github.com/3dstreet/3dstreet-assets-dist

**Splat streaming (#2047):** `.rad` splats stream against a fixed Spark LOD
budget, not a bandwidth governor. The `splat` system owns the pacing policy
(`src/tested/splat-streaming.js`): fetching pauses while the document is
hidden, huge scans cap the budget, and the converter drops spherical
harmonics (`RAD_MAX_SH`). Once a splat is present the `render-on-demand`
system skips idle editor draws (Spark's sort/LoD run from `onBeforeRender`;
`onDirty` requests frames); only the draw is skipped, never ticks. While the
camera moves, the `splat` system's motion profile lowers the splat extent and
throttles sorts, restoring them when it settles; it must not change the pixel
ratio (a canvas resize blanks the frame and stalls). Read the
"Steady-state streaming cost" section of
[docs/rad-cloud-run-pipeline.md](docs/rad-cloud-run-pipeline.md) before
changing SparkRenderer / SplatPager settings, `build-lod` flags or the
scene's render loop.

## Firebase

**Firestore:** `scenes` collection (data, title, authorId, timestamps), `/users/{uid}/tokenProfile` (genToken, credToken)

**Auth:** Google, Email/Password, user claims for plan levels

**Functions:** getScene, scenePage, createStripeSession, stripeWebhook, geoid, generateReplicateImage, generateFalImage, onAssetWritten, getUploadQuota, onSplatAssetCreated

**Scene visibility (#1267):** `scenes.visibility` is `public` | `unlisted` | `private` (missing = public). Unlisted and private are Pro on personal scenes; private is author-only, enforced by the Firestore and Storage rules and by `getScene` (ID token). Clients can never raise a scene's visibility, only the `setSceneVisibility` and `createRestrictedScene` callables can. Scene list queries must filter on `visibility == 'public'` or `author == uid`. Read [docs/scene-visibility.md](docs/scene-visibility.md) before touching scene loading, saving, sharing or the `scenes` rules.

**Organizations / teams (#1267):** `orgs/{orgId}` with `members/{uid}` (stored roles: `owner`, `admin` [UI: Manager], `member`, `viewer`; `isStaff: true` takes no seat), top-level `orgInvitations`, `userOrgs/{uid}`, `orgContracts/{orgId}`, and `orgTransfers/{transferId}`, all written only by the org callables (`orgs.js`, `org-contracts.js`, `org-transfers.js`; pure rules in `org-utils.js`, `contract-utils.js`, `org-transfer-utils.js`). Owners, Managers and Members of an `active` org get its plan everywhere Pro or the plan is checked; Viewers and `inactive` orgs get nothing; pending invitations hold a seat. A team's `memberEditScope` (`all` | `own`) limits members to the scenes and library assets they created; check it with `canEditTeamItem` / `canEditTeamScene`, never a bare role check. Invitations are accepted with the invited, verified email (`#invite=<id>` → `InvitationModal`). Admin pages live at `#admin` (`#admin/teams`, `#admin/health`). Read [docs/orgs.md](docs/orgs.md) and [docs/team-admin-guide.md](docs/team-admin-guide.md) before touching orgs, invitations, seats, contracts, bulk transfers or plan resolution. A scene with an `orgId` belongs to that team: members read it (private = team-only), editors save it only while holding its `editLock`, a newer `revision` reloads before the lock is taken, and "can I save this?" is always `sceneSaveMode()` (`src/editor/lib/sceneAccess.js`), never an authorship check. Read [docs/team-scenes.md](docs/team-scenes.md) before touching team scenes, projects, the edit lock or scene saving. A team pays its members' AI generations from its wallet (`orgWallets/{orgId}`, monthly budget, per-member limit), wherever they work while they hold a seat in an active team (with several, the active one from `userOrgs.activeOrgId`, the team switcher), re-checked at every charge in `chargeGenerationTokens`; a seat no longer refills personal tokens. Read [docs/team-wallet.md](docs/team-wallet.md) before touching token charges, refunds, token balances in the UI or team billing. A team's asset library (`orgs/{orgId}/assets`) is filled by direct uploads from its seats and server-side copies of members' assets; scenes reference a team asset with the owner key `org:<orgId>` in `data-asset-owner-uid`, so build asset paths with `assetOwnerSegments`, never `'users', ownerUid`. A team scene uses only its team's assets (`teamSceneAssets.js`). Read [docs/team-assets.md](docs/team-assets.md) before touching asset paths, the gallery, asset details or team assets.

**Project Pass (#1922):** one-time time-boxed Pro. Pro = plan claim OR team domain OR `tokenProfile.proUntil > now` OR a seat in an active org with a paid plan (`hasProEntitlement`, `public/functions/pro-pass.js`; org plan from `readOrgPlan`, docs/orgs.md); never store pass state in claims. All pass fulfilment (Stripe checkout and `#redeem` pass codes) goes through `grantPass` (idempotency key per grant). Read [docs/project-pass.md](docs/project-pass.md) before touching Pro checks, checkout gating or the Stripe webhook.

**Lifecycle emails:** one send path (`sendLifecycleEmail` in `public/functions/email/`) with per-stream Postmark routing, `emailPrefs` unsubscribe suppression, and transactional stop-rules on `emailLog`. Triggers: Auth onCreate (welcome), `redeemPassCode` (Project Pass activated), `stripeWebhook` (post-upgrade; failed-payment handler dormant — Stripe hosted dunning instead), hourly sweep (abandoned checkout, pricing nudge, geo-not-used), daily sweep (token exhaustion). Localized (en/es/pt-BR/fr, hand-written copy per locale in `templates.js`): recipient locale resolved from `socialProfile/{uid}` (`locale` explicit pick > `detectedLocale` captured at sign-in > en) via `email/locale.js`. Docs: [docs/email-lifecycle.md](docs/email-lifecycle.md).

## User Asset Upload

Uploads span client placement, scene serialization, Firestore and Storage.
Scene JSON carries the asset identity attributes and cloud URL; other asset
metadata belongs in Firestore. Transient `blob:` placeholders must not be serialized.

**Read [asset upload guidance](docs/agent-context/asset-uploads.md) before
planning, changing or reviewing uploads, asset persistence, quotas, deletion
or asset security rules**, including anonymous scene loading.

## Generator

Vanilla JS with React islands; generation jobs and results persist server-side.

**Read [generation guidance](docs/agent-context/generation.md) before planning,
changing or reviewing generator UI, generation jobs, provider callbacks,
reconciliation, outcome emails, tokens or token purchases.** This also applies
to shared components, editor entry points and Firebase functions.

## Shared Library (@shared/\*)

**Purpose:** Reusable components/services across editor + generator, imported via bundler alias

**Categories:**

- `auth/` - ProfileButton, SignInModal, TokenDisplay, TokenDetailsCard
- `navigation/` - AppSwitcher (app switcher dropdown)
- `contexts/` - AuthProvider (wraps Firebase auth, provides user/tokenProfile)
- `services/firebase.js` - Centralized Firebase SDK (app, auth, db, functions, vertexAI)
- `utils/` - tokens.js, username.js
- `icons/` - Shared icon components
- `api/` - User API calls

**Usage:** Import barrel exports, has Storybook stories for development

**Dialogs (#2192):** never use native `prompt`/`confirm`/`alert` (they throw
in in-app browsers and sandboxed iframes; ESLint enforces it). Use
`await dialog.prompt/confirm/alert({...})` from `@shared/dialog` — works from
plain JS, mounts its own host, resolves `null`/`false` on cancel.

## Development

**Setup:** `npm install`, create `config/.env.development`

**Dev server:** `npm start` → http://localhost:3333 (editor) + /generator/

**Build:** `npm run dist` (production) or `npm run dist:staging`

**Bundle size (#2314):** the production build fails when the editor's first
download passes 3 MiB. Side panels, most modals, analytics, translations and
the base map components load later. Read [docs/bundle-size.md](docs/bundle-size.md)
before raising the budget, adding a dependency to the editor, or using
`posthog` methods, message catalogs or map components in a new way.

**Test:** `npm test` (Mocha + Vitest), `npm run lint`, `npm run prettier`

**Debug logging:** one global switch (`src/shared/utils/debug.js`): `?debug=true`
on the URL, or `localStorage.setItem('3dstreet.debug', 'true')` to persist.
Gate verbose per-area console output (navigation, batching, ...) on
`isDebugEnabled()` / `debugLog()`; never add a per-feature debug flag.
Warnings and errors for real problems stay ungated.

**Error reporting:** a `catch` that shows a toast must also call
`console.error('what failed:', error)` with the error object: `src/editor/instrument.js`
forwards those to Sentry and drops expected refusals.

**Firestore emulator tests:** `npm run test:rules` — local-only (boots the firestore + auth + storage emulators via `firebase emulators:exec`, runs vitest against `test/rules/`). Covers Firestore and Storage security rules AND the lifecycle email send service (`sendLifecycleEmail`). Not wired into CI to keep CI cheap; run manually when touching `public/firestore.rules`, `public/storage.rules` or `public/functions/email/`. Requires JDK 21+ on `PATH` (emulator dependency; if `java -version` shows an older default, prefix with `JAVA_HOME=/opt/homebrew/opt/openjdk@21 PATH="/opt/homebrew/opt/openjdk@21/bin:$PATH"`).

**Deploy:** `npm run deploy` or `npm run deploy:staging`

**Releases:** CalVer (`YYYY.M.patch`) tags plus a `CHANGELOG.md` entry; the deployed build stamp (`+sha`) advances on its own. `CHANGELOG.md` is user-facing (newsletters link to it), so write entries for users, not developers. Process: [docs/releasing.md](docs/releasing.md).

## Key Patterns

**A-Frame ↔ React:**

- React → A-Frame: `entity.setAttribute()` or `AFRAME.INSPECTOR.execute()`
- A-Frame → React: `Events.emit()` or `useStore.setState()`

**Unlit surfaces & shadows (#2123):** photographic surfaces (placed images,
3D Tiles) stay unlit but receive shadows via the `flat-shadow` material
(`src/aframe-components/flat-shadow.js`); a plain `flat`/MeshBasicMaterial can
never show a shadow. Adding a receiving `shadow` component to a `flat` entity
switches it (`ComponentAddCommand`). Unlit receivers must not cast (self-shadow acne).

**Visibility:** use `setAttribute('visible', ...)`, never raw `object3D.visible`
(mesh batching).

**Transparent pass & splats (#1732, #1754):** Spark draws every splat as one
transparent, non-depth-writing mesh at the scene origin, so its place among
other transparent surfaces is pinned by `renderOrder` (A-Frame sorts the
transparent queue by `renderOrder` alone, then scene-graph order). Ordinary
content at 0 draws first (depth-writing surfaces occlude splats per pixel),
splats next, then translucent reference map layers and the overlay band from 1
up (placeholders, gizmos). Shape fills draw before the splats when solid and
after them when translucent, always before the translucent map layers (#2219).
Blended glTF materials that are cutouts or mostly opaque get a depth write at
load. Constants and helpers live in `src/tested/transparent-layering.js`;
read its header before adding a transparent surface or a `renderOrder`.

**URL Schemes:** Cloud scenes use path URLs (`/scenes/UUID`, server-visible for unfurls/SEO, #1970; legacy `#/scenes/` hash links load forever and self-upgrade via `history.replaceState`; helpers in `src/tested/scene-url-utils.js`). App-state deep links stay hash-based: Streetmix URL, StreetPlan URL, Managed Street JSON, `#asset:`, `#mcp`
`/scenes/UUID` is served by the `scenePage` function: the live `index.html` with the scene's title and OG tags at two exact anchors in its `<head>`. Read [docs/scene-link-previews.md](docs/scene-link-previews.md) before touching the `<head>` of `index.html`, the `/scenes/` rewrites or what the page says about a scene.
Because the app now runs at a nested path, every static asset reference must be root-absolute (`/ui_assets/...`, `/assets/...`); a relative path resolves to `/scenes/ui_assets/...` and 404s.

**File Naming:** A-Frame: `kebab-case.js`, React: `PascalCase.js/jsx`, Styles: `.module.scss`

**Island Architecture:** React components mounted in vanilla JS via `createRoot()` + mount functions

**Shared imports:** `import { ... } from '@shared/auth/components'` (uses barrel exports)

**Tutorials:** three step-by-step tutorials (basics, location, render) run in
a strip over the editor (`TutorialStrip`, `src/editor/lib/tutorials/`), started
from Help → Tutorials or, for half of new devices, on their own. Steps tick off
from real actions, and the controls they mark carry `data-tutorial`. Read
[docs/tutorials.md](docs/tutorials.md) before changing a step, a marked control
or who is offered one.

**Status bar:** one line above the action bar saying what is selected and what
the mouse will do, on for half of new devices and in View → Show Status Bar.
Read [docs/status-bar.md](docs/status-bar.md) before changing a tool, a gizmo or
what a click selects, and keep its wording true.

**Settings and the team switcher:** the shared profile menu's team switcher
sets `userOrgs.activeOrgId` (the defaults for new work, which team pays AI
with more than one, the plan shown) and opens the shared Settings modal
(`src/shared/settings`: Account, Profile, one page per team). Settings never
reads an app's store; the app passes what's specific (`SettingsHost.js`).
Read [docs/settings.md](docs/settings.md) before touching the profile menu,
Settings, the active team or its defaults.

## External Integrations

**Streetmix/StreetPlan:** 2D street import via API (components: `streetmix-loader`, `street-mapping-streetplan`)

**Google 3D Tiles:** Real-world context (`google-maps-aerial` component, `3d-tiles-renderer` library)

**fal.ai / Replicate:** Image and video generation via Firebase proxy (Flux 3, nano-banana, seedream, grok, muse, kontext, etc.)

**Firebase:** Auth, Firestore, Cloud Functions, Hosting

**Stripe:** Payment processing (createStripeSession, stripeWebhook)

**Analytics/Monitoring:** PostHog (analytics), Sentry (error tracking)

## Tech Stack

A-Frame 1.8.0 (loaded via CDN in index.html; ships super-three 0.184), Three.js r184 (npm `three` must match the A-Frame build's super-three version, upgrade together; the bundler externalizes bare `three` imports to the A-Frame global, while `three/examples` addons are bundled from npm), React 18.2.0, Zustand 5.0.1, Firebase 11.10.0, Rspack 2 (webpack-compatible bundler; configs `rspack.config.js` / `rspack.prod.config.js`; Storybook uses the Rspack-based `storybook-react-rsbuild`), TailwindCSS 3.4.14

## Resources

[User Docs](https://www.3dstreet.com/docs/) | [GitHub](https://github.com/3DStreet/3dstreet) | [Discord](https://discord.com/invite/zNFMhTwKSd) | [A-Frame Docs](https://aframe.io/docs/)

---

**Note:** This codebase is actively evolving. Please update this guide and the relevant linked topic guidance when making significant changes!

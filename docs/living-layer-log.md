# Living Cities · Boston editor

## Current demo

Use the [local city directory](#run-the-editor) with the normal editor. Choose **New Blank Scene → Geospatial → Set Boston → Living Cities**. **Go to Location** restores the downtown camera. The Boston shortcut uses an assumed elevation of 0 m. Measured elevation and other provider activation still follow the normal editor flow.

- **City detail → Full detail** enables the static detail options, including distant skyline, depth of field, bloom and sharpening. These four and both motion switches default off. Tree and water motion and animated traffic stay independent of the preset. Preferences stay on this device.
- **Environment** controls the sun and shadows. For the winter comparison enter Dec 30, 2026 at 12:52 PM Boston time and choose **Set scene sun**. Season, surface weather and local lighting time are session previews. The scene retains its existing sun and preset settings.
- Place an object or managed street at Boston Common. The move handle follows the hill and the vertical handle changes clearance. The landing target returns the base to the ground. A street can flatten a footprint under its level pavement.

The entries below are chronological. Early measurements refer to the adapted LBT2 fixture. [Serving Boston and future releases](#serving-boston-and-future-releases) covers same-origin development and a shared static host for a future release.

## Initial decoder

- Adapted the MIT Living Boston integer decoder for the local research tiles. Only render geometry is decoded. Feature records and editing are out of scope.
- Synthetic signed delta and truncated payload regression passed.

## Editor integration

- Set LIVING_INDEX to the absolute manifest URL when starting the dev server. New Blank Scene → Geospatial → Set Boston (assumed 0 m) → Living Cities. The normal location service requires an account and paid elevation lookup, so the local preset starts at No Map and frames Boston Common. No production endpoint or fixture.
- The autocreated geo-layer uses the existing maps field, visibility and opacity. Coarse coverage stages before the picker commits. The tile renderer shares scheduling queues, with a 192 MiB layer cache. ADD traversal keeps coarse geometry until all demanded children are visible. The pinned ECEF basis rotates once into the current frame.
- First editor trial exposed a close-up wall, duplicate overlay rows and material array disposal failure. The preset now frames an aerial view, the overlay list skips generated layers and the worker emits vertex colors for one material per tile.
- GPU editor checks passed for No Map → Living → No Map, delayed and failed children, camera movement, cancellation, 75% opacity, hidden/zero (no requests), outside coverage (disabled, no requests), and a 0.0005° westward origin change (+41.19 m east). Switching away released the worker. The 402-character serialized scene differed only by maps and reverted exactly. No Google requests during selection. Canceling the index can log AbortError from the renderer. Local evidence is excluded from Git.

## Owner review · 2026-12-30

- Raised the coarse error estimate to 18 m so the center refines from the preset. Added loading feedback, manifest and group guards, and tests for delayed, missing and stale children. The 2.5D selection and return worked with provider traffic blocked. Its imagery was not tested.
- One Chromium GPU run, 1440 × 900, dev build, cache disabled, 20 Mbps / 40 ms via CDP, timing from picker click to observed renderer visibility. **Miss** at 1.5 s (still loading). Coarse at 1.759 s, 3,651,331 encoded bytes through that point including local chunks, below 10 MB but above 2 MB. Four parent payloads alone total 3,536,431 compressed bytes. First quadrant refined at 2.095 s, all visible quadrants at 3.882 s, 30 of 64 children requested. Total observed encoded bytes 8,706,715. Only loopback resources recorded after selection. External services were blocked except the editor's A-Frame library. No long tasks observed in that interval. This is not a task attribution study or sustained memory test. Renderer cache reported 113,335,362 bytes.
- Local screenshots in .living-dev/evidence include cold-1500.png, cold-5000.png, moved.png, coarse.png, failed-child.png and outside.png. The last four are earlier integration checks. No data or screenshots published.
- 57 focused Mocha tests (living, geo-reference, EPT, terrain-grid, transparent-layering), 35 Vitest tests (GeoSidebar location, SceneGraph world rows, GeoLayerSidebar), changed-file ESLint and npm run dist passed. Dev file watching hit EMFILE, so the local server uses polling with static watching disabled.
- Next review items are smaller coarse payloads, task attribution, sustained memory, terrain and surveyed 1 m control, and comparison with original Boston and Google. No comparison work performed. The existing serializer omits assumed zero height in the blank scene. Reload activation is unverified. No serializer or format changes.

## Native Boston visual comparison

The original int16-local fixture omitted native Boston's municipal building meshes, roads, sidewalks and tree geometry. The native path now reads the official Living Boston city release **35e694572c**. The existing adapted research index remains supported.

### Run the editor

1. Use the locally extracted [Living Boston release](https://github.com/RealMithrandir/living-boston/releases/tag/city). The tested tar archive had SHA-256 `6b3c38f9b165e5ecd8c4075188e9a3e17652448a6e0d37a4854a88ff1e99f398`. Keep data outside tracked and published paths.
2. Set `LIVING_CITY_DIR` to the extracted `city` directory containing `meta.json.gz` and run `npx rspack serve --config rspack.config.js --host 127.0.0.1`. The dev middleware serves only the map files with gzip headers. No second tile server is needed. An absolute `LIVING_INDEX` URL also works when no directory is configured.
3. New Blank Scene → Geospatial → Set Boston → Living Cities. Go to Location restores the comparison view. No production endpoint or saved-format change.

### Visual and streaming checks

- Matched native camera hash `#0,0,3000,270,36` at 42.3554, −71.0605 with 8.375 m native target height, 20° vertical FOV and 1440 × 900 drawing buffer. The native reference was rendered locally with live feeds offline. New editor captures used headless Chromium on Apple M2 Metal. The default lighting approximates native winter midday, Dec 30 at 12:52 EST.
- Native east/up/south geometry is rotated once into the editor frame. Ground and buildings refine separately, trees with ground. Terrain and shoreline rasters are shared within the layer. The city renders into the editor with a private shadow map. The first shader trial needed Three's common chunk for logarithmic depth. Roads needed explicit depth bias. The matched crops now show the same roof profiles, park paths, pond, trees and long shadows. Labels, live traffic, weather, reflections and full-screen effects such as ambient occlusion, bloom, blur and sharpening remain different. Partial opacity shows through buildings.
- Local evidence in `.living-dev/evidence` includes native-boston.png, previous-editor.png, editor-boston.png, street-detail.png, native-5s.png and native-cold.json. The browser check returned to No Map with zero workers and identical serialized data. Only the map selection changed during use.
- One new cold-cache run at 20 Mbps and 40 ms observed coarse coverage at 3.055 s (6.66 MB), first refinement at 3.441 s and all visible quadrants refined at 4.697 s. The renderer reported 41.4 MB of cached tiles, excluding shared textures and shadow buffers. Two long tasks of 92 and 63 ms occurred in the interval, attribution unknown. External font and Stripe requests from the editor were blocked. No Google maps or billable APIs used. Initial latency and long tasks still need work. Prior timing for the adapted fixture does not apply to the native path.

### Notices

The decoder and material code adapt [Living Boston](https://github.com/RealMithrandir/living-boston) under MIT (see src/living/LIVING-BOSTON-LICENSE.txt). The city package is licensed separately under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). See [upstream data notices](https://github.com/RealMithrandir/living-boston/blob/main/DATA_LICENSES.md). © OpenStreetMap contributors and Overture Maps Foundation (ODbL), City of Boston Planning Department (PDDL), City of Cambridge GIS, USGS 3DEP, Terrain Tiles (Mapzen and AWS Open Data), MBTA and MassDOT (MassDOT developers license). No city files are committed.

### Boston display and Environment integration

- Keep geometry and rendering costs in the base map's City detail section. Buildings, facade detail, trees, city shadows and night lighting default on. Animated traffic defaults off to preserve idle rendering. Reset defaults restores the browser preferences. Canopy tiles also carry lamps and can still load at night with trees disabled.
- Keep time, sun and weather in the existing Environment sidebar. The live scene sun drives city lighting and shadow direction during dial previews. Night enables window and lamp lighting. Night and fog suppress direct shadows. Season and dry/wet/snow surface previews last for the session. No additional clock, weather service or saved scene fields.
- Headless Chromium on Apple M2 Metal at the Boston view verified switches, reset, summer foliage, snow, night and fog. Dragging east to 17 degrees elevation changed the city sun to (0.9563, 0.2924, 0) before release. Disabling buildings and trees reduced visible tiles from 44 to 16 during the reduced-detail check. Scene serialization stayed unchanged by display preferences. No Map left zero workers and no recorded page errors.
- 69 core and 35 editor tests passed, plus changed-file lint, locale check and production build. The earlier matched screenshots and cold measurements predate live Environment integration. Recheck speed and visual parity at matching sun settings before release.

### Placement on native Boston ground

The worker indexes rendered terrain, overlay roads and deck triangles in 32 × 32 horizontal cells with full 3D bounds. Probe targets include the Living geo-layer. Its raycast stops before default mesh traversal, checks the visible LOD, respects world transforms and omits water, vegetation, lamps and buildings. The tile cache tracks index bytes. The older research fixture lacks separate ground geometry and keeps the plane fallback.

On Apple M2 Metal, a catalog box in Boston Common at X −8 landed at Y 10.854 m. Dragging across the tile seam to X 5.695 raised it to 11.387 m. Undo and redo restored positions to a millimetre. 37 probe calls during the gesture and settling measured 1.1 ms p95, 1.3 ms maximum, including editor traversal. The 44-tile aerial view held 2.45 MB of visible ground indices. A 100 m managed street exposed a gap on the same slope. It landed at centre but the uphill side covered part of the road. Next, support the existing terrain flattening control and match street road level with the gizmo.

### Managed street fit and gizmo checks

- Align the road surface to a terrain placement by allowing for the existing 15 cm dirt depth. The existing managed street and intersection auto footprints now cut the affected terrain faces and blend the edge back over 2 m. The cut is temporary render geometry. The selecting gizmo can recover the natural grade underneath it. The Geospatial master switch lists supported auto footprints. Arbitrary mesh and polygon flatteners are out of scope on this renderer.
- At the Boston Common slope, the 100 m by 12.19 m street initially disappeared into the hill. With the cut enabled, all 15 samples across and along the road matched the dirt origin within 1 mm. Disabling it restored terrain from 3.78 m below to 0.80 m above. Re-enabling, shortening to 66 m and toggling the Geospatial master switch restored the expected cut and ends. This fits the terrain to a flat road. It does not introduce a longitudinal grade model.
- A real vertical drag and horizontal move preserved 6.418 m of clearance, then the landing target snapped the box to Y 11.204 m within 1 mm. Switching to No Map released all workers, returning preserved identical serialized scene data. A 0.0005° westward reference change shifted the tiles 41.194 m east while the street stayed fixed. In-memory reload retained the street pose but lost the city because the existing serializer drops zero elevation. Keep that case local to explicitly configured Living Cities previews.
- 363 tests across 16 editor suites passed, including the probe, placement, gizmo and sidebar suites. No city payloads or saved scene schema changes.

### Local preview reload

The existing writer leaves out an assumed zero height. On reload, only a previously chosen Living map with a configured source covering the location can reopen as a local preview. No height is written or inferred for paid providers. No Map can return to the preview at the same location. The serialized location and maps fields stayed unchanged. Verified a local in-memory round trip of a managed street with 48 tiles visible on reload, a restored street footprint and position within 1 mm, then No Map and return. 71 focused core tests and 377 editor tests passed. No production save or API calls were needed.

### Cold selection with native previews

- Fetch 1 km medium building cells inside the view instead of the large 4 km building meshes. Keep the latter as fallback when a required preview is missing. Two missing cells outside the review area originally triggered that fallback at 2.239 s. Terrain elevations are baked. The regional height and shore textures now refine shading after coverage appears.
- The first successful 1 km preview took 1.306 s, including a 76 ms task. A diagnostic trace found five shader status waits on the first frame. Start compilation with real meshes as they arrive. A fresh headless M2 Metal editor run at 1440 × 900, cache disabled and CDP at 20 Mbps / 40 ms, showed coarse coverage at 1.255 s, next frame at 1.266 s, 2,531,664 encoded bytes including code. The 1.5 s screenshot shows downtown and the Common. First refinement at 1.397 s, visible refinements at 3.464 s, regional textures at 3.667 s, total 8,286,553 bytes. No tasks over 50 ms observed in that sample. This remains over the 2 MB ideal. It is a local run, not a cross-device guarantee.
- The tile cache reported 28,049,588 bytes. No Map restored identical serialized data and left zero workers. External requests were blocked. 73 focused core tests and changed-file lint passed. Local evidence includes preview-1500.png, preview-5s.png and preview-cold.json.

### Matched winter daylight

With local feeds offline, native Boston at Dec 30, 12:52 PM EST reported a sun azimuth of 196.24815° and elevation of 22.81105°. Set the same angles via street-environment, keeping both cameras at 1440 × 900, 20° FOV, 270° bearing, 36° down, 3000 m distance. The native and editor sun vectors, daylight palette, exposure (1.25015), wind and wave strength match. The height field refines focus to 2999.9998 m. The private shadow camera now biases toward distant ground and snaps to whole shadow pixels. At this view, 4096 resolution matches the native 0.64453 m per shadow pixel. This is a visual comparison, not surveyed accuracy.

The new high-resolution option defaults on. A headless switch to 2048, off (1-pixel sampler), back to 2048 and 4096 showed no GL errors. No Map left the original three geometries, three textures and zero workers. The comparison still shows differences in contact shading, water, labels, winter canopy and final screen effects.

### Ambient occlusion and closer views

The City detail ambient occlusion switch defaults on. A private depth pass draws visible solid tile geometry, including managed street terrain patches, into bounded buffers. Only city materials sample the half-resolution filtered result. It skips translucent maps and immersive XR. The first attempt failed to update the pass camera's world matrix, causing broad dark bands. Corrected and covered with a parented-camera regression test. A second regression covers every inspector label and device reset after an incorrectly nested message broke the panel.

The matched downtown crop (x 405–1039, y 68–648) had mean absolute RGB differences of 10.24 before daylight work, 9.48 after light and shadow changes, and 8.83 with occlusion on (0–255 scale). Labels and off-screen effects differ and this diagnostic does not establish parity. The toggle released four textures. No Map returned to three geometries and three textures. Additional matched poses at Boston Common (640 m, 32° down) and the waterfront (1700 m, 20° down) found path gaps and missing water reflections. 76 focused core tests and 379 editor tests passed, plus locale and lint checks.

### Paths and authored pavement

Replaced the fixed logarithmic depth bias with the native relative slope offset between terrain and paths. Opaque map groups draw before authored geometry, so elevated path fragments cannot paint across a road placed on the ground. The same park pose showed connected paths. The 100 m managed street covered the path crossing. All 15 terrain probes still landed at the street base when enabled, returned to natural grade when disabled, and matched after re-enabling. Evidence is local in editor-paths.png and fit-paths.png.

### Harbor and cold-load check

Water reflections use a city-only camera mirrored about the local waterline and a half-resolution target capped at 1.05 megapixels. Skip it for inland views, translucent maps and immersive XR. Only visible city structures, buildings and street lights contribute. No user geometry is copied. At the 1700 m harbor pose, switching the effect off released the target and switching it back on restored a 720 × 450 reflection. No WebGL or page errors. No Map left zero workers. Matched crop mean absolute channel difference changed from 11.42 off to 10.27 on.

With high-resolution shadows, ambient occlusion and water reflections enabled at 1440 × 900, the M2 Metal cold selection check reached coverage at 1.253 s, next frame 1.265 s, first detail 1.415 s and visible refinement 3.448 s. Shading textures arrived by 3.652 s. With cache disabled at 20 Mbps / 40 ms, encoded bytes were 2,499,142 at coverage, 8,293,201 at completion. No browser long tasks recorded. Two long animation frames of 56 and 55 ms included at most 39 ms of script. This leaves limited headroom on slower devices.

### Sustained navigation

A 108 s local tour visited 16 viewpoints, including the Common, Back Bay, Fenway, Cambridge, the North End, Charlestown, the harbor, Seaport and a citywide overview. The tile cache peaked at 93,447,696 bytes (220 entries), under its 192 MiB limit. This excludes shared textures, shader programs and render targets. The tour did not require a capacity eviction. One worker served the layer. No GL or page errors. Three exits restored identical serialized scene data and returned the renderer to its original 3 geometries, 3 textures and 4 programs each time. Browser backing storage was 21 MB initially, reached 214 MB across reloads before collection and returned to 22 MB after collection. These are browser counters, not total GPU memory.

The first reflection view coincided with an 82 ms browser task. Two switches to No Map had 68 and 60 ms tasks. Investigate the delay even though the cold selection passed. Evidence stays local in tour.json.

A follow-up trace confirmed a 96 ms task on first use of the two linear-target shaders. Linking on arrival alone reduced the stall to 72 ms. Drawing immediately moved a 62 ms wait into selection. Linking while tiles stream and resolving one caster per settled frame removed observed long tasks on a follow-up downtown → Charles → North End → harbor → No Map trip. The final click still had a 70 ms animation frame, including 31.6 ms in the click handler and 7.7 ms for disposal. Sustained performance across machines remains open.

### Serving Boston and future releases

A separate tile process is unnecessary. The local development server maps the unpacked city files to `/living-city/`. The earlier localhost fixture server is only for the research index. The native editor needs neither that fixture nor the native app or screenshot comparison server. Production Rspack does not define `LIVING_INDEX`. No public endpoint, upload or deployment is included.

For a future deployment, keep the application on Firebase Hosting. Use one approved static Cloud Storage origin for releases, with paths such as `/cities/boston/<version>/meta.json` and relative data objects. A future coverage catalog could point other cities at separate versioned prefixes on the same origin. That needs a coordinate frame, coverage, notices and verification for each city. This preview selects only Boston. No per-city VM or tile computation is required for these already baked files.

- Serve pre-compressed bytes under the logical object names, for example `g/0_0.bin` for the contents of `g/0_0.bin.gz`. Set `Content-Encoding: gzip`, `Content-Type: application/octet-stream` for binaries and `application/json` for JSON. Avoid compressing twice. The browser decodes each response once. See [Cloud Storage transcoding](https://docs.cloud.google.com/storage/docs/transcoding).
- For an approved public release, version every object including its manifest. Use long-lived cache metadata on immutable paths and short caching for any pointer to the current release. Switch the pointer only after all objects and applicable license notices are present. Roll back by selecting the previous version. See [Cloud Storage caching](https://docs.cloud.google.com/storage/docs/caching).
- Restrict cross-origin browser reads to approved application origins using the bucket's [CORS configuration](https://docs.cloud.google.com/storage/docs/cross-origin) for the XML API endpoint. Allow GET and HEAD. Access permissions are separate from CORS. A missing object should return 404, never a successful editor HTML response. Keep tile paths separate from the SPA catch-all in [Firebase Hosting](https://firebase.google.com/docs/hosting/full-config) and this project's `public/firebase.json`.
- Before enabling a release, validate decoded headers, binary payloads, source attribution, actual regional transfer cost and latency. Retest cold and warm map selection, error fallback, cleanup and origin shifts with the final endpoint. The local fixture and screenshots stay private.

### Optional place labels and recovery

Use the existing CSS2D renderer for place labels with a 45-name limit, zoom thresholds and collision checks. Worker-side filtering of the regional gazetteer keeps only the review area. One low-priority request starts after tile and shading work when enabled. Disabling labels removes their elements. The matched downtown, park and harbor views showed 13, 7 and 45 names. Local typography, label selection, depth of field, sharpening and live activity can still differ from native Boston. A browser capture includes these labels. A canvas-only export omits CSS labels.

The real native map retained its medium preview while the central full building request was delayed by 2.7 s, replaced it after success, and retained it again when that child returned HTTP 503. The expected failure was logged by TilesRenderer. Reopening after recovery showed full detail. At 65% opacity the same tiles remained. Zero opacity and hidden maps had no workers and made no new city requests. A fresh session with labels off made no place request until enabled. No Map restored the initial serialization. 78 focused core and 381 editor tests passed with lint, formatting and locale checks.

### Boston time in Environment

The Environment sidebar can set the existing scene sun from a Boston date and time. The input uses Eastern time even on a Pacific device. Daylight below 10° uses the editor minimum with a notice. After sunset the action explicitly offers the Night preset. Applying daylight from Night switches to Day and sets the sun in one undoable change. Only the existing preset and sun angles persist in the scene. Season, surface and the last local times for day and night stay in this browser session.

Tested in the editor on M2 Metal. Editing the field left serialization alone. Dec 30, 2026 at 12:52 PM gave 196.248149° azimuth and 22.811054° elevation. The direction matched the native camera captures at all three locations. Undo and redo restored the original and changed scene data. The missing spring hour showed a validation message. A day/night undo originally lost the night hour. After keeping separate day and night times, the panel and window lighting returned to 7:32 PM on undo. Dragging the dial updated both lights before release. 81 focused core and 382 editor tests passed along with formatting, lint and translation checks.

### Optional camera effects

Depth of field (including edge falloff) and bloom are separate City detail switches. Both start off to keep the working view sharp. One shared half-resolution color texture, capped at 1.05 megapixels before mipmaps, samples only visible city content. Authored objects and tools keep their usual materials and depth. These effects skip translucent maps and immersive XR. The mip filter approximates the native blur chain. Native sharpening, canopy shading, label opacity, fonts and live activity still differ.

With the same three 1440 × 900 poses and Dec 30 at 12:52 PM set in Environment, mean absolute RGB difference in the shared crop went from 9.09 to 8.28 downtown, 6.95 to 6.57 on the Common and 10.98 to 9.64 at the harbor with both effects enabled. The first attempt blocked for 307 ms on shader startup. After asynchronous preparation no browser long tasks were observed from enabling the effects through the harbor view. Switching them off released the texture. No Map restored 3 geometries and 3 textures, with no workers or GL errors. 83 focused core and 382 editor tests passed, plus formatting, lint and locales.

On the default view including place labels, the M2 Metal cold check at 20 Mbps and 40 ms reached coverage in 1.263 s, next frame 1.275 s, first refinement 1.412 s, visible detail 3.463 s, shading 3.699 s and label download 4.003 s. At coverage, 2,544,654 encoded bytes included 2,173,122 for tile payloads and unrelated lazy editor chunks. Total after refinement was 8,890,471 bytes. Neither long tasks nor animation frames over 50 ms were recorded during this selection. The ideal 2 MB preview and slower devices remain open.

### Map removal after navigation

The latest 108 s default tour peaked at 93,488,430 bytes and 221 tile cache entries. Three exits restored serialization and renderer counts. Navigation had no long tasks. The first exit recorded one 80 ms browser task. On an instrumented 16-view run, releasing the layer inside the click took 17 ms, of which 10 ms was cache cleanup. Detach the group, remove labels and terminate the worker immediately. Defer disposal of the settled cache by one task. A layer still downloading uses immediate renderer disposal to cancel requests.

On the same instrumented route after the change, layer removal took 5.8 ms, cached mesh disposal 7.5 ms separately. No long tasks, one 52 ms animation frame. No Map returned to three geometries, three textures and four programs, no workers, unchanged scene data and no GL errors.

### Place typography

Load Newsreader and Instrument Sans from the editor origin when place labels are requested. Scope the font family names to the city. The dynamically loaded stylesheet includes both copyright notices and the SIL Open Font License. The four Latin WOFF2 files totaled 100,536 bytes. Browser text measurement replaced character counts for collisions. Matched crop differences with both camera effects enabled improved to 7.86 downtown, 6.33 on the Common and 8.45 at the harbor. Some labels still differ because the two apps reserve different UI regions and Boston's extra hand-placed water labels are outside the tile data. All six captures used the same sun and matching camera transforms. No browser or GL errors. Production build passed with a 3,010,601 byte initial script, below the 3 MiB limit. 83 focused core and 383 editor tests passed.

### Native canopy detail

Use the native high-quality camera thresholds for tree geometry, instance count and distant shadow cutoffs. A combined position buffer switches crowns by draw range. Close trees retain their trunks. The contact shading pass shares the canopy depth shader and follows visibility and season. In visible tile groups at the downtown pose the tree vertex count for one pass went from 5,129,730 to 1,888,110. On the Common all 9,838 instances kept full detail. These counts precede final mesh culling and exclude additional render passes.

The updated shared crop differences with the optional camera effects on were 7.12 downtown, 5.51 on the Common and 8.14 at the harbor. Toggling trees and swapping maps produced no GL errors and restored resource counts on exit. 85 focused core and 383 editor tests passed, plus lint, formatting and locale checks.

### Optional sharpening

Sharpen detail uses the native contrast-adaptive correction on city fragments. Its own multisampled color buffer is capped at 1.5 megapixels and released when disabled. It defaults off. With focus and bloom already enabled, sharpening lowered the shared crop differences from 7.12 to 5.40 downtown, 5.51 to 5.13 on the Common and 8.14 to 7.86 at the harbor. Harbor RMS increased from 13.05 to 13.71. This is still an approximation, especially at water edges.

An early all-effects run had a 305 ms task. A follow-up trace found slow frames during navigation and delays in the test's synchronous GL error reads. The editor now pauses the extra detail pass while the camera moves and resumes 120 ms after settling. The zoom and two-view follow-up without synchronous polling showed no long tasks or long frames. GL status was clean on exit.

A fresh 20 Mbps / 40 ms load with all three camera effects enabled in device preferences showed coverage at 1.277 s (2,547,992 encoded bytes), first detail at 1.449 s and visible refinement at 3.485 s. Total was 8,998,646 bytes including labels, fonts and unrelated editor chunks. No long tasks, two slow frames of 63 and 59 ms. All 15 managed street probes matched the dirt plane. With trees enabled, the wide view revealed a city trunk through the pavement that needs to follow the active footprint.

### Trees and lamps under streets

Street fitting now masks the bases of city trees and lamp points on an active footprint, moves nearby bases along the same 2 m bank and refreshes canopy shadows. It leaves source positions and saved scene data alone. On Boston Common the 100 m road hid one tree and four lamp points and adjusted one edge instance. Disabling flattening restored every instance and the slope. Re-enabling hid the same five bases and all 15 probes returned to grade. Tests cover rotation, translation, tile removal and restoring original coordinates.

With all camera effects and trees enabled, the box kept a 6.418 m gizmo offset, snapped back to Y 11.204 m and retained its coordinates and identical serialization through No Map and back. 87 focused core and 384 editor tests passed with lint, formatting and translation checks.

### Night and summer at the same camera poses

The native 7:32 PM view exposed blue haze and excess direct light in the editor. At 12:15 PM in July the sun matched but winter foliage remained. The Environment season now defaults to **By date**, following the applied Boston calendar date, or today at startup. Manual seasons take precedence. The native twilight palette, moon, lamp fade and exposure use the chosen night time. The scene light still supplies the direction and the editor's Night preset still controls the background. These preview details remain in memory.

Matched 1440 × 900 captures from the offline apps on M2 Metal. Both use the same positions, rotations, FOV and local times. The table gives mean absolute RGB channel differences on the common 635 × 581 crop, 0–255. Effects include depth of field, bloom and sharpening.

| Boston view | Before, effects on | Current defaults | Current effects on |
| --- | ---: | ---: | ---: |
| Downtown, Dec 30 2026 at 7:32 PM | 23.52 | 12.94 | 5.21 |
| Common, Jul 1 2026 at 12:15 PM | 27.42 | 6.22 | 2.94 |

The local comparison page checks five views in all three modes. Night uses the shared Night preset direction. Native places its dark sun at 3.2°, with zero direct light in both apps. Time-based grass, foliage and the summer sun match. 91 core and 384 editor tests passed with formatting, lint and translations.

### Preview activation and full street drag

The first local pin wrote an assumed 0 into the scene, which could qualify as activation for other providers. It now leaves the elevation missing, remembers the pin for this entity across undo/redo and lets the local renderer supply its own zero datum. Selecting a different provider invokes normal activation without changing the map. A build without a city source treats a saved Living map as No Map. The existing scene format is unchanged.

The editor kept activation false through the pin, undo/redo, selection and a local scene round trip. Intercepting the other provider's activation prompt kept Boston mounted with identical scene data. A delayed tile and an HTTP 503 kept the preview visible. After removal there were zero workers. Hidden and zero-opacity maps made no requests. 91 core and 385 editor tests passed.

Dragging a 100 m managed street across the Common moved the road surface from 10.854 to 11.387 m with undo/redo within 1 mm. Its vertical handle preserved 6.418 m of clearance through the next move. Snapping back placed the roadway at 11.204 m on the slope. All 15 terrain probes matched the dirt plane 15 cm below that roadway, with three tree and two lamp positions now masked.

Missing manifest trial returned the picker to No Map with the original scene. The first automated retry hit a 3 s click timeout. A follow-up confirmed the button was accessible, cancelled during a delayed parent without a leak, then loaded 52 tiles on the next selection without a page reload.

### Capture readiness

3DStreet's existing capture checks now include the staged city, tile requests, shading, labels, optional lens preparation and applied street footprints. A missing measured elevation stays unactivated. The editor's read-only map status reported loading-root during a delayed manifest, loading at 51 visible tiles with one detail request remaining, then idle and visually ready at 52. A managed street reported one applied volume, then zero with flattening off and one on restore. The local test returned to Properties after each read opened Console. 91 core and 386 editor tests passed with lint, formatting and locale checks.

### Low views and distant skyline

At 12° down, compared Parkman Bandstand from 245 m at 65° and the waterfront from 1,750 m at 255°. The first script passed yaw and pitch using the wrong Euler order. Reconstructed the editor rotation from the native camera and target, then checked the forward vector, up direction, position, FOV, aspect and sun. The corrected focus distances differed by 1.1 mm and 0.07 mm respectively. The seven-view local comparison uses only the corrected poses.

**Distant skyline** is optional and off by default. It allows one ring of coarse native Boston ground and buildings outside the 8 km detail area. Only visible cells may load after the main view appears. They share its cache and worker, have no placement index, and do not expand where the picker is available. The waterfront view used six extra tiles, 1,425,569 encoded bytes and 8,062,056 cache bytes. Switching off hid them, switching back reused them, and exit left zero workers.

The cutoff was above the standard comparison crop. Across two unobstructed strips in the top 68 pixels, the average RGB channel difference fell from 23.13 to 7.63 with skyline on. The standard crop barely changed (7.91 to 7.92). The Bandstand crop scored 5.73 with camera effects. 92 focused core and 386 editor tests passed, plus formatting, lint and translation checks.

### Full detail, motion and idle rendering

The two motion clocks advance independently. In the editor, Full detail kept traffic running when selected and left both clocks still from defaults. Reset restored defaults. Scene serialization stayed unchanged. Sun previews, time, undo/redo, and dragging and landing a street on the slope passed again. The picker messages and new controls are localized. 107 focused core tests and 387 editor tests passed.

The first water program status check could block for 119 ms behind queued GPU work. The city now uses the editor's existing idle rendering and polls a WebGL fence with zero timeout before drawing the optional camera effects. On the same waterfront view the check took 3.2 ms with one 52 ms frame and no long tasks. Motion still requests continuous frames.

In 110 s on M2 Metal, Full detail reached 222 cache entries and 96,832,294 tracked bytes, excluding the shared textures and effect buffers. No long tasks during movement through 16 views. In 12 s at rest the editor skipped 715 draws and rendered six. Three exits each restored scene data, three geometries, three textures, four programs, zero workers and zero render holders. Array buffer storage was 21.2 MB before and 22.2 MB after collection. The first reload recorded a 52 ms browser task and the second exit a 72 ms task. Attribution is open.

### Startup failure and cold selection

An immediate 503 on the manifest could interrupt a worker script import and leave the development error screen covering the picker. Start the single worker when the first tile reaches decode. Worker startup errors now reject tile requests. Three new lifecycle tests passed, including cancellation and removal. In the editor the 503 left No Map selected and usable. Cancelling a delayed parent and retrying twice with Full detail restored scene data and zero workers on exit. The shorter instrumented sequence did not reproduce the two long tasks.

After this fix, a cold default selection at 20 Mbps / 40 ms on M2 Metal reported coverage at 1.270 s (2,551,280 encoded bytes including code), next frame 1.284 s, first refinement 1.396 s, visible detail 3.397 s and places data 4.012 s. Total encoded bytes 9,001,934. The 1.5 s capture shows a continuous city. One 57 ms frame, no browser long tasks. External services including the editor's unrelated font and Stripe requests were blocked. No Google Maps calls.

# Living Cities · Boston editor

## Current demo

Use the [local city directory](#run-the-editor) with the normal editor. Choose **New Blank Scene → Geospatial → Set Boston → Living Cities**. **Go to Location** restores the downtown camera. The Boston shortcut uses an assumed elevation of 0 m. Measured elevation and other provider activation still follow the normal editor flow.

- **City detail → Full detail** enables the static detail options, including distant skyline, depth of field, bloom and sharpening. These four and both motion switches default off. Tree and water motion and animated traffic stay independent of the preset. Preferences stay on this device.
- **Environment** controls the sun and shadows. For the winter comparison enter Dec 30, 2026 at 12:52 PM Boston time and choose **Set scene sun**. Season, surface weather and local lighting time are session previews. The scene retains its existing sun and preset settings.
- Place an object or managed street at Boston Common. The move handle follows the hill and the vertical handle changes clearance. The landing target returns the base to the ground. A street can flatten a footprint under its level pavement.

## Run the editor

1. Use the locally extracted [Living Boston release](https://github.com/RealMithrandir/living-boston/releases/tag/city). The tested tar archive had SHA-256 `6b3c38f9b165e5ecd8c4075188e9a3e17652448a6e0d37a4854a88ff1e99f398`. Keep data outside tracked and published paths.
2. Set `LIVING_CITY_DIR` to the extracted `city` directory containing `meta.json.gz` and run `npx rspack serve --config rspack.config.js --host 127.0.0.1`. The dev middleware serves only the map files with gzip headers. No second tile server is needed. An absolute `LIVING_INDEX` URL also works when no directory is configured.
3. New Blank Scene → Geospatial → Set Boston → Living Cities. Go to Location restores the comparison view. No production endpoint or saved-format change.

## Integration log · December 30, 2026

### Source and streaming

- The original adapted LBT2 fixture missed the 1.5 s target at 1.759 s and lacked the municipal buildings, roads, sidewalks and trees seen in Living Boston. Its signed int16-local decoder remains available for a configured research index. Regression tests cover signed deltas, invalid layouts and truncated buffers. This path uses plane placement.
- The editor now also reads native release **35e694572c**. One source in the existing registry selects a generated geo-layer through the existing base-map field. A single 3d-tiles-renderer plugin handles both formats. It transforms the pinned frame through the current geo-reference once. Native east/up/south becomes north/up/east. The research data already uses the latter axes.
- Large regional meshes initially needed 3.055 s and 6.66 MB. Request visible 1 km medium building tiles and 4 km ground tiles first. Fall back to the far building set only when coverage in the review area is incomplete. Elevations are baked, so the height and shore rasters can arrive after first paint. A worker decodes requested tiles. The renderer shares scheduling queues and uses a 192 MiB layer cache.
- The previous map stays selected until the visible coarse set is ready. Invisible and zero-opacity maps made no new requests. An outside pin disabled the choice. Delaying a central building child by 2.7 s kept the parent visible until replacement. An HTTP 503 on that child retained the parent. Changing selection cancels the pending layer.
- A failed manifest could interrupt a starting worker's script import and cover the picker with a development error screen. Starting the worker at first decode fixed the race. In the editor, a manifest 503 left No Map usable. Cancelling during a delayed parent and retrying twice at Full detail succeeded with zero workers left. Regression tests cover failure, reuse, late tiles and removal.

### Editor state and ground

The initial pin wrote zero elevation and could incorrectly activate other providers. The shortcut now leaves measured elevation missing. Only an explicit Living selection in configured coverage can reopen as a local preview. Switching providers invokes normal activation. A build without the source treats a saved Living map as No Map. No saved schema or serializer change. No city geometry, display preferences or weather added to saves.

- A local in-memory round trip restored the mounted map and street within 1 mm. A 0.0005° westward reference change shifted the tiles 41.194 m east without moving authored geometry. No Map restored the original serialized scene. Capture readiness tracked a delayed manifest, refinement from 51 to 52 visible tiles, shading, labels, camera effects and applied street footprints.
- The worker indexes ground, road and deck triangles in 32 × 32 cells. Placement and gizmos probe the visible level of detail in world space. Water, trees, lamps and buildings are excluded. A 37-probe editor gesture measured 1.1 ms at the 95th percentile and 1.3 ms maximum. Index bytes count toward the tile cache.
- At Boston Common a box and a 100 m managed street crossed a seam from Y 10.854 to 11.387 m. Undo and redo restored both positions within 1 mm. After raising each object, a second drag preserved 6.418 m clearance. The landing target snapped back to Y 11.204 m.
- The uphill terrain initially covered the road. Managed street and intersection auto footprints now cut temporary terrain patches under level pavement, accounting for 15 cm of dirt and a 2 m transition. All 15 samples matched the dirt plane within 1 mm. The test shortened the street to 66 m and toggled flattening off and on. The hill, trees, shadow casters and lamps returned when disabled. A slope-dependent depth bias keeps paths connected without bleeding over the road.

### Environment and detail

The scene sun drives the city even during live dial drags. The dial at 90° azimuth and 17° elevation gave city direction (0.9563, 0.2924, 0) before release. Boston time uses Eastern time on Pacific devices, rejects the missing spring hour, and warns when the editor's 10° minimum applies. After sunset the user can choose Night. Undo restored the prior 7:32 PM preview. Day and night remember separate local times in this session. Only the editor's own preset and sun angles persist. Night and fog suppress direct shadows. Tested date-based and explicit foliage, dry, wet and snowy surfaces.

- Buildings, facades, trees, labels, shadows, fine shadows, ambient occlusion, reflections and night lighting start on. The skyline adds one ring of coarse ground and buildings around the 8 km area after the preview is visible. It shares the cache and worker, without a placement index or enlarged picker coverage.
- City shading uses private render targets. Reflections skip inland views. Focus and bloom share a half-resolution texture capped at 1.05 megapixels. Four bilinear taps approximate the native blur and limit bright window bleed. Sharpening uses a separate buffer capped at 1.5 megapixels. It pauses during navigation and resumes 120 ms after settling. Translucent maps and immersive XR skip these effects. Authored geometry retains the editor's own materials and depth.
- Place labels use the existing CSS2D renderer with collision checks, local Newsreader and Instrument Sans fonts, and a 45-name limit. With labels off the editor fetched no place data. Canvas-only exports omit DOM labels.
- The two motion clocks advanced independently. Full detail preserved an enabled traffic switch and left both clocks still from defaults. Reset restored the defaults. These controls and picker messages are localized.

## Verification

Headless Chromium, Apple M2 Metal, local development build, 1440 × 900. The comparison uses the real editor and the offline native release. External traffic was blocked, including unrelated font and Stripe requests from the editor. No Google Maps requests, production saves or billable APIs. The local evidence directory is excluded from Git.

### Matched Boston views

Matched positions, forward and up directions, 20° vertical FOV, aspect and Boston time across four editor settings per view. A first low-angle test used the wrong Euler order. The corrected camera uses the native eye and target, with the forward vector checked numerically. The daylight sun matched at azimuth 196.24815° and elevation 22.81105°. At 7:32 PM both views have zero direct light. The editor retains its Night preset direction.

The table gives mean absolute RGB channel difference on the common 635 × 581 crop (x 405–1039, y 68–648), on a 0–255 scale. Lower is closer for this screenshot. The third column of scores adds sharpening to focus and bloom. Full detail also enables the skyline, which lies outside this crop in these views.

| View | Editor defaults | Focus + bloom | Also sharpen | Full detail |
| --- | ---: | ---: | ---: | ---: |
| Downtown | 7.94 | 7.00 | 5.09 | 5.09 |
| Boston Common | 6.05 | 5.31 | 5.07 | 5.07 |
| Harbor | 9.58 | 8.14 | 7.85 | 7.85 |
| Downtown at 7:32 PM | 12.94 | 7.31 | 5.20 | 5.20 |
| Common, Jul 1 at 12:15 PM | 6.24 | 3.14 | 2.96 | 2.96 |
| Parkman Bandstand, 12° down | 8.70 | 5.71 | 5.63 | 5.63 |
| Waterfront, 12° down | 11.01 | 8.70 | 7.83 | 7.83 |

The skyline cutoff sits above the main crop. In the unobstructed top 68 pixels at the waterfront, enabling the skyline reduced the mean difference from 23.01 to 7.26. This view loaded six extra coarse tiles (1.43 MB encoded, 8.06 MB cache). Switching off hid them, switching back reused them.

The first night comparison exposed excess direct light and blue haze (23.52). The July comparison initially used winter foliage (27.42). Date-driven foliage, twilight and window lighting addressed those differences. Static captures still differ in tree and water motion, antialiasing, blur and label placement. The editor supports simulated road traffic. Live transit feeds were offline.

### Streaming and performance

- Cold default selection with cache disabled at 20 Mbps and 40 ms via CDP, measured from the picker click. Recognizable coverage at **1.270 s** (2,551,280 encoded bytes including code), next frame 1.284 s, first refinement 1.396 s, visible detail **3.397 s**, places data 4.012 s. Total 9,001,934 encoded bytes. No browser long tasks. One 57 ms frame included 41 ms of A-Frame script.
- The first water shader status check could block for 119 ms behind earlier GPU work. The city now uses the existing idle renderer and polls a WebGL fence with zero timeout before drawing camera effects. A follow-up waterfront trace measured 3.2 ms for that check. Motion still requests continuous frames.
- A 110 s Full detail trip through 16 views peaked at 222 cache entries and 96,832,294 tracked bytes. No long tasks during navigation. The editor skipped 715 draws in 12 s at rest and rendered six. Three exits each restored the original scene, three geometries, three textures, four programs, zero workers and zero render holders. Array buffer storage was 21.2 MB before and 22.2 MB after collection. This did not exercise capacity eviction. Shared textures and effect buffers are outside the tile budget.
- Detaching the layer and deferring settled mesh disposal shortened an earlier exit. The longer trip still recorded a 52 ms task on the first reload and a 72 ms task on the second exit. A shorter instrumented recovery run did not reproduce them. The timings above precede the final focus filter change and are single-device observations.
- Local evidence includes `compare.html`, `current-full-*.png`, `matched-current-*.json`, `preview-1500.png`, `preview-cold.json`, `final-tour.json` and `full-recovery.json` under `.living-dev/evidence`. 107 focused core and 390 editor tests passed, along with lint, formatting, translation checks and the production build. The initial script was 3,012,359 bytes, below 3 MiB.

## Remaining release checks

Reach the preferred 2 MB preview, attribute and remove long tasks, and measure sustained memory and frame times across devices. Verify terrain alignment against surveyed 1 m control. Finish native visual parity and the deferred Google comparison. The demo fits terrain to flat roads. Longitudinal grades, arbitrary polygon and mesh cuts, map editing and additional cities remain outside this milestone.

## Serving Boston and future releases

A separate tile process is unnecessary. The local development server maps the unpacked city files to `/living-city/`. The earlier localhost fixture server is only for the research index. The native editor needs neither that fixture nor the native app or screenshot comparison server. Production Rspack does not define `LIVING_INDEX`. No public endpoint, upload or deployment is included.

For a future deployment, keep the application on Firebase Hosting. Use one approved static Cloud Storage origin for releases, with paths such as `/cities/boston/<version>/meta.json` and relative data objects. A future coverage catalog could point other cities at separate versioned prefixes on the same origin. That needs a coordinate frame, coverage, notices and verification for each city. This preview selects only Boston. No per-city VM or tile computation is required for these already baked files.

- Serve pre-compressed bytes under the logical object names, for example `g/0_0.bin` for the contents of `g/0_0.bin.gz`. Set `Content-Encoding: gzip`, `Content-Type: application/octet-stream` for binaries and `application/json` for JSON. Avoid compressing twice. The browser decodes each response once. See [Cloud Storage transcoding](https://docs.cloud.google.com/storage/docs/transcoding).
- For an approved public release, version every object including its manifest. Use long-lived cache metadata on immutable paths and short caching for any pointer to the current release. Switch the pointer only after all objects and applicable license notices are present. Roll back by selecting the previous version. See [Cloud Storage caching](https://docs.cloud.google.com/storage/docs/caching).
- Restrict cross-origin browser reads to approved application origins using the bucket's [CORS configuration](https://docs.cloud.google.com/storage/docs/cross-origin) for the XML API endpoint. Allow GET and HEAD. Access permissions are separate from CORS. A missing object should return 404, never a successful editor HTML response. Keep tile paths separate from the SPA catch-all in [Firebase Hosting](https://firebase.google.com/docs/hosting/full-config) and this project's `public/firebase.json`.
- Before enabling a release, validate decoded headers, binary payloads, source attribution, actual regional transfer cost and latency. Retest cold and warm map selection, error fallback, cleanup and origin shifts with the final endpoint. The local fixture and screenshots stay private.

## Notices

The decoder and material code adapt [Living Boston](https://github.com/RealMithrandir/living-boston) under MIT (see src/living/LIVING-BOSTON-LICENSE.txt). The city package is licensed separately under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). See [upstream data notices](https://github.com/RealMithrandir/living-boston/blob/main/DATA_LICENSES.md). © OpenStreetMap contributors and Overture Maps Foundation (ODbL), City of Boston Planning Department (PDDL), City of Cambridge GIS, USGS 3DEP, Terrain Tiles (Mapzen and AWS Open Data), MBTA and MassDOT (MassDOT developers license). No city files are committed.

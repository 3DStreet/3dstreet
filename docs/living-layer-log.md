# Living Cities · Boston editor

## Current demo

Living Cities is in **Beta**. The editor shows the label on the local location card, the map choice and the Living Cities controls in Environment. It does not change the saved map identifier.

Use the [local city directory](#run-the-editor) with the normal editor. Choose **New Blank Scene → Geospatial**. In **Living Cities · Greater Boston**, enter latitude and longitude, choose **Set Location**, then choose **Living Cities** in Base Map. Try the default `42.3554, -71.0605` or Harvard Square at `42.3736, -71.1190`. **Change Location** moves the preview. **Go to Location** returns the camera to the current pin. An already activated scene uses its normal location and base map picker.

- **City detail** shows the build date from the loaded map, currently **Map built Nov 30, 2026**. No date is invented when the data is missing. For processing, hosting, costs and updates see the [release guide](living-city-releases.md).
- **City detail → Full detail** enables the static detail options, including distant skyline, depth of field, bloom and sharpening. These four and both motion switches default off. Tree and water motion and animated traffic stay independent of the preset. Preferences stay on this device.
- **Environment** controls the sun and shadows. For the winter comparison enter Dec 30, 2026 at 12:52 PM Boston time and choose **Set scene sun**. Season, surface weather and local lighting time are session previews. The scene retains its existing sun and preset settings.
- Place an object or managed street at Boston Common. The editor grid marks the flat Y = 0 plane. Press **G** or use **View → Show Grid** to hide it above lower terrain. The move handle follows the hill and the vertical handle changes clearance. The landing target returns the base to the ground. A street can flatten a footprint under its level pavement.

## Run the editor

1. Use the locally extracted [Living Boston release](https://github.com/RealMithrandir/living-boston/releases/tag/city). The tested tar archive had SHA-256 `6b3c38f9b165e5ecd8c4075188e9a3e17652448a6e0d37a4854a88ff1e99f398`. Keep data outside tracked and published paths.
2. Set `LIVING_CITY_DIR` to the extracted `city` directory containing `meta.json.gz` and run `npx rspack serve --config rspack.config.js --host 127.0.0.1`. The dev middleware serves the map files with gzip headers. No second tile server is needed. Restart after changing packages so the picker gets the new coverage. The [offline packager](living-city-releases.md#prepare-one-release) produces an equivalent `city` directory with CDN filenames.
3. Follow the [demo](#current-demo). A standalone `LIVING_INDEX` URL still supports the smaller research fixture. For a remote native map use the matching `LIVING_INVENTORY` as well. No production endpoint or saved-format change.

## Integration log · December 30, 2026

### Source and streaming

- The original adapted LBT2 fixture missed the 1.5 s target at 1.759 s and lacked the municipal buildings, roads, sidewalks and trees seen in Living Boston. Its signed int16-local decoder remains available for a configured research index. Regression tests cover signed deltas, invalid layouts and truncated buffers. This path uses plane placement.
- The editor now also reads native release **35e694572c**. One source in the existing registry selects a generated geo-layer through the existing base-map field. A single 3d-tiles-renderer plugin handles both formats. It transforms the pinned frame through the current geo-reference once. Native east/up/south becomes north/up/east. The research data already uses the latter axes.
- Large regional meshes initially needed 3.055 s and 6.66 MB. Request visible 1 km medium building tiles and 4 km ground tiles first. Two outlying cells that lack medium buildings use their detailed tile directly. Archives without any medium buildings use far parents. Elevations are baked, so the height and shore rasters can arrive after first paint. A worker decodes requested tiles. The renderer shares scheduling queues and uses a 192 MiB layer cache.
- The previous map stays selected until the visible coarse set is ready. Invisible and zero-opacity maps made no new requests. An outside pin disabled the choice. Delaying a central building child by 2.7 s kept the parent visible until replacement. An HTTP 503 on that child retained the parent. Changing selection cancels the pending layer.
- A failed manifest could interrupt a starting worker's script import and cover the picker with a development error screen. Starting the worker at first decode fixed the race. In the editor, a manifest 503 left No Map usable. Cancelling during a delayed parent and retrying twice at Full detail succeeded with zero workers left. Regression tests cover failure, reuse, late tiles and removal.

### Greater Boston coverage

- The original 8 km crop excluded Harvard Square and Logan. The full region has 2,021 detailed ground cells spanning roughly 51 × 48 km with coastal gaps. Rspack derives a compact coverage table from the local manifest. A pin at `42.35, -70.93` inside the bounding box but without a ground tile was rejected before any request. Cancel preserved the previous map and serialized scene.
- The bake projects longitude and latitude with its own metres per degree. Using a tangent plane for this step could select the wrong street near the edge. Native pins now use the bake's projection and a level water plane. The research index keeps its ECEF transform. Both use north/up/east in the scene.
- Converting an exact grid corner to degrees and back placed 74 of the 2,021 southwest corners outside coverage. Removing floating-point drift within 10 nanometres of an integer metre fixed both coverage and tile selection. All 46,640 checks against the staged inventory passed, including every cell corner, points 1 mm either side and the cell centres.
- The same staged package opened at all six pins below. City traffic counts compressed map files only. Local preview ground was Y = 0 within 1 mm at every pin. The water heights are relative to each pin. They are unsurveyed.

| Location | Latitude, longitude | Requests | City MB | Water Y (m) |
| --- | --- | ---: | ---: | ---: |
| Downtown | 42.3554, -71.0605 | 56 | 8.54 | −8.375 |
| Harvard Square | 42.3736, -71.1190 | 58 | 5.75 | −6.596 |
| Logan | 42.3643, -71.0052 | 46 | 3.48 | −4.494 |
| Wellesley | 42.2968, -71.2924 | 47 | 3.79 | −38.009 |
| Salem | 42.5214, -70.8952 | 41 | 3.68 | −7.236 |
| Quincy Center | 42.2512, -71.0038 | 44 | 3.96 | −10.940 |

A separate pan from downtown through Harvard Square, Waltham, Wellesley, Logan, Quincy and Salem returned to the original pin. The 4 km blocks, labels, water and picking moved with the camera. The original 3.5 km camera limit could miss a distant aerial target. The reach now scales with altitude and stays local for shallow street views. The scene datum stayed fixed. There was one worker, one manifest request and one place-name download in 1,046 requests. At the stops, tracked tile cache reached 134.5 MB. The scene serialized identically after the trip and no worker remained after switching off.

### Elevation

- The original transform put Living Boston’s water plane at ellipsoid zero. The editor sets Y = 0 at the scene origin's ellipsoidal height. Living Boston uses a local water reference. To put the two in the same frame, subtract the scene's elevation above the geoid from city heights. Use ellipsoidal height minus geoid height when both are known, or the saved orthometric height. A known zero is valid. An ellipsoidal height alone cannot establish the water level.
- The local preview has no measured elevation. It samples the original ground under the pin before showing the map. At the shared Boston vertex all four coarse tiles and all four detailed tiles gave 8.375 m. Moving 41.194 m east gave 5.949 m on the detailed terrain and 7.922 m on the coarse terrain. The renderer requests the detailed tile at a moved pin, falls back to the parent on failure and keeps the resulting reference fixed through zoom and pan. A 503 on that tile kept the parent at Y = 0.
- A delayed child exposed a placement miss where four tiles meet. Rounding from the inverse quarter turn put the ray just outside all four. Removing sub-nanometre drift recovered ground hits at Y = 0 before and after refinement.
- With synthetic scene heights of −18.5 m ellipsoidal and −30 m geoid, the scene reference was 11.5 m above the geoid. Living terrain at the pin was Y = −3.125 m and water was Y = −11.5 m. A second pair, 16.5 m and 5 m, gave the same result. Different terrain models can still disagree. The water reference is approximate and these checks establish frame behavior only. No live Google or surveyed comparison.
- The layer moves as a unit. Existing authored positions stay unchanged. Use the landing target to re-ground assets placed using the earlier preview.

### Editor state and ground

The initial pin wrote zero elevation and could incorrectly activate other providers. The preview now leaves measured elevation missing. Only an explicit Living selection in configured coverage can reopen as a local preview. Switching providers invokes normal activation. A build without the source treats a saved Living map as No Map. No saved schema or serializer change. No city geometry, display preferences or weather added to saves.

- A local in-memory round trip restored the mounted map and street within 1 mm. A 0.0005° westward reference change shifted the tiles 41.194 m east without moving authored geometry. No Map restored the original serialized scene. Capture readiness tracked a delayed manifest, refinement from 51 to 52 visible tiles, shading, labels, camera effects and applied street footprints.
- Undo and redo between Harvard Square and Wellesley restored the pin and water height. A managed street at Wellesley cut the surface under the pin to Y = −0.220 m. The original ground remained at Y = 0 and water at Y = −38.009 m. An in-memory reload and a switch to No Map and back preserved all three heights and the street position within 1 mm. Flattening leaves existing buildings in place.
- The worker indexes ground, road and deck triangles in 32 × 32 cells. Placement and gizmos probe the visible level of detail in world space. Water, trees, lamps and buildings are excluded. A 37-probe editor gesture measured 1.1 ms at the 95th percentile and 1.3 ms maximum. Index bytes count toward the tile cache.
- At Boston Common a box and a 100 m managed street crossed a seam from Y 2.479 to 3.012 m. Undo and redo restored both positions within 1 mm. After raising each object, a second drag preserved 6.418 m clearance. The landing target snapped back to Y 2.829 m. In a second location both crossed Y = 0 from −0.955 m to +0.427 m and returned to −0.424 m after a lift. The inspector position of a managed street is 0.15 m below its pavement.
- The uphill terrain initially covered the road. Managed street and intersection auto footprints now cut temporary terrain patches under level pavement, accounting for 15 cm of dirt and a 2 m transition. All 15 samples matched the dirt plane within 1 mm. The test shortened the street to 66 m and toggled flattening off and on. The hill, trees, shadow casters and lamps returned when disabled. A slope-dependent depth bias keeps paths connected without bleeding over the road.

### Environment and detail

The scene sun drives the city even during live dial drags. The dial at 90° azimuth and 17° elevation gave city direction (0.9563, 0.2924, 0) before release. Boston time uses Eastern time on Pacific devices, rejects the missing spring hour, and warns when the editor's 10° minimum applies. After sunset the user can choose Night. Undo restored the prior 7:32 PM preview. Day and night remember separate local times in this session. Only the editor's own preset and sun angles persist. Night and fog suppress direct shadows. Tested date-based and explicit foliage, dry, wet and snowy surfaces.

- Buildings, facades, trees, labels, shadows, fine shadows, ambient occlusion, reflections and night lighting start on. The skyline adds one ring of coarse ground and buildings around the moving 8 km square after the preview is visible. It shares the cache and worker. The picker uses the actual terrain grid independently of this switch.
- City shading uses private render targets. Reflections skip inland views. Focus and bloom share a half-resolution texture capped at 1.05 megapixels. Four bilinear taps approximate the native blur and limit bright window bleed. Sharpening uses a separate buffer capped at 1.5 megapixels. It pauses during navigation and resumes 120 ms after settling. Translucent maps and immersive XR skip these effects. Authored geometry retains the editor's own materials and depth.
- Place labels use the existing CSS2D renderer with collision checks, local Newsreader and Instrument Sans fonts, and a 45-name limit. With labels off the editor fetched no place data. Canvas-only exports omit DOM labels.
- The two motion clocks advanced independently. Full detail preserved an enabled traffic switch and left both clocks still from defaults. Reset restored the defaults. These controls and picker messages are localized.

## Verification

Headless Chromium, Apple M2 Metal, local development build, 1440 × 900. The comparison uses the real editor and the offline native release. External traffic was blocked, including unrelated font and Stripe requests from the editor. No Google Maps requests, production saves or billable APIs. The local evidence directory is excluded from Git.

### Matched Boston views

Matched positions, forward and up directions, 20° vertical FOV, aspect and Boston time across four editor settings per view. A first low-angle test used the wrong Euler order. The camera uses the native eye and target transformed into scene coordinates. All 36 positions matched within 0.01 mm when converted back into city coordinates, with the forward vector checked numerically. The daylight sun matched at azimuth 196.24815° and elevation 22.81105°. At 7:32 PM both views have zero direct light. The editor retains its Night preset direction.

The table gives mean absolute RGB channel difference on the common 635 × 581 crop (x 405–1039, y 68–648), on a 0–255 scale. Lower is closer for this screenshot. The third column of scores adds sharpening to focus and bloom. Full detail also enables the skyline. Most of its effect is outside this crop.

| View | Editor defaults | Focus + bloom | Also sharpen | Full detail |
| --- | ---: | ---: | ---: | ---: |
| Downtown | 7.94 | 7.00 | 5.09 | 5.09 |
| Boston Common | 6.25 | 5.50 | 5.42 | 5.42 |
| Harbor | 9.58 | 8.15 | 7.85 | 7.85 |
| Downtown at 7:32 PM | 12.94 | 7.31 | 5.21 | 5.21 |
| Common, Jul 1 at 12:15 PM | 6.24 | 3.14 | 2.96 | 2.96 |
| Parkman Bandstand, 12° down | 8.93 | 6.48 | 6.57 | 6.57 |
| Waterfront, 12° down | 11.01 | 8.70 | 7.83 | 7.83 |
| Harvard Square, 2.2 km away | 8.75 | 8.46 | 7.73 | 7.73 |
| Logan, 6 km away | 8.26 | 3.76 | 3.51 | 3.49 |

Harvard Square and Logan use the exact selected pins as camera targets. For these comparisons, the native app supplied the sun angles to the editor's Environment control so the small geographic difference in solar time would not affect the result. An initial shared test clock delayed the editor's location change. Separate browser clocks and assertions on the selected location and water level verified both captures.

The captures above keep the editor’s default grid. Correcting the vertical reference exposed the Y = 0 grid over the downhill side of Boston Common. With **View → Show Grid** off, the Full detail score at Parkman Bandstand was 6.28. The grid does not affect placement.

The skyline cutoff sits above the main crop. In the unobstructed top 68 pixels at the waterfront, enabling the skyline reduced the mean difference from 23.01 to 7.26. This view loaded six extra coarse tiles (1.43 MB encoded, 8.06 MB cache). Switching off hid them, switching back reused them.

The first night comparison exposed excess direct light and blue haze (23.52). The July comparison initially used winter foliage (27.42). Date-driven foliage, twilight and window lighting addressed those differences. Static captures still differ in tree and water motion, antialiasing, blur and label placement. The editor supports simulated road traffic. Live transit feeds were offline.

### Streaming and performance

- Full regional default selection with cache disabled at 20 Mbps and 40 ms via CDP, measured from the picker click. Coverage took 1.309 s with a 56 ms task during shader setup. Preparing one ready shader per loading frame brought coverage to **1.251 s** (2,509,289 encoded bytes including code), next frame 1.263 s, first refinement 1.364 s, visible detail **3.383 s** and place data 4.178 s. Total 9,013,263 encoded bytes. This run recorded 91 ms and 80 ms tasks later, around terrain shading and label setup. Long-task attribution remains open.
- The first water shader status check could block for 119 ms behind earlier GPU work. The city now uses the existing idle renderer and polls a WebGL fence with zero timeout before drawing camera effects. A follow-up waterfront trace measured 3.2 ms for that check. Motion still requests continuous frames.
- A 110 s Full detail trip through 16 views peaked at 222 cache entries and 96,832,294 tracked bytes. No long tasks during navigation. The editor skipped 715 draws in 12 s at rest and rendered six. Three exits each restored the original scene, three geometries, three textures, four programs, zero workers and zero render holders. Array buffer storage was 21.2 MB before and 22.2 MB after collection. This did not exercise capacity eviction. Shared textures and effect buffers are outside the tile budget.
- Detaching the layer and deferring settled mesh disposal shortened an earlier exit. The longer trip still recorded a 52 ms task on the first reload and a 72 ms task on the second exit. A shorter instrumented recovery run did not reproduce them. The longer navigation test preceded the final focus filter and elevation changes. All timings are single-device observations.
- Local evidence includes `compare.html`, `elevation-current-full-*.png`, `matched-elevation-current-*.json`, `region-warmed-1500.png`, `region-warmed-cold.json`, `greater-*.png`, `region-pan-*.png`, `pins-reloaded-street.png`, `regional-*-full.png`, `matched-regional-*.json`, `elevation-box-snap-down.png`, `streetdrag-snap-down.png`, `final-tour.json` and `full-recovery.json` under `.living-dev/evidence`. 887 core tests (124 focused) and 403 focused editor tests passed, along with lint, formatting, translation checks and the production build. The initial script was 3,013,065 bytes, below 3 MiB.

## Remaining release checks

Reach the preferred 2 MB preview, attribute and remove long tasks, and measure sustained memory and frame times across devices. Verify terrain alignment against surveyed 1 m control. Finish native visual parity and the deferred Google comparison. The demo fits terrain to flat roads. Longitudinal grades, arbitrary polygon and mesh cuts, map editing and additional cities remain outside this milestone.

## Serving Boston and future releases

The [release guide](living-city-releases.md) covers preparing new data, cloud storage, Firebase, shared CDN routing, access controls, cost estimates, update cadence and rollback. The full regional package reproduced the same inventory twice. A local simulation of the documented upload checked all 7,519 destinations, hashes and header arguments in nine batches. A direct HTTP check against the local editor verified the compressed length, SHA-256, type and gzip encoding of every object. A real missing tile originally crashed the dev server because Rspack returned a Node response without Express helpers. The [local route](../scripts/geo/living-city-files.mjs) now returns 404 and keeps serving. A regression test covers both directory layouts. No cloud resources were provisioned and no files were uploaded. Production builds have no Living endpoint.

## Notices

The decoder and material code adapt [Living Boston](https://github.com/RealMithrandir/living-boston) under MIT (see src/living/LIVING-BOSTON-LICENSE.txt). The city package is licensed separately under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). See [upstream data notices](https://github.com/RealMithrandir/living-boston/blob/main/DATA_LICENSES.md). © OpenStreetMap contributors and Overture Maps Foundation (ODbL), City of Boston Planning Department (PDDL), City of Cambridge GIS, USGS 3DEP, Terrain Tiles (Mapzen and AWS Open Data), MBTA and MassDOT (MassDOT developers license). No city files are committed.

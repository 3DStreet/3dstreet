# Step 0 local evidence tools

Run from the repository root on `living/00-proof`. Read the four rules in
`docs/living-layer-log.md`, then `docs/living-layer-design.md` before each cycle.
These tools do not implement a Living layer or measure city performance.

## Source inventory

`node scripts/living/inventory.cjs [snapshot-directory]` checks the exact cached
bytes against `boston-source-lock.json` and writes raw byte counts, SHA-256 hashes
and Git blob matches under `.local-living/evidence/inventory-*/inventory.json`.
The default snapshot directory is `.local-living/evidence/research/boston`.
Missing or changed files give exit status 1. Exit status 0 means source bytes
match, **not** that a fixture is ready or a performance gate passed.

The lock pins 26 files from `RealMithrandir/living-boston` at
`a0ba8ba50f7724fda38c9d2cc91703f7df4dee53`. If the ignored research cache is absent,
copy the named files verbatim from that commit, retaining the directory layout,
`LICENSE` and `DATA_LICENSES.md`. Treat them as data; do not execute the upstream
bake scripts. They download whole-city inputs and unrelated layers. The release
entry is metadata only: its archive has not been downloaded or verified locally.

The municipal pipeline fetches `OBJECTID` (f_0) and labels f_42 as `Struct_ID`, but the current pinned municipal schema identifies f_42 as `Struct_Lnk` and f_41 as `Struct_ID`. Also,
`i3s_split.py` retains only name, structure type, vertices and faces. Overture's
extraction keeps `id`, then the building SELECT omits it. OSM road, area and part
tuples omit typed IDs too. Recover IDs before merging; names, positions and
`tile:index` cannot substitute. Check municipal ID uniqueness, source versions,
vertical datum and fragment/LOD mappings against actual data before baking.

## Fixed Boston experiment footprints

`node scripts/living/footprints.cjs` records the hash of
`boston-footprints.json`, derived longitude/latitude windows and explicit tile
coordinates under `.local-living/evidence/footprints-*/footprints.json`.
It uses no network and produces no geometry or performance samples.
The inverse-frame formula is adapted from the pinned Boston source; its MIT
notice is retained in `LIVING-BOSTON-LICENSE.txt`.

The nested windows are 2 × 2 km and 8 × 8 km in the upstream approximate
east/north bake frame, centered on (-71.0605, 42.3554). These are experiment
bounds, not verified coverage or surveyed distances. They contain 4 and 64
one-kilometre cells respectively. Both intersect the same four 4 km parent
cells: clip the smaller window's parents to its exact bounds. Do not expand
its source acquisition to all four parents. Use identical clipped geometry,
materials, typed IDs, fragment maps, LODs and compression conditions for both
candidate formats. Preserve the original Boston renderer's behavior separately.

Before acquiring geometry, verify municipal metadata and terms, choose pinned
ground snapshots and retain source IDs. Record complete/partial/missing source
coverage for each cell, including legitimate water-only cells. Datum, alignment
within 1 m, licensed fixture acquisition and the common camera trace remain
unresolved. This bounds report does not make the bake ready.

## Browser capability and production smoke

```sh
npm run dist
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws node scripts/living/preflight.cjs
```

This session requires the existing isolated browser. Never print or commit its
endpoint. Elsewhere, omitting the optional endpoint file uses a sandboxed local
launch. Fresh contexts are closed and `browser.close()` disconnects the client.
The script reads the cached cities index; it does not poll Living sites.

Desktop and phone-sized profiles record their actual renderer separately. The
diagnostic screenshots and traces contain no city. Production smoke uses route
fulfillment, blocks external requests and captures a screenshot; it is not a
20 Mbps / 40 ms HTTP benchmark. SwiftShader results are software rendering.
No city recognition, transfer, detail, FPS, memory or unload claims follow from
these runs. The equivalent bounded Boston bake and both production baselines
remain required before a format decision.

## Municipal metadata audit

`node scripts/living/municipal-audit.cjs [metadata-directory]` verifies three
pinned JSON snapshots and records field mappings, declared datum and unresolved
terms under `.local-living/evidence/municipal-audit-*/audit.json`. Default input:
`.local-living/evidence/municipal-metadata`. This is offline and fetches no geometry.
The lock records URLs and SHA-256 values; restore the exact cached snapshots,
not arbitrary current responses. A changed source requires a new reviewed lock.

The layer declares EPSG:4326 / EPSG:5773, EGM96 gravity-related heights in metres.
Resolve attribute keys by field name: `OBJECTID=f_0`, `Struct_ID=f_41`,
`Struct_Lnk=f_42`. Do not repeat the upstream fetch script's f_42 ID assumption.
The source update timestamp is recorded separately from the item description.
Neither metadata nor extent establishes geometric accuracy, complete coverage,
unique IDs, cross-LOD identity or alignment within 1 m.

The item linked by the service has null `licenseInfo`. The Boston catalog named
by upstream returned HTTP 403; PDDL is still an upstream claim, not a verified
publisher term in this cache. Skip geometry until authoritative terms are pinned.

Publisher follow-up (2026-12-29): the official [3D Data Download page](https://www.bostonplans.org/3d-data-maps/3d-smart-model/3d-data-download) explicitly states PDDL for its downloads. The web tool could read it; a direct HTTP snapshot request returned 403. The extracted observation and failed request are retained in `.local-living/evidence/publisher-terms/`; no complete HTML snapshot is claimed. This establishes terms for the linked download products, not equivalence to the live I3S service. Next inspect the linked component documentation and tile index, map the fixed windows to those download products, then pin exact product metadata/terms before geometry acquisition. Do not relabel the existing municipal lock as verified.

## Publisher tile index (cycle 6)

`node scripts/living/products-audit.cjs [snapshot-directory]` verifies the five
snapshots pinned in `boston-products-lock.json` offline, including byte counts,
SHA-256, unique tile IDs, transfer-limit flags and nested-window membership.
Default input: `.local-living/evidence/publisher-products`. Restore exact bytes
from the lock's URLs if missing; changed responses require a reviewed new lock.
Raw audit output goes to `.local-living/evidence/products-audit-*/audit.json`.

The publisher-linked Experience selects download map
`cc79d1bd7bdd448c8cb891d344d015d9`. That map contains a hidden 2025 index and an
active `Bos3D_TileGrid_PopUps_20260624/FeatureServer/70` index. Two bounded
queries returned 6 / 34 tile-grid polygons for the fixed 2 / 8 km windows.
These are index polygons, not building or terrain geometry, and do not prove
coverage. Do not derive active product URLs from the hidden 2025 popup template.
The layer metadata declares EPSG:2249 and vertical WKID 6360 for the index;
this is not a verified coordinate system for downloadable meshes.

The publisher-linked PDF was inaccessible through the web tool and returned
403 directly. Do not retry around access controls. Next inspect the active
index item's popup metadata for exact product URLs and accessible component
metadata. No archive was acquired, and source IDs/datum/coverage remain open.

## Cycle 7: geometry acquisition blocked; hardware browser available

The active index item's `data` response is now pinned as the sixth snapshot.
Its popup explicitly links the 20260624 building OBJ and 2011 terrain OBJ
products. Two bounded acquisition attempts for central tile `BOS_H_4` both
returned HTTP 403, without retries. Exact URLs, timestamps and a 25 MB per-file
transfer cap are recorded in `.local-living/evidence/geometry-acquisition/`.
No mesh bytes were obtained. Supply authorized copies and coordinate/ID
documentation under `.local-living/fixtures` before further geometry work.
Do not retry inaccessible endpoints or substitute grid polygons for geometry.

`node .local-living/check.cjs` now reports ANGLE Metal Apple M2. Raw desktop and
separate phone-sized evidence is in `preflight-1798609990243`, under the evidence
directory. This supersedes the software-renderer capability finding only;
it does not establish city performance or midrange/physical-phone performance.

## Persistent Google root-request budget prerequisite

`node --test scripts/living/root-budget.test.cjs` tests an offline, persistent
20-reservation ceiling. `root-budget.cjs` reserves and fsyncs before a future
caller dispatches each root request, including retries; reservations cannot
be refunded. Missing, corrupted, exhausted or locked state fails closed.
Initialization refuses an existing file. The private cumulative ledger is
`.local-living/google-root-budget.json`, initialized once to zero after the
prior logs established zero paid requests. Never reinitialize between cycles,
delete it, or automatically remove a stale lock.

This module alone does **not** authorize network traffic or enforce a dollar
price. No paid traffic is enabled. Before a Google comparison, integrate it
into the sole dispatch path, allow only Photorealistic 3D Tiles, block all
other billable services, verify the USD 5 total budget, and avoid URLs/tokens
in traces and logs. Existing preflight continues to block every external
request. Do not run Google until that complete gate is enforced.

## Cycle 8: authorized global-source fixture (municipal route retired)

The owner's resolution supersedes the municipal acquisition prerequisites above:
skip the inaccessible OBJ/I3S inputs without retry. This fixture compares formats
using global public sources; it is **not** Boston's municipal models or the
original-site baseline. Buildings are an intermediate milestone, not a complete
Living base. No independent viewer or product feature is shipped.

From repo root, acquire only the pinned 2 km window (do not rerun if the exact
cached file is present):

```sh
mkdir -p .local-living/fixtures
python3 -m venv .local-living/ovenv
PIP_CACHE_DIR=.local-living/pip-cache .local-living/ovenv/bin/python -m pip install -r scripts/living/overture-requirements.txt
.local-living/ovenv/bin/overturemaps download --bbox=-71.07263767276037,42.3463974949324,-71.04836232723964,42.36440250506761 -r 2026-12-16.0 -f geojson --type=building -o .local-living/fixtures/boston-buildings.geojson
.local-living/ovenv/bin/python scripts/living/prepare-buildings.py
node scripts/living/bake-buildings.cjs
npm run dist
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws node scripts/living/render-buildings.cjs
```

`boston-overture-lock.json` pins release, client and exact GeoJSON SHA-256;
preparation refuses changed bytes. The local venv's dependency versions are
pinned separately. Preparation validates unique IDs, valid polygons, positive
finite source heights and exact query bounds; intersects actual polygons with
the fixed window, preserves holes, typed IDs, versions, fragment mappings and
per-property source attribution. Four bbox-query false positives are discarded.
Missing heights are **inferred 8 m**, explicitly flagged, never called measured.
Source heights are used verbatim, even implausibly short ones. Parts, roof shape,
terrain elevations and datum alignment are unresolved. Geometry uses the pinned
approximate Boston bake frame (MIT notice retained) and a zero elevation base.
This is intentionally not yet the geo-reference/ECEF candidate bake.

Attribution: © OpenStreetMap contributors; Overture Maps Foundation; Microsoft
Global ML Building Footprints; Esri Community Maps contributors (CC BY 4.0);
USGS 3DEP (public domain). Overture buildings theme: ODbL 1.0. Provider licenses
and source records remain in the private canonical fixture. Official references:
[acquisition](https://docs.overturemaps.org/getting-data/) and
[terms](https://docs.overturemaps.org/attribution/).

The diagnostic serves production files over loopback HTTP, supplies installed
A-Frame locally, blocks every external browser request and disables service
workers/cache. CDP applies 20 Mbps / 40 ms to each fresh context. It uses the
production renderer with a benchmark-only camera and mesh; app UI and normal
animation are suspended, so **this is not a production baseline**. A five-second
camera orbit records raw frame timestamps, tasks, JS heap snapshots, renderer
geometry/texture counts before/after mesh disposal, actual GPU, screenshots and
sanitized CDP traces. Phone-sized means viewport/DPR only. No hardware class is
inferred. Trace URLs have queries removed; keys and connection endpoints are
never logged. Omitting the optional endpoint environment variable enables a
sandboxed local browser launch on other machines. Contexts close and the client
disconnects after each run.

Draw-submission latency starts at fixture fetch, after app initialization. It is
**not** first pixels, recognition, useful detail, bytes to recognition or a worker
decode result. The raw float mesh is neither LBT2 nor GLB and is not a format
comparison. No fixed-memory or hidden-layer lifecycle claim follows from one
mesh disposal. Complete licensed ground, ECEF/datum checks, both equivalent
candidate payloads at 2/8 km, and original Boston/Google baselines remain next.

## Cycle 9: pinned real polygon surfaces

Use the same local venv and release. If absent, acquire each of `land`, `water`
and `land_use` with the cycle 8 command's exact bbox and `-r 2026-12-16.0`,
changing `--type` and output to `boston-<type>.geojson`. Do not repeat downloads
when pinned bytes exist. `boston-ground-lock.json` pins all three outputs.
The bbox query can return large intersecting features: water source GeoJSON is
10,603,288 bytes before clipping, not the browser payload or bytes to recognition.

```sh
.local-living/ovenv/bin/python scripts/living/prepare-ground.py
node scripts/living/bake-ground.cjs
.local-living/ovenv/bin/python scripts/living/validate-ground.py
npm run dist
LIVING_GROUND=1 LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws node scripts/living/render-buildings.cjs
```

Preparation validates release, hashes, bounds, IDs, polygon validity and exact
OSM/ODbL source records. It skips point/line features explicitly and clips real
polygons; it never fills the window with invented grid polygons. Land/water
union covers the window in angular area, not proof of surveyed coverage.
Per-feature versions, typed IDs, fragments and attribution remain in canonical
files. © OpenStreetMap contributors, Overture Maps Foundation; ODbL 1.0,
[official base-theme terms](https://docs.overturemaps.org/attribution/).

The surface bake appends 14,216 triangles to the unchanged 86,300 building
triangles. Holes are triangulated; the offline validator compares each fragment's
triangle area to its source polygon and checks finite coordinates, bounds,
contiguous ranges and upward winding. Three Float32 slivers required winding
correction, reported in the mesh metadata. Colors identify source kinds only:
all land-use polygons share green, which does not assert they are parks.
Land/water/land-use heights are explicit display offsets below the flat building
base, **not measured elevation or a resolved datum**. This remains an intermediate
diagnostic, not a complete terrain bake, production baseline or format decision.

Omit `LIVING_GROUND` to repeat the unchanged buildings-only input using the same
harness. Compare raw results without treating the added geometry as an equivalent
payload. Both runs preserve null first-pixel/recognition/detail metrics. No paid
traffic, public-site traffic, worker or product implementation is introduced.

## Cycle 10: transferable worker preparation control

Reuse the exact cycle 9 surface fixture; no new source acquisition is needed.
After `npm run dist`, run sequentially (never overlap builds or browsers):

```sh
node --test scripts/living/geometry-worker.test.cjs scripts/living/root-budget.test.cjs
LIVING_GROUND=1 LIVING_WORKER=1 LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws node scripts/living/render-buildings.cjs
LIVING_GROUND=1 LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws node scripts/living/render-buildings.cjs
```

The optional worker receives the raw Float32 position buffer by transfer,
computes flat triangle normals without importing Three, transfers both buffers
back and is terminated before drawing. The input detachment and worker compute
versus wall time are recorded. The offline test compares every normal against
the installed Three implementation on the pinned real fixture, byte-for-byte.
IDs, groups, colors and positions are unchanged. This is preparation of raw
triangles, **not LBT2/GLB decoding or a candidate format comparison**. Worker
script loading is included in preparation wall time; the raw payload byte count
does not include that script or the application shell. No recognition, fixed
memory, production-baseline or speedup claim follows from these samples.

## Cycle 11: equivalent GLB payload, restricted worker decoder

```sh
node scripts/living/bake-glb.cjs
node --test scripts/living/{glb-payload,geometry-worker,root-budget}.test.cjs
npm run dist
LIVING_FORMAT=glb LIVING_GROUND=1 LIVING_WORKER=1 LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws node scripts/living/render-buildings.cjs
LIVING_GROUND=1 LIVING_WORKER=1 LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws node scripts/living/render-buildings.cjs
```

Uses the unchanged pinned surface positions, four material groups and 4,029
feature-fragment ranges. GLB JSON extras retain IDs/versions/ranges and declare
the unresolved flat approximate frame. Standard linear material factors match
the control's sRGB input colors. The installed Three GLTFLoader independently
checks exact positions, ranges, material factors and groups. The worker decoder
supports only this position-only GLB layout and rejects unsupported resources;
it is not a general GLTFLoader or a TilesRenderer plugin. No production code,
saved-scene format or public source files change. See the
[Khronos GLB specification](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html#glb-file-format-specification).

The GLB is 4,220,724 bytes including identity metadata. The offline gzip-level-6
size is 939,196 bytes; browser runs currently transfer uncompressed GLB. Never
report the gzip size as measured transfer or recognition bytes. Raw positions
are 3,618,576 bytes and omit this metadata, so the raw control is not a fair
candidate-format size comparison. Preserve equivalent metadata/compression when
adding LBT2. No quantization, terrain, ECEF transform, tile hierarchy or LOD is
introduced here; the elevation/alignment gate remains open.

Worker measurements now separate decoder-script loading from synchronous decode
and normals computation. The earlier `workerPrepareMs` field is elapsed worker
handler time, including importScripts network delay for GLB, not CPU task time.
Main-thread Long Tasks entries cannot certify worker task duration. All requests
remain local and cold/throttled; external services stay blocked. Trace and JSON
results remain private under `.local-living/evidence`.

Screenshot comparison exposed late application objects entering the diagnostic
scene after the initial hide. The harness now excludes all but its benchmark
light/mesh group at every draw, with fixed background and no environment map.
This changes diagnostic isolation, not the production app. Earlier samples
remain historical, not visual-parity controls. This still suspends app animation
and UI and therefore is not a production baseline. Inspect both screenshots and
raw triangle counts when comparing subsequent runs.

## Cycle 12: bundled decoder and first-render attribution

Add `LIVING_BUNDLED_WORKER=1` to the cycle 11 GLB browser command to serve the
local decoder and worker as one script. Omit it for the blocking-import control.
Both modes use the same GLB, decode path, materials and camera. No preloading,
cache warming, product change or additional remote request is introduced.
The worker skips `importScripts` only when the bundled decoder is present.
A VM protocol test verifies the real payload decodes with no script import and
preserves all positions and 4,029 ranges. Browser traces verify actual transfers.

The harness records `mainGeometrySetupMs` and `firstRenderCpuWallMs`, with trace
marks around setup and first render. These are main-thread elapsed intervals,
not GPU completion, visible pixels or recognition. They do not remove or excuse
a long task. Keep old failures and compare a freshly built bundled run with a
sequential unbundled control. A non-reproduced historical stall is not resolved.
Resource Timing can report negative worker-script duration under this CDP
throttle; preserve it as an anomaly, never use it as a latency measurement.

## Cycle 13: measured HTTP gzip transport

After `npm run dist`, run the same bundled worker and GLB sequentially with
and without HTTP compression:

```sh
LIVING_GZIP=1 LIVING_FORMAT=glb LIVING_GROUND=1 LIVING_WORKER=1 LIVING_BUNDLED_WORKER=1 LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws node scripts/living/render-buildings.cjs
LIVING_FORMAT=glb LIVING_GROUND=1 LIVING_WORKER=1 LIVING_BUNDLED_WORKER=1 LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws node scripts/living/render-buildings.cjs
node scripts/living/compare-transport.cjs <gzip-run-directory> <identity-run-directory>
```

The server precompresses only the GLB using Node gzip level 6 before listening;
it sends `Content-Encoding: gzip`. Browser HTTP decompression precedes the
unchanged transferable worker decoder. No manual main-thread decompression,
geometry changes or product integration. Resource Timing now retains both
encoded and decoded body sizes alongside transfer size. Application and worker
scripts are unchanged and are not compressed by this experiment. The offline
comparison preserves raw timing deltas, tasks, resources, memory/disposal and
pixel equality of the first-geometry screenshots. Single samples cannot
establish repeatability or either production baseline. Recognition/first-pixel
metrics stay null; do not substitute draw submission for them.

## Cycle 14: lossless LBT2 payload control

```sh
node scripts/living/bake-glb.cjs
node scripts/living/bake-lbt2.cjs
node --test scripts/living/{lbt2-payload,glb-payload,geometry-worker,root-budget}.test.cjs
npm run dist
LIVING_GZIP=1 LIVING_FORMAT=lbt2 LIVING_GROUND=1 LIVING_WORKER=1 LIVING_BUNDLED_WORKER=1 LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws node scripts/living/render-buildings.cjs
LIVING_GZIP=1 LIVING_FORMAT=glb LIVING_GROUND=1 LIVING_WORKER=1 LIVING_BUNDLED_WORKER=1 LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws node scripts/living/render-buildings.cjs
node scripts/living/compare-payloads.cjs <lbt2-run-directory> <glb-run-directory>
```

The LBT2 control uses the documented `u1` section with four byte lanes to
preserve Float32 positions exactly. It retains equivalent materials, groups,
frame caveat, geometry hash, attribution and typed ID/version/fragment ranges.
Delta byte planes and decoder derive from the pinned Living Boston codec;
the adjacent MIT notice applies. Both HTTP payloads use gzip level 6. Offline
tests compare every decoded byte and metadata value against GLB and reject
truncation/bad magic. This deliberately tests a lossless Float32 layout, **not**
upstream's quantized int16 mesh layout, a TilesRenderer plugin or completed
format decision. Quantization must be applied equivalently to both candidates
in a future experiment. No terrain, source, saved-scene or product changes.
The comparison records raw deltas and screenshot equality without substituting
draw submission for first pixels or recognition. Source and fixture files stay
private; reusing these pinned inputs needs no further acquisition.

## Cycle 15: shared WGS84/ECEF scene frame

Requires Node 22 (native ES-module detection). Reuse the same pinned inputs;
no network acquisition or paid request is involved. Keep the old fixtures as
controls. The new files use the `boston-scene-surface` prefix:

```sh
node scripts/living/bake-scene-frame.mjs
LIVING_SCENE_FRAME=1 node scripts/living/bake-glb.cjs
LIVING_SCENE_FRAME=1 node scripts/living/bake-lbt2.cjs
node --test scripts/living/{scene-frame,lbt2-payload,glb-payload,geometry-worker,root-budget}.test.cjs
npm run dist
LIVING_SCENE_FRAME=1 LIVING_GZIP=1 LIVING_FORMAT=lbt2 LIVING_GROUND=1 LIVING_WORKER=1 LIVING_BUNDLED_WORKER=1 LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws node scripts/living/render-buildings.cjs
LIVING_SCENE_FRAME=1 LIVING_GZIP=1 LIVING_FORMAT=glb LIVING_GROUND=1 LIVING_WORKER=1 LIVING_BUNDLED_WORKER=1 LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws node scripts/living/render-buildings.cjs
node scripts/living/compare-payloads.cjs <scene-frame-lbt2-directory> <scene-frame-glb-directory>
```

The offline conversion inverts the pinned Boston approximation from each
existing Float32 vertex, then calls the unchanged production `geo-reference.js`
WGS84/ECEF scene conversion. Output axes are north/up/east. Camera path and
light bearings rotate with the axes; materials and source identity ranges are
unchanged. The old Float32 geometry and canonical source remain intact.
Both payloads retain an explicit identical frame policy. Independent
TilesRenderer ellipsoid/ENU tests check sampled real vertices and the 8 km
corners; GLTFLoader separately reads the resulting GLB. These are functional
coordinate checks, **not surveyed control points or a 1 m alignment pass**.

Elevation is explicitly **assumed ellipsoidal zero plus existing relative
building heights and display offsets**. This introduces Earth curvature but
no measured terrain, geoid correction or resolved source vertical datum. It
must not be advertised as a terrain bake or matching Google's elevations.
The browser label states the assumption. The diagnostic still suspends app
UI/animation, so it is not either controlled production baseline. No change
to product code, serialized scenes, source bounds, quantization or LOD.

## Cycle 16: bounded repeated whole-mesh lifecycle

After a production build, add `LIVING_LIFECYCLE_CYCLES=6` to either existing
scene-frame gzip worker command. The optional count accepts 0–8 (default 0).
Each profile first records the unchanged five-second orbit diagnostic, then
repeats local payload fetch, new worker decode, render, disposal and a one-second
absent-mesh observation six times. Cache stays disabled. This is local-only;
all external requests remain blocked. No public demo load test is performed.

```sh
LIVING_LIFECYCLE_CYCLES=6 LIVING_SCENE_FRAME=1 LIVING_FORMAT=glb LIVING_GROUND=1 LIVING_WORKER=1 LIVING_BUNDLED_WORKER=1 LIVING_GZIP=1 LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws node scripts/living/render-buildings.cjs
# Repeat sequentially with LIVING_FORMAT=lbt2, then summarize each directory:
node scripts/living/summarize-lifecycle.cjs <run-directory> <last-good-same-format-directory>
```

Raw per-cycle results preserve loaded heap, disposed heap before forced GC,
heap/backing storage after explicitly requested CDP garbage collection, renderer
geometry/texture counts, fetch/decode/draw timings, resource sizes, main-thread
long tasks and request-attempt counts during the absent interval. Traces span
these cycles. Last-loaded and disposed screenshots accompany the original
first-draw/orbit screenshots. Forced GC occurs only after disposal and is not
part of the initial latency/FPS control. No timing sample is discarded.

This is a finite whole-mesh diagnostic with the UI/animation suspended, not a
production baseline, bounded tile cache, peak process/GPU memory measurement,
hidden-layer cancellation test or proof of a fixed memory limit. The one-second
observation can establish only requests attempted during that recorded interval.

## Cycle 17: navigation-start production lifecycle control

```sh
npm run dist
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws node scripts/living/production-startup.cjs
LIVING_STARTUP_GEOMETRY=1 LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws node scripts/living/production-startup.cjs
```

Run sequentially with no concurrent build/test/lint load. The first command
observes the normal new-scene UI. The second clicks **New Blank Scene**, loads
the pinned scene-frame GLB through the same bundled worker and HTTP gzip, and
adds a transient benchmark group to the normal application scene. It sets the
active camera pose but does not pause A-Frame, replace its animation loop, hide
UI or manually call render. No scene file is created or saved. Normal app
lighting/environment remain, so pixels are not equivalent to the earlier
isolated-renderer diagnostic. This is a local control, not either external
production baseline or the final TilesRenderer comparison.

Both profiles record navigation-relative paints, main-thread long tasks,
100 ms renderer/heap samples, resource transfer sizes, camera pose, sanitized
traces and screenshots. Screenshot filenames identify requested times only:
sidecars record actual before/after times, including when app loading or fixture
setup makes capture late. Trace filmstrips start before navigation. Geometry
`firstDraw` records the first normal-loop mesh callback, not presented city
pixels, recognition or useful detail. `renderedFrames` deduplicates material
callbacks by renderer frame number; rAF cadence is kept separately and is not
called rendered FPS. All external services, including Google, remain blocked.
No city parity, fixed memory, terrain accuracy or LOD pass follows from this
static-camera control. Host metadata retains fixture attribution and frame
caveats. The same GPU runs both profiles; phone-sized is not a physical phone.

Summarize a completed run offline with
`node scripts/living/summarize-startup.cjs .local-living/evidence/production-startup-<timestamp>`.
The summary separates document transfer from resource transfer and retains
long trace spans without asserting that background or nested spans are tasks.

## Cycle 18: controlled onboarding, moving camera and early evidence

Use the cycle 17 production-startup commands. Fresh contexts now pin only
`3dstreet.tutorialGroup=control` and `locale=en` before application code runs.
This removes the randomized tutorial offer without hiding editor UI or pausing
the normal application loop. Geometry mode holds the initial north/up/east
camera at [-2100,1700,1500], looking at origin, then follows a quarter-circle
at constant radius and 1700 m height from navigation 6000 to 11000 ms. Raw
100 ms samples retain actual positions/quaternions; summaries separately count
rendered geometry frames during that interval. This is a reusable local camera
policy, not proof of an equivalent external baseline camera.

Screenshot scheduling begins at navigation commit and runs concurrently with
fixture setup. Browser startup can still delay capture past the target: use the
sidecar's actual time bracket, never the filename as a timestamp. The offline
summary also extracts the recorded trace filmstrip images immediately before
and after 1500/5000 ms, relative to the loopback document navigation event.
Sparse filmstrip samples do not identify the precise first visible city frame.
The JPEGs are extracted unchanged; no interpolated or invented screenshot.

The local shell remains uncompressed; all external attempts are blocked.
The initial 2 km fixture, worker decoder, gzip payload and attribution remain
unchanged. Moving-camera FPS is not baseline parity, and a 15-second run is
not a fixed-memory test. Preserve the historical static-camera results and
report the changed onboarding/capture/path when comparing against them.

## Cycle 19: both payloads in the normal production lifecycle

`production-startup.cjs` now accepts `LIVING_FORMAT=glb|lbt2` (default GLB),
rejecting any other value before browser access. The matching gzip payload and
bundled worker decoder are the only changed inputs. Both use the pinned 2 km
scene-frame fixture, normal application UI/render loop and identical camera
policy. No product adapter or independent viewer is created.

After the build and tests finish, run sequentially in GLB, LBT2, LBT2, GLB order:

```sh
LIVING_STARTUP_GEOMETRY=1 LIVING_FORMAT=glb LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws node scripts/living/production-startup.cjs
LIVING_STARTUP_GEOMETRY=1 LIVING_FORMAT=lbt2 LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws node scripts/living/production-startup.cjs
# Repeat the preceding two commands in reverse order, then for each directory:
node scripts/living/summarize-startup.cjs <run-directory>
node scripts/living/compare-startup.cjs <lbt2-directory> <glb-directory> .local-living/evidence/<pair-name>.json
```

Comparison rejects mismatched fixture metadata, host/browser, camera policy,
onboarding, profiles, renderer, network settings, geometry counts or formats.
It retains raw summaries, signed deltas and screenshot pixel comparisons.
Desktop tooltip state can differ because normal UI remains active; screenshot
inequality alone does not establish different geometry. Inspect actual captures.
Two samples per format/profile expose order sensitivity, not statistical
confidence or original-site/Google parity. These remain lossless Float32
whole-mesh controls, not equivalent quantized 3D Tiles/LBT2 replacement LODs.

## Cycle 20: Google dispatcher tested without paid traffic

`google-request-gate.cjs` provides a benchmark-only Playwright route handler.
It defaults to the existing cumulative root ledger, fsyncs each reservation
before dispatch (including retries after failures), allows only GET requests
to the exact Photorealistic root and narrowly matched session-bearing dataset
JSON/GLB paths, and blocks other external services. Child paths are deliberately
conservative and not yet verified against a live response; unknown paths block.
It disables transport retries and redirects, aborts non-2xx responses, and keeps
only aggregate counters. It never reads or logs credentials. Local passthrough
is restricted to one trusted 127.0.0.1 server origin that must not redirect.
Install on a fresh context with service workers blocked, before navigation.
No benchmark currently enables this handler for live Google traffic.

The USD 5 authorization is conservatively divided into USD 0.25 per root,
so the unchanged cumulative 20-root ceiling also bounds reservations at USD 5.
This is an authorization envelope, not the actual charge: the observed
[global price](https://developers.google.com/maps/billing-and-pricing/pricing)
is USD 6/1000 roots; [billing documentation](https://developers.google.com/maps/documentation/tile/usage-and-billing)
says renderer child tiles are uncharged. At the published price 20 roots cost
USD 0.12 before discounts; no free tier assumed. Reverify price before live use.
Raw source observation: `.local-living/evidence/checks/cycle20-price-observation.json`.

```sh
node --test scripts/living/{root-budget,google-request-gate}.test.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws node scripts/living/check-google-gate.cjs
```

The real-browser check rewrites every allowed remote dispatch to a local mock;
no Google credentials or data are used. Its evidence-local MOCK ledger exercises
20 reservations, failure/retry consumption, redirect suppression, rejection of
request 21 and other services, and child gating. Server receipts prove the
reservation existed before receipt. It verifies the actual Google ledger is
byte-identical afterward. Raw receipts, counters and screenshot remain private.
Contexts close and the client disconnects; optional endpoint/local launch remains
portable. This is a network-budget test, not a Google geometry or latency sample.

**Still blocked for a valid Google baseline:** integrate with normal production
base activation/camera/attribution and verify that routing does not invalidate
20 Mbps / 40 ms throttling. `route.fetch` uses a different transport from normal
page fetch, so CDP throttling cannot be assumed. Do not label a routed sample
as controlled timing without measuring transport or changing the interception
approach. The trusted localhost redirect precondition also needs enforcement
when integrating. No other paid APIs, root-ledger reset or step 1 authorized.

Calibration result (cycle 20): the browser check now downloads the same 1 MB
local body direct/gated/gated/direct with CDP 20 Mbps/40 ms. Actual times were
446.2/19.9/17.2/447.0 ms (`google-gate-1798613925331/result.json`). Thus the
route.fetch approach is rejected for baseline timing, not merely unverified.
Retain its allowlist/budget tests while switching interception strategy. Do not
run a paid comparison with this transport. Calibration payloads are test bytes,
not synthetic city geometry; all displayed Boston geometry remains real data.

## Cycle 21: native transport calibration (local only)

```sh
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws node scripts/living/check-native-transport.cjs
```

This experiment uses CDP Fetch request/response pauses on one page session and
browser-native continuation. It serves only loopback mock responses, uses a new
MOCK ledger under its evidence directory, and asserts the actual cumulative
Google ledger stays byte-identical. A 302 and 503 each consume a reservation;
the redirect destination and root 21 never reach the server. Direct/native/
native/direct 1 MB transfers retain the same 20 Mbps / 40 ms browser settings.
Raw receipts, timings and screenshot are written to `native-transport-*`.
The expected exhausted-ledger rejection is recorded in `errors`.

This is not a live dispatcher or city measurement: page-session interception
has not established dedicated/shared worker or popup coverage. Direct calibration
disables interception only on the script-controlled local static page. Do not
use this experiment to authorize external traffic. Keep the rejected route.fetch
calibration as evidence, and finish target coverage before live integration.

## Cycle 22: native interception scope audit (local only)

```sh
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws node scripts/living/check-native-scope.cjs
```

This bounded diagnostic runs the same three loopback requests from a page,
dedicated worker, shared worker and popup. It records every server receipt and
the persisted MOCK reservation count at receipt. A redirect targets the same
forbidden path as the explicit rejection probe. It does not use Google, keys,
public demos or the real ledger for reservations. Worker waits are bounded at
five seconds; contexts close and the client disconnects. The real ledger must
remain byte-identical. A successful diagnostic exit means evidence was captured,
**not that interception covers every target**; inspect `results` and receipts.

Cycle 22: page and dedicated worker returned `[200, blocked, blocked]`;
shared worker and popup returned `[200, 500, 500]`. Four roots arrived but only
two were reserved. Shared-worker/popup redirects reached `/forbidden` as did
explicit requests. Page-session CDP interception is therefore rejected as a
complete paid-traffic gate even though its measured page transport preserves
throttle. The earlier `route.fetch` timing failure also remains. No live
Google dispatch is authorized by either experiment. A multi-target attachment
prototype failed initialization twice, then stalled; its source is retained
privately in `checks/cycle22-rejected-target-experiment.cjs`, not the deliverable.
Per the owner's two-approach rule, request direction before another gate design.

## Cycle 23: delayed coarse-parent replacement in the production editor

Google is deferred by owner decision: no paid traffic or further gate work.
The original Boston baseline remains unmeasured. Its cached `City.init` needs
whole-city height/shore inputs, and `update` preloads every far ground/building tile after first view at quality ≥0.7;
the cached research files are not a runnable app plus original data package.
An unrestricted visit risks the explicitly excluded whole-city preload. Filtering
that visit changes baseline behavior and still lacks an equivalent camera hook.
No public visit, archive download or substituted original baseline was used.
A bounded original app/data package with a pinned camera remains needed.

Local reproduction, from repository root, after dependencies are installed:

```sh
node scripts/living/bake-replacement.cjs
npm run dist
LIVING_REPLACEMENT=1 LIVING_STARTUP_GEOMETRY=1 LIVING_FORMAT=glb LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws node scripts/living/production-startup.cjs
LIVING_REPLACEMENT=1 LIVING_STARTUP_GEOMETRY=1 LIVING_FORMAT=lbt2 LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws node scripts/living/production-startup.cjs
node scripts/living/summarize-replacement.cjs <glb-run-directory> <lbt2-run-directory>
```

Omit the endpoint environment variable for the portable local launch fallback.
Never publish the endpoint or raw fixture. All external browser requests block.
Both formats use the same fixed camera `[-6000,8000,6000]` looking at origin,
20 Mbps/40 ms, cold context/cache, existing production render loop and UI.
The fourth child HTTP response is deliberately delayed 2500 ms. Children stay
hidden until all four have decoded in workers, then replace the entire parent
in one animation callback. Parent geometry is disposed; children unload after
2500 ms, followed by 1000 ms observation. No scene is saved.

This is a **replacement control**, not the final format candidate. The existing
2 km licensed scene-frame geometry is snapped to 2 m horizontal/6.25 cm vertical
for the parent and 6.25 cm for children; zero-area triangles are removed.
Triangle centroids assign four spatial partitions, whose geometry bounds can
overlap. These are not clipped 1 km cells. Transport remains Float32 in both
GLB and LBT2, not integer quantized transport or a TilesRenderer plugin.
Every payload pair is decoded and compared byte-for-byte with equal metadata.
Source ID/version/fragment ranges survive on retained geometry; one entire
parent range collapses, so complete identity coverage is **not passed**.
Height/display-offset snapping and assumed ellipsoidal-zero terrain are explicit
limitations. Original source fixtures and notices remain intact.

Raw cycle 23 runs: `.local-living/evidence/production-startup-1798615273388`
(GLB), `production-startup-1798615314313` (LBT2). Each has desktop/phone-sized
`*-parent.png`, `*-delayed.png`, `*-children.png`, `*-unloaded.png`, capture time
brackets, JSON measurements and sanitized traces. Summary/assertions:
`cycle23-replacement-summary.json`; bake/equivalence: `replacement-bake.json`.
Screenshots show uncropped footprints; some parent captures retain the normal
app loading bar. First draw is not first presented pixels or recognition.
The summary asserts parent retention and no blank visibility samples, not every
presented frame. No fixed memory, camera-motion FPS, hidden cancellation,
failed-child, 8 km, surveyed alignment or external parity pass is implied.

## Cycle 24: clipped nested bounds and explicit empty identities

Use the cycle 23 reproduction commands unchanged. `bake-replacement.cjs` now
reads the existing `boston-surface` canonical mesh, checks its SHA-256, clips
triangles in the pinned Boston east/up/south frame, snaps there, then transforms
through the existing inverse Boston/WGS84/ECEF scene path. The parent bounds
are [-1000,-1000,1000,1000]; four child bounds split at zero. These are bounded
nested cells, not triangle-centroid assignments. Triangulation retains winding
and interpolated elevations. Internal-boundary coplanar surfaces have one owner.
Run `node --test scripts/living/clip-triangle.test.cjs` for area conservation,
sloped-height interpolation, boundary-wall ownership and outside rejection.

Each payload retains all 4,029 source records, including zero-vertex records
marked `empty-after-clipping-or-quantization`. Original source fields are asserted
unchanged; both decoded formats must be byte-identical. Empty records do not
make collapsed features selectable. Keeping all empty child records is deliberately
unoptimized and adds metadata. Transforming snapped coordinates into scene
Float32 also loses the compressibility of exact grid values: integer transport
with tile-local transforms remains necessary to evaluate the planned candidates.
Do not interpret this as the final standard 3D Tiles versus LBT2 comparison.

Controlled sequential runs: `.local-living/evidence/production-startup-1798615625525`
(GLB), `production-startup-1798615662003` (LBT2). Screenshots in each directory:
`{desktop,phone-sized}-{parent,delayed,children,unloaded}.png`; capture sidecars
contain actual navigation-relative brackets. Raw traces and profile JSON remain
private. Summary: `cycle24-replacement-summary.json`; pinned bake evidence:
`cycle24-replacement-bake.json`. An earlier run `production-startup-1798615583918`
overlapped validation and is excluded from controlled timing. No product changes,
original-Boston substitution, paid requests or public raw data. Preserve MIT
notice and source-lock attribution. The 8 km extension is still outstanding.

## Cycle 25: failed child retains the coarse parent

The smallest additional lifecycle experiment uses the exact cycle 24 payloads,
without acquisition or bake changes. Add `LIVING_FAIL_CHILD=1` to either
replacement reproduction command above. The fourth child responds HTTP 503
instead of 200 after the same 2500 ms delay. All settled results are collected;
three prepared children remain hidden, the parent stays visible for another
2500 ms, and all meshes/materials are disposed at unload. No retry is attempted.
Omit the flag for the unchanged successful replacement experiment.

Failure evidence: `.local-living/evidence/production-startup-1798615853093`
(GLB) and `production-startup-1798615890658` (LBT2). Each includes
`{desktop,phone-sized}-{parent,delayed,failed,unloaded}.png`, capture-time
sidecars, raw profiles and sanitized traces. `cycle25-failure-summary.json`
asserts exactly five unique requests, one 503, three prepared children, no
child draw, parent draws at least 2 s after failure, and no blank visibility
samples. It reports failure/detail as separate outcomes; failed children never
receive a fabricated completion time. This is an HTTP-failure control, not
cancellation, timeout, automatic retry, fixed memory or hidden-layer proof.
Renderer counts 8→7 reflect the rendered parent only: the three hidden children
never uploaded GPU buffers. Disposing CPU-side objects does not prove heap release.

GLB parent draw from layer-on: 486/510 ms desktop/phone-sized; LBT2 1003/1001 ms.
Failure detected: 3091/3075 and 3595/3595 ms. Payload transfer with one empty
503: 2,111,985 B GLB / 3,990,048 B LBT2, excluding shell/worker. These are
failure-scenario observations, not successful-detail performance or format parity.
LBT2 navigation overlapped a short local summary/lint operation and is excluded
from controlled startup comparisons. Original Boston remains unmeasured; the
fixture is not that baseline. Google remains owner-deferred at 0/20, $0.

Successful GLB regression control: `production-startup-1798615930571`, summary
`cycle25-success-summary.json` and `cycle25-success-deltas.json`. Whole-mesh
production control: `production-startup-1798615969005`, `cycle25-last-good.json`.
Eight sanitized traces scanned in `cycle25-trace-scan.json`; one conservative
pattern redaction after capture, final zero matches. Standalone screenshots
remain unchanged. No public evidence upload or PR message was sent.

## Cycle 26: equivalent tile-local integer transport

```sh
LIVING_INTEGER=1 node scripts/living/bake-replacement.cjs
node --test scripts/living/{integer-payload,glb-payload,lbt2-payload,geometry-worker,clip-triangle,scene-frame}.test.cjs
npm run dist
LIVING_REPLACEMENT=1 LIVING_STARTUP_GEOMETRY=1 LIVING_FORMAT=glb LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws node scripts/living/production-startup.cjs
LIVING_REPLACEMENT=1 LIVING_STARTUP_GEOMETRY=1 LIVING_FORMAT=lbt2 LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws node scripts/living/production-startup.cjs
```

Run validations first, then browser commands sequentially. Omitting
`LIVING_INTEGER=1` rebakes the previous Float32 control; never mix payloads from
those two bakes. Browser endpoint remains optional for portable local launch,
required in this session. No acquisition, production edits or external traffic.

The existing clipped parent/children now optionally encode signed int16 tile-local
positions with an explicit translation and 1/16 m scale. GLB uses standard
`KHR_mesh_quantization`, unnormalized SHORT VEC3, 8-byte aligned vertex stride.
LBT2 uses the equivalent padded i2×4 delta/zigzag/byte-plane encoding adapted
from the pinned MIT codec, with the same transform, materials and 4,029 ranges.
Installed GLTFLoader independently verifies every decoded world position and
both custom worker decoders are byte-equivalent. This is payload interoperability,
not a TilesRenderer integration or original Boston mesh/shader compatibility.
The worker expands positions to Float32; this is not reduced GPU buffer memory.
Sparse identity metadata is still outstanding; empty source records remain.

An **additional** scene-space 6.25 cm grid follows existing source-frame clipping,
quantization and WGS84/ECEF conversion. Maximum extra coordinate error is 0.03125 m
per axis, not measured geographic accuracy. Tile origins are on the same grid.
An audit found four newly zero-area fine triangles (0/1/1/2 by child; parent 0),
retained in the measured payloads. This is a quantization quality limitation,
not an alignment/geometry-quality pass. Full source and Float32 control remain
reproducible. Raw audit: `cycle26-quantization-degeneracy.json`.

Controlled runs under `.local-living/evidence/`: GLB
`production-startup-1798616168056`, LBT2 `production-startup-1798616203032`;
whole-mesh production control `production-startup-1798616237284`.
Raw profiles/traces and `{desktop,phone-sized}-{parent,delayed,children,unloaded}.png`
with capture-time sidecars are retained locally. Delayed-parent screenshots show
the entire footprint; loading UI still crosses some early captures. Recognition
and first presented pixels remain unmeasured. Summary/assertions:
`cycle26-replacement-summary.json`; Float32 deltas `cycle26-replacement-deltas.json`;
control `cycle26-last-good.json`; payload hashes/transforms `cycle26-replacement-bake.json`.
Six traces conservatively rescanned/redacted, final zero sensitive-pattern matches
(`cycle26-trace-scan.json`). No screenshot was altered.

Parent draws GLB 405/358 ms desktop/phone-sized, LBT2 284/266 ms. All children
3106/3046 and 2988/2974 ms, including the deliberate fourth-child delay.
Five payload transfers 1,609,333 / 1,320,996 B GLB/LBT2, excluding shell/worker.
Active tasks reach 61/62 ms; no long-task gate pass. Fixed memory, recognition,
8 km, sparse selectable identity, original Boston and Google parity remain open.
Google stays deferred at 0/20, $0. No format approval or step 1.

## Cycle 27: preserve triangle area with adaptive integer precision

Use the cycle26 reproduction commands above unchanged. `LIVING_INTEGER=1` now
halves a tile's additional scene grid if it collapses any nonzero input triangle.
The bake rejects int16 overflow or an exhausted precision limit; it never silently
removes faces. Parent/child 0 retain 1/16 m; children 1–3 use 1/32 m. All triangle
counts, order, material groups and 4,029 typed ranges remain unchanged. Tests scan
every real triangle and independently check standard GLTFLoader world positions.
The previous fixed-grid limitation remains recorded in cycle26 evidence. Earlier
source snapping, topology, seams, source heights and geographic accuracy are not
validated by this narrow area test. Mixed tile precision needs a seam audit.

Private PR evidence: `.local-living/evidence/production-startup-1798616457088`
(GLB), `production-startup-1798616493784` (LBT2), and unchanged whole-mesh control
`production-startup-1798616530494`. Each candidate retains raw desktop/phone-sized
JSON, sanitized traces and `{desktop,phone-sized}-{parent,delayed,children,unloaded}.png`
with capture-time sidecars. Inspected GLB desktop delayed and LBT2 phone delayed/
desktop children: full footprint; early loading UI overlaps geometry. Summaries:
`cycle27-replacement-summary.json`, `cycle27-replacement-deltas.json`,
`cycle27-replacement-bake.json`, `cycle27-last-good.json`, `cycle27-trace-scan.json`.
No raw evidence uploaded or public PR message sent.

GLB parent draw 454/405 ms desktop/phone, children 3138/3103 ms, transfer 1,617,389 B.
LBT2 parent 459/493 ms, children 3192/3243 ms, transfer 1,336,482 B. Both retain
parent during delayed refinement with zero blank visibility samples. These are
callbacks, not first presented pixels or recognition. Slower parent observations
versus cycle26 remain reported; single samples and changed child precision do not
establish a causal regression or parity. Active tasks up to 56 ms, attribution
unresolved. Fixed memory and hidden cancellation unproven. Original Boston/Google
and 8 km remain outstanding. Google deferred at 0/20, $0; no paid requests.

## Cycle 28: shared child grid removes measured transport gaps

The offline exact-shared-vertex audit found 111/345 and 123/335 mismatches on
child pairs 0–1 and 0–2 in cycle27, maximum 0.0441942 / 0.03125 m. Pairs 1–3
and 2–3 had none. `LIVING_SHARED_GRID=1` starts every child on a 1/32 m grid;
parent stays at 1/16 m. Adaptive triangle preservation remains active. The bake
rejects shared-position mismatches instead of silently accepting further grid
divergence. All 1,252 pairwise shared positions now match exactly. This is not a
complete seam/topology audit: unmatched tessellation, T-junctions, source snapping
and parent-child transitions remain unchecked. Source ranges and triangle counts
are unchanged; both codecs and independent GLTFLoader checks pass.

Reproduce locally from existing licensed fixture; no acquisition or paid requests:

```sh
LIVING_INTEGER=1 LIVING_SHARED_GRID=1 node scripts/living/bake-replacement.cjs
node scripts/living/audit-seams.cjs .local-living/evidence/shared-grid-seams.json
node --test scripts/living/{clip-triangle,geometry-worker,glb-payload,lbt2-payload,integer-payload,scene-frame,audit-seams}.test.cjs
npm run dist
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_STARTUP_GEOMETRY=1 LIVING_REPLACEMENT=1 LIVING_FORMAT=glb node scripts/living/production-startup.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_STARTUP_GEOMETRY=1 LIVING_REPLACEMENT=1 LIVING_FORMAT=lbt2 node scripts/living/production-startup.cjs
```

The endpoint file is optional outside this session (local launch fallback); never
publish its contents. Run browsers sequentially after validation. Omit
`LIVING_SHARED_GRID` to reproduce cycle27. Omit `LIVING_REPLACEMENT` for unchanged
whole-mesh control. No product implementation or independent viewer deliverable.

Private PR evidence summary: `.local-living/evidence/cycle28-seams.json` (before),
`cycle28-shared-grid-seams.json` (after, all raw matched positions),
`cycle28-replacement-{bake,summary,deltas}.json`, `cycle28-last-good.json`.
GLB browser run `production-startup-1798616721455`, LBT2 `1798616756746`, control
`1798616796844`, all under `.local-living/evidence/`. Each has desktop and
phone-sized raw JSON, trace JSON, `*-parent.png`, `*-delayed.png`, `*-children.png`,
`*-unloaded.png` and actual capture-time sidecars. No public raw uploads.

GLB parent draws 419/360 ms desktop/phone, children 3122/3048 ms, transfer
1,623,148 B. LBT2 parent 425/430 ms, children 3179/3186 ms, transfer 1,343,977 B.
Bytes increase 5,759/7,495 versus cycle27; parent unchanged. Parent draw deltas
−36/−44 ms and −34/−64 ms are single observations, not causal gains. GLB FPS
59.49/59.53, LBT2 58.93/59.12; active tasks reach 65 ms, attribution unresolved.
No blank visibility samples/page errors. Unload geometries 11→7, no fixture
requests in following second, not a fixed-memory or hidden-download proof.
First presented pixels, recognition and useful-detail timestamps remain null.
M2 hardware, not midrange; phone-sized is emulation on the same GPU. Original
Boston lacks bounded runnable app/data and verified common-camera access;
Google deferred at 0/20, $0. Both remain required and unmeasured. Next: pinned
8 km extension, with sparse identity and remaining performance/quality gates.

## Cycle 29: sparse identity transport

Reproduce with the existing fixture, without acquisition or paid traffic:

```sh
LIVING_INTEGER=1 LIVING_SHARED_GRID=1 LIVING_SPARSE=1 node scripts/living/bake-replacement.cjs
node --test scripts/living/{clip-triangle,geometry-worker,glb-payload,lbt2-payload,integer-payload,scene-frame,audit-seams}.test.cjs
npm run lint
npm run dist
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_STARTUP_GEOMETRY=1 LIVING_REPLACEMENT=1 LIVING_FORMAT=glb node scripts/living/production-startup.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_STARTUP_GEOMETRY=1 LIVING_REPLACEMENT=1 LIVING_FORMAT=lbt2 node scripts/living/production-startup.cjs
```

Run browsers sequentially after validation. Endpoint file optional elsewhere,
required in this session; never publish it. Omit LIVING_SPARSE to reproduce cycle28.
Sparse mode carries only nonempty ranges, each retaining typed ID/version/fragment
and sourceRangeIndex into the full offline tile report. The manifest records
absent indices; empty records remain offline. These indices are not stable IDs
and must never be serialized as user intent. This is an offline mapping experiment,
not selectable runtime identity. Both formats have identical metadata/geometry;
all decoded geometry hashes match cycle28. Independent GLTFLoader checks pass.

Private evidence: `cycle29-replacement-{bake,summary,deltas}.json`,
`cycle29-identity-comparison.json`, `cycle29-last-good.json`, `cycle29-trace-scan.json`
under `.local-living/evidence`. Clean GLB run `production-startup-1798616981712`,
LBT2 `production-startup-1798617018489`, control `production-startup-1798617055271`.
Each has desktop/phone-sized raw JSON and traces; candidate screenshots are
`{desktop,phone-sized}-{parent,delayed,children,unloaded}.png` with capture sidecars.
Preliminary `production-startup-1798616946693` overlaps validation/GPU check;
excluded with reason in `cycle29-excluded-run.json`, raw evidence retained.

GLB/LBT2 transfer 1,375,514/1,099,125 B, −247,634/−244,852 versus cycle28, excluding
shell/worker. Parent gzip grows 11,376/12,117 B. Parent draw GLB 488/353 ms,
LBT2 407/414 ms; GLB desktop worsens 69.8 ms. Children 3122/2989 and 3127/3119 ms.
No blank visibility samples; screenshots show full footprint and retained parent,
with loading UI crossing early views. Draw callbacks are not presented pixels,
recognition or useful detail. Active tasks reach 63 ms; attribution unresolved.
Fixed memory, hidden cancellation, 8 km and original Boston/Google parity remain
unmeasured. Google deferred, no paid requests. No raw upload or PR message sent.

## Cycle 30: hide during delayed child loading

Reuse cycle29's identical sparse integer payloads. After the tests, lint and
production build above finish, run each format sequentially:

```sh
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_STARTUP_GEOMETRY=1 LIVING_REPLACEMENT=1 LIVING_HIDE_DURING_LOAD=1 LIVING_FORMAT=glb node scripts/living/production-startup.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_STARTUP_GEOMETRY=1 LIVING_REPLACEMENT=1 LIVING_HIDE_DURING_LOAD=1 LIVING_FORMAT=lbt2 node scripts/living/production-startup.cjs
node scripts/living/check-hidden.cjs .local-living/evidence/production-startup-1798617230015 .local-living/evidence/production-startup-1798617268539
```

Substitute the printed local run directories when reproducing. Omitting the hide
flag retains the delayed replacement control. The benchmark hides its group
500 ms after the parent draw, aborts fetches, terminates pending workers and
rejects their promises, disposes loaded meshes, and watches for 3500 ms after
unload. The server records response dispatch/cancellation without URLs containing
queries or keys. Its delayed response is not sent to a destroyed connection.
This code is confined to the test harness; no production lifecycle is implemented.

Private PR evidence: `cycle30-hidden-summary.json`; GLB run
`production-startup-1798617230015`, LBT2 `production-startup-1798617268539` under
`.local-living/evidence`. Each contains raw desktop/phone JSON, traces,
`server-transfers.json`, `{desktop,phone-sized}-{parent,delayed,hidden,unloaded}.png`
and capture-time sidecars. Inspected GLB desktop and LBT2 phone delayed/hidden
pairs: uncropped parent before hide, absent afterward; early loading UI remains.

Four browser assertions pass: delayed child cancelled before dispatch; no child
draws, post-hide mesh preparation or new benchmark request starts. Each retains
210–211 hidden visibility samples and observes 3501–3503 ms after unload.
Hide-to-unload 0.9–1.6 ms; renderer geometry counts 8→7. Already decoded hidden
children were never uploaded, so this differs from 11→7 in full replacement.
No >50 ms tasks observed during these four short active/observation windows;
this does not override long tasks in the full replacement experiment.
This is not proof of cancellation during an already-transmitting response,
worker termination under decode load, CPU reclamation, fixed memory, first
presented pixels, recognition, or useful detail. Google/Boston parity and 8 km
remain outstanding. No paid requests, new acquisition or public raw uploads.

Matched unchanged replacement runs: GLB `production-startup-1798617308305`,
LBT2 `production-startup-1798617339924`; whole-mesh production control
`production-startup-1798617371426`. Raw `cycle30-replacement-{summary,deltas}.json`,
`cycle30-last-good.json`, `cycle30-unchanged-payloads.json` and
`cycle30-trace-scan.json` retain comparisons, hashes and scan results. Ten traces
have zero remaining sensitive-pattern matches. Four normal replacement retention
assertions also pass. Parent GLB 498/493 ms, LBT2 310/282 ms; all children
3150/3130 and 2980/2957 ms. Bytes unchanged at 1,375,514/1,099,125 B. GLB parent
worsens 9.9/139.8 ms versus cycle29; LBT2 improves 97.8/131.9 ms. FPS
58.95/58.92 and 59.71/59.31; active tasks reach 63 ms. No first-pixel or FPS parity
claim from single samples. Whole-mesh first draw 3144/3257 ms, +1.5/+99.7 ms;
maximum tasks 212/214 ms. All slower observations retained. Build 4.44 s,
repository lint (same three warnings), script lint, 19 benchmark and 21 geo/EPT
tests pass. Product source/dependencies unchanged versus c6b93c43.

## Cycle 31: shared-camera production controls

The earlier whole-mesh control used a closer, moving camera; its FPS cannot be
used for parity with replacement. Both now use the same stationary camera
[-6000,8000,6000], target origin and far 50000. Actual sampled position, quaternion
and projection matrix must match within each profile across both formats and
controls. Phone and desktop naturally have different aspect ratios.
`LIVING_LEGACY_ORBIT=1` retains the earlier whole-mesh orbit option; never mix
that camera with the fixed-view comparison. The summary flags whether its
6000–11000 ms window is actually moving. No production camera code changed.

After cycle29's tests, lint and production build finish, run sequentially:

```sh
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_STARTUP_GEOMETRY=1 LIVING_REPLACEMENT=1 LIVING_FORMAT=glb node scripts/living/production-startup.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_STARTUP_GEOMETRY=1 LIVING_REPLACEMENT=1 LIVING_FORMAT=lbt2 node scripts/living/production-startup.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_STARTUP_GEOMETRY=1 LIVING_FORMAT=glb node scripts/living/production-startup.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_STARTUP_GEOMETRY=1 LIVING_FORMAT=lbt2 node scripts/living/production-startup.cjs
node scripts/living/check-camera.cjs REPLACEMENT_GLB_DIR REPLACEMENT_LBT2_DIR WHOLE_GLB_DIR WHOLE_LBT2_DIR
```

Replace the four directory arguments with printed local paths. Endpoint file
optional elsewhere, mandatory in this session; never publish its contents.
Whole-mesh remains the existing Float32 control, not equivalent quantized LODs,
original Boston or Google. External requests blocked; no acquisition required.

Private PR evidence under `.local-living/evidence`: replacement GLB
`production-startup-1798617560829`, LBT2 `production-startup-1798617595764`;
whole GLB `production-startup-1798617632808`, LBT2 `production-startup-1798617664298`.
Each has desktop/phone-sized JSON, trace JSON and screenshots; replacement keeps
`*-parent.png`, `*-delayed.png`, `*-children.png`, `*-unloaded.png`; whole adds
`*-geometry.png`. Capture sidecars record actual before/after bounds.
All 677 pose/projection samples match within profile, `cycle31-camera.json`.
Four replacement retention/no-blank checks pass. Eight early geometry captures
inspected with hashes in `cycle31-screenshot-review.json`: full footprint,
loading UI overlaps early parent and GLB whole views. Visible-by capture bounds
are not first-pixel onset, recognizable coverage or useful detail; those remain
null. No new metric is substituted for a required gate.

Raw `cycle31-replacement-{summary,deltas}.json` preserves slower LBT2 parent
callbacks (+79/+62 ms versus cycle30) and unchanged transfer. Parent callbacks
GLB 468/478 ms desktop/phone, LBT2 389/344; children 3102/3132 and 3090/3064 ms.
FPS 58.95/58.93 and 59.71/59.35; tasks reach 62 ms, attribution unresolved.
Peak heaps 49.64/49.33 and 56.33/56.26 MB; unload 11→7, not fixed memory proof.
`cycle31-whole-comparison.json`: fetch-to-draw 701/711 ms GLB, 1183/1192 LBT2;
FPS 59.22/59.29 and 59.28/59.35. One sample per case is not parity proof.
Whole GLB navigation-to-draw 3143/3144 ms vs cycle30 3144/3257 ms; changed camera
and added screenshot preclude causal regression attribution. Full raw results
remain. Eight traces scanned with zero sensitive-pattern matches. No raw upload
or PR message. Original Boston and deferred Google remain unmeasured; 8 km,
accuracy, fixed memory and remaining performance gates still required.

## Cycle 32: repeated load/unload memory experiment

Use the unchanged cycle29 sparse integer 2 km fixture and cycle31 fixed camera.
After the benchmark/core tests, lint and `npm run dist`, run sequentially:

```sh
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_STARTUP_GEOMETRY=1 LIVING_REPLACEMENT=1 LIVING_REPEAT=3 LIVING_FORMAT=glb node scripts/living/production-startup.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_STARTUP_GEOMETRY=1 LIVING_REPLACEMENT=1 LIVING_REPEAT=3 LIVING_FORMAT=lbt2 node scripts/living/production-startup.cjs
node scripts/living/check-repeated.cjs GLB_DIR LBT2_DIR
```

Substitute printed local directories. The optional endpoint file remains required
in this session. Three sequential rounds per desktop/phone-sized context are
bounded local experiments, never requests to a Living site. The first round has
a cold app context; later rounds reuse the app but payloads remain no-store with
HTTP cache disabled. All external traffic remains blocked. `LIVING_REPEAT=1`
(default) retains the previous control. No product implementation changes.

Each round records heap and renderer counts before loading, before disposal and
one second after disposal, with frame/task/transfer records. Earlier detailed
proofs are retained in Node rather than accumulated in the measured page.
Application-wide frame/sample instrumentation still accumulates; no GC is forced.
The checker verifies three successful swaps, retained-parent/no-blank samples,
five payload requests per round, no new payload request after unload, and stable
post-unload geometry counts. It does not assert a heap threshold or certify fixed
memory. `*-repeat-{2,3}-unloaded.png` and capture bounds supplement the first
round's parent/delayed/children/unloaded PNGs. Raw traces and JSON remain private.

Private PR evidence: GLB `production-startup-1798617889928`, LBT2
`production-startup-1798617941443`, whole GLB control `production-startup-1798617995468`.
All are under `.local-living/evidence`; `cycle32-repeated-summary.json`,
`cycle32-first-round-deltas.json`, `cycle32-last-good.json`, `cycle32-camera.json`,
`cycle32-screenshot-review.json` and `cycle32-trace-scan.json` retain measurements.
Twelve round assertions pass. Heap after unload grows from round 1 to 3 by
32.00/25.99 MB GLB desktop/phone and 29.40/35.64 MB LBT2. Geometry counts return
to 7 each time; stable counts do not certify CPU reclamation or fixed memory.
Active tasks reach 62 ms. First-round parent callbacks 421/355 ms GLB, 428/475 ms
LBT2; transfers unchanged at 1,375,514/1,099,125 B per round, excluding shell/worker.
A short summary formatter/lint overlapped LBT2; no causal performance inference.
Whole GLB navigation first draw 3153/3205 ms, +10/+61 ms versus cycle31.
Six traces scanned, zero remaining sensitive-pattern matches. No raw upload or
PR message. 8 km, original Boston/Google parity and remaining gates still open.

## Cycle 33: forced-GC diagnostic

Reuse the existing cycle29 fixture. Run the tests/lint/build above before these
sequential browser experiments; no acquisition or paid traffic is needed:

```sh
node .local-living/check.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_STARTUP_GEOMETRY=1 LIVING_REPLACEMENT=1 LIVING_REPEAT=3 LIVING_GC_DIAGNOSTIC=1 LIVING_FORMAT=glb node scripts/living/production-startup.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_STARTUP_GEOMETRY=1 LIVING_REPLACEMENT=1 LIVING_REPEAT=3 LIVING_GC_DIAGNOSTIC=1 LIVING_FORMAT=lbt2 node scripts/living/production-startup.cjs
node scripts/living/check-repeated.cjs GLB_DIR LBT2_DIR
node scripts/living/check-gc.cjs GLB_DIR LBT2_DIR
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_STARTUP_GEOMETRY=1 LIVING_FORMAT=glb node scripts/living/production-startup.cjs
```

Substitute printed directories. Endpoint file optional elsewhere, required here;
never publish its contents. Omit LIVING_GC_DIAGNOSTIC for the unchanged natural-GC
control. Diagnostic mode requires three normal replacement rounds. It copies the
completed round proof to Node, samples CDP heap, forces GC with the proof retained,
then deletes that proof and forces GC again. Global frame/task/sample arrays and
the app remain. Raw before/after timestamps, used/total/embedder/backing storage
bytes are saved in gcDiagnostics. These interventions never run in the product.
The checker verifies sample ordering outside active rounds and reports observed
growth without inventing a pass threshold. Forced GC is not a runtime solution.

Private PR evidence: GLB `production-startup-1798618169524`, LBT2
`production-startup-1798618222607`, unchanged whole GLB control
`production-startup-1798618278623`, all under `.local-living/evidence`. Each has
desktop/phone-sized JSON, traces and PNGs; candidates include `*-delayed.png`,
`*-children.png`, `*-repeat-3-unloaded.png` and capture-time sidecars.
`cycle33-gc-summary.json`, `cycle33-repeated-summary.json`,
`cycle33-first-round-deltas.json`, `cycle33-last-good.json`, `cycle33-camera.json`,
`cycle33-screenshot-review.json` and `cycle33-trace-scan.json` retain the results.
No public raw upload or PR message.

All 12 rounds retain parents without blank visibility samples, unload to seven
geometries and start no payload requests in the following second; zero page
errors. Inspected GLB desktop/LBT2 phone delayed and final-unload pairs: complete
parent before replacement and absent after unload; loading UI overlaps early
geometry. Six traces have zero sensitive-pattern matches. Actual GPU is ANGLE
Metal Apple M2, not midrange; phone-sized is same-host emulation.

Post-GC heap after proof removal grows 0.311/0.331 MB GLB desktop/phone and
0.325/0.327 MB LBT2 from round 1 to 3, reaching 20.55–20.58 MB. Backing storage
stays near 6.49 MB. Proof removal alone frees 0.05–0.64 MB. CDP usedSize differs
from performance.memory; collection can occur between samples. Do not subtract
these from cycle32's natural-GC heaps to claim an attributable leak measurement.
Results are consistent with reclaimable allocation but do not pass fixed memory.

First-round parent callbacks GLB 538/499 ms, LBT2 404/286 ms; GLB worsens
118/144 ms versus cycle32, LBT2 improves 24/189 ms. All children draw at
3172/3136 and 3139/2960 ms. Payload transfer unchanged at 1,375,514/1,099,125 B.
Rendered FPS 59.34/58.94 and 59.15/59.51; active tasks reach 61 ms. Later rounds
are intervention measurements, not natural-memory performance controls. Whole
GLB navigation-to-draw 3172/3274 ms, +19/+70 ms versus cycle32; tasks 218/212 ms.
Single observations cannot establish causal improvements/regressions or parity.
675 camera/projection samples match new candidates/control and retained cycle31
whole LBT2. First pixels, recognition/detail, 8 km, original Boston and deferred
Google remain required and unmeasured. No step 1 or format approval.

## Cycle 34: real 8 km production controls

Acquired and pinned the existing experiment's 8 km window from the same Overture
2026-12-16.0 release, using only public building/land/water/land_use inputs.
This extends the Boston fixture, not city coverage in the product. No Living-site
requests or paid traffic. `boston-8km-{overture,ground}-lock.json` retain source
hashes, exact canonical bounds, actual query bounds, licenses and attribution.
The initial building query was rounded by <=6e-14 degrees; no second download
was made. Canonical clipping uses the exact footprint, without asserting boundary
completeness. The acquisition helper verifies existing bytes without downloading;
if absent it requests each bounded theme once and rejects changed hashes. Restore
pinned private bytes when reproducible acquisition differs; never silently repin.

Local reproduction, from repo root, with the already acquired fixture:

```sh
python3 scripts/living/acquire-8km.py
(
  export LIVING_FIXTURE_DIR=.local-living/fixtures/8km
  export LIVING_BUILDING_LOCK=scripts/living/boston-8km-overture-lock.json
  export LIVING_GROUND_LOCK=scripts/living/boston-8km-ground-lock.json
  export LIVING_BUILDING_EVIDENCE=.local-living/evidence/cycle34-8km-buildings
  export LIVING_GROUND_EVIDENCE=.local-living/evidence/cycle34-8km-ground
  export LIVING_FRAME_EVIDENCE=.local-living/evidence/cycle34-8km-frame.json
  export LIVING_BAKE_EVIDENCE_DIR=.local-living/evidence/cycle34-8km-acquisition
  export LIVING_TRIANGULATION_EVIDENCE=.local-living/evidence/cycle34-8km-triangulation.json
  .local-living/ovenv/bin/python scripts/living/prepare-buildings.py
  .local-living/ovenv/bin/python scripts/living/prepare-ground.py
  node scripts/living/bake-buildings.cjs
  node scripts/living/bake-ground.cjs
  LIVING_BOUND_M=4000 .local-living/ovenv/bin/python scripts/living/validate-ground.py
  node scripts/living/bake-scene-frame.mjs
  LIVING_SCENE_FRAME=1 node scripts/living/bake-glb.cjs
  LIVING_SCENE_FRAME=1 node scripts/living/bake-lbt2.cjs
)
node scripts/living/check-scale.cjs
node --test scripts/living/{clip-triangle,geometry-worker,glb-payload,lbt2-payload,integer-payload,scene-frame,audit-seams}.test.cjs
npx mocha test/core/geo-reference.test.js test/core/ept*.test.js
npm run lint
npm run dist
node .local-living/check.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_FIXTURE_DIR=.local-living/fixtures/8km LIVING_CAMERA_SCALE=4 LIVING_STARTUP_GEOMETRY=1 LIVING_FORMAT=glb node scripts/living/production-startup.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_FIXTURE_DIR=.local-living/fixtures/8km LIVING_CAMERA_SCALE=4 LIVING_STARTUP_GEOMETRY=1 LIVING_FORMAT=lbt2 node scripts/living/production-startup.cjs
node scripts/living/summarize-scale.cjs GLB_DIR LBT2_DIR
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_STARTUP_GEOMETRY=1 LIVING_FORMAT=glb node scripts/living/production-startup.cjs
```

Run browser experiments sequentially after validation. Substitute printed local
run directories in the summary command. The endpoint file is mandatory here,
optional elsewhere with the existing local-launch fallback; never publish it.
Both 8 km formats use the same uncropped camera [-24000,32000,24000], target
origin and far 200000; cameraScale=4 is explicit in host evidence. Omitting these
new options preserves the 2 km fixture/camera. Only benchmark scripts changed.
This is equivalent Float32 **whole-mesh control**, not the required 8 km quantized
LOD hierarchy, original Boston, or a product implementation.

Private evidence for the owner's PR: GLB `production-startup-1798618553602`,
LBT2 `production-startup-1798618592450`, unchanged 2 km GLB control
`production-startup-1798618631762`, all under `.local-living/evidence`. Each has
raw desktop/phone-sized JSON, traces, `*-geometry.png`, screenshots near navigation
1500/5000/15000 ms and actual capture bounds. `cycle34-scale-browser-summary.json`
retains frame intervals, active tasks, transfer, heaps, camera checks and PNG hashes;
`cycle34-screenshot-review.json` records inspection of all four 8 km geometry PNGs.
`cycle34-scale-audit.json`, `cycle34-8km-triangulation.json`, source audits,
`cycle34-last-good.json` and `cycle34-trace-scan.json` retain checks. No public raw
uploads or PR message; six traces have zero sensitive-pattern matches.

8 km fixture: 44,817 building fragments, 4,755 ground fragments, 1,082,604 triangles,
49,572 contiguous ranges. Both codecs decode identically; all nested 2 km IDs,
versions, heights and sources match. Ground triangulation keeps the previous area
criteria and checks the pinned 4000 m bounds. 2,475 buildings infer 8 m heights;
source heights span 0.0162–240.8 m. Land/water angular union covers the window;
none of this establishes surveyed position, datum or terrain accuracy.

Layer-on/fetch-to-draw: GLB 5371/5449 ms desktop/phone; LBT2 9726/9744 ms.
Navigation-to-draw: 8099/7892 and 12433/12438 ms. Gzip bodies 12,021,168/22,956,273 B,
plus 300 B resource timing overhead each, excluding shell/worker. Worker compute
120/116 and 166/174 ms. FPS 52.34/52.84 and 51.96/52.19, with different observation
lengths ending near navigation 15 s. Max frame intervals 176.3/178.9 and
177.7/176.9 ms; active main-thread tasks reach 188 ms, attribution unresolved.
Peak sampled performance heaps 114–121 MB; CDP backing storage near 84.44 MB.
No 8 km unload, natural memory bound, first-pixel/recognition/detail or parity pass.
193 sampled poses/projections match between formats within profile. All four
screenshots show the entire footprint; this is visual evidence, not onset timing.
M2 hardware, not midrange; phone-sized is same-host emulation, not a phone.

The unchanged 2 km GLB control draws at navigation 3313/3119 ms, +141/−155 ms
versus cycle33; both startup task maxima 212 ms, no errors. No causal regression
claim from single samples. Product sources/dependencies remain unchanged. Next:
8 km four-parent/64-child quantized hierarchy and delayed replacement using these
pinned inputs. Original Boston and deferred Google parity remain required;
Google ledger unchanged at 0/20 and $0. No step 1 or format approval.

## Cycle 35: 8 km quantized replacement

Uses the existing cycle34 source fixture; no acquisition. Keep the 2 km fixture
untouched. From repo root:

```sh
LIVING_FIXTURE_DIR=.local-living/fixtures/8km LIVING_CAMERA_SCALE=4 LIVING_INTEGER=1 LIVING_SPARSE=1 LIVING_SHARED_GRID=1 LIVING_REPLACEMENT_EVIDENCE=.local-living/evidence/cycle35-replacement-bake.json node scripts/living/bake-replacement.cjs
node scripts/living/check-hierarchy.cjs
node --test scripts/living/{clip-triangle,geometry-worker,glb-payload,lbt2-payload,integer-payload,scene-frame,audit-seams}.test.cjs
npx mocha test/core/geo-reference.test.js test/core/ept*.test.js
npx eslint scripts/living/{bake-replacement,replacement-browser,production-startup,summarize-replacement,check-hierarchy}.cjs
npm run lint
npm run dist
node .local-living/check.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_FIXTURE_DIR=.local-living/fixtures/8km LIVING_CAMERA_SCALE=4 LIVING_STARTUP_GEOMETRY=1 LIVING_REPLACEMENT=1 LIVING_FORMAT=glb node scripts/living/production-startup.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_FIXTURE_DIR=.local-living/fixtures/8km LIVING_CAMERA_SCALE=4 LIVING_STARTUP_GEOMETRY=1 LIVING_REPLACEMENT=1 LIVING_FORMAT=lbt2 node scripts/living/production-startup.cjs
node scripts/living/summarize-replacement.cjs GLB_DIR LBT2_DIR
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_STARTUP_GEOMETRY=1 LIVING_REPLACEMENT=1 LIVING_FORMAT=glb node scripts/living/production-startup.cjs
```

Run browser commands sequentially after checks; use printed directories. Endpoint
file optional elsewhere with local-launch fallback, required in this session;
never publish its contents. Source locks, MIT notice and provider attribution
remain required. No public raw data or PR publication.

The 8 km bake emits four 4 km parents plus 64 one-km children. Offline checks
verify exact nested partition bounds, 16 children per parent, payload hashes,
source range counts and zero new transport collapses. Bake asserts identical
GLB/LBT2 decoded positions/materials/ranges and unchanged source metadata. This
does not establish surveyed accuracy, cross-tile seams/topology or selection.
The 2 km seam checker remains specific to the 2 km control; it is not an 8 km pass.

The production harness loads four parents, waits for full coarse draw, then
fetches/decodes children with concurrency four and a 2500 ms delay on child 3.
It retains all parents until every child is resident and performs one atomic
swap. This deliberately measures full-window replacement, not a demand-driven
cache or per-parent scheduler. Unload follows 2500 ms later; absent observation
lasts one second. Counters include normal editor startup: before-load geometry
count three grows to seven after unload, so equality is not a valid leak test.
No fixed-memory acceptance claim.

Local PR evidence under `.local-living/evidence`: GLB
`production-startup-1798618875554`, LBT2 `production-startup-1798618919676`,
unchanged 2 km GLB replacement `production-startup-1798618967424`. Each includes
raw profile JSON, trace and PNG captures. Inspect `desktop-delayed.png`,
`desktop-children.png`, `desktop-unloaded.png` in GLB and
`phone-sized-delayed.png` in LBT2; full uncropped footprint retained during the
child delay, GLB absent after unload. Sidecars bound screenshot times, not onset.
`cycle35-{replacement-bake,hierarchy,summary,control-summary,camera,last-good,screenshot-review,trace-scan}.json`
retain audits and measurements. Six traces have no sensitive-pattern matches.

Parent callbacks GLB 3318/3318 ms and LBT2 2311/2292 ms desktop/phone; all
children 7446/7698 and 6246/6266 ms. Parent gzip 6,928,169/4,509,846 B; full payload
transfer 16,088,738/12,681,148 B including headers, excluding shell/worker. Both
miss timing/transfer targets. FPS 55.33/55.22 and 55.53/55.53; tasks reach 170 ms,
attribution unresolved. Peak sampled heaps 194–198 MB; unload 181–190 MB, seven
geometries and zero subsequent payload starts in the one-second observation.
First presented pixels, recognition/detail, fixed memory and parity remain open.
Actual M2 GPU, not midrange; phone-sized profile uses the same GPU.

The existing camera check fails its unchanged 40-sample minimum for retained
cycle34 whole LBT2 (26/28 samples); all 452 available poses/projections match,
reported separately without treating that as a pass. Unchanged 2 km GLB parent
callbacks 490/491 ms, −48/−9 ms versus cycle33's first round. No causal performance
claim. Original Boston bounded app/data/common camera and deferred Google parity
remain required. Ledger unchanged 0/20, $0. No product implementation or step 1.

## Cycle 36: extended production observation

The existing camera checker required 40 post-draw samples; the old slow 8 km
whole-LBT2 run had only 26/28. Keep that criterion. The optional
`LIVING_POST_DRAW_MS=6000` waits until six seconds after the whole-mesh callback;
its default zero preserves prior controls. Navigation screenshots still target
1500/5000/15000 ms. No camera, payload, network, renderer or product change.

```sh
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_FIXTURE_DIR=.local-living/fixtures/8km LIVING_CAMERA_SCALE=4 LIVING_POST_DRAW_MS=6000 LIVING_STARTUP_GEOMETRY=1 LIVING_FORMAT=glb node scripts/living/production-startup.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_FIXTURE_DIR=.local-living/fixtures/8km LIVING_CAMERA_SCALE=4 LIVING_POST_DRAW_MS=6000 LIVING_STARTUP_GEOMETRY=1 LIVING_FORMAT=lbt2 node scripts/living/production-startup.cjs
node scripts/living/check-camera.cjs .local-living/evidence/production-startup-1798618875554 .local-living/evidence/production-startup-1798618919676 GLB_DIR LBT2_DIR
node scripts/living/check-observation.cjs GLB_DIR LBT2_DIR
node scripts/living/summarize-scale.cjs GLB_DIR LBT2_DIR
```

Use the printed directories. The endpoint option is required in this session;
elsewhere omission retains local launch. Run the cycle35 tests/lint/build before
browser commands. `check-observation` verifies equivalent fixture, hardware,
camera declaration, profile and network, and requires six seconds observed plus
at least 40 samples in its fixed five-second post-draw window. `check-camera`
checks actual matrices, including the retained replacement controls.

Local PR evidence: GLB `production-startup-1798619143855`, LBT2
`production-startup-1798619183793`, under `.local-living/evidence`. Raw profile
JSON, frame/task samples, PNGs, capture sidecars and sanitized traces remain local.
All four `desktop-geometry.png` / `phone-sized-geometry.png` captures inspected:
full diamond footprint, building masses and water visible without edge cropping.
`cycle36-{camera,observation,scale-summary,screenshot-review,whole-deltas}.json`
retain checks, raw intervals, capture bounds and comparisons. No PR publication.

515 matching camera samples now pass the unchanged criterion. Layer-on draw
callbacks GLB 5363/5263 ms and LBT2 9803/9766 ms desktop/phone-sized; navigation
draw 8076/7964 and 12492/12464 ms. Gzip bodies unchanged 12,021,168/22,956,273 B,
plus 300 B each transfer overhead, excluding shell/worker. Equal five-second
post-draw FPS 52.34/52.53 and 52.65/52.42; max intervals 178/178 and 175/176 ms.
Active task maxima 167/161 and 173/173 ms, attribution unresolved. Peak sampled
heaps 111/121 and 122/114 MB; no unload or fixed-memory pass for whole controls.
GLB layer-on callback deltas versus cycle34 −7/−186 ms; LBT2 +77/+21 ms.
Slower results retained; one observation per case establishes no causal parity.

ANGLE Metal Apple M2, host M2 / 8 GiB, Chromium 149.0.7827.55; not midrange.
Desktop 1280×800 DPR1; phone-sized 390×844 DPR2 on the same GPU, not a phone.
First presented pixels, recognition/detail and baseline parity remain unmeasured.
No original Boston substitution, Google traffic, fixture acquisition or step 1.
Next independent experiment: per-parent replacement and bounded residency with
these exact inputs/camera; do not infer acceptance from completing camera evidence.

Unchanged 2 km GLB replacement control: `production-startup-1798619233860`,
parent callbacks 364.5/492.0 ms, −125.8/+1.4 versus cycle35, zero page errors,
unload to seven geometries. `cycle36-control-summary.json` / `cycle36-last-good.json`
retain results. Six new traces scan clean in `cycle36-trace-scan.json`.
Build 4.05 s, lint (same three warnings), 19 benchmark and 21 geo/EPT tests pass.
Product/dependencies unchanged; no causal regression or fixed-memory claim.

## Cycle 37: per-parent replacement

Benchmark only: `LIVING_PER_PARENT=1` derives parent membership from the existing
8 km manifest. Four fetch/decode operations remain in flight in the original
child order; child 3 retains its 2500 ms delay. Each region swaps atomically after
its 16 children are prepared, disposing that parent's GPU resources immediately.
All children are still requested. Disposed parent objects remain referenced until
the proof returns; this is not demand-limited residency or a fixed-memory pass.
Default behavior retains the cycle35 full-window control and 2 km experiment.

```sh
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_FIXTURE_DIR=.local-living/fixtures/8km LIVING_CAMERA_SCALE=4 LIVING_REPLACEMENT=1 LIVING_PER_PARENT=1 LIVING_STARTUP_GEOMETRY=1 LIVING_FORMAT=glb node scripts/living/production-startup.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_FIXTURE_DIR=.local-living/fixtures/8km LIVING_CAMERA_SCALE=4 LIVING_REPLACEMENT=1 LIVING_PER_PARENT=1 LIVING_STARTUP_GEOMETRY=1 LIVING_FORMAT=lbt2 node scripts/living/production-startup.cjs
node scripts/living/summarize-replacement.cjs GLB_DIR LBT2_DIR
node scripts/living/check-camera.cjs GLB_DIR LBT2_DIR .local-living/evidence/production-startup-1798619143855 .local-living/evidence/production-startup-1798619183793
```

Use printed run directories. Endpoint option is required in this session; omission
elsewhere retains local launch. Run tests/lint/build as in cycle35 first. New
summary assertions require coverage of every region, four unique swaps, all 16
children prepared before each swap and no parent draw after its replacement.
The original full-window assertions remain unchanged. Intentional corruption of
one region flag is rejected (`cycle37-negative-check.json`).

Local PR evidence under `.local-living/evidence`: GLB
`production-startup-1798619385937`, LBT2 `production-startup-1798619424840`.
Raw profile JSON, intervals/tasks, screenshots, capture bounds and traces retained.
Inspected GLB `desktop-delayed.png` and `desktop-unloaded.png`, and LBT2
`desktop-mixed.png` / `phone-sized-mixed.png`. Full uncropped footprints retained,
then GLB absent on unload. Mixed capture sidecars lie between first and final
parent swaps. GLB was run before adding the optional mixed capture, so it has
frame evidence but no mixed PNG. Future reproduction captures mixed PNGs for both.
`cycle37-{summary,camera,deltas,screenshot-review,negative-check}.json` retain
checks and measurements. 515 actual camera samples match the whole controls.

Desktop/phone parent callbacks: GLB 3297/3354 ms; LBT2 2333/2274 ms. All children
7341/7301 and 6123/6062 ms. Payload transfer unchanged 16,088,738/12,681,148 B,
excluding shell/worker. Both miss budgets. FPS 56.86/56.66 and 56.58/57.16 over
differing active intervals; no causal or baseline parity claim. Max tasks
146/149 and 145/142 ms; attribution unresolved. Peak heaps 195–197 MB, after
unload 184–196 MB. All unload to seven geometries; no payload starts during the
following second. First presented pixels, recognizable coverage, useful detail,
fixed memory, surveyed accuracy/topology and original Boston/Google parity open.

Parent callback deltas versus cycle35 GLB −21/+36 ms, LBT2 +21/−18 ms; all-child
−105/−397 and −123/−204 ms. Single observations and extra mixed captures in LBT2
prevent causal conclusions. Actual Apple M2 Metal GPU, M2 / 8 GiB, not midrange;
phone-sized emulation on that GPU, not a physical phone. Google deferred 0/20, $0.
No acquisition, public raw upload, product change, PR publication or step 1.

Unchanged 2 km GLB control `production-startup-1798619464745`: parent callbacks
339.4/498.4 ms, −25.1/+6.4 versus cycle36, zero errors, seven geometries after
unload, no later payload starts. `cycle37-{control-summary,last-good,trace-scan}.json`
retain evidence; all six traces scan clean. Build 3.92 s; repository lint same
three warnings; changed-script lint, 19 benchmark and 21 geo/EPT tests pass.

## Cycle 38: bounded detail demand

Benchmark-only `LIVING_DEMAND_PARENT=0` requires the existing 8 km per-parent mode.
It requests four coarse parents and only the sixteen children belonging to parent
0 in the pinned manifest. This is 25% requested detail area, with the entire window
still visible. Parent 0 stays until all its children are ready; other parents stay
coarse until unload. Disposed parent references are released at swap, and owned
mesh arrays are cleared at unload. No camera-driven scheduler, re-entry or fixed
memory claim. Default full-window and 2 km modes remain available.

From repo root, after the cycle35 tests/lint/build:

```sh
node .local-living/check.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_FIXTURE_DIR=.local-living/fixtures/8km LIVING_CAMERA_SCALE=4 LIVING_REPLACEMENT=1 LIVING_PER_PARENT=1 LIVING_DEMAND_PARENT=0 LIVING_STARTUP_GEOMETRY=1 LIVING_FORMAT=glb node scripts/living/production-startup.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_FIXTURE_DIR=.local-living/fixtures/8km LIVING_CAMERA_SCALE=4 LIVING_REPLACEMENT=1 LIVING_PER_PARENT=1 LIVING_DEMAND_PARENT=0 LIVING_STARTUP_GEOMETRY=1 LIVING_FORMAT=lbt2 node scripts/living/production-startup.cjs
node scripts/living/summarize-replacement.cjs GLB_DIR LBT2_DIR
node scripts/living/check-camera.cjs GLB_DIR LBT2_DIR .local-living/evidence/production-startup-1798619143855 .local-living/evidence/production-startup-1798619183793
```

Use printed directories. Connect through the endpoint file in this session; omit
that option only elsewhere for the portable local-launch fallback. Never publish
endpoint contents. Browser runs sequentially; all external traffic blocked, fresh
contexts closed and browser client disconnected. No Google requests or acquisition.

Local PR evidence under `.local-living/evidence`: GLB
`production-startup-1798619626866`, LBT2 `production-startup-1798619664307`.
Each has desktop/phone-sized raw JSON, frame/task measurements, capture bounds,
PNGs and sanitized traces. Inspected GLB desktop delayed/mixed/unloaded PNGs and
LBT2 desktop/phone-sized mixed PNGs: full footprint present then GLB absent on
unload. `cycle38-{summary,camera,deltas,screenshot-review,negative-check}.json`
retain checks. All delayed captures finish before child 3 receipt. Demand-set
corruption is rejected; full-window assertions remain intact. Camera check passes
460 pose/projection samples against retained whole controls without lowering criteria.

Desktop/phone parent callbacks GLB 3325/3324 ms, LBT2 2298/2279 ms; requested
child callbacks 6043/6035 and 5044/4995 ms. Full-window fine-detail completion is
null, as are presented first pixels, recognizable coverage and useful detail.
Payload transfer GLB 10,134,975 B, LBT2 7,333,964 B, including resource timing
headers, excluding shell/worker. These are 25%-detail results, not substitutes
for full-detail measurements. Four-parent coarse payloads unchanged. Active FPS
54.54/54.41 and 54.25/54.14 over differing durations; tasks reach 173 ms with
attribution unresolved. Peak sampled heaps 135–144 MB, post-unload 131–132 MB,
seven editor geometries, zero later payload starts in the one-second observation.
Owned array cleanup is not a natural memory-bound/GC proof. All active samples
cover four regions; after swap exactly three parents and sixteen children visible.

Actual Metal Apple M2, M2 / 8 GiB, not midrange; phone-sized emulation uses the
same GPU, not a physical phone. Single samples and 25% versus 100% detail prevent
causal or parity conclusions. Original Boston bounded app/data/common camera
still missing; Google deferred 0/20, $0, parity required before approval.
No public raw uploads, PR publication, product changes or step 1.

Last-good controls: unchanged 2 km GLB `production-startup-1798619702365`, parent
callbacks 346.1/353.2 ms (+6.7/-145.2 versus cycle37); full 8 km per-parent GLB
`production-startup-1798619737737`, parents 3293.7/3305.9 ms and all children
7283.7/7296.7 ms, four swaps. Both summary checks pass, zero errors, seven editor
geometries after unload and no later payload starts. Full-control desktop mixed
PNG inspected: complete footprint. `cycle38-{control-summary,last-good,
full-control-summary,full-control-deltas,trace-scan}.json` retain results; eight
traces scan clean. Build 4.01 s, lint (same three warnings), 19 benchmark and
21 geo/EPT tests pass. No causal parity claim or product regression observed.
Next: bounded demand change, eviction/re-entry and repeated natural memory samples.

## Cycle 39: explicit eviction and re-entry

Benchmark only: add `LIVING_EVICT_REENTER=1` to parent-0 demand. After initial
refinement, request its coarse parent again while keeping children visible. At
one animation callback, show the prepared parent and dispose/remove all sixteen
children and their owned references. Hold coarse coverage for 1500 ms, request
those same sixteen children again with concurrency four (child 3 still delayed
2500 ms), then replace the parent atomically and release it. Hold 2500 ms before
unload. Other three parents remain visible throughout. This is a scripted demand
transition, not camera scheduling, an LRU cache or a fixed-memory certification.

From repo root, after the cycle35 tests/lint/build:

```sh
node .local-living/check.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_FIXTURE_DIR=.local-living/fixtures/8km LIVING_CAMERA_SCALE=4 LIVING_REPLACEMENT=1 LIVING_PER_PARENT=1 LIVING_DEMAND_PARENT=0 LIVING_EVICT_REENTER=1 LIVING_REPEAT=3 LIVING_STARTUP_GEOMETRY=1 LIVING_FORMAT=glb node scripts/living/production-startup.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_FIXTURE_DIR=.local-living/fixtures/8km LIVING_CAMERA_SCALE=4 LIVING_REPLACEMENT=1 LIVING_PER_PARENT=1 LIVING_DEMAND_PARENT=0 LIVING_EVICT_REENTER=1 LIVING_REPEAT=3 LIVING_STARTUP_GEOMETRY=1 LIVING_FORMAT=lbt2 node scripts/living/production-startup.cjs
node scripts/living/check-reentry.cjs GLB_DIR LBT2_DIR
node scripts/living/check-camera.cjs GLB_DIR LBT2_DIR .local-living/evidence/production-startup-1798619143855 .local-living/evidence/production-startup-1798619183793
```

Run sequentially, use printed directories. The private endpoint file is required
in this session; omission elsewhere retains local-launch fallback. No forced GC.
Each profile has three finite local lifecycle rounds: first is cold app, later
rounds are warm app with cache disabled/no-store payloads. No Living-site traffic
or load test. Each round requests 37 payloads: original four parents/sixteen
children, then one parent/sixteen children again. Transfer includes reloading;
it is not equivalent to a single-load transfer metric. Fine coverage remains 25%.
`check-reentry` verifies exact reload membership, stable triangle/source ranges,
coverage during eviction/re-entry, draw ordering, unload counts and no later
payload starts. Existing replacement checks still apply to unchanged controls.
First-round `*-evicted.png` and `*-reentered.png` have capture-time sidecars;
callbacks and visibility samples do not prove presented onset or recognition.
Raw data stays local; no public PR publication, product changes or step 1.

Local PR evidence: complete GLB `production-startup-1798620047287`, LBT2
`production-startup-1798620169756` under `.local-living/evidence`; twelve rounds.
Raw profile JSON, interval/task samples, PNGs, capture bounds and sanitized traces
remain local. `cycle39-{summary,camera,deltas,negative-check,screenshot-review}.json`
record checks and observations. All 111 payload requests/profile captured, zero
resource-timing overflows/page errors; all regions covered through all rounds.
774 actual camera samples match retained whole controls. Delayed captures precede
child-3 receipt; eviction captures precede re-entry requests. Missing coverage,
missing requests and overflow mutations rejected. No metric gate relaxed.

Cold parent callbacks GLB 3384/3344 ms, LBT2 2282/2324 ms desktop/phone-sized;
initial requested-detail 6238/6156 and 5020/5181 ms. Re-entry detail callbacks
2843/2854 and 2743/2725 ms. Each round transfers 15,786,161 / 11,746,278 B including
reloads and headers, excluding shell/worker. These are not single-load totals.
Across rounds active FPS GLB 53.31–53.92, LBT2 53.32–53.87; tasks reach 177 ms,
attribution unresolved, maximum frame interval 194 ms. No performance parity.

Peak sampled heaps 146–169 MB. Post-unload first → third GLB desktop 134.32 →
150.27 MB, phone 134.81 → 149.46; LBT2 desktop 130.54 → 146.18, phone 131.28 →
131.62. No forced GC; seven editor geometries each unload and zero later payload
starts in one-second observations. No fixed-memory acceptance. Fine-detail area
remains 25%; presented pixels, recognizable coverage and useful detail remain null.
M2 / 8 GiB, actual Metal Apple M2, not midrange; phone-sized is same-host emulation.

Inspected GLB desktop delayed/unloaded, phone eviction/re-entry; LBT2 desktop/phone
eviction/re-entry PNGs: full uncropped footprint retained, then GLB absent after
unload. Hashes/capture bounds recorded; no onset inference. Original incomplete
GLB `production-startup-1798619922942` retained/excluded: default 250-entry timing
buffer stored only 96/111 payloads. Eviction option now reserves a bounded 2000
entries with overflow monitoring; unchanged controls retain existing behavior.
`cycle39-incomplete-timing.json` records the failure. Never use its partial totals.

Unchanged 2 km GLB `production-startup-1798620286337` passes existing assertions:
parent callbacks 345.8/356.4 ms (-0.3/+3.2 versus cycle38), no errors, seven editor
geometries after unload and zero later payload starts. `cycle39-{control-summary,
last-good,trace-scan}.json`; all eight traces scan clean, including incomplete run.
Build 4.03 s; lint same three existing warnings; 19 benchmark/21 geo/EPT tests pass.
No product/dependency changes, acquisition, public raw upload or step 1. Original
Boston bounded app/data/common camera and deferred Google parity remain required;
ledger unchanged 0/20, $0. Next: equivalent coarse simplification on existing inputs.

## Cycle 40: coarser parent grid

Isolated benchmark-only `LIVING_COARSE_STEP=8` experiment; accepted bake values
2/4/8 metres, default remains 2. No product changes. Parent vertex clustering
removes collapsed triangles; it is not topology-preserving simplification.
The existing licensed source, heights, bounds, materials and typed identity
records remain; all 64 fine payloads are unchanged. Original fixture is retained.

From repo root, using the existing local fixture only:

```sh
mkdir -p .local-living/fixtures/8km-grid8
cp .local-living/fixtures/8km/boston-surface-{mesh.json,positions.bin} .local-living/fixtures/8km-grid8/
cp .local-living/fixtures/8km/boston-scene-surface.{glb,lbt2} .local-living/fixtures/8km-grid8/
cp .local-living/fixtures/8km/boston-scene-surface-mesh.json .local-living/fixtures/8km-grid8/
LIVING_FIXTURE_DIR=.local-living/fixtures/8km-grid8 LIVING_CAMERA_SCALE=4 LIVING_COARSE_STEP=8 LIVING_INTEGER=1 LIVING_SPARSE=1 LIVING_SHARED_GRID=1 LIVING_REPLACEMENT_EVIDENCE=.local-living/evidence/cycle40-bake.json node scripts/living/bake-replacement.cjs
node scripts/living/compare-coarse.cjs .local-living/fixtures/8km .local-living/fixtures/8km-grid8
node scripts/living/check-hierarchy.cjs .local-living/fixtures/8km-grid8
node --test scripts/living/{clip-triangle,geometry-worker,glb-payload,lbt2-payload,integer-payload,scene-frame,audit-seams}.test.cjs
npx mocha test/core/geo-reference.test.js test/core/ept*.test.js
npx eslint scripts/living/{bake-replacement,compare-coarse}.cjs
npm run lint
npm run dist
node .local-living/check.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_FIXTURE_DIR=.local-living/fixtures/8km-grid8 LIVING_CAMERA_SCALE=4 LIVING_REPLACEMENT=1 LIVING_PER_PARENT=1 LIVING_STARTUP_GEOMETRY=1 LIVING_FORMAT=glb node scripts/living/production-startup.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_FIXTURE_DIR=.local-living/fixtures/8km-grid8 LIVING_CAMERA_SCALE=4 LIVING_REPLACEMENT=1 LIVING_PER_PARENT=1 LIVING_STARTUP_GEOMETRY=1 LIVING_FORMAT=lbt2 node scripts/living/production-startup.cjs
node scripts/living/summarize-replacement.cjs GLB_DIR LBT2_DIR
node scripts/living/check-camera.cjs GLB_DIR LBT2_DIR .local-living/evidence/production-startup-1798619143855 .local-living/evidence/production-startup-1798619183793
```

Use printed directories, run sequentially. Endpoint file required in this session;
omit only elsewhere for local launch fallback. All external traffic blocked,
contexts closed and client disconnected. No paid requests; Google deferred 0/20,
$0. No raw public upload, PR publication, acquisition or original Boston substitution.

Local PR evidence: `.local-living/evidence/production-startup-1798620508159` GLB,
`production-startup-1798620548392` LBT2; raw profile JSON, frame/task samples,
screenshots/capture bounds and sanitized traces. Inspected GLB desktop delayed,
mixed and unloaded PNGs, LBT2 desktop mixed and phone-sized delayed PNGs. Full
uncropped footprint retained through delays/replacement, absent after GLB unload.
`cycle40-{bake,coarse,hierarchy,summary,camera,deltas,request-check,negative-check,
screenshot-review,trace-scan}.json` retain raw checks; 512 actual camera samples
pass, 68 payload requests/profile, four swaps, zero blank region samples/errors.
All delayed captures precede child 3 receipt. Intentional fine-count change rejected.

Parents: 979,351 → 710,335 triangles; **693 parent ranges lose all geometry**,
up to 4 m horizontal error. Coarse gzip GLB 6,928,169 → 4,902,744 B, LBT2
4,509,846 → 3,354,771 B. No promotion; default stays 2 m. Desktop/phone parent
callbacks GLB 2301.9/2394.8 ms, LBT2 1891.1/1828.6; all-child callbacks
6364.3/6580.8 and 5613.6/5566.6 ms. Full-load transfer including timing headers,
excluding shell/worker: 14,063,313 / 11,526,073 B. Both miss budgets.
FPS GLB 57.636/57.503, LBT2 57.442/57.117 over different active windows;
phone LBT2 is 0.041 below retained cycle37. No causal/baseline parity claim.
Active tasks reach 122 ms, attribution unresolved; frame intervals reach 138.9 ms.
Peak sampled heaps 146–154 MB, post-unload 134–144 MB, seven editor geometries,
zero later payload starts in one second. No fixed-memory proof. Presented pixels,
recognition/detail, surveyed accuracy, topology and original Boston/Google parity
remain open. M2 / 8 GiB, actual Metal M2, not midrange; phone-sized is emulation.

Unchanged 2 km GLB control `production-startup-1798620588632`: parent callbacks
374.4/497.6 ms, +28.6/+141.2 versus cycle39; slower observations retained. Existing
assertions pass, zero errors, seven geometries after unload, no later payload
starts. `cycle40-{control-summary,last-good}.json`. Six traces scan clean.
Build 5.14 s, lint same three warnings, 19 benchmark/21 geo tests pass. Failed
initial fixture setup `production-startup-1798620476250` has no samples; missing
local whole-mesh metadata was copied and rerun. No product regression to revert.
Next: audit disappearing features and feature-preserving coarse reduction.

## Cycle 41: restore erased coarse features

Benchmark only; existing licensed fixtures, no acquisition. Restore just the
693 ranges that were nonempty at 2 m and empty at 8 m. Retain every other parent
range and all fine payloads. Output must be a new directory (never overwrite a
retained fixture); choose a new local name on subsequent reproductions.

```sh
node scripts/living/restore-coarse.cjs .local-living/fixtures/8km .local-living/fixtures/8km-grid8 .local-living/fixtures/8km-restored > .local-living/evidence/cycle41-restoration.json
node scripts/living/check-restored.cjs .local-living/fixtures/8km .local-living/fixtures/8km-grid8 .local-living/fixtures/8km-restored
node scripts/living/compare-coarse.cjs .local-living/fixtures/8km .local-living/fixtures/8km-restored
node scripts/living/check-hierarchy.cjs .local-living/fixtures/8km-restored
node --test scripts/living/{clip-triangle,geometry-worker,glb-payload,lbt2-payload,integer-payload,scene-frame,audit-seams}.test.cjs
npx mocha test/core/geo-reference.test.js test/core/ept*.test.js
npx eslint scripts/living/{restore-coarse,check-restored}.cjs
npm run lint
npm run dist
node .local-living/check.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_FIXTURE_DIR=.local-living/fixtures/8km-restored LIVING_CAMERA_SCALE=4 LIVING_REPLACEMENT=1 LIVING_PER_PARENT=1 LIVING_STARTUP_GEOMETRY=1 LIVING_FORMAT=glb node scripts/living/production-startup.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_FIXTURE_DIR=.local-living/fixtures/8km-restored LIVING_CAMERA_SCALE=4 LIVING_REPLACEMENT=1 LIVING_PER_PARENT=1 LIVING_STARTUP_GEOMETRY=1 LIVING_FORMAT=lbt2 node scripts/living/production-startup.cjs
node scripts/living/summarize-replacement.cjs GLB_DIR LBT2_DIR
node scripts/living/check-camera.cjs GLB_DIR LBT2_DIR .local-living/evidence/production-startup-1798619143855 .local-living/evidence/production-startup-1798619183793
```

Use printed directories; browser runs sequentially. Endpoint file required in
this session, optional elsewhere with portable launch fallback. External traffic
blocked; contexts closed/client disconnected. No forced GC, paid usage or upload.

Local PR evidence: GLB `production-startup-1798620768120`, LBT2
`production-startup-1798620810222` under `.local-living/evidence`, raw profile
JSON, frame/task intervals, PNGs/capture bounds and sanitized traces. Inspected
GLB desktop delayed/mixed/unloaded; LBT2 desktop mixed and phone-sized delayed.
Full uncropped footprints retained, fixture absent after unload. No presented
onset/recognition inference. `cycle41-{restoration,restored-check,coarse,hierarchy,
negative-check,summary,camera,deltas,screenshot-review,trace-scan}.json` retain
checks. Restore counts: 407 buildings, 23 land, 254 land-use, 9 water. Independent
checker verifies exact selected range bytes and unchanged fine GLB/LBT2 bytes;
corrupted range count is rejected. Zero newly lost nonempty ranges versus 2 m;
preexisting/partial collapses and topology are not repaired.

Parent triangles 715,952; coarse gzip GLB/LBT2 4,955,727/3,399,836 B. Desktop/phone
parent callbacks 2341/2479 and 1721/1829 ms; all-child 6335/6565 and 5586/5634 ms.
Full payload transfer 14,116,296 / 11,571,138 B including headers, excluding
shell/worker. Both miss budgets. FPS 57.63/57.63 and 57.42/57.33; tasks to 121 ms,
attribution unresolved. Sampled heap 143–154 MB, post-unload 115–144 MB, seven
geometries and zero later payload starts in one second. No fixed memory/parity
claim. Actual Metal M2, M2 / 8 GiB, not midrange; phone-sized is emulation.
Original Boston common-camera bounded app/data remains unavailable; Google
parity deferred and required, ledger 0/20, $0. Default fixture unchanged; no
product changes, public raw data, PR publication or step 1.

Unchanged 2 km GLB control `production-startup-1798620849677`: parent callbacks
354.8/464.1 ms, −19.6/−33.5 versus cycle40; existing assertions pass, zero errors,
seven geometries after unload, zero later payload starts. `cycle41-{control-summary,
last-good}.json`. Camera checker validates 514 samples including retained controls;
six new traces scan clean. Build 6.77 s, repository/new-script lint, 19 benchmark
and 21 geo/EPT tests pass. Next: presented-pixel instrumentation separate from
callbacks; recognition and all remaining acceptance gates stay open.

## Cycle 42: compositor frame evidence

Repeat the cycle41 browser commands with existing `8km-restored` (no rebake).
Then run `node scripts/living/extract-presented.cjs RUN_DIR` for each printed
GLB/LBT2 directory. The replacement harness adds a `living-layer-on` user timing
mark; the offline extractor requires exactly one anchor, writes four JPEG trace
frames around the first draw callback and `presented-frames.json`. Old traces
without that mark are rejected. No new dependencies, traffic or product code.
The callback selects frames to inspect; it never classifies visibility.
Trace timestamps and expected display timestamps are retained separately.
These are compositor observations, not physical display timestamps. Small trace
images establish visible geometry here, not city recognition or useful detail.

Local PR evidence: GLB `.local-living/evidence/production-startup-1798620983840`,
LBT2 `production-startup-1798621022099`. Both contain raw profiles, screenshots,
traces and `*-presented-{0,1,2,3}.jpg`; `cycle42-{summary,camera,screenshot-review,
trace-scan}.json` retain checks. Inspected frame 0/1 for both profiles/formats:
absent then full uncropped footprint. Desktop GLB 2453→2553 ms after layer-on,
LBT2 1658→1746; phone-sized 2372→2455 / 1757→1856. No onset point estimate or
recognition pass. Parent callbacks 2537/2442 ms GLB, 1736/1844 LBT2; all-child
6596/6398 and 5653/5666. Transfer unchanged 14,116,296 / 11,571,138 B. FPS
57.23/57.52 and 57.26/57.17; tasks reach 118 ms, attribution unresolved.
Heap 146–152 MB peak sampled, 125–143 MB after unload; seven editor geometries,
zero payload starts after unload in one second. No fixed-memory/parity pass.
Actual Metal M2, M2 / 8 GiB (not midrange); phone-sized emulation, not phone.
Cold production contexts, 20 Mbps/40 ms, exact cameras, worker decode preserved.
Original Boston bounded app/data/common camera still missing; Google deferred,
0/20, $0. Format approval pending. No public raw uploads or step 1.

Unchanged 2 km GLB control `production-startup-1798621061080`: callbacks
349.8/353.7 ms, −5.0/−110.4 versus cycle41; summary assertions pass, zero errors.
Build 4.02 s, lint, 19 benchmark and 21 geo/EPT tests pass. Product/dependencies
unchanged. Next: recognition/detail assessment using full-resolution captures.

## Cycle 43: layer-relative deadline captures

Benchmark only: `LIVING_DEADLINE_CAPTURES=1` adds full viewport PNGs at the first
opportunity after layer-on +1500/+5000 ms. Each sidecar records before/after
browser-clock bounds, independently of navigation captures. Screenshot overhead
is included; use these runs for visual deadline evidence and retain uninstrumented
controls separately. No crop, camera change, automatic recognition or onset estimate.

```sh
node .local-living/check.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_FIXTURE_DIR=.local-living/fixtures/8km-restored LIVING_CAMERA_SCALE=4 LIVING_REPLACEMENT=1 LIVING_PER_PARENT=1 LIVING_STARTUP_GEOMETRY=1 LIVING_DEADLINE_CAPTURES=1 LIVING_FORMAT=glb node scripts/living/production-startup.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_FIXTURE_DIR=.local-living/fixtures/8km-restored LIVING_CAMERA_SCALE=4 LIVING_REPLACEMENT=1 LIVING_PER_PARENT=1 LIVING_STARTUP_GEOMETRY=1 LIVING_DEADLINE_CAPTURES=1 LIVING_FORMAT=lbt2 node scripts/living/production-startup.cjs
node scripts/living/check-deadlines.cjs GLB_DIR LBT2_DIR
node scripts/living/summarize-replacement.cjs GLB_DIR LBT2_DIR
node scripts/living/check-camera.cjs GLB_DIR LBT2_DIR .local-living/evidence/production-startup-1798619143855 .local-living/evidence/production-startup-1798619183793
```

Use printed directories, sequential runs. Existing cycle41 test/build commands
apply; lint also `scripts/living/check-deadlines.cjs`. The endpoint file is required
here and optional elsewhere; no endpoint is printed. Contexts close/client disconnects.
Checker validates clock anchors, capture ordering, PNG dimensions and hashes;
intentional +1 ms anchor corruption rejected. It never classifies recognition.

Local PR evidence: GLB `.local-living/evidence/production-startup-1798621185492`,
LBT2 `production-startup-1798621225400`. Full-resolution images are
`{desktop,phone-sized}-layer-{1500,5000}.png`, alongside capture sidecars,
raw profile JSON and traces. All eight visually reviewed: no fixture in first
captures (1502–1602 ms intervals); full uncropped ground/water/building footprint
in later captures (5005–5242 ms). Individual nearby detail is not established by
this overview. No recognition time or bytes-to-recognition claimed. Delayed-parent
and full-child GLB desktop images also inspected. Host flag serialization was
added after these runs started; deadline sidecars directly evidence the option.

Cold production editor, exact retained full 8 km camera, 20 Mbps/40 ms, four
worker decodes, delayed child and atomic per-parent replacement unchanged.
Actual GPU ANGLE Metal Apple M2, Chromium 149.0.7827.55, M2 / 8 GiB, not midrange.
Desktop 1280×800 DPR1, phone-sized 390×844 DPR2 same-host emulation, not phone.
Parent callbacks GLB 2445/2463 ms, LBT2 1736/1781; all children 6500/6566 and
5599/5531. Transfer 14,116,296 / 11,571,138 B includes payload timing headers,
excludes shell/worker. Both still miss budgets. FPS 57.55/57.45 and 57.11/57.01;
active tasks reach 129 ms, attribution unresolved. Peak sampled heaps 144–146 MB,
after unload 133–145 MB; seven geometries and zero later payload starts in one
second. No fixed-memory, task, recognition/detail or baseline parity pass.

68 payloads/profile, four swaps, zero errors/blank regional samples; summary,
camera and deadline checks pass. `cycle43-{summary,camera,deadlines,deltas,
screenshot-review,negative-check,trace-scan,gpu}.json` retain evidence.
Six traces scan clean. Versus cycle42 parents −92/+21 ms GLB, 0/−63 LBT2;
FPS +0.323/−0.069 and −0.146/−0.159. Slower observations retained; single samples
and added capture overhead prevent causal or parity claims.
Unchanged 2 km GLB `production-startup-1798621268328`: 347.3/354.5 ms parents,
−2.5/+0.8 versus cycle42, summary assertions pass. `cycle43-{control-summary,
last-good}.json`. Production build 4.68 s, lint same three warnings, 19 benchmark
and 21 geo/EPT tests pass. No product change or regression to revert.
Original Boston requires bounded original app/data and common camera; retired
approaches not retried. Google deferred, ledger unchanged 0/20, $0. No public
raw upload or PR publication. Next: attribute retained long tasks; recognition
and nearby detail need a separately declared common close-view camera path.

## Cycle 44: CPU sampling of active long tasks

Optional `LIVING_CPU_PROFILE=1` records main-thread 1 ms statistical CPU samples.
Default benchmark behavior is unchanged. Profiler overhead is included; these are
attribution diagnostics, not replacement timing controls. Local URL paths only
are retained in CPU call frames. No external traffic, acquisition or paid requests.

```sh
node .local-living/check.cjs
npm run dist
npm run lint
node --test scripts/living/attribute-tasks.test.cjs
npx eslint scripts/living/{production-startup,attribute-tasks,attribute-tasks.test}.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_FIXTURE_DIR=.local-living/fixtures/8km-restored LIVING_CAMERA_SCALE=4 LIVING_REPLACEMENT=1 LIVING_PER_PARENT=1 LIVING_STARTUP_GEOMETRY=1 LIVING_CPU_PROFILE=1 LIVING_FORMAT=glb node scripts/living/production-startup.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_FIXTURE_DIR=.local-living/fixtures/8km-restored LIVING_CAMERA_SCALE=4 LIVING_REPLACEMENT=1 LIVING_PER_PARENT=1 LIVING_STARTUP_GEOMETRY=1 LIVING_CPU_PROFILE=1 LIVING_FORMAT=lbt2 node scripts/living/production-startup.cjs
node scripts/living/attribute-tasks.cjs GLB_DIR
node scripts/living/attribute-tasks.cjs LBT2_DIR
node scripts/living/summarize-replacement.cjs GLB_DIR LBT2_DIR
node scripts/living/check-camera.cjs GLB_DIR LBT2_DIR .local-living/evidence/production-startup-1798619143855 .local-living/evidence/production-startup-1798619183793
```

Use the printed directories, sequential runs. Endpoint file required here,
optional elsewhere with local launch fallback. Contexts closed/client disconnected.
The offline analyzer joins CPU sample timestamps to the explicit trace layer-on
anchor and observed tasks starting during layer activity. It rejects ambiguous or
mismatched anchors and profiles that do not bracket the anchor. Inclusive counts
are overlapping stack samples, never summed as elapsed time. Full stacks and all
inclusive counts remain in `task-attribution.json`; sampled work is not causal proof.

Local PR evidence: `.local-living/evidence/production-startup-1798621424599` GLB,
`production-startup-1798621464613` LBT2, with `{desktop,phone-sized}-cpu.json`,
raw profiles, traces, screenshots and attribution reports. In 18 of 22 active
long tasks, 84–96% of samples descend through `_updateLegitSnapshotAndCue` →
SituationSensor.update, with triangle-intersection work. Current-build source-map
positions/hashes are retained in `cycle44-source-attribution.json`; the update
maps to `src/editor/lib/nav-experimental/situationSensor.js:119`, delegated from
`ExperimentalControls.js:1483`. Four other tasks have rendering stacks. Sensor
work remains enabled. No product modification or claim that every millisecond
is explained. Worker decode does not eliminate main-thread rendering/probe costs.

Parent callbacks GLB 2330/2373 ms, LBT2 1761/1754 desktop/phone-sized; all children
6581/6351 and 5638/5669 ms. Payload bytes 14,116,296 / 11,571,138 unchanged.
FPS 57.250/57.595 and 57.130/56.977; tasks to 122 ms. Peak sampled heap
145–179 MB, post-unload 137–176 MB; seven geometries and zero later payload starts
in one second. Both timing/transfer budgets still missed; recognition, detail,
fixed memory, task and baseline parity gates remain open. Profiler overhead and
single observations prevent causal timing comparisons. Slower values retained.

Inspected GLB `desktop-delayed.png`, `desktop-unloaded.png` and LBT2
`phone-sized-delayed.png`: full uncropped footprint during delayed replacement,
absent after GLB unload. Camera/replacement checks pass, 68 payloads/profile,
four swaps, zero page errors/blank regional samples. Raw checks in cycle44 summary,
camera, deltas, screenshot-review and trace-scan JSON. Eight CPU/trace files scan
clean. Actual Metal M2 / 8 GiB, Chromium 149.0.7827.55, not midrange; phone-sized
390×844 DPR2 emulation, not a physical phone. Desktop 1280×800 DPR1.

Uninstrumented unchanged 2 km GLB control `production-startup-1798621513901`:
455.2/475.1 ms parent callbacks, +107.9/+120.6 versus cycle43. Assertions pass;
zero errors, seven geometries after unload, no later payload starts. See
cycle44-control-summary/last-good. Build 4.87 s, repository lint (same three
warnings), script lint, 21 benchmark and 21 geo/EPT tests pass. Product/dependencies
unchanged versus c6b93c43. Original Boston bounded app/data/common camera still
missing, Google deferred (0/20, $0); neither parity is passed. No public raw data,
PR publication, Git writes or step 1. Next: isolate probe cost in a benchmark-only
diagnostic while retaining normal-editor controls; keep task gate open.

## Cycle 45: fixture raycast cost isolation

Benchmark-only `LIVING_SKIP_FIXTURE_RAYCASTS=1` makes only newly created fixture
meshes' raycast methods count calls without testing triangles. Rendering, geometry,
workers, camera and normal editor sensor remain unchanged. This removes fixture
hit-test semantics: diagnostic results never pass production task/navigation gates.
Default is off; profiles and summaries explicitly record the intervention.
No product changes, acquisition, Google traffic or original Boston substitution.

```sh
node .local-living/check.cjs
npm run dist
npm run lint
node --test scripts/living/{clip-triangle,geometry-worker,glb-payload,lbt2-payload,integer-payload,scene-frame,audit-seams,attribute-tasks}.test.cjs
npx mocha test/core/geo-reference.test.js test/core/ept*.test.js
npx eslint scripts/living/{production-startup,replacement-browser,summarize-replacement,compare-raycasts}.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_FIXTURE_DIR=.local-living/fixtures/8km-restored LIVING_CAMERA_SCALE=4 LIVING_REPLACEMENT=1 LIVING_PER_PARENT=1 LIVING_STARTUP_GEOMETRY=1 LIVING_CPU_PROFILE=1 LIVING_SKIP_FIXTURE_RAYCASTS=1 LIVING_FORMAT=glb node scripts/living/production-startup.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_FIXTURE_DIR=.local-living/fixtures/8km-restored LIVING_CAMERA_SCALE=4 LIVING_REPLACEMENT=1 LIVING_PER_PARENT=1 LIVING_STARTUP_GEOMETRY=1 LIVING_CPU_PROFILE=1 LIVING_SKIP_FIXTURE_RAYCASTS=1 LIVING_FORMAT=lbt2 node scripts/living/production-startup.cjs
```

Then repeat both browser commands with `LIVING_SKIP_FIXTURE_RAYCASTS=0` for
normal controls. Run sequentially and use printed directories:

```sh
node scripts/living/compare-raycasts.cjs DIAGNOSTIC_GLB DIAGNOSTIC_LBT2 NORMAL_GLB NORMAL_LBT2
node scripts/living/summarize-replacement.cjs DIAGNOSTIC_GLB DIAGNOSTIC_LBT2 NORMAL_GLB NORMAL_LBT2
node scripts/living/attribute-tasks.cjs RUN_DIR
```

Endpoint file is required in this session; optional elsewhere with launch fallback.
All external requests blocked, contexts closed/client disconnected, no raw upload.
Paired checker verifies camera policy, profiling mode, payload paths/transfer,
zero page errors and that only diagnostic runs count skipped calls. Existing
camera checker separately verifies actual sampled poses against retained controls.

Local PR evidence: diagnostic GLB `production-startup-1798621660595`, LBT2
`production-startup-1798621695000`; normal GLB `production-startup-1798621735118`,
LBT2 `production-startup-1798621768384` under `.local-living/evidence`.
All contain raw JSON, PNGs, CPU profiles and traces. Inspected diagnostic GLB
`desktop-delayed.png` (full footprint), `desktop-unloaded.png` (absent), LBT2
`phone-sized-delayed.png` (full footprint). No recognition/onset inferred.
Hashes in cycle45-screenshot-review; camera, control-camera, comparison, summary,
control-summary, last-good, negative-check and trace-scan JSON retain checks.
Wrong intervention order is rejected; 16 CPU/trace files scan clean.

Diagnostic GLB parent callbacks 2424/2349 ms, LBT2 1748/1879; children 6543/6322
and 5366/5517 desktop/phone. FPS 60.098/60.194 and 60.112/60.240; one active
task per profile: 131/93 and 99/96 ms. Calls skipped 486/512 and 482/458.
Remaining sampled stacks include bounding-sphere/render work; no task gate pass.
Normal controls: parents 2325/2324 and 1781/1759 ms, children 6374/6625 and
5585/5673; FPS 57.280/57.557 and 57.180/57.280. Active task counts 6/6 and 5/5,
max 113/121 and 121/118 ms. Single sequential samples, profiler overhead included.
Versus cycle44 normal parent deltas −5/−48.8 and +20.6/+5.1 ms; FPS
+0.029/−0.038 and +0.050/+0.303. Slower results retained, no causality/parity claim.
Payload transfers unchanged 14,116,296 / 11,571,138 B; both miss budgets.
Diagnostic sampled heap peaks 144–146 MB, post-unload 126–143 MB; no fixed bound.
All eight profiles: four regional swaps, zero blank samples/page errors, seven
geometries after unload, zero later payload starts in one second. Actual Metal
Apple M2 / 8 GiB, not midrange; phone-sized is emulation, not physical phone.
Google deferred 0/20, $0; original Boston data/common camera still missing.
Build 4.87 s, lint with existing warnings, 21 benchmark and 21 geo tests pass.

## Cycle 46: worker bounding spheres

Benchmark-only `LIVING_WORKER_BOUNDS=1` computes Three's box-center sphere in
its existing decode worker and supplies it to the fixture BufferGeometry. Default
off; geometry bytes, materials, camera and feature ranges unchanged. The test
compares exact center/radius against installed Three for all 68 restored tiles,
and checks the bundled worker reply. This does not modify product code.

```sh
node .local-living/check.cjs
npm run dist
npm run lint
node --test scripts/living/{clip-triangle,geometry-worker,glb-payload,lbt2-payload,integer-payload,scene-frame,audit-seams,attribute-tasks}.test.cjs
npx mocha test/core/geo-reference.test.js test/core/ept*.test.js
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_FIXTURE_DIR=.local-living/fixtures/8km-restored LIVING_CAMERA_SCALE=4 LIVING_REPLACEMENT=1 LIVING_PER_PARENT=1 LIVING_STARTUP_GEOMETRY=1 LIVING_CPU_PROFILE=1 LIVING_SKIP_FIXTURE_RAYCASTS=1 LIVING_WORKER_BOUNDS=1 LIVING_FORMAT=glb node scripts/living/production-startup.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_FIXTURE_DIR=.local-living/fixtures/8km-restored LIVING_CAMERA_SCALE=4 LIVING_REPLACEMENT=1 LIVING_PER_PARENT=1 LIVING_STARTUP_GEOMETRY=1 LIVING_CPU_PROFILE=1 LIVING_SKIP_FIXTURE_RAYCASTS=1 LIVING_WORKER_BOUNDS=1 LIVING_FORMAT=lbt2 node scripts/living/production-startup.cjs
```

Repeat both commands with `LIVING_SKIP_FIXTURE_RAYCASTS=0` to retain navigation
hit testing. All runs sequential. Use printed directories in:

```sh
node scripts/living/summarize-replacement.cjs RUN_DIR
node scripts/living/attribute-tasks.cjs RUN_DIR
node scripts/living/compare-bounds.cjs WORKER_GLB WORKER_LBT2 CONTROL_GLB CONTROL_LBT2
```

Controls must have identical raycast/profiling/camera/fixture settings and bounds
off; cycle45 retained controls qualify. Checker asserts payload transfer/path
equality and zero page errors. Reversed intervention order is rejected. Endpoint
file required here, optional elsewhere with local launch fallback. All external
traffic blocked; contexts closed and browser disconnected. No raw public upload.

Local PR evidence: diagnostic GLB `production-startup-1798621909971`, LBT2
`production-startup-1798621949685` under `.local-living/evidence`, with raw JSON,
PNG screenshots, CPU profiles and traces. GLB parent callbacks 2375/2293 ms,
LBT2 1669/1748; children 6385/6320 and 5316/5423 desktop/phone-sized. No active
>50 ms tasks in these four diagnostic observations; FPS 60.21–60.23. Hit testing
is omitted, so this does not pass production task/navigation gates. Peak sampled
heap 145–165 MB, post-unload 114–122 MB; no fixed-memory proof. Full payload
transfer unchanged 14,116,296 / 11,571,138 B, excluding shell/worker. Both still
miss timing/transfer targets. Single sequential observations with CPU overhead,
not causal timing or parity proof. Screenshot review retains full footprint under
delayed children and absence after unload; no onset/recognition inferred.

Actual GPU ANGLE Metal Apple M2, Chromium 149.0.7827.55, M2 / 8 GiB, not midrange.
Desktop 1280×800 DPR1, phone-sized 390×844 DPR2 is same-host emulation, not phone.
Original Boston bounded app/data/common camera missing; Google deferred 0/20,
$0. No acquisition, original Boston substitution, product implementation or step 1.

Normal-hit-test worker-bounds GLB `production-startup-1798622002382`, LBT2
`production-startup-1798622043413`: parents 2292/2345 and 1686/1835 ms, children
6302/6340 and 5531/5545. FPS 58.048/58.040 and 57.854/57.830. Three >50 ms
tasks/profile, maxima 96/98 and 103/102 ms; LBT2 desktop also reports a 50 ms
entry. Remaining sampled stacks include navigation triangle intersection.
Normal peak sampled heaps 147–156 MB; after unload 116–145 MB. All eight
profiles: 68 payloads, four swaps, zero errors/blank regional samples, seven
geometries after unload, no subsequent payload starts in one second. No fixed
memory, task, recognition/detail or baseline parity pass.

Versus cycle45 normal controls, parent deltas −33/+21 ms GLB, −96/+76 LBT2;
FPS +0.768/+0.483 and +0.674/+0.549. Slower observations retained. No causal
interpretation. `cycle46-{summary,control-summary,bounds-comparison,normal-comparison,
camera,control-camera,last-good,screenshot-review,trace-scan}.json` record checks;
`cycle46-negative-check.txt` records expected wrong-order rejection. Sixteen
CPU/trace files scan clean. Build 4.11 s, lint with three existing warnings,
22 benchmark and 21 geo/EPT tests pass. Product/dependencies unchanged versus
c6b93c43. Next: declare a shared close-view path for useful-detail observations,
retaining the overview control. No PR publication, Git writes, paid usage or step 1.

## Cycle 47: supplemental common close view

`LIVING_CLOSE_VIEW=1` adds a fixed nearby-detail observation after the existing
full-overview child hold: overview until swap + 2500 ms, then [-600,800,600]
looking at origin for 2500 ms, then restore overview and unload. Far plane stays
200000. Default off. Both formats use identical actual pose/projection per
profile. This is a subset view, never substituted for the uncropped full-footprint
control. Entire bounded payload remains loaded; no demand-streaming claim.

```sh
node .local-living/check.cjs
npm run dist
npm run lint
node --test scripts/living/{clip-triangle,geometry-worker,glb-payload,lbt2-payload,integer-payload,scene-frame,audit-seams,attribute-tasks}.test.cjs
npx mocha test/core/geo-reference.test.js test/core/ept*.test.js
npx eslint scripts/living/{production-startup,replacement-browser,check-close-view}.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_FIXTURE_DIR=.local-living/fixtures/8km-restored LIVING_CAMERA_SCALE=4 LIVING_REPLACEMENT=1 LIVING_PER_PARENT=1 LIVING_STARTUP_GEOMETRY=1 LIVING_CPU_PROFILE=1 LIVING_WORKER_BOUNDS=1 LIVING_CLOSE_VIEW=1 LIVING_FORMAT=glb node scripts/living/production-startup.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_FIXTURE_DIR=.local-living/fixtures/8km-restored LIVING_CAMERA_SCALE=4 LIVING_REPLACEMENT=1 LIVING_PER_PARENT=1 LIVING_STARTUP_GEOMETRY=1 LIVING_CPU_PROFILE=1 LIVING_WORKER_BOUNDS=1 LIVING_CLOSE_VIEW=1 LIVING_FORMAT=lbt2 node scripts/living/production-startup.cjs
node scripts/living/check-close-view.cjs GLB_DIR LBT2_DIR
node scripts/living/summarize-replacement.cjs GLB_DIR LBT2_DIR
node scripts/living/attribute-tasks.cjs GLB_DIR
node scripts/living/attribute-tasks.cjs LBT2_DIR
```

Wait for each browser process to exit before starting another or reading its
results. Endpoint file required here, optional elsewhere with launch fallback.
Contexts closed and client disconnected; all external traffic blocked.

Local PR evidence: `.local-living/evidence/production-startup-1798622196673` GLB,
`production-startup-1798622282740` LBT2. Raw JSON, CPU profiles, traces and full
viewport PNGs retained. `{desktop,phone-sized}-close.png` and matching capture
sidecars show individual building masses/footprints, street-shaped gaps, park
and water surfaces. No roof/facade accuracy or five-second detail pass inferred.
GLB close captures 9203–9290 / 9193–9292 ms, LBT2 8303–8401 / 8406–8505 ms
from layer-on. Actual pose, PNG dimensions/hashes and capture interval checks
pass; wrong host flag rejected. Overview retains full footprint under delayed
children; inspected GLB unload image shows fixture absent.

Parent callbacks GLB 2358.5/2344.8 ms, LBT2 1687.0/1687.1; children
6349.9/6338.6 and 5442.0/5551.8. Transfer 14,116,296 / 11,571,138 B including
payload timing headers, excluding shell/worker. Both miss budgets. FPS across
combined overview/close sequence 58.274/58.496 and 58.351/57.984; frame p95
18.7–19 ms, maxima to 119.4 ms. Three >50 ms tasks/profile, maxima 101/98 and
97/102 ms (also one 50 ms LBT2 phone entry). Normal hit testing enabled. Peak
sampled heap 148–157 MB; after unload 133–138 MB. Seven geometries and zero
later payload starts during one second. No task/fixed-memory/parity pass.
Four swaps, 68 payloads/profile, zero errors/blank regional samples.

Actual ANGLE Metal Apple M2, Chromium 149.0.7827.55; M2 / 8 GiB, not midrange.
Desktop 1280×800 DPR1, phone-sized 390×844 DPR2 same-host emulation, not phone.
Retained cycle46 normal overview controls: parent deltas +66.8/−0.2 ms GLB,
+1.4/−148.1 LBT2. Slower results retained; single sequential observations with
CPU profiling are not causal comparisons. Combined FPS is not compared against
an overview-only control. cycle47-{summary,close,last-good,screenshot-review,
trace-scan,negative-check,exclusions}.json preserve evidence. Eight accepted
CPU/trace files scan clean. Excluded LBT2 -1798622236159 overlapped a prematurely
started failed control -1798622266447; retained privately, not used in results.
Sequential LBT2 rerun above replaces it. Process inventory denied, not retried.

Build 5.15 s, repository lint three existing warnings, script lint, 22 benchmark
and 21 geo/EPT tests pass. Product/dependencies unchanged. Google deferred 0/20,
$0; original Boston bounded app/data/common camera still missing. No PR published,
raw uploads, Git writes or step 1. Next: measure a separately declared close-view
five-second deadline without confusing post-load quality with onset; retain
this overview and close sequence as controls.

## Cycle 48: fixed close-start deadline observation

`LIVING_CLOSE_START=1` sets the same [-600,800,600] close camera from layer-on,
far 200000 at scale 4. Requires fixed replacement and deadline captures; cannot
combine with post-load close mode. Default off. This is a supplemental local
subset experiment; cycle46 overview and cycle47 post-load close controls remain
unchanged. No full-footprint or demand-streaming claim. No image cropping.

Run sequentially, waiting for each command to exit:

```sh
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_FIXTURE_DIR=.local-living/fixtures/8km-restored LIVING_CAMERA_SCALE=4 LIVING_REPLACEMENT=1 LIVING_PER_PARENT=1 LIVING_STARTUP_GEOMETRY=1 LIVING_CPU_PROFILE=1 LIVING_WORKER_BOUNDS=1 LIVING_CLOSE_START=1 LIVING_DEADLINE_CAPTURES=1 LIVING_FORMAT=glb node scripts/living/production-startup.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_FIXTURE_DIR=.local-living/fixtures/8km-restored LIVING_CAMERA_SCALE=4 LIVING_REPLACEMENT=1 LIVING_PER_PARENT=1 LIVING_STARTUP_GEOMETRY=1 LIVING_CPU_PROFILE=1 LIVING_WORKER_BOUNDS=1 LIVING_CLOSE_START=1 LIVING_DEADLINE_CAPTURES=1 LIVING_FORMAT=lbt2 node scripts/living/production-startup.cjs
node scripts/living/check-close-start.cjs GLB_DIR LBT2_DIR
node scripts/living/check-deadlines.cjs GLB_DIR LBT2_DIR
node scripts/living/attribute-tasks.cjs GLB_DIR
node scripts/living/attribute-tasks.cjs LBT2_DIR
```

Local PR evidence: `.local-living/evidence/production-startup-1798622454584`
GLB, `production-startup-1798622494686` LBT2. Screenshot paths in each:
`{desktop,phone-sized}-layer-{1500,5000}.png`, with capture sidecars, raw JSON,
CPU profiles and traces. Actual ANGLE Metal Apple M2, Chromium 149.0.7827.55;
M2 / 8 GiB, not midrange. Desktop 1280×800 DPR1; phone-sized 390×844 DPR2
same-host emulation, not phone. Cold production shell, 20 Mbps/40 ms, child 3
2500 ms delay, normal hit testing, worker bounds. All external traffic blocked;
contexts closed/client disconnected. No paid traffic, raw publication or Git writes.

All four 1.5-second captures blank (1505–1614 ms). All four five-second captures
show individual building masses/footprints, street gaps and park/water surfaces:
GLB 5016–5194 / 5015–5188 ms, LBT2 5017–5127 / 5016–5170 ms. These capture
intervals do not prove useful detail <=5s or exact onset. Same actual camera per
profile verified; entire viewport retained. 42/52 desktop/phone children have
no draw callback in the close frustum. Full-overview summarizer correctly rejects
its all-children-firstDraw assertion; unchanged, not waived. Close checker verifies
all tiles prepared, four swaps and logical regional coverage, not presented coverage.

First geometry callbacks GLB 2431/2306 ms, LBT2 1692/1672; parent complete
2432/2306 and 1693/1673 ms. Swap 6551/6482 and 5501/5581 ms. Payload transfer
14,116,296 / 11,571,138 B including headers, excluding shell/worker; matches
cycle47 paths/bytes. Completed payload responses at 5s total GLB 10,500,104 /
10,533,248 B, LBT2 10,204,927 / 10,204,927 B; excludes in-flight bytes and is
not bytes-to-recognition. FPS 57.253/57.518 and 57.365/56.751; p95 18.5–18.6 ms,
max 136.6 ms. Active tasks GLB 4/5 (max 118/114 ms), LBT2 4/4 (114/118 ms).
Peak sampled heaps 143–175 MB; after unload 131–172 MB, seven geometries and
zero later payload starts in one second. No task/fixed-memory/parity pass.

Versus cycle47 parent deltas +73.6/−38.4 ms GLB, +5.7/−14.5 LBT2. Different
camera path/capture overhead, descriptive only; FPS not compared. Slower retained.
`cycle48-{close-start,deadlines,last-good,screenshot-review,trace-scan,negative-check}.json`
retain evidence; eight CPU/trace files scan clean. Wrong prior-run flag rejected.
Default-off 2 km GLB `production-startup-1798622540531` passes unchanged replacement
assertions: parent 477.1/498.6 ms (+21.9/+23.5 versus cycle44 same control), zero
errors, seven geometries after unload, zero later payload starts. No regression
in default camera behavior or product source; timing variation retained.

Build 4.15 s, repository lint three existing warnings, script lint, 22 benchmark
and 21 geo/EPT tests pass. Original Boston needs original bounded app/data including
height/shore/metadata and common camera; whole-far preload prevents an equivalent
filtered visit. Retired routes not retried. Google deferred 0/20, $0. No format
approval or step 1. Next: bounded visible-detail onset observations before and
around five seconds while retaining overview and post-load close controls.

## Cycle 49: bounded close-view appearance

Add `LIVING_ONSET_CAPTURES=1` to each cycle48 production command above. Run GLB,
then LBT2 sequentially; wait for each process to exit. This optional close-start
mode captures at 1500, 3000, 4000, 4700 and 5000 ms from layer-on. It rejects
use without fixed close-start mode. Default schedule remains 1500/5000.
`check-deadlines.cjs` validates the declared schedule, timestamps, dimensions and
hashes; `check-close-start.cjs` checks the common actual camera and replacement.
Previous cycle48 evidence passes the updated offline checker unchanged.

Local PR evidence (not published): `.local-living/evidence/production-startup-1798622683513`
GLB and `production-startup-1798622721929` LBT2. Each contains raw profile JSON,
PNG screenshots and capture sidecars, CPU profiles and traces. Screenshot names:
`{desktop,phone-sized}-layer-{1500,3000,4000,4700,5000}.png`.

```sh
node scripts/living/check-close-start.cjs .local-living/evidence/production-startup-1798622683513 .local-living/evidence/production-startup-1798622721929
node scripts/living/check-deadlines.cjs .local-living/evidence/production-startup-1798622683513 .local-living/evidence/production-startup-1798622721929
```

Actual ANGLE Metal Apple M2, Chromium 149.0.7827.55, M2 / 8 GiB, not midrange.
Desktop 1280×800 DPR1; phone-sized 390×844 DPR2 is emulation, not physical phone.
Cold production editor, 20 Mbps/40 ms, existing 8 km restored fixture, normal
hit testing, worker bounds, delayed child 3, same close camera as cycle48.
All external traffic blocked, contexts closed and browser client disconnected.

Visually reviewed 1500/3000 captures in all four runs: fixture absent first,
building masses, street-shaped gaps, park/water visible second. Three-second
capture intervals GLB 3002–3172 / 3030–3222 ms; LBT2 3004–3174 / 3010–3219 ms.
This establishes local visible detail before five seconds in these observations,
not exact first-pixel onset, full coverage, accurate roofs/facades or the complete
useful-detail acceptance gate. The 8 km overview controls remain separate.
Capture overhead is included; do not infer that screenshots improve performance.

First geometry callbacks GLB 2411/2290, LBT2 1679/1686 ms; swaps 6438/6385 and
5605/5546 ms. Payload transfer unchanged 14,116,296 / 11,571,138 B including
headers, excluding shell/worker. Both still exceed total budget. FPS 57.448/57.460
and 57.129/56.413; frame p95 18.5–18.8 ms, maximum 136.1 ms. Active tasks 4/5
and 4/4, maxima 114/109 and 115/120 ms. Peak sampled heap 145–155 MB, post-unload
130–142 MB. Seven geometries remain, no later payload starts during one second.
No fixed-memory or task pass. Four swaps, 68 payloads, zero errors per profile.

`cycle49-{close-start,deadlines,screenshot-review,last-good,trace-scan}.json`
retain measurements and checks. Eight CPU/trace files scan clean. Payload paths
and transfer match cycle48; parent callback deltas −20.7/−15.7 GLB, −12.8/+14.1
LBT2 ms. LBT2 phone FPS fell from 56.751 to 56.413; slower retained. Single runs
and additional captures preclude causal claims. Invalid option rejected before
browser connection. Build 4.56 s; lint three existing warnings; changed-script
lint, 22 benchmark and 21 geo/EPT tests pass. Product/dependencies unchanged.
Original Boston bounded original app/data/common camera missing; Google deferred,
ledger unchanged 0/20, $0. No format approval, PR publication or step 1.
Next: isolate remaining navigation ray-intersection cost while preserving hit
results in benchmark-only experiments; retain normal overview controls.

## Cycle 50: worker boxes with normal hit testing

Benchmark-only `LIVING_WORKER_BOXES=1` supplies the decoded geometry's exact
axis-aligned box to Three's existing Mesh.raycast broad phase. Requires worker
bounds and normal hit testing; default off. No custom raycast, omitted hit tests,
geometry change or product code. Tests compare exact bounds on all 68 restored
tiles and identical distance/face/point results for 272 deterministic rays,
including misses and translated meshes. These finite samples are not exhaustive
navigation correctness proof.

Run sequentially from repository root, waiting for each process to exit:

```sh
node .local-living/check.cjs
npm run dist
npm run lint
node --test scripts/living/{clip-triangle,geometry-worker,glb-payload,lbt2-payload,integer-payload,scene-frame,audit-seams,attribute-tasks}.test.cjs
npx mocha test/core/geo-reference.test.js test/core/ept*.test.js
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_FIXTURE_DIR=.local-living/fixtures/8km-restored LIVING_CAMERA_SCALE=4 LIVING_REPLACEMENT=1 LIVING_PER_PARENT=1 LIVING_STARTUP_GEOMETRY=1 LIVING_CPU_PROFILE=1 LIVING_WORKER_BOUNDS=1 LIVING_WORKER_BOXES=1 LIVING_FORMAT=glb node scripts/living/production-startup.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_FIXTURE_DIR=.local-living/fixtures/8km-restored LIVING_CAMERA_SCALE=4 LIVING_REPLACEMENT=1 LIVING_PER_PARENT=1 LIVING_STARTUP_GEOMETRY=1 LIVING_CPU_PROFILE=1 LIVING_WORKER_BOUNDS=1 LIVING_WORKER_BOXES=1 LIVING_FORMAT=lbt2 node scripts/living/production-startup.cjs
node scripts/living/summarize-replacement.cjs GLB_DIR LBT2_DIR
node scripts/living/compare-boxes.cjs GLB_DIR LBT2_DIR .local-living/evidence/production-startup-1798622002382 .local-living/evidence/production-startup-1798622043413
```

Endpoint optional elsewhere with local launch fallback; this session uses only
the supplied isolated browser. All external traffic blocked; contexts closed and
client disconnected. Controls are retained cycle46 normal-hit-test runs with
worker spheres, identical full overview camera and profiler settings. Comparison
checks actual poses, identical payload paths/transfer, zero page errors and the
intervention flags. Reversed/absent intervention rejected. No paid traffic.

Local PR evidence (not published): GLB
`.local-living/evidence/production-startup-1798622888823`, LBT2
`.local-living/evidence/production-startup-1798622927229`. Each retains raw
profile JSON, PNG screenshots, CPU profiles and traces. Inspected GLB
`desktop-delayed.png`, `desktop-unloaded.png` and LBT2 `phone-sized-delayed.png`:
full footprint during delay, absent after unload. Hashes/dimensions in
`cycle50-screenshot-review.json`; eight CPU/trace files scan clean.
`cycle50-{summary,comparison,last-good,trace-scan}.json` retain measurements.

Actual ANGLE Metal Apple M2, Chromium 149.0.7827.55; M2 / 8 GiB, not midrange.
Desktop 1280×800 DPR1; phone-sized 390×844 DPR2 same-host emulation, not phone.
Cold production editor, 20 Mbps/40 ms, same full 8 km camera, delayed child 3,
normal hit testing, worker bounds and CPU profiling. Parents GLB 2449/2340 ms,
LBT2 1691/1692; child callbacks 6521/6351 and 5469/5587. Transfer unchanged
14,116,296 / 11,571,138 B including payload timing headers, excluding shell/worker.
FPS 57.959/58.358 and 57.647/58.024; p95 18.7–19.1 ms, maximum 119.9 ms.
Three >50 ms tasks/profile, maxima 99/94 and 103/98 ms, plus GLB desktop 50 ms.
No task pass. Peak sampled heaps 145–152 MB, post-unload 125–145 MB: no fixed
memory proof. Four swaps, 68 payloads/profile, zero errors/blank region samples,
seven geometries after unload, no later payload starts in one second.

Compared to cycle46 normal controls, parent deltas +157.1/−5.1 ms GLB,
+5.2/−143.6 LBT2; FPS deltas −0.089/+0.318 and −0.207/+0.194. Slower retained.
Single sequential profiled runs are not causal evidence. No first-pixel,
recognition/detail onset or original Boston/Google parity pass. Original Boston
still needs bounded original app/data (height/shore/metadata) and a common camera;
whole-far preload/eviction exclusion prevents an equivalent filtered visit.
Retired routes not retried. Google deferred, ledger unchanged 0/20, $0.

Build 3.99 s, repository lint three existing warnings, changed-script lint,
22 benchmark and 21 geo/EPT tests pass. One comparison failure corrected:
cycle46 predates default-off close-camera flags; checker explicitly requires
both false/absent and still compares actual sampled poses. No assertions on
performance relaxed. Product/dependencies unchanged versus c6b93c43. No Git
writes, PR publication, raw uploads or step 1. Next: audit coarse payload
contributions against budgets without removing feature coverage.

## Cycle 51: coarse payload budget audit

`audit-payload-budget.cjs FIXTURE_DIR GLB_RUN LBT2_RUN` reads existing files
only. It compares every coarse response's compressed and decoded length against
the local payload, requires identical GLB/LBT2 feature ranges, and records hashes,
raw metadata/geometry sizes, standalone gzip sizes and per-parent browser stages.
Standalone gzip components are not additive contributions to a combined stream.
No feature IDs, geometry, fixture, decoder or product behavior is changed.

Use the cycle50 sequential browser commands above for fresh controls, then:

```sh
node scripts/living/audit-payload-budget.cjs .local-living/fixtures/8km-restored GLB_RUN LBT2_RUN > .local-living/evidence/cycle51-budget.json
node scripts/living/summarize-replacement.cjs GLB_RUN LBT2_RUN > .local-living/evidence/cycle51-summary.json
```

Four parents: GLB 4,955,727 B gzip, LBT2 3,399,836 B. Their raw geometry is
17,182,848 B in each format, metadata 11,227,232 / 11,219,896 B. Separately
gzipped geometry totals 3,394,646 / 1,842,556 B; separately gzipped feature
ranges total 1,548,758 B in either format. Those identities must be retained.
The shared-link 20 Mbps serialization calculation is 1982 / 1360 ms for parent
bodies alone; it excludes latency, headers, decoding and rendering and is not
proof of CDP aggregate shaping or recognizable coverage. No metric is substituted.
A one-byte response mismatch is rejected by the audit. Raw retained control
accounting: `.local-living/evidence/cycle51-budget-control.json`.

Fresh local PR evidence (not published): GLB
`.local-living/evidence/production-startup-1798623101339`, LBT2
`.local-living/evidence/production-startup-1798623146466`. Raw profile JSON,
`{desktop,phone-sized}-{delayed,unloaded}.png`, CPU profiles and traces retained.
Same full overview camera, 20 Mbps/40 ms, workers, normal hit testing, boxes and
child 3 delayed 2500 ms as cycle50; exact host settings, sampled poses and payload
paths/bytes match. Browser ANGLE Metal Apple M2 / 8 GiB, not midrange; desktop
1280×800 DPR1 and phone-sized 390×844 DPR2 same-host emulation, not phone.

Parents GLB 2296/2362 ms, LBT2 1783/1747; children 6371/6374 and 5526/5623.
FPS 58.399/58.029 and 57.684/57.900; p95 18.5–19.2 ms, maximum 120.8 ms.
Active >50 ms tasks 3/3 and 4/3, maxima 97/97 and 104/99 ms. Full payload
transfer unchanged 14,116,296 / 11,571,138 B including timing headers, excluding
shell/worker. Peak sampled heap 151–179 MB, post-unload 131–177 MB. Seven
geometries, zero later payload starts in one second. Four swaps, 68 payloads,
zero errors/blank regional samples per profile. No fixed-memory/task/parity pass.
Inspected GLB desktop delayed/unloaded and LBT2 phone delayed PNGs: full footprint
under delay, absent after unload. No first-pixel/recognition onset inferred.

Versus cycle50 parents −153/+22.3 ms GLB, +92.1/+55.7 LBT2; slower retained.
Single sequential profiled observations do not establish causality. Raw summary,
budget, last-good, screenshot-review, trace-scan and negative-check JSON files
use `cycle51-` prefix. Eight CPU/trace files scan clean. Build 4.43 s, repository
lint three existing warnings, new script lint, 22 benchmark and 21 geo/EPT tests
pass. Product/dependencies unchanged versus c6b93c43. Original Boston original
bounded app/data/common camera missing; Google deferred 0/20, $0. No product
change, publication, Git writes or step 1. Next: lossless feature-range metadata
compaction experiment, preserving all identities and equivalent geometry.

## Cycle 52: rejected lossless metadata experiment

Dictionary columns in `range-metadata.js` reconstruct full feature objects in the
worker, including absent fields versus null. `compact-ranges.cjs` writes a new
private fixture, preserving the source directory, all attribution and all meshes.
It verifies exact decoded positions, materials, groups and ranges against the
source for both formats on all 68 tiles. No saved-scene or product change. The
optional representation is supported by this production harness; it is not a
proposed public format. Reject dictionary columns as a budget improvement: coarse
gzip grew 152,838 B GLB / 153,031 B LBT2. Defaults remain unchanged.

Reproduce from repo root (choose a new output directory if it already exists):

```sh
node scripts/living/compact-ranges.cjs .local-living/fixtures/8km-restored .local-living/fixtures/8km-compact > .local-living/evidence/cycle52-compaction.json
node --test scripts/living/range-metadata.test.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_FIXTURE_DIR=.local-living/fixtures/8km-compact LIVING_CAMERA_SCALE=4 LIVING_REPLACEMENT=1 LIVING_PER_PARENT=1 LIVING_STARTUP_GEOMETRY=1 LIVING_CPU_PROFILE=1 LIVING_WORKER_BOUNDS=1 LIVING_WORKER_BOXES=1 LIVING_FORMAT=glb node scripts/living/production-startup.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_FIXTURE_DIR=.local-living/fixtures/8km-compact LIVING_CAMERA_SCALE=4 LIVING_REPLACEMENT=1 LIVING_PER_PARENT=1 LIVING_STARTUP_GEOMETRY=1 LIVING_CPU_PROFILE=1 LIVING_WORKER_BOUNDS=1 LIVING_WORKER_BOXES=1 LIVING_FORMAT=lbt2 node scripts/living/production-startup.cjs
node scripts/living/summarize-replacement.cjs GLB_RUN LBT2_RUN
node scripts/living/compare-metadata.cjs .local-living/evidence/cycle52-compaction.json GLB_RUN LBT2_RUN .local-living/evidence/production-startup-1798623101339 .local-living/evidence/production-startup-1798623146466
```

Run browser commands sequentially and await completion. Endpoint is optional
elsewhere (local launch fallback); this session uses the provided browser only.
Production cold editor, 20 Mbps/40 ms, normal hit testing, worker boxes, profiler,
full overview camera and child 3 delayed 2500 ms match retained cycle51 controls.
Comparison checks actual sampled poses and exact response sizes against both
fixtures. No acquisition, external requests, paid requests or hidden downloads.

Local PR evidence, not published: GLB
`.local-living/evidence/production-startup-1798623319375`, LBT2
`.local-living/evidence/production-startup-1798623360352`. Raw profile JSON,
PNG screenshots, CPU profiles and traces remain local. Inspected GLB
`desktop-delayed.png`, `desktop-unloaded.png`, LBT2 `phone-sized-delayed.png`:
full footprint retained under delay, absent on unload. `cycle52-screenshot-review`
records hashes; eight CPU/trace files scanned clean. `cycle52-{compaction,summary,
comparison,trace-scan}.json` retain raw accounting and checks.

ANGLE Metal Apple M2, Chromium 149.0.7827.55, M2 / 8 GiB, not midrange. Desktop
1280×800 DPR1, phone-sized 390×844 DPR2 same-host emulation, not a physical phone.
Parents GLB 2460/2357 ms, LBT2 1769/1753; all children 6438/6435 and 5597/5677.
Payload transfer 14,267,594 / 11,725,183 B includes timing headers, excludes shell
and worker. FPS 58.200/58.082 and 58.160/57.898; p95 18.6–19.1 ms, max 115.6 ms.
Three >50 ms tasks/profile, maxima 98/96 and 97/97 ms. Sampled heap peaks
145–150 MB, post-unload 140–144 MB; seven geometries and no payload starts in
one second after unload. Four swaps, 68 payloads, zero errors/blank regional samples.
No fixed-memory/task/parity pass or first-pixel/recognition onset inferred.

Parent deltas versus cycle51 +164.5/−4.8 ms GLB, −14.3/+6.0 ms LBT2; slower
retained. Single sequential profiled samples are not causal evidence. Original
Boston bounded original app/data/common camera remain missing; Google deferred,
ledger 0/20, $0, parity required. No product changes, PR publication or step 1.

Validation: production build 4.02 s, repository lint same three warnings,
changed-script lint, 24 benchmark and 21 geo/EPT tests pass. One-byte response
mismatch rejected. Default 2 km GLB control
`production-startup-1798623402917` passes replacement assertions and identical
camera/payload checks versus cycle48: parent 537.4/512.6 ms, +60.3/+14.0 ms;
slower retained, no causal claim. Zero errors, seven geometries after unload,
no later payload starts. Raw `cycle52-control-{summary,comparison}.json`.
Do not retry dictionary columns; test a different representation offline first.

## Cycle 53: second metadata approach stopped

The alternative `rows` representation shares field names but keeps values in row
order, without a value dictionary. Explicit missing-cell coordinates distinguish
absent properties from null. Exact decode comparisons cover all geometry,
materials, IDs and feature ranges in both formats across 68 tiles; malformed
widths, duplicate keys and missing-cell coordinates are rejected. Source fixtures
and attribution remain unchanged. Benchmark only; no scene/product format change.

**Reject offline:** coarse gzip 4,984,546 B GLB / 3,429,831 B LBT2 versus
4,955,727 / 3,399,836 restored. Full bodies increase 58,008 / 72,075 B.
Two failed metadata approaches including cycle52; no third attempt without owner
input. The rejected fixture was not browser-tested. Reproduction:

```sh
node scripts/living/compact-ranges.cjs .local-living/fixtures/8km-restored .local-living/fixtures/8km-rows rows > .local-living/evidence/cycle53-compaction.json
node --test scripts/living/range-metadata.test.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_FIXTURE_DIR=.local-living/fixtures/8km-restored LIVING_CAMERA_SCALE=4 LIVING_REPLACEMENT=1 LIVING_PER_PARENT=1 LIVING_STARTUP_GEOMETRY=1 LIVING_CPU_PROFILE=1 LIVING_WORKER_BOUNDS=1 LIVING_WORKER_BOXES=1 LIVING_FORMAT=glb node scripts/living/production-startup.cjs
LIVING_BROWSER_ENDPOINT_FILE=.local-living/browser.ws LIVING_FIXTURE_DIR=.local-living/fixtures/8km-restored LIVING_CAMERA_SCALE=4 LIVING_REPLACEMENT=1 LIVING_PER_PARENT=1 LIVING_STARTUP_GEOMETRY=1 LIVING_CPU_PROFILE=1 LIVING_WORKER_BOUNDS=1 LIVING_WORKER_BOXES=1 LIVING_FORMAT=lbt2 node scripts/living/production-startup.cjs
node scripts/living/summarize-replacement.cjs GLB_RUN LBT2_RUN
```

Use a new output directory for another offline reproduction. Run browser commands
sequentially. Endpoint file is optional elsewhere with local launch fallback;
this session connected to the provided isolated browser. No acquisition or paid
requests. Google ledger unchanged 0/20, $0; deferred parity required.

Local PR evidence, not published: GLB `production-startup-1798623557238`, LBT2
`production-startup-1798623596272`, under `.local-living/evidence/`. Each retains
raw profile JSON, screenshots and CPU/trace JSON. Inspected GLB
`desktop-delayed.png`, `desktop-unloaded.png` and LBT2 `phone-sized-delayed.png`:
full uncropped footprint under delay, absent after unload. No onset inference.
`cycle53-{summary,comparison,compaction,budget-decision,control-budget,trace-scan,
screenshot-review}.json` retain accounting, camera/response checks and hashes.

Chromium 149.0.7827.55, actual ANGLE Metal Apple M2, M2 / 8 GiB, not midrange.
Desktop 1280×800 DPR1; phone-sized 390×844 DPR2 same-host emulation, not phone.
Cold production 20 Mbps/40 ms, fixed full overview, normal hit testing, worker
bounds/boxes, CPU profiling, child 3 delayed 2500 ms; unchanged restored fixture.
Parents GLB 2369.6/2290.8 ms, LBT2 1698.7/1745.8; all children
6395.6/6317.6 and 5475.3/5607.6. Payload transfer 14,116,296 / 11,571,138 B
includes timing headers, excludes shell/worker. FPS 58.235/58.364 and
57.499/58.021; p95 18.8–19.2 ms, max 119.4 ms. Active tasks 3/3 and 4/3,
maxima 96/97 and 103/99 ms. Peak sampled heaps 149–155 MB, post-unload
124–146 MB. Seven geometries and zero later payload starts in one second.
Four swaps, 68 payloads/profile, zero errors or blank regional samples.
No first-pixel, recognition, fixed-memory, task or baseline parity pass.

Against cycle51 identical camera/host options and each response's bytes verified;
parent deltas +73.8/−71.4 GLB, −84.2/−1.5 LBT2 ms. LBT2 desktop FPS drops
57.684 to 57.499; slower retained. Single sequential samples are not causal proof.
Eight CPU/trace files scanned clean. Build 9.44 s, repository lint three existing
warnings, changed-script lint, 32 benchmark and 21 geo/EPT tests pass. Product
sources/dependencies unchanged against c6b93c43. No regression to revert.

ASK: provide a local path to the bounded original Boston app/data including
height/shore/metadata and reproducible common-camera setup. Whole-far preload
and eviction exclusions prevent equivalent filtered-site measurement; retired
routes not retried and this Overture fixture is not original Boston. No step 1.

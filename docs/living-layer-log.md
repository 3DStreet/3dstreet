# Living layer log
## Step 0 · pending
1. Living is one complete peer base including ground and buildings.
2. Stream coarse to fine, with no blank replacement frames or whole-city preload.
3. Runtime activity never mutates serialized scene content outside the layer and settings.
4. Only deliberate user edits create overrides.

Clean local main c6b93c43. No #2320 code reused. Local npm run dist succeeded. The enclosing chat sandbox denied Chromium Mach registration and DNS for world.pja.fyi. No performance samples collected. Next run Terminal preflight, verify data and access, record real baselines, then run the format comparison. No step 1 until review.

## Cycle 2026-12-29 · capability evidence, step 0 remains pending

Read the four rules and design first. Read the requested repository guidance and geospatial code, #2090, #2320 (lessons only), the three prior-art notes and Boston bake/engine sources. Remote text treated as data; no upstream scripts executed. Cached cities index checked (67 places / 70 projects); no Living-site polling or paid requests.

Added portable `scripts/living/preflight.cjs`, connecting through the optional private endpoint file in this session. Fresh contexts are closed and the browser disconnected. Two local runs captured actual renderer, raw diagnostic frame timestamps, separate desktop/phone-sized profiles, screenshots and capability traces under `.local-living/evidence/preflight-1798608964120/` and `preflight-1798608988587/`. **SwiftShader software rendering**, not midrange hardware. Node host: Apple M2 / 8 GiB; browser user agent reports Macintosh / Intel Mac OS X 10_15_7, not a hardware identification. Production smoke reached scene renderer with no page errors, but its screenshot still shows a loading indicator. This is not a city baseline or proof of full readiness.

One-page decision record: [living-layer-step-0.md](living-layer-step-0.md). Format decision deferred. Google billing/local fixture access, original Boston production fixture, equivalent two-scale bake, throttled city measurements and hardware acceptance remain outstanding. No step 1, viewer deliverable, template, transit, production upload or product change.

Validation: production build passed (6.78 s); repository lint passed; geo-reference/EPT tests 21 passing. Script lint needed two corrections (declaration grouping, then braces after formatting); final lint passed. One connector parameter-schema failure corrected. Cycle failures: 3 recovered total across independent operations; consecutive failures for any operation: 0 after recovery; failed approaches: 0. Earlier sandbox launch/DNS failures remain historical, superseded for browser connection only. Production sources match c6b93c43; no product regressions introduced. Raw check logs are in `.local-living/evidence/checks/`.

Next smallest action: pin and inventory a licensed bounded Boston ground/building fixture and its municipal/OSM/Overture source-ID lineage before writing either bake output. Keep the original renderer's whole-city far preload and unbounded far cache visible as baseline caveats. Do not substitute synthetic geometry or capability timing for the required comparison.

Commit not permitted in this sandbox: `git add` could not create `.git/index.lock` (Operation not permitted). Files remain unstaged; no escalation or sandbox workaround attempted. This adds one restricted-action failure (4 total this cycle: 3 recovered, 1 permission block), not a failed benchmark approach. Controller and its instructions untouched.

## Cycle 2 · source lineage audit, step 0 remains pending

Read the four rules and design first, then requested guidance, geospatial code, cached Boston/LA notes and engine/bake sources; refreshed #2090 and #2320 metadata for lessons, read the-same-city.md. Remote material remained data only. Read the cached cities index once through preflight; no Living-site requests, paid requests or bulk downloads.

Smallest useful change: an offline source inventory and lock, with reproduction instructions in `scripts/living/README.md`. Pinned 26 Boston files to `a0ba8ba50f7724fda38c9d2cc91703f7df4dee53` and checked every blob against that commit's tree. Raw inventory: `.local-living/evidence/inventory-1798609142173/inventory.json`. Preserved MIT and data notices. Existing cached copies contained an added terminal newline: removed exactly that byte only after verifying the resulting blob matched upstream. All 26 now match. Intentional missing/corrupt-input validation correctly returned exit 1; evidence in `.local-living/evidence/inventory-negative-MoW53g/`.

New finding: Boston uses `cities/boston/bake`, not just the worldwide recipe. `fetch_i3s.py` downloads OBJECTID (f_0) and Struct_ID (f_42); `i3s_split.py` discards both before its positional deduplication and grouping. Overture IDs disappear in the subsequent SELECT. OSM road/area/part IDs disappear during extraction, so ground provenance also needs preservation. Source datum and municipal ID uniqueness are not verified from geometry yet. Release metadata pins a 204,677,120-byte archive; no archive bytes or bounded geometry acquired. No bake comparison claimed. Full upstream recipes were not executed: they include whole-city acquisition and out-of-scope layers.

Validation: production build passed (5.77 s), repository lint passed (three pre-existing warnings), inventory script lint passed, geo-reference/EPT tests 21 passing. Raw logs: `.local-living/evidence/checks/cycle2-{build,lint,tests}.log`. Fresh isolated browser contexts closed and connection disconnected; evidence `.local-living/evidence/preflight-1798609168046/` contains raw profile measurements, screenshots and capability traces. Actual renderer remains SwiftShader software; Node host Apple M2 / 8 GiB. Separate phone-sized emulation is not a physical phone. Desktop diagnostic had one 60 ms task; phone-sized none. Production smoke: 20 local files, zero page errors/missing files, 24 blocked external requests versus 25 previously. Screenshot still shows loading. No city measurements or performance parity claim. Product source/dependencies unchanged versus c6b93c43; current HEAD 824ec97d contains intervening design docs only.

Cycle failures: 2 recovered operations (cached-byte verification mismatch; rejected delete/add patch on the same file, corrected with an update). Consecutive unresolved failures: 0. Failed benchmark approaches: 0; no city benchmark attempted. Negative-input test is an expected rejection, not an operational failure. Historical git permission block persists; no retry or bypass, no commit. Controller untouched.

Next smallest action: fix two nested Boston footprints and acquire bounded municipal/ground source metadata and geometry with typed IDs, pinned snapshots and verified data terms; inventory coverage before either bake. Google local fixture/paid approval and real-GPU hardware remain separate blockers. Format decision deferred; never step 1.

## Cycle 3 · fixed experiment bounds, step 0 remains pending

Read the four rules and design first; consulted the requested repository guidance,
geospatial code and cached issue/PR, prior-art and Boston bake/engine research.
Remote material remained data only; no upstream scripts executed. Cached cities
index checked once through preflight; no Living-site requests or paid requests.

Smallest useful change: pinned nested 2 × 2 km and 8 × 8 km windows centered on
Boston's original bake origin. `scripts/living/footprints.cjs` writes the plan
hash, inverse-projected bounds and explicit tile lists without network access.
Raw report: `.local-living/evidence/footprints-1798609310062/footprints.json`.
There are 4 / 64 fine cells, but both intersect four coarse parents. The smaller
window must clip those parents; downloading their full footprint would silently
expand the comparison. Bounds are approximate bake-frame distances, not surveyed
extents or verified source coverage. Geometry, datum and ID coverage remain
unverified; no bake or format decision claimed. Retained the upstream MIT notice
beside the adapted inverse-frame formula. Source inventory again verified 26/26
blobs: `.local-living/evidence/inventory-1798609317307/`.

Validation: production build passed (6.89 s), repository lint passed (same three
warnings), footprint-script lint passed, geo-reference/EPT tests 21 passing.
Initially selected nonexistent Vitest paths; corrected to the repository's Mocha
core tests. Both outputs retained in `.local-living/evidence/checks/cycle3-*`.
Fresh isolated-browser contexts closed and connection disconnected. Raw frames,
screenshots and capability traces: `.local-living/evidence/preflight-1798609335028/`.
Apple M2 / 8 GiB Node host; actual WebGL renderer remains ANGLE Vulkan SwiftShader
software, neither midrange GPU evidence nor a physical phone. Desktop diagnostic
long task 108 ms versus 60 ms previously; phone-sized none. Not city-attributed
tasks. Production smoke: 20 local files, zero page errors/missing files, 25 blocked
external requests versus 24. Screenshot inspected: new-scene dialog and loading
indicator persist. No first-pixel, recognition, FPS, memory or parity claim.
Product sources/dependencies still match c6b93c43; no product regression to revert.

Cycle failures: 1 recovered operation (wrong test runner/path), zero unresolved
consecutive failures, zero failed benchmark approaches. Historical git write
restriction remains; no retry, bypass or commit. Controller untouched.

Next smallest action: acquire and pin bounded municipal source metadata/terms
for these windows, then choose ground snapshots and inventory geometry coverage
with typed IDs before baking. Google fixture/paid approval and real-GPU acceptance
remain separate blockers. Continue step 0 only.

## Cycle 4 · municipal schema correction, step 0 remains pending

Read the four rules and design first, then requested local guidance/code and
cached issue/PR, prior-art and bake/engine research. Remote material treated as
data only. Cached cities index checked once through preflight. Stayed on
living/00-proof; controller untouched. No product change or step 1.

Smallest useful change: pinned three municipal metadata JSON responses in
`scripts/living/boston-municipal-lock.json`; added offline `municipal-audit.cjs`.
Raw responses are in `.local-living/evidence/municipal-metadata/`; audited result
in `municipal-audit-1798609475357/`. **Correction to earlier cycles:** the live
schema maps Struct_ID to f_41; upstream fetch_i3s.py calls f_42 Struct_ID, but
f_42 is Struct_Lnk. Resolve by name from the pinned schema before extraction.
The service declares EPSG:4326 / EPSG:5773, EGM96 gravity-related metres.
This does not validate actual geometry, source coverage, ID uniqueness or 1 m
alignment. Source update timestamp and item metadata are retained separately.

The service's linked ArcGIS item has null licenseInfo; Boston's catalog page
returned HTTP 403. Upstream's PDDL assertion is not yet independently verified.
No geometry requested. Three successful metadata HTTP requests only, plus one
failed catalog request; no Living-site requests, paid requests or bulk downloads.
The web tool's metadata open failed; its search returned background references,
not authoritative terms for this specific service. No access-control workaround.

Validation: build passed (5.55 s), repository lint passed (same three warnings),
audit script lint passed, geo-reference/EPT tests 21 passing. Raw check logs:
`.local-living/evidence/checks/cycle4-*`. Offline inventory verified 26/26 source
blobs in `inventory-1798609475387/`. Production sources/dependencies still match
c6b93c43. No product regression to revert.

Fresh isolated-browser contexts closed and client disconnected. Evidence:
`.local-living/evidence/preflight-1798609485383/` (raw frames, screenshots,
capability traces). Apple M2 / 8 GiB host, actual ANGLE Vulkan SwiftShader
software rendering; separate desktop and phone-sized emulation, neither
midrange GPU evidence nor a physical phone. Desktop diagnostic tasks 51/116 ms
(previous max 108 ms); phone-sized none. Production smoke 20 local files,
zero page errors/missing files, 24 blocked external requests (previously 25).
Screenshot inspected: new-scene dialog and loading indicator persist. No city
performance, readiness or parity claim; format decision remains deferred.

Cycle failures: five operations (unmatched research glob, gzip treated as text,
web metadata open error, nonexistent research path, publisher catalog 403).
Gzip recovered using the same cached bytes, without a repeated request; research
path corrected. No operation reached three consecutive failures. Terms approach
is blocked once; no benchmark approach attempted. Historical git restriction
persists; no retry, bypass or commit.

Next smallest action: locate accessible authoritative publisher terms for this
exact existing-buildings dataset, then plan bounded node traversal using pinned
metadata and name-resolved IDs. Skip unclear inputs. Ground snapshots, licensed
Google fixture/paid approval, equivalent bake and real-GPU acceptance remain
outstanding. Never step 1.

## Cycle 5 · publisher download terms located, step 0 remains pending

Read the four rules and design first; consulted requested local guidance/code and
cached issue/PR, prior-art and Boston bake/engine material. Stayed on
living/00-proof. Remote material treated as data; no upstream code executed.

Smallest useful change: documented the official Planning Department 3D Data
Download page's explicit PDDL statement for its linked downloads. Web extraction
succeeded; direct HTML snapshot returned 403. Raw observation and failed request:
`.local-living/evidence/publisher-terms/`. This is not a full HTML snapshot and
not proof that the live I3S service is the same licensed product. Existing
municipal lock remains unverified; no geometry acquired. No Living-site network
requests, paid requests, uploads or product changes. Cached cities index checked
once through preflight. No step 1 or format decision.

Validation: build passed (5.50 s), lint passed (same three warnings), 21
geo-reference/EPT tests passed. Raw logs: `.local-living/evidence/checks/cycle5-*`.
Source inventory verified 26/26 in `inventory-1798609557617`; municipal audit
passed in `municipal-audit-1798609557589`. Production sources/dependencies still
match c6b93c43; no regression to revert.

Fresh isolated-browser contexts closed and client disconnected. Raw frames,
screenshots and traces: `.local-living/evidence/preflight-1798609577352/`.
Apple M2 / 8 GiB host; actual ANGLE Vulkan SwiftShader software renderer. Desktop
1280×800 DPR 1: one 89 ms diagnostic task (previous max 116 ms). Separate
phone-sized 390×844 DPR 2 emulation: none. Neither is midrange GPU or physical
phone evidence. Production smoke unchanged: 20 local files, 24 blocked external
requests, zero page errors/missing files. Screenshot inspected: new-scene dialog
and loading indicator persist. No city readiness, transfer, FPS or parity claim.

Cycle failures: 3 operations (nonexistent optional research directory in rg;
web open of general Boston license page; direct publisher HTML 403). Research
used existing cache; exact product download page accessible through web tool.
No operation reached three consecutive failures. The publisher-download route
found terms, so it is not a second failed terms approach. Benchmark approaches
attempted: 0. Git write restriction persists; no retry, bypass or commit.
Controller untouched.

Next smallest action: inspect the publisher-linked component documentation and
tile index, map fixed windows to those PDDL download products, and pin exact
product metadata before geometry acquisition. Do not silently substitute these
for the original Boston fixture or claim live-service terms verified. Ground,
Google licensed local fixture/paid approval, equivalent bakes and real-GPU
acceptance remain outstanding.

## Cycle 6 · bounded publisher index pinned, step 0 remains pending

Read the four rules and design first, then requested guidance, geospatial code
and cached issue/PR, prior-art and Boston bake/engine material. Remote material
remained data only; no upstream code executed. Stayed on living/00-proof;
controller untouched. Cached cities index checked once through preflight.

Smallest useful change: pinned five publisher-linked map/index snapshots in
`scripts/living/boston-products-lock.json` and added offline `products-audit.cjs`.
The Experience links download map cc79d1bd7bdd448c8cb891d344d015d9, which has
hidden 2025 and active 2026 tile indexes. Two bounded queries against the active
20260624 index returned 6 / 34 unique candidate grid polygons for the fixed
2 / 8 km windows, without a transfer-limit flag. Raw snapshots and request URLs,
byte counts and hashes: `.local-living/evidence/publisher-products/`.
Index polygons are not mesh geometry or proof of coverage. Its EPSG:2249 /
vertical WKID 6360 declaration cannot establish downloadable mesh datum.
Do not reuse the hidden layer's 2025 archive URL templates for the active layer.

The linked documentation PDF failed in the web tool and returned direct HTTP
403. No access workaround or geometry archive request. Five successful metadata
HTTP requests (Experience config, map config, layer schema, two bounded index
queries), one direct PDF failure, plus web page/link reads. No Living-site
network requests, paid requests, uploads, messages or product changes.

Offline products audit passed: `products-audit-1798609698173/`; corrupt snapshot
was rejected with exit 1: `products-negative-vqoeep_1/`. Inventory verified
26/26 upstream blobs in `inventory-1798609698203/`. Build passed (5.10 s),
repository lint passed (same three warnings), new script lint passed, and 21
geo-reference/EPT tests passed. Logs: `.local-living/evidence/checks/cycle6-*`.
Product sources/dependencies still match c6b93c43; no regression to revert.

Fresh isolated-browser contexts closed and client disconnected. Raw frames,
screenshots and traces: `.local-living/evidence/preflight-1798609704075/`.
Apple M2 / 8 GiB host; actual ANGLE Vulkan SwiftShader software renderer.
Desktop 1280×800 DPR 1: one 68 ms diagnostic task (previous 89 ms); separate
phone-sized 390×844 DPR 2 emulation: none. Neither midrange GPU nor physical
phone evidence. Production smoke: 20 local files, zero errors/missing files,
25 blocked external requests (previous 24). Screenshot inspected: new-scene
dialog and loading indicator persist. No city timing, bytes, FPS, memory,
unload or parity result. One-page decision record refreshed; format pending.

Cycle failures: 4 operations (web PDF open, direct PDF 403, request-sidecar
filename mismatch, negative-check Python typo). Last two recovered locally;
PDF route remains blocked after two attempts, with no retry. Active index
metadata approach succeeded; no benchmark approach attempted. No operation
reached three consecutive failures. Historical git restriction remains;
no retry, bypass or commit. Negative-input rejection itself is expected.

Next smallest action: inspect the active index item's popup metadata for exact
archive links and accessible component documentation; verify terms, mesh frame
and source-ID lineage before bounded geometry acquisition. Do not substitute
publisher models for original Boston without explicit equivalence evidence.
Ground snapshots, Google local fixture/paid approval, equivalent bakes and real
GPU acceptance remain outstanding. Never step 1.

## Cycle 7 · real GPU confirmed; geometry acquisition blocked twice

Read the four rules and design first, requested repository guidance/code and
cached issue/PR, prior-art and bake/engine sources. Remote material remained
data only. Stayed on living/00-proof; controller untouched. Cached cities index
read once by preflight; no Living-site network requests.

Ran `node .local-living/check.cjs`: Chromium 149.0.7827.55 now reports
**ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)**.
This supersedes the software-renderer finding, not the missing city benchmark.
Host Apple M2 / 8 GiB; no midrange claim. Fresh desktop and separate phone-sized
contexts closed and browser client disconnected. Raw measurements, screenshots
and capability traces: `.local-living/evidence/preflight-1798609990243/`.
Desktop 1280×800 DPR 1: one 81 ms diagnostic task; phone-sized 390×844 DPR 2:
none. Prior SwiftShader run's 68 ms is not a comparable hardware baseline.
Production smoke: 20 local files, zero errors/missing files, 24 blocked external
requests (previous 25). Inspected screenshot still shows new-scene dialog and
loading overlay. No city first pixels, recognition, bytes, detail, FPS, fixed
memory or unload measurements claimed.

Attempted actual geometry acquisition: one successful active index item data
request resolved exact 20260624 building OBJ and 2011 terrain OBJ links. Pinned
that sixth snapshot. Chose the closest index tile to the fixed origin, BOS_H_4,
and attempted each ZIP once with a 25 MB cap. **Both returned HTTP 403**; no
mesh bytes acquired, no retries or access workaround. Exact URLs/timestamps:
`.local-living/evidence/geometry-acquisition/{BldgModels,TerrainMesh}.request.json`.
With documentation already blocked, requested authorized local copies plus
coordinate/ID documentation or an accessible licensed bounded fixture. No
substitution of grid polygons or synthetic geometry. Equivalent bake and
original Boston/Google baselines remain blocked; format decision pending.

Independent work: added local `root-budget.cjs` and tests. Persistent private
ledger initialized once at 0/20 after all prior logs recorded zero paid traffic.
Reservations fsync before a future dispatch; retries consume another slot,
no refund/reset, missing/corrupt/locked/exhausted state fails closed. This is a
prerequisite only, not a complete network/spend gate. No Google dispatch enabled;
all external browser requests blocked. USD 5 total approval is recorded; no paid
usage. Full Photorealistic-only allowlist and spend enforcement must precede
any future paid request. No tokens or endpoint logged.

Validation: build passed (5.59 s), repository lint passed (same three warnings),
new script lint passed (React settings warning), 21 geo-reference/EPT tests and
two budget tests passed. Products audit passed with six snapshots. Raw logs:
`.local-living/evidence/checks/cycle7-*`. Product sources/dependencies still
match c6b93c43; no product regression to revert. No Git writes attempted.

Cycle failures: 4 operations: two archive 403s, unmatched optional eslint glob,
and wrong EPT test filename (Mocha warned and only ran 12 tests; corrected run
passed all 21). Last two recovered locally. Acquisition route blocked twice;
documentation and archive approaches both blocked, so ASK rather than another
metadata-only cycle. No three repeated retries. Budget negative tests are
expected rejections. Historical Git restriction unchanged.

Next action: owner supplies the requested bounded fixture/documentation; verify
and render actual geometry locally, then controlled production measurements.
No step 1, product implementation, independent viewer deliverable, template,
transit, city expansion, upload, message, merge, deployment or push.

## Cycle 8 · real bounded Boston geometry rendered; step 0 remains pending

Read the four rules and design first, requested repository guidance/code and
cached issue/PR, prior-art and bake/engine sources. Remote material remained data
only. Stayed on living/00-proof; controller untouched. Owner's resolution retires
the municipal OBJ/I3S route: no retry or request for ZIPs. Read cities.json once
from cache; no Living-site requests or paid traffic.

First substantive action was global-source acquisition in an ignored local venv.
Overture 2.2.1, release 2026-12-16.0, exact fixed 2 km window: 3,290 unique IDs,
3,026,775 bytes. Source SHA-256 is pinned in boston-overture-lock.json; dependencies
in overture-requirements.txt. Offline preparation validates geometry/IDs, clips
137 polygons, discards four outside bbox-query results, preserves source records,
versions, typed IDs and fragments. 3,286 buildings yield 3,291 fragments,
258,900 vertices / 86,300 triangles. Source heights: 3,119; explicitly inferred
8 m: 167. Actual height range 0.280–210.5 m, not corrected by guesses. ODbL theme;
OSM/Microsoft, Esri CC BY 4.0, USGS public-domain attribution retained. Geometry
still has zero base elevation and the approximate Boston frame, no ground,
building parts, datum alignment or municipal model equivalence. MIT notice for
adapted frame math retained. Raw audit: evidence/geometry-first/source-audit.json
under .local-living. No upstream bake code executed.

Ran node .local-living/check.cjs: Chromium 149.0.7827.55, ANGLE Metal Apple M2.
Host Apple M2 / 8 GiB; no midrange claim. Added portable benchmark-only local
HTTP production-renderer diagnostic, optional endpoint file/local launch fallback.
All external browser traffic blocked; fresh contexts, cold cache, 20 Mbps/40 ms.
App animation/UI suspended, ephemeral mesh/camera only; not a product layer,
scene template or independent viewer deliverable. Separate desktop 1280×800 DPR 1
and phone-sized 390×844 DPR 2 (same GPU, not physical phone). Contexts closed and
browser client disconnected.

First run geometry-1798610932715 submitted triangles but screenshot was blank:
UI-hiding code hid A-Frame's canvas. Retained as failed evidence, not a render.
Corrected canvas exclusion/visibility. First inspected real geometry screenshot:
.local-living/evidence/geometry-1798610972206/desktop-first-geometry.png.
Both profiles visibly render Boston. This intermediate run measured fetch-to-draw
submission 1,615.2 / 1,541.6 ms, five-second orbit 59.98 / 59.98 FPS.

Final production rebuild and repeated browser run:
.local-living/evidence/geometry-1798611037445/ (raw JSON, screenshots, CDP traces).
Desktop/phone-sized fetch: 1,577.6 / 1,529.1 ms; fetch-to-draw submission:
1,631.6 / 1,584.4 ms; 3,106,800 raw position bytes each; orbit 59.99 / 59.98 FPS.
Zero recorded long-task entries and page errors. Renderer geometry count 11→10
on explicit mesh disposal, textures 6→6. JS heap 26,156,136→26,197,124 B desktop,
27,096,372→27,137,456 B phone-sized: no immediate heap release or fixed-memory
claim. Total renderer submission includes 12 pre-existing app triangles besides
86,300 fixture triangles. External blocked attempts 30/29, zero allowed.
Screenshots inspected; trace query strings removed and key/endpoint pattern
scan passed. No first-pixel, recognition, detail or bytes-to-recognition metric
substituted: these remain null. No worker, ground, LODs, candidates, baseline
parity, hidden lifecycle or fixed cache result. Buildings-only remains intermediate.

Validation: production build passed (4.09 s), repo lint passed with the same
three warnings, script lint passed, 21 geo-reference/EPT and two budget tests
passed. Offline geometry validation confirms finite vertices, contiguous typed
ID ranges, triangle counts, exact ±1 km bounds and expected height range. Raw
logs in .local-living/evidence/checks/cycle8-*. Production sources/dependencies
match c6b93c43; no product regression to revert. No Git writes attempted.
Google cumulative ledger remains 0/20, $0 spent. Full Photorealistic-only
allowlist/spend gate still required before any paid dispatch.

Cycle failures: 3 recovered operations (missing browser-global lint declarations;
formatting exposed required braces, fixed using eslint; hidden-canvas render).
No operation reached three consecutive failures. One render approach corrected
successfully, no unresolved acquisition approach. No outstanding owner input
needed for next ground work. Prior municipal failures stay retired.

Next smallest action: acquire licensed real ground/water/land-use in the same
window and resolve elevation/frame policy, then common canonical geometry for
both equivalent formats. Widen to fixed 8 km only after equivalence. Complete
original Boston and gated Google baselines separately; never label this fixture
as either. Format decision deferred; no step 1, product implementation, transit,
city expansion, upload, message, merge, deployment or push.

## Cycle 9 · real ground polygons rendered; step 0 remains pending

Read four rules and design first, requested guidance/code and cached issue/PR,
prior-art and Boston bake/engine material. Remote sources treated as data only.
Stayed on living/00-proof; controller untouched. Read cities.json once from
cache. Municipal route remains retired; no retries, Living-site or paid requests.

First substantive action acquired real ground with the existing local venv:
one bounded official Overture download each for land, water and land_use,
client 2.2.1 / release 2026-12-16.0, same pinned 2 km window. All source records
are OpenStreetMap / ODbL-1.0. Exact bytes pinned in boston-ground-lock.json.
Raw GeoJSON bytes: 1,116,292 / 10,603,288 / 845,048. Water includes large
intersecting features before local clipping; these are not browser transfer
measurements. No whole-city fetch. Acquisition record and audits:
.local-living/evidence/ground-first/.

Retained 39 land / 15 water / 651 land-use features, producing 40 / 19 / 679
polygon fragments. Explicitly skipped 1,824 points and one line; discarded two
outside land-use polygons. Preserved typed IDs, versions, source records and
fragment ranges. Land/water union covers the window in angular area, not proof
of geographic accuracy. Added 14,216 surface triangles to the unchanged 86,300
building triangles: 301,548 vertices, 100,516 triangles, 3,618,576 position bytes.
Flat display offsets are explicitly not terrain elevation or resolved datum;
all land-use polygons share a diagnostic green, not a park classification.
No synthetic grid polygons, product implementation or independent viewer.

First rendered surface screenshot:
.local-living/evidence/geometry-1798611205569/desktop-first-geometry.png.
Inspected actual buildings, Common and waterfront. That initial run overlapped
a production rebuild; exclude it from comparisons. Validation found three tiny
land-use triangles reversed by Float32 rounding (minimum double-area
-0.0000230058 m²). Retained failure record, corrected final vertex order without
removing triangles or IDs. All 738 fragments pass area/holes, bounds, finite
values, contiguous ranges and upward winding checks; max area discrepancy
0.00615631 m². This does not validate terrain or surveyed alignment.

Ran node .local-living/check.cjs: Chromium 149.0.7827.55, actual ANGLE Metal
Apple M2. Host Apple M2 / 8 GiB, not called midrange. Final production build
then isolated browser run: .local-living/evidence/geometry-1798611246637/.
Desktop 1280×800 DPR 1: fetch 1,715.7 ms, fetch-to-draw submission 1,771.6 ms,
orbit 60.00 FPS. Separate phone-sized 390×844 DPR 2 on same GPU: 1,734.2 /
1,793.8 ms, 59.95 FPS. Both transferred 3,618,576 raw position bytes, recorded
zero long-task entries/page errors, and disposed renderer geometry 8→7.
JS heap loaded→disposed: 23,801,584→23,845,292 B / 24,070,436→24,112,072 B.
No fixed-memory claim. Both final screenshots inspected. External attempts
29/28 all blocked; no allowed external traffic. Contexts closed and client
disconnected. Raw frames, screenshots, sanitized CDP traces retained; key and
endpoint pattern scan passed.

Compared with cycle 8 last-good buildings-only: added 511,776 bytes and
140.0 / 209.4 ms draw latency in single samples. Repeated unchanged building
input with updated harness after build, geometry-1798611276006: 1,586.2 /
1,602.8 ms, 60.00 / 59.99 FPS, zero tasks/errors. Raw comparison.json in
ground-first retains all values. Samples do not establish noise or parity.
Recognition, first pixels, useful detail remain null; no target substitution.
App UI/animation remains suspended for diagnostics, not a production baseline.
Worker decode, elevation/frame, two formats/LODs, 8 km, original Boston/Google,
hidden downloads and bounded cache/memory tests remain open. Format deferred.

Validation: production build passed (5.32 s); repository lint passed with same
three warnings; script lint passed; 21 geo-reference/EPT and two persistent
budget tests passed. Raw logs: .local-living/evidence/checks/cycle9-*.
Product sources/dependencies unchanged versus c6b93c43; no product regression
to revert. No Git writes. Google persistent ledger unchanged 0/20, $0 usage;
full allowlist/spend gate still required before dispatch.

Cycle failures: one recovered geometry validation failure (Float32 winding).
Initial build-overlap run excluded as an uncontrolled sample, not promoted to a
baseline. No unresolved consecutive failure or failed acquisition approach.
Next smallest action: resolve common elevation/frame policy, then equivalent
2 km LBT2/GLB worker experiments before 8 km; controlled production baselines
remain separately required. Never step 1, upload, message, merge, deploy or push.

## Cycle 10 · real geometry worker control; step 0 remains pending

Read four rules/design first, requested guidance/code and cached issue/PR,
prior-art and bake/engine sources. Remote material remained data only. Cached
cities index read once; municipal route retired. Stayed on living/00-proof;
controller untouched. First substantive action re-rendered pinned real geometry
(control geometry-1798611350462); no redundant acquisition or public-site calls.

Added benchmark-only transferable raw triangle preparation worker, without Three
imports, to the existing local production-renderer diagnostic. Positions,
3,286 building IDs, 738 ground fragments, materials and 100,516 triangles remain
unchanged. Offline test confirms every normal matches installed Three exactly.
Input buffer is detached on transfer; worker terminates before drawing. This
is not candidate-format decoding, product implementation or a new viewer.

Ran node .local-living/check.cjs: Chromium 149.0.7827.55, ANGLE (Apple, ANGLE
Metal Renderer: Apple M2, Unspecified Version). Host Apple M2 / 8 GiB; no
midrange claim. Separate desktop 1280×800 DPR 1 and phone-sized 390×844 DPR 2
on the same machine; no physical phone. Fresh contexts/cold caches, 20 Mbps /
40 ms, all external traffic blocked. Production build completed before final
worker/control runs; contexts closed and client disconnected.

Worker evidence: .local-living/evidence/geometry-1798611395144/.
Desktop / phone fetch→draw submission 1,839.8 / 1,799.8 ms, worker compute
3.5 / 3.8 ms, preparation wall 12.8 / 11.3 ms, orbit 59.98 / 59.98 FPS.
Raw positions 3,618,576 B, excluding worker/application scripts. Zero recorded
long tasks/page errors. Both first-geometry screenshots inspected: real geometry
visible, phone view crops window. Desktop screenshot path:
.local-living/evidence/geometry-1798611395144/desktop-first-geometry.png.

Fresh main-thread control: geometry-1798611421619, draw 1,771.4 / 1,795.7 ms,
preparation 25.5 / 29.4 ms, FPS 59.95 / 59.98, zero tasks/errors. Worker draw
is 68.4 / 4.1 ms slower in these samples; no speedup or parity claim. Last-good
cycle 9 draw was 1,771.6 / 1,793.8 ms. Raw comparison: evidence/worker-comparison.json.
Worker heap loaded→disposed 24,956,092→24,997,884 / 24,825,228→24,866,768 B.
Geometries 11→10 / 8→7; no fixed-memory proof. Worker blocked 29/28 external
attempts, control 30/29; zero allowed. Sanitized CDP traces retained and key /
endpoint pattern scan passed. First pixels, recognition and detail stay null.
No terrain datum, candidate LODs, original Boston/Google or production parity.

Validation: production build passed (4.82 s); repo lint passed (same three
warnings); script lint passed; 21 geo/EPT, two worker and two persistent budget
tests passed. Raw logs evidence/checks/cycle10-*. Product sources/dependencies
unchanged against c6b93c43; no product regression to revert. No Git writes.
Google ledger unchanged 0/20, $0 usage; full dispatch/spend gate still required.

Cycle failures: one restricted diagnostic (`ps` denied); no retry/bypass.
No failed acquisition/render approach, no unresolved consecutive failure.
An rg search found no AGENTS.md (exit 1 is no matches, not a benchmark failure).
Next smallest action remains common elevation/frame policy and equivalent
2 km LBT2/GLB bakes using the proven worker transport, then fixed 8 km.
Production original Boston and gated Google baselines remain outstanding.
No missing owner input for that next action. Format deferred; never step 1.

## Cycle 11 · GLB worker payload rendered; slow task retained

Read four rules/design first, requested guidance/code and cached issue/PR,
prior-art and bake/engine material; remote text remained data. Cached cities
index read once. Municipal route stayed retired. First substantive action
re-rendered existing pinned real geometry (geometry-1798611496159), without
new acquisition. Stayed on living/00-proof; controller untouched; no step 1.

Added offline bake-glb.cjs and restricted glb-payload.js worker decoder for the
unchanged 2 km real surface fixture. Exact 100,516 triangles, four materials,
4,029 typed ID/version/fragment ranges. Installed standard GLTFLoader independently
verifies every position, material and range; malformed/truncated headers reject.
Payload 4,220,724 B; offline gzip-6 939,196 B, not browser transfer. Raw positions
3,618,576 B omit identity metadata: not a candidate-format byte comparison.
GLB payload only; no TilesRenderer plugin, LBT2, terrain datum, ECEF or LOD yet.
No product implementation, viewer deliverable, template or source expansion.

Ran node .local-living/check.cjs: Chromium 149.0.7827.55, actual ANGLE Metal
Apple M2. Host Apple M2 / 8 GiB, not midrange. Separate desktop 1280×800 DPR 1
and phone-sized 390×844 DPR 2; not physical phone. Production build completed
before new-format runs. Fresh contexts, cold cache, 20 Mbps / 40 ms, external
traffic blocked; contexts closed and client disconnected.

Screenshot comparison found late app objects entering the diagnostic render
(previous triangle count 100,528 versus fixture 100,516). Materials themselves
match. Corrected harness to exclude all nonbenchmark objects every draw, fixed
background/no environment. Earlier GLB runs geometry-1798611584971 and
geometry-1798611640876 and raw geometry-1798611613126 retained but not promoted
as visual-parity controls. This correction still suspends normal app/UI, so it
is not a controlled production baseline. Worker timing now distinguishes
script-load wall time from synchronous decode/normals, not calling both CPU time.

Final GLB: .local-living/evidence/geometry-1798611681346/.
First rendered screenshot: geometry-1798611681346/desktop-first-geometry.png.
Desktop / phone fetch→draw 2,426.8 / 2,076.5 ms; worker compute 19.2 / 19.9 ms;
decoder script load 50.0 / 52.2 ms; orbit 60.00 / 60.00 FPS. **Desktop one
463 ms main-thread task**, phone none. Trace shows HandlePostMessage 463.763 ms
on main thread and 69.345 ms on worker (includes importScripts). First-draw
continuation is implicated; exact slow call not isolated. No task-budget pass.
Renderer reports exact 100,516 triangles. Zero page errors. All 29/29 external
attempts blocked. Heap loaded→disposed 25,204,156→25,248,212 /
24,995,536→25,036,584 B; geometries 4→3. No fixed-memory claim.

Fresh corrected raw worker control: geometry-1798611713275, draw
1,771.2 / 1,781.6 ms; compute 3.7 / 3.9 ms; FPS 59.98 / 59.98; no long tasks
or errors. Blocked external attempts 30/29. GLB slower by 655.6 / 294.9 ms.
Both profiles' first screenshots pixel-identical across these two final modes;
GLB desktop and phone inspected. Prior cycle worker draw 1,839.8 / 1,799.8 ms,
but changed isolation prevents a direct parity claim. Raw comparison:
evidence/glb-comparison.json; bake hash/bytes evidence/glb-bake.json. First pixels,
recognition/detail remain null. Compression, LBT2/3D Tiles parity, original-site
and Google production baselines, terrain alignment and 8 km remain outstanding.

Validation: build passed (4.40 s), repo lint passed (same three warnings), script
lint passed; 21 geo/EPT tests and seven GLB/worker/persistent-budget tests passed.
Inventory verifies 26/26 pinned blobs. Raw check logs evidence/checks/cycle11-*.
Product sources/dependencies unchanged versus c6b93c43; no product regression
to revert. Google persistent ledger 0/20, $0 paid usage; no paid traffic.
No Git writes, bypass, messages, uploads, pushes or deployment. Traces sanitized;
key/endpoint pattern scan found zero matches in checked runs.

Cycle failures: two recovered lint operations (required braces; later loop
braces/unused camera), one recovered test invocation (unavailable @babel/register;
corrected to repository Mocha invocation), one corrected diagnostic isolation
failure. Slow task is an actual measured failure, retained, not retried away.
No acquisition failure, no two failed approaches and no missing owner input.
Next smallest action: isolate first-draw long task and eliminate blocking decoder
script import, then equivalent candidate metadata/compression and common frame
before 2/8 km LOD comparison. Independent production baseline work still needed.
Format deferred. Never step 1.

## Cycle 12 · bundled worker rendered with first-render timings

Read four rules/design first, requested guidance/code and cached issue/PR,
prior-art and Boston bake/engine material; remote text remained data only.
Cached cities index read once. Stayed on living/00-proof, municipal route retired,
controller untouched. First substantive action re-rendered pinned real geometry
(geometry-1798611810983); harness edits overlapped that diagnostic, so it is not
promoted as a controlled comparison. No acquisition, public-site or paid calls.

Added benchmark-only optional decoder/worker concatenation, removing blocking
importScripts when bundled. Offline protocol test decodes real GLB with imports
forbidden and verifies every position plus 4,029 feature ranges. Added main
geometry setup and first-render CPU wall timings and trace marks; these do not
measure visible pixels or GPU completion. Same geometry, materials and camera.

Ran node .local-living/check.cjs: Chromium 149.0.7827.55, ANGLE (Apple, ANGLE
Metal Renderer: Apple M2, Unspecified Version). Host Apple M2 / 8 GiB, not
midrange. Desktop 1280×800 DPR 1; separate phone-sized 390×844 DPR 2 on same GPU,
not physical phone. Build completed before sequential final runs; cold contexts,
20 Mbps/40 ms, external traffic blocked; contexts closed/client disconnected.

Bundled raw evidence: .local-living/evidence/geometry-1798611856857/.
First inspected screenshot: geometry-1798611856857/desktop-first-geometry.png;
phone screenshot also inspected. 3,286 buildings, 738 ground fragments, exact
100,516 triangles. Desktop/phone draw submission 2,086.9 / 2,025.9 ms, synchronous
worker compute 15.4 / 15.9 ms, blocking decoder import 0 / 0 ms, setup 0.1 / 0.2 ms,
first render 27.0 / 26.6 ms, FPS 59.98 / 59.98. No main-thread long tasks/errors.
Maximum traced HandlePostMessage spans 29.026 / 28.027 ms. Payload 4,220,724 B;
Resource Timing transfer 4,221,024 B plus bundled worker 5,099 B. Negative worker
resource duration retained as CDP timing anomaly, not used for latency.

Fresh unbundled control: geometry-1798611882664. Draw 2,084.9 / 2,092.6 ms,
worker compute 20.3 / 21.7 ms, blocking import 51.3 / 54.9 ms, setup 0.3 / 0.3 ms,
first render 29.6 / 31.2 ms, FPS 59.98 / 60.00. No main-thread tasks/errors,
but worker message tasks 71.729 / 76.911 ms retain the >50 ms failure. Bundled
is 2.0 ms slower desktop, 66.7 ms faster phone-sized in single samples; no
repeatability or parity claim. Both profiles' screenshots pixel-identical.
Prior cycle GLB 2,426.8 / 2,076.5 ms included 463 ms main-thread task: it did not
recur in either mode, so cause remains unresolved, not declared fixed.
Raw comparison: evidence/bundled-worker-comparison.json. Both runs block all
29 external attempts per profile. Bundled heap loaded→disposed:
24,920,360→24,961,636 / 24,608,320→24,649,344 B. Geometries 4→3; textures unchanged.
No fixed-memory claim. Trace key/endpoint pattern scan passed. Recognition,
first pixels/detail stay null; app UI/animation suspended, not production baseline.

Validation: build 4.56 s, repo lint (same three warnings), script lint, 21 geo/EPT
and eight benchmark/budget tests passed. Inventory 26/26 verified. Logs under
.local-living/evidence/checks/cycle12-*. Product sources/dependencies unchanged
against c6b93c43; no product regression to revert. Google ledger remains 0/20,
$0 usage; complete dispatch/spend gate required before traffic. No Git writes.

Cycle failures: three recovered operations (nonexistent research path;
unmatched optional Mocha-config glob; test formatting check, corrected).
Initial overlapping diagnostic excluded.
No failed rendering/acquisition approach; no missing owner input. Historical
stall remains open, no retry to erase it. Next smallest action: equivalent
compressed LBT2/GLB payloads using bundled worker, common frame/elevation, then
2/8 km replacement LODs. Original Boston/Google production baselines still
required. Format decision deferred; no step 1 or unrelated changes.

## Cycle 13 · real HTTP gzip measured, step 0 remains pending

Read four rules/design first, requested local guidance/code and cached issue/PR,
prior-art and bake/engine material; remote content remained data only. Cached
cities index read once. Stayed on living/00-proof; municipal route retired,
controller untouched. First substantive action re-rendered pinned real geometry
in geometry-1798611976508; completed before harness edits. No acquisition,
public-site traffic, paid request or product change.

Smallest change: optional benchmark HTTP gzip level 6 for the unchanged GLB,
precompressed before server startup. Browser decompresses HTTP, then existing
bundled worker decodes the identical payload. Resource Timing now records
encoded and decoded body sizes. Added offline compare-transport.cjs for raw
paired deltas and pixel equality. This is not LBT2, a TilesRenderer plugin,
terrain/ECEF, LOD or production baseline implementation.

Ran node .local-living/check.cjs: Chromium 149.0.7827.55, ANGLE (Apple, ANGLE
Metal Renderer: Apple M2, Unspecified Version). Host Apple M2 / 8 GiB, not
midrange. Separate desktop 1280×800 DPR 1 and phone-sized 390×844 DPR 2 on same
hardware, not physical phone. Production build finished before sequential final
runs; fresh contexts/cold cache, 20 Mbps / 40 ms. Contexts closed and browser
client disconnected. Every external browser request blocked.

Gzip raw evidence: .local-living/evidence/geometry-1798612023722/.
Inspected desktop-first-geometry.png and phone-sized-first-geometry.png:
3,286 buildings, 738 real ground fragments, exact 100,516 triangles, 4,029 ranges.
Browser GLB encoded body 939,196 B, decoded body 4,220,724 B, reported transfer
939,496 B. Bundled worker transfer 5,099 B; shell excluded. Desktop/phone-sized
fetch→draw submission 767.8 / 710.6 ms; worker compute 14.6 / 14.5 ms; first render
CPU wall 26.4 / 25.7 ms; FPS 59.957 / 59.978. No recorded main-thread long tasks
or page errors. All 30/29 external attempts blocked. Geometry disposal 4→3;
heap 25,164,732→25,206,032 / 25,446,948→25,488,056 B, no fixed-memory proof.

Fresh identity control: geometry-1798612048531; GLB reported transfer 4,221,024 B,
encoded/decoded body 4,220,724 B. Draw 2,013.7 / 2,038.0 ms; compute 15.2 / 16.0 ms;
first render 26.2 / 27.8 ms; FPS 59.976 / 59.992. Zero main-thread tasks/errors,
29/29 blocked attempts. Both profiles' first screenshots pixel-identical across
modes. Gzip draw delta −1,245.9 / −1,327.4 ms, FPS slightly lower; single samples,
not repeatability or baseline parity. Last-good cycle 12 identity bundled draw
2,086.9 / 2,025.9 ms; current control −73.2 / +12.1 ms. Raw comparison retained
in transport-comparison.json. No substitution for recognition or useful detail.

Trace audit: gzip maximum HandlePostMessage 28.722 / 27.043 ms, identity
27.708 / 29.257 ms. Background script streaming/parse spans exceed 50 ms
(max 326.364 ms gzip desktop), attribution unresolved; no all-task-budget pass.
Historical 463 ms stall remains open. Negative worker resource duration retained
as CDP anomaly. Trace sensitive-key/endpoint pattern scan: zero matches.
Raw audit: transport-trace-audit.json. App UI/animation still suspended for
geometry diagnostics; original Boston/Google production baselines outstanding.

Validation: production build 4.76 s, repository lint passed (same three warnings),
script lint passed, 21 geo/EPT and eight local GLB/worker/persistent-budget tests
passed. Logs .local-living/evidence/checks/cycle13-*. Product sources/dependencies
match c6b93c43; no product regression to revert. Google ledger unchanged 0/20,
$0 paid usage; complete allowlist/spend gate still required before traffic.
No Git writes, uploads, messages, deployment, pushes or controller changes.

Cycle failures: one recovered comparison-script lint failure (required braces).
No unresolved consecutive failure or failed acquisition/render approach; no
missing owner input. Next smallest action: equivalent LBT2/GLB metadata and
compression in the same worker/render harness, resolve common elevation/frame,
then fixed 2/8 km replacement LODs and controlled production baselines. Format
decision deferred; step 0 remains incomplete. Never step 1.

## Cycle 14 · lossless LBT2/GLB payloads rendered, step 0 remains pending

Read four rules/design first, requested local guidance/code and cached issue/PR,
prior-art and bake/engine material as data. Cached cities index read once.
Municipal route retired; stayed on living/00-proof; controller untouched.
First substantive action rendered pinned real geometry in geometry-1798612139653.
No new acquisition, public-site calls, paid traffic or product changes.

Added offline LBT2 bake and restricted u1 decoder using four byte lanes of
unchanged Float32 positions. MIT notice retained. Header preserves equivalent
frame caveat, attribution, hash, materials, groups and typed IDs/versions/ranges.
Ten local tests pass, including exact GLB/LBT2 equality and malformed input
rejection. This is lossless Float32 payload comparison, not upstream int16 mesh
layout, TilesRenderer plugins, terrain, ECEF, replacement LODs or final format
comparison. No independent viewer or scene template.

Actual GPU check saved to evidence/checks/cycle14-gpu.log: Chromium 149.0.7827.55,
ANGLE Metal Apple M2. Host Apple M2 / 8 GiB, not midrange. Desktop 1280×800 DPR 1,
separate phone-sized 390×844 DPR 2, not physical phone. Final production build
completed before sequential final runs; fresh contexts/cold cache, 20 Mbps /
40 ms. Contexts closed and browser client disconnected.

LBT2 evidence: .local-living/evidence/geometry-1798612207042/.
Inspected desktop-first-geometry.png and phone-sized-first-geometry.png:
3,286 buildings, 738 real ground fragments, 100,516 triangles, 4,029 ranges.
Browser encoded body 2,201,129 B; decoded 4,219,348 B; transfer 2,201,429 B.
Bundled worker transfer 4,233 B. Desktop/phone draw submission 1,283.2 / 1,251.9 ms;
worker compute 27.9 / 27.5 ms; first render 28.6 / 25.7 ms; FPS 59.959 / 59.976.
Zero main-thread long tasks/errors. All 29/30 external attempts blocked.
Heap loaded→disposed 24,795,864→24,837,044 / 25,256,876→25,298,140 B;
geometries 4→3, no fixed-memory proof.

Fresh GLB control: geometry-1798612231070; encoded body 939,196 B, transfer
939,496 B, worker transfer 5,322 B. Draw 776.4 / 712.4 ms, compute 14.4 / 14.2 ms,
first render 23.0 / 26.7 ms, FPS 59.995 / 59.976. One desktop 52 ms long task
starts before fixture fetch; attribution unresolved, retained. Phone none,
zero page errors. All 28/30 external attempts blocked. Geometry 2→1 / 4→3;
heap 24,500,408→24,546,568 / 24,978,668→25,019,932 B. Both profiles' screenshots
pixel-identical between formats. LBT2 slower by 506.8 / 539.5 ms; single samples,
no noise/production parity claim. GLB versus cycle 13 last-good +8.6 / +1.8 ms.
Raw comparison payload-comparison.json and bake hash/bytes lbt2-bake.json retained.

Trace audit payload-trace-audit.json: max HandlePostMessage 32.585 / 27.737 ms
LBT2, 24.348 / 28.218 ms GLB. Background parsing spans up to 336.191 ms;
no all-task-budget pass. Historical 463 ms stall still open. Negative worker
resource duration retained as CDP anomaly. Sensitive-key/endpoint pattern scan
zero matches. First pixels, recognition/detail null; app UI/animation suspended,
not a production baseline. Original Boston/Google baselines and 8 km still open.

Validation: production build 6.63 s, repository lint (same three warnings),
script lint, 21 geo/EPT tests and ten benchmark/budget tests passed. Inventory
26/26 verified. Logs evidence/checks/cycle14-*. Product sources/dependencies
unchanged versus c6b93c43; no product regression to revert. Google cumulative
ledger 0/20, $0; full dispatch/spend gate remains required. No Git writes,
uploads, messages, pushes, deployment or sandbox bypass.

Cycle failures: one recovered research-path lookup (nonexistent optional path);
no failed acquisition/render approach. Measured GLB 52 ms task retained as a
performance failure, not retried away. No unresolved operational failures or
missing owner input. Next smallest action: resolve common frame/elevation and
equivalent quantization before 2/8 km LODs; controlled production baseline work
remains independently required. Format deferred; never step 1.

## Cycle 15 · common ECEF scene frame rendered, step 0 remains pending

Read four rules/design first, requested local guidance/code and cached issue/PR,
prior-art and bake/engine sources as data. Cached cities index read once.
Stayed on living/00-proof; municipal route retired; controller untouched.
First substantive action rendered pinned real geometry in geometry-1798612325759,
before harness edits: 3,286 buildings, 738 ground fragments, 100,516 triangles.
First inspected screenshot: that directory's desktop-first-geometry.png.
No acquisition, public-site calls, paid traffic or product implementation.

Added benchmark-only scene-frame.mjs / bake-scene-frame.mjs. Invert the pinned
Boston approximation from existing Float32 vertices, then use unchanged
production geo-reference.js through WGS84/ECEF into north/up/east scene axes.
Both candidate bakes optionally consume the same new fixture and retain its
explicit frame policy. Original fixtures remain intact. Camera/light bearings
rotate with axes. Typed IDs, versions, ranges, materials and topology unchanged.
Independent TilesRenderer ellipsoid/ENU matrix checks sampled real vertices
and fixed 8 km corners within 1e-7 m; standard GLTFLoader independently reads
all transformed positions. These are numerical checks, not surveyed controls.

Elevation policy remains ASSUMED ellipsoidal zero plus existing relative
heights/display offsets; no terrain/geoid values invented. Datum and 1 m
alignment remain unresolved. Max axis differences from simply rotating the
old approximation: north 0.07260 m, up 0.15685 m, east 0.14536 m. Max Float32
rounding 0.00003052 m. Raw report scene-frame-bake.json. No quantization,
TilesRenderer plugin, LODs, independent viewer, scene template or step 1.

Actual GPU check evidence/checks/cycle15-gpu.log: Chromium 149.0.7827.55,
ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version). Host Apple
M2 / 8 GiB; not midrange. Desktop 1280×800 DPR 1; separate phone-sized 390×844
DPR 2 on same GPU, not physical phone. Production build completed before final
sequential runs. Fresh contexts/cold caches, 20 Mbps / 40 ms; contexts closed
and browser client disconnected. All external traffic blocked.

LBT2 evidence geometry-1798612433170: browser encoded body 2,265,391 B,
decoded 4,219,716 B, transfer 2,265,691 B; worker transfer 4,233 B.
Desktop/phone draw submission 1,319.2 / 1,268.0 ms; worker compute 28.5 / 26.7 ms;
first-render CPU wall 24.9 / 23.8 ms; orbit 59.977 / 59.977 FPS. No main-thread
long tasks/errors. Blocked 29/30 external attempts. Heap loaded→disposed
26,164,768→26,206,032 / 26,506,988→26,548,248 B. Geometries 4→3, textures 4→4.

GLB evidence geometry-1798612468593: browser encoded body 1,099,548 B,
decoded 4,221,308 B, transfer 1,099,848 B; worker transfer 5,322 B.
Draw 766.1 / 782.4 ms; compute 16.5 / 16.4 ms; first render 25.2 / 25.1 ms;
FPS 59.978 / 59.980. No main-thread long tasks/errors. Blocked 29/29 attempts.
Heap 26,836,268→26,879,628 / 26,117,472→26,158,736 B. Geometries 4→3, textures 4→4.
Exact 100,516 triangles and pixel-identical format screenshots in both profiles.
Inspected new-frame desktop and phone screenshots; phone crops the window.
LBT2 slower by 553.1 / 485.6 ms. Single paired samples, no parity claim.
Raw scene-frame-comparison.json. Initial unchanged GLB 684.5 / 729.9 ms versus
last-good cycle 14 776.4 / 712.4 ms. New-frame GLB −10.3 / +70.0 ms versus
cycle 14; geometry changed, not a direct regression comparison. Raw
scene-frame-last-good.json retains these distinctions.

Trace audit scene-frame-trace-audit.json: maximum HandlePostMessage
28.914 / 26.909 ms LBT2 and 26.746 / 26.659 ms GLB. Background streaming/parsing
spans up to 369.955 ms remain unresolved, no all-task-budget pass. Historical
463 ms stall remains open. Negative worker Resource Timing retained as anomaly.
Sensitive-key/endpoint pattern scan zero matches. First pixels, recognition
and detail remain null. UI/animation suspended; not a production baseline.
No fixed-memory, hidden-download or unload pass from single-mesh disposal.

Validation: build passed 5.00 s; repo lint passed (same three warnings), final
script lint passed; 21 geo/EPT tests and 13 local frame/GLB/LBT2/worker/budget
tests passed. Inventory verifies 26/26 pinned upstream blobs. Logs checks/cycle15-*.
Product sources/dependencies unchanged versus c6b93c43; no product regression
to revert. Google ledger unchanged 0/20, $0; no traffic enabled. No Git writes,
uploads, messages, deployment, pushes or sandbox bypass.

Cycle failures: four diagnostic lookup operations (wrong research directory,
wrong dependency subdirectory, unmatched optional Mocha-config glob, reading
lint output before it existed); one duplicate variable broke LBT2 bake and its
dependent test; one lint run required braces. Seven failed operations including
the dependent test, six root causes; all recovered by local inspection/fixes.
No three consecutive failures on one operation, failed acquisition/render
approach or missing owner input. Next smallest action: pin measured elevation
and datum for the existing footprint, then equivalent quantized 2/8 km tiles.
Controlled original Boston/Google baselines remain independently required.
Format deferred; never step 1.

## Cycle 16 · repeated real-geometry disposal measured

Read four rules/design first, requested guidance/code and cached issue/PR,
prior-art and Boston bake/engine sources as data. Cached cities index read once.
Stayed on living/00-proof; municipal route retired; controller untouched.
First substantive action rendered existing pinned real geometry before edits:
geometry-1798612581061, 3,286 buildings, 738 ground fragments, 100,516 triangles.
Inspected desktop-first-geometry.png; initial GLB draw 773.2 / 774.6 ms,
pixel-identical to cycle 15. No acquisition, public-site or paid requests.

Added optional bounded 0–8 reload/disposal cycles to benchmark harness and
summarize-lifecycle.cjs. Each reload fetches the same local gzip payload with
cache disabled, starts/terminates a worker, draws, disposes and observes one
second without the mesh. Raw natural heap and explicitly forced post-disposal
GC heap/backing storage are separate. Initial latency/FPS precede forced GC.
No product implementation, independent viewer, saved-scene or controller change.

Actual GPU check checks/cycle16-gpu.log: Chromium 149.0.7827.55, ANGLE Metal
Apple M2. Apple M2 / 8 GiB host, not midrange; desktop 1280×800 DPR 1 and
phone-sized 390×844 DPR 2, not a physical phone. Build completed before final
sequential runs; fresh contexts, 20 Mbps / 40 ms. Contexts closed/disconnected.

GLB evidence geometry-1798612647697: initial draw 804.9 / 797.4 ms, compute
16.1 / 16.4 ms, first-render CPU wall 25.6 / 26.0 ms, FPS 59.956 / 59.996.
LBT2 evidence geometry-1798612689345: draw 1,270.7 / 1,231.9 ms, compute
29.0 / 28.2 ms, first render 24.5 / 23.6 ms, FPS 59.977 / 59.988.
Encoded bodies unchanged: 1,099,548 B GLB / 2,265,391 B LBT2; transfer +300 B,
workers 5,322 / 4,233 B. Initial format screenshots pixel-identical. LBT2
+465.8 / +434.5 ms; single cold samples, no production/noise/parity claim.
Versus cycle 15 GLB +38.8 / +15.0 ms, LBT2 −48.5 / −36.1 ms. Raw comparisons
cycle16-payload-comparison.json and cycle16-last-good.json. No regression proven
from these timing differences; source/dependencies unchanged against c6b93c43.

All 24 reloads drew exactly 100,516 triangles. Geometry counts 4→3 and textures
4→4 every time. Inspected last-loaded phone GLB, desktop LBT2 and disposed GLB
screenshots. GLB post-GC heap grew 128,644 / 145,928 B over six cycles; LBT2
147,212 / 154,044 B. No fixed-memory pass. GLB desktop cycle 3 absent interval
had one external request attempt, blocked; all other one-second intervals had
zero attempts. No hidden-layer cancellation or zero-hidden-download pass.
Reload draw ranges: GLB 538.2–553.8 / 540.1–565.5 ms; LBT2 1,020.5–1,036.9 /
1,000.8–1,034.4 ms. Warm app state; not cold baseline samples.

No page errors or recorded main-thread long tasks in initial/reload observations.
Trace audits in both run directories: max HandlePostMessage 27.835 / 28.257 ms
GLB and 29.701 / 29.907 ms LBT2. Other spans >50 ms remain retained/unresolved;
historical stall remains open. Key/endpoint pattern scans zero matches. All
external attempts blocked (GLB 32/29, LBT2 28/29). Recognition, first pixels and
useful detail stay null; app UI/animation suspended, not production baselines.

Validation: build 4.75 s; repository lint (same three warnings), final script
lint, 21 geo/EPT and 13 benchmark/budget tests passed. Four invalid lifecycle
counts rejected before browser access. Inventory 26/26. Logs checks/cycle16-*.
Google ledger unchanged 0/20, $0 usage; traffic remains disabled. No Git writes,
uploads, messages, pushes, deployment, bypass or unrelated changes.

Cycle failures: one recovered summary-script lint failure (missing braces).
No acquisition/render approach failed; no missing owner input. Finite heap
growth and blocked absent-interval request retained as limitations, not erased.
Next smallest action: prioritize controlled production baseline harness with
normal app lifecycle and navigation-start measurement before more payload
microbenchmarks. Original Boston/Google baselines, measured elevation/datum,
equivalent quantized 2/8 km replacement LODs still block format review. Never
step 1; decision remains pending.

## Cycle 17 · real geometry in normal production application lifecycle

Read four rules/design first, requested repository guidance/code and cached
issue/PR, prior-art and Boston bake/engine material as data. Cached cities
index read once. Stayed on living/00-proof; municipal acquisition retired,
controller untouched. First substantive action rendered pinned real geometry
before edits: geometry-1798612814986, 3,286 buildings, 738 ground fragments,
100,516 triangles. Inspected desktop-first-geometry.png. GLB fetch→draw
787.7/797.6 ms; versus cycle 16 −17.2/+0.2 ms, pixel-identical in both profiles.
Raw cycle17-last-good.json. No new acquisition, public-site or paid requests.

Added benchmark-only production-startup.cjs and summarize-startup.cjs. Trace,
paint/task observers and frame/heap sampling start before navigation. Normal
editor UI and A-Frame animation loop remain active. Optional real-geometry
mode clicks New Blank Scene and adds a transient GLB mesh/lights, sets the
active camera, and records normal-loop draw callbacks. No pause, manual render,
scene template, saved-scene change, viewer deliverable or product code change.
Bundled worker and gzip reuse pinned payload. Host metadata preserves fixture
provenance. All external services blocked. This advances the production
harness; it does not substitute for either required city baseline.

Actual check.cjs GPU: Chromium 149.0.7827.55, ANGLE Metal Apple M2, saved in
checks/cycle17-gpu.log. Host Apple M2 / 8 GiB, not midrange. Desktop 1280×800
DPR 1; separate phone-sized 390×844 DPR 2, not physical phone. Fresh contexts,
cold caches, 20 Mbps / 40 ms; contexts closed and browser client disconnected.
Production build preceded browser controls. Shell-only production-startup-
1798612873622: FCP 2,264/2,176 ms, max main tasks 217/197 ms. UI new-scene
modal remains, no city. Initial normal geometry run production-startup-
1798612939197: first draw 3,529.9/3,300.6 ms navigation-relative; max task
408/215 ms. The desktop trace contains a 407.162 ms FireAnimationFrame /
407.151 ms FunctionCall overlapping first draw. Root cause unresolved; retain
as failure, not a fixed historical stall. Screenshots inspected both profiles.

An instrumentation run production-startup-1798612989955 added deduplicated
rendered-frame timestamps. Its launch overlapped the outstanding lint-session
boundary; excluded from final timing claims. Final sequential evidence:
.local-living/evidence/production-startup-1798613028558/. Desktop/phone FCP
2,264/2,188 ms; first geometry draw 3,321.7/3,143.0 ms; fetch→draw 763.9/756.4 ms;
worker compute 15.0/15.0 ms. Rendered geometry frames 699/710, static-view FPS
59.281/59.369. Exactly 100,516 triangles / 4,029 ranges. Zero page errors.
Main-thread tasks 96/222/50/54 ms desktop and 89/213 ms phone. Initial 408 ms
stall did not recur; no attribution pass. Background parsing spans up to
1,752.465 ms are recorded separately, not called main-thread tasks.

Each profile's local resources transferred 6,804,581 B plus 10,029 B navigation;
GLB encoded 1,099,548 B. Not bytes to recognition. Final heap used
27,361,136/26,641,560 B, backing storage 13,973,690/13,973,630 B; no fixed-memory
claim. All 33/32 external attempts blocked. Screenshot 1500 filenames are target
times only: actual brackets 3269.2–3365.0 / 3087.6–3212.8 ms; no claimed 1.5 s
capture. Trace filmstrips include earlier navigation. Inspected final 5 s
screenshots; phone crops coverage, desktop tutorial UI differs from initial
run. Standardize onboarding before comparisons. No first-pixel/recognition/
detail, moving-camera parity, unload or hidden-layer cancellation result.
Raw summaries in each retained run; cycle17-trace-scan.json: zero sensitive
key/endpoint pattern matches across eight traces.

Validation: production build 3.95 s; repository lint passed (same three
warnings), both script lints passed; 21 geo/EPT and 13 frame/payload/worker/
budget tests passed. Inventory 26/26. Logs checks/cycle17-*. Product sources
and dependencies unchanged against c6b93c43; no product regression to revert.
Google cumulative ledger unchanged 0/20, $0; traffic disabled pending complete
dispatch/spend enforcement. No Git writes, uploads, messages, deployment,
pushes, bypass or unrelated changes.

Cycle failures: three recovered operations (new-script lint braces; unmatched
optional Mocha glob; unmatched render-on-demand path glob). One timing run
excluded for possible lint overlap, retained. Performance failure: initial
408 ms normal-loop task; unresolved, never retried away. No three consecutive
operational failures, failed acquisition/render approach or missing owner
input. Next smallest action: pin onboarding/common camera path in this normal
lifecycle harness, then controlled original Boston/Google baselines with the
full Google gate before traffic. Elevation/alignment and equivalent quantized
2/8 km replacement LODs still required. Format deferred; never step 1.

## Cycle 18 · controlled onboarding and measured normal-loop camera orbit

Read four rules/design first, requested guidance/code and cached issue/PR,
prior-art and bake/engine sources as data. Cached cities index read once.
Stayed on living/00-proof; municipal acquisition retired; controller untouched.
First substantive action rendered pinned real geometry before edits:
geometry-1798613141167, 3,286 buildings, 738 ground fragments, 100,516 triangles.
Inspected desktop-first-geometry.png. GLB draw 786.0/775.5 ms, pixel-identical
to last good cycle 17; deltas −1.7/−22.1 ms. No new acquisition or public calls.

Benchmark-only production-startup now pins tutorialGroup=control and locale=en
before app code, removing randomized tutorial UI. Normal editor/animation stay
active. Camera holds [-2100,1700,1500], looks at origin, then follows a quarter
orbit at fixed height/radius during navigation 6000–11000 ms. Raw 100 ms poses
verify both profiles end at [-1500,1700,-2100]. Summary separates moving-camera
rendered frames/FPS. No product implementation, viewer, template or saved scene.

Screenshot scheduler now runs independently of geometry setup. First attempt
still waited for DOMContentLoaded: production-startup-1798613199907 desktop
1500 target bracket 2577.1–3048.3 ms. Retained as instrumentation experiment;
formatting/lint activity also overlapped, excluded from final timing claims.
Changed navigation wait to commit. Final run still captures late due startup
scheduling: desktop 2157.7–2780.2, phone 2153.3–2736.2 ms. Neither is a 1.5 s
screenshot. No further retry. Offline summary extracts unchanged trace JPEGs
before/after targets; 1500 brackets 17.142–2161.978 / 14.585–2159.438 ms.
Inspected desktop early filmstrip (blank) and late capture (loading UI), final
desktop/phone geometry; coverage cropped. Sparse filmstrip does not prove precise
first city pixels. Capture limitation retained, not a loosened metric.

Actual check.cjs GPU in checks/cycle18-gpu.log: Chromium 149.0.7827.55,
ANGLE Metal Apple M2; host Apple M2 / 8 GiB, not midrange. Desktop 1280×800 DPR 1,
separate phone-sized 390×844 DPR 2 on same GPU, not physical phone. Build/tests/
lint completed before final run production-startup-1798613236662. Fresh contexts,
cold caches, 20 Mbps / 40 ms. Contexts closed and browser client disconnected.

Final desktop/phone FCP 2196/2184 ms; first geometry draw 3149.5/3234.4 ms;
fetch→draw 716.3/563.6 ms; worker compute 13.9/13.5 ms. Both 100,516 triangles,
4,029 ranges. Moving camera: 298 rendered frames each, 60.025/60.021 FPS.
Main tasks 79/212 ms desktop, 89/214 ms phone, no page errors. Local resource
transfer 6,804,581 B + 10,029 B navigation each; GLB encoded 1,099,548 B.
Final used heap 33,459,864/35,278,696 B; backing 13,762,400/14,006,564 B.
All 33/32 external attempts blocked. Recognition/detail/first pixels remain
null, no memory/unload/hidden-download or baseline parity pass. Historical
408 ms stall remains unresolved. Trace spans preserved without conflating
background/nested work with attributable main tasks.

Raw summary.json and trace filmstrips in final directory. cycle18-last-good.json
retains first-draw deltas −172.2/+91.4 ms versus cycle 17, FCP −68/−4 ms;
changed onboarding/capture/path and single samples prevent regression claims.
cycle18-trace-scan.json: zero key/endpoint pattern matches across six traces.
Source/dependencies unchanged versus c6b93c43; no product regression to revert.

Validation: production build 5.21 s, repository lint (same three warnings), final
script lint, 21 geo/EPT and 13 benchmark/budget tests passed. Inventory 26/26.
Logs checks/cycle18-*. Google cumulative ledger unchanged 0/20, $0; all traffic
disabled pending full dispatch/spend gate. No Git writes, pushes, uploads,
messages, deployment, sandbox bypass or unrelated changes.

Cycle failures: three research-path lookup operations recovered by enumerating
actual files after guessed paths failed; no further guessed-path retries.
Two early-capture scheduling attempts missed the target; retained actual brackets
and existing trace filmstrip rather than retrying or claiming success. No failed
geometry acquisition/render approach or missing owner input. No timing budget
pass. Next smallest action: controlled original Boston baseline with bounded
requests/common camera, independently finish Google dispatch/spend gate before
traffic. Measured datum/alignment and equivalent quantized 2/8 km replacement
LODs remain required; format deferred, never step 1.

## Cycle 19 · paired payloads in the normal production lifecycle

Read four rules/design first, requested guidance/code and cached issue/PR,
prior-art and Boston engine/bake sources as data. Cached cities index read once.
Stayed on living/00-proof; municipal acquisition retired; controller untouched.
First substantive action rendered pinned real geometry before editing:
geometry-1798613381206, 3,286 buildings, 738 ground fragments, 100,516 triangles.
Inspected desktop-first-geometry.png. GLB fetch→draw 745.4/796.7 ms;
cycle18 deltas −40.6/+21.2 ms, both screenshots pixel-identical.
No new acquisition, public-site requests or paid calls.

Smallest change: production-startup accepts validated glb/lbt2 selection,
serves matching gzip payload and bundled decoder, retains normal UI/animation,
onboarding and camera path. Added offline compare-startup with equivalence
checks for fixture metadata, host/browser, camera/onboarding, profile/GPU,
network settings, formats and geometry counts. Summary retains payload Resource
Timing. Benchmark-only files; no product adapter, viewer, saved scene or step 1.

Actual check.cjs GPU in checks/cycle19-gpu.log: Chromium 149.0.7827.55,
ANGLE Metal Apple M2. Apple M2 / 8 GiB host, not midrange. Desktop 1280×800
DPR 1 and phone-sized 390×844 DPR 2 on same GPU, not physical phone.
Build/tests/lint finished before sequential GLB/LBT2/LBT2/GLB runs; each
uses fresh contexts, cold caches, 20 Mbps / 40 ms. Contexts closed/client
disconnected. Raw production-startup directories, in order:
1798613461615, 1798613500328, 1798613549658, 1798613588906.

First pair desktop/phone: GLB first draw 3392.2/3356.9 ms, LBT2
3785.6/3754.7 ms. Reverse pair GLB 3159.0/3157.2, LBT2 3611.2/3624.9.
LBT2 deltas +393.4/+397.8 and +452.2/+467.7 ms. Worker compute GLB
14.2/14.0 then 14.9/14.1 ms; LBT2 27.6/27.4 then 27.1/21.6 ms.
Moving rendered FPS all 60.013–60.064. All drew 100,516 triangles/4,029 ranges.
Gzip GLB/LBT2 bodies 1,099,548/2,265,391 B; resource transfers
6,804,581/7,969,335 B plus 10,029 B navigation. No recognition-byte claim.
Lossless LBT2 slower in both orders; not a quantized tiled format verdict.
Raw comparisons cycle19-production-pair1.json and pair2.json.

Zero page errors. Startup tasks exceed 50 ms (maxima 211–233 ms across runs).
GLB first phone sample has 51 ms task at 3306.1 ms overlapping first draw;
trace FireAnimationFrame 50.851 ms / FunctionCall 50.842 ms. Exact cause
unresolved; retained phone-first-draw-spans.json. Historical 408 ms stall
still open. FCP 2188–2336 ms. Final heap 27,603,720–36,281,476 B, not a bound.
All 32–35 external attempts/profile blocked. Recognition/detail/first pixels
remain null; no fixed-memory/unload/hidden-download or baseline parity pass.
Requested 1500 ms screenshots actually bracket 2160.9–3043.0 ms across runs;
retain filmstrip and sidecars without claiming exact early capture.

Inspected normal GLB desktop and LBT2 desktop/phone 5 s screenshots.
First pair desktop images differ (tooltip UI); phone matches. Reverse pair
5/15 s pixels identical for both profiles. UI stays active. Initial geometry
control unchanged; last-good GLB production deltas vs cycle18 +242.7/+122.5 ms
first sample, +9.5/−77.2 second. Single differences do not establish regression.
cycle19-last-good.json preserves deltas; cycle19-trace-scan.json found zero
sensitive-key/endpoint pattern matches in eight production traces.

Validation: production build 4.13 s; repository lint (same three warnings),
final script lints, 21 geo/EPT and 13 benchmark/budget tests passed. Inventory
26/26 in inventory-1798613445699. Logs checks/cycle19-*. Product sources and
dependencies unchanged against c6b93c43; no product regression to revert.
Google persistent ledger unchanged 0/20, $0; external traffic disabled pending
full dispatch/spend enforcement. No Git writes, uploads, messages, pushes,
deployment, sandbox bypass, controller edits or unrelated changes.

Cycle failures: three recovered operations: research-path lookup (corrected
by listing existing evidence/research), comparison-script lint braces, ad hoc
summary printer syntax (read JSON with Python instead). No three consecutive
operation failures, failed acquisition/render approach or missing owner input.
Performance failures retained, not retried away; reverse-order pair was an
order-sensitivity control. Next smallest action remains controlled original
Boston baseline with bounded traffic/common camera, and full Google gate before
paid traffic. Terrain/datum and equivalent quantized 2/8 km replacement LODs
remain required. No further whole-mesh microbenchmarks needed for this control.
Format decision deferred; never step 1.

Final negative controls also passed: invalid payload format rejected before
browser access and reversed comparison format labels rejected. Expected
rejections recorded in checks/cycle19-negative-controls.json; not operational
failures. Final script lint and git diff --check passed.

## Cycle 20 · Google request gate and measured transport rejection

Read four rules/design first, requested guidance/geospatial code and cached
issue/PR, prior-art and Boston engine/bake sources as data. Cached cities index
read once. Stayed on living/00-proof; controller untouched; municipal route
retired. First substantive action rendered existing pinned real geometry:
geometry-1798613738334, 3,286 buildings, 738 ground fragments, 100,516 triangles.
Inspected desktop-first-geometry.png. GLB fetch→draw 744.7/779.8 ms desktop/phone,
versus cycle 19 −0.7/−16.9 ms; both first-geometry screenshots pixel-identical.
Raw comparison cycle20-last-good-geometry.json. No new source acquisitions.

Added benchmark-only google-request-gate.cjs with narrow Photorealistic GET
allowlist, root-success prerequisite for session-bearing dataset children,
existing persistent root reservations/fsync before dispatch, no refunds,
transport retry/redirect suppression, non-2xx abort and aggregate-only counters.
Conservative $0.25/root authorization envelope makes 20 roots at most $5 reserved.
Official pricing and usage pages observed: $6/1000 roots; renderer children
uncharged. Raw observation checks/cycle20-price-observation.json. No free-tier
assumption, invoice or account-billing verification. Existing real ledger remains
byte-identical at 0/20; $0 spent. Module is not enabled by production harness.
Trusted local passthrough server must not redirect; enforce at live integration.
Unknown child paths block; live API shape not yet verified. No other paid APIs.

Unit tests prove persisted pre-dispatch order, restart ceiling, failed/retried
root consumption, no automatic retries/redirects, service/path/method rejection
and missing ledger failure. Real isolated-browser check uses only loopback mock
transport and an evidence-local MOCK ledger. Final raw evidence:
google-gate-1798613925331/result.json and gate.png. Server received exactly 20
mock roots with reservation 1–20 already persisted, including 302/503 failures;
21st blocked. Children before success and other services blocked. Redirect target
never reached. Earlier successful controls google-gate-1798613850457 and
1798613873834 retained. No Google keys read, requests sent or tiles downloaded.

Substantive finding: measured calibration rejects this routing approach for
controlled timing. Direct/gated/gated/direct 1,000,000-byte downloads at configured
20 Mbps/40 ms took 446.2/19.9/17.2/447.0 ms. route.fetch/fulfill bypasses browser
throttling. This is local transport evidence, never a city metric. Do not enable
paid baseline traffic through this adapter or relabel its timings. Next approach:
browser-native request interception preserving throttle, with redirect/worker
coverage and the same cumulative ledger. One failed baseline-transport approach;
no second approach attempted and no missing owner input. No repeat loop.

Actual check.cjs GPU in checks/cycle20-gpu.log: Chromium 149.0.7827.55,
ANGLE Metal Apple M2. Host Apple M2 / 8 GiB, not midrange; separate desktop
1280×800 DPR 1 and phone-sized 390×844 DPR 2, not physical phone. Production
build/tests/lint finished before production-startup-1798613874779. Fresh contexts,
cold caches, 20 Mbps/40 ms, fixed onboarding/common camera. All contexts closed
and browser clients disconnected. No launch bypass, endpoints or keys logged.

Normal-app GLB desktop/phone FCP 2240/2188 ms, first draw 3295.5/3259.1 ms,
fetch→draw 603.3/590.1 ms, worker compute 13.7/14.6 ms. Moving rendered FPS
60.0467/60.0437, geometry 100,516 triangles/4,029 ranges. Tasks 102/239/63 ms
desktop, 89/215 ms phone, zero page errors. Resources 6,804,581 B + 10,029 B
navigation each; GLB encoded 1,099,548 B. Final used heap 35,846,228/28,664,888 B;
backing storage 14,007,074/14,006,385 B. All 33/32 external attempts blocked.
First-draw deltas vs last good GLB +136.5/+101.9 ms; single samples do not show
product regression. Raw cycle20-last-good-production.json. Inspected both 5 s
screenshots; coverage still cropped. Requested 1500 captures actually bracket
2211.4–2907.6 / 2157.7–2745.5 ms. No precise 1.5 s capture or recognition/detail/
first-pixel claim. Historical 408 ms stall remains open; no budget/parity pass.
Four geometry/production traces: zero sensitive patterns in cycle20-trace-scan.json.

Validation: production build 4.13 s; repository lint passed (same three warnings),
new script lint passed; 21 geo/EPT and 17 benchmark/budget/gate tests passed.
Inventory 26/26. Raw logs checks/cycle20-*. Product sources/dependencies unchanged
against c6b93c43; no regression to revert. No Git writes, checkpoints, uploads,
messages, pushes, deployment, scene changes, viewer deliverable or step 1.

Cycle failures: three recovered operations (two research/module path lookups,
corrected by enumeration; smoke-script lint missing braces, fixed). No three
consecutive failures. One measured approach failure: route.fetch transport timing,
retained and rejected, not retried away. Latest smoke extends earlier passing
checks with calibration and real-ledger identity assertion. Next action is the
browser-native interception alternative, then controlled Google/original Boston
baselines. Equivalent quantized 2/8 km LODs, terrain/datum and format decision
remain outstanding. Step 0 only.

## Cycle 21 · native interception preserves measured browser throttle

Read four rules/design first, requested guidance/geospatial code and cached
issue/PR, prior-art and Boston bake/engine sources as data. Read cached cities
index once. Stayed on living/00-proof; controller untouched; municipal route
retired. First substantive action rendered existing real bounded geometry,
3,286 buildings, 738 ground fragments, 100,516 triangles. Screenshot inspected:
geometry-1798614012787/desktop-first-geometry.png. Initial invocation omitted
bundled-worker/gzip/scene-frame flags: draw 2081.3/2099.5 ms desktop/phone,
not equivalent to last good. Retained raw results and unmatched comparison
cycle21-last-good-geometry.json; do not interpret deltas as regression.
Corrected configuration run geometry-1798614110649: 766.2/770.6 ms,
+21.5/−9.2 ms versus cycle 20, pixel-identical screenshots in both profiles.
Raw cycle21-matched-geometry.json. No new source acquisition or public calls.

Added benchmark-only check-native-transport.cjs, a page-session CDP Fetch
request/response experiment using exclusively loopback data and a fresh MOCK
ledger. Native continuation preserves the browser network stack; no route.fetch.
Raw native-transport-1798614068005/result.json and calibration.png: direct/native/
native/direct 1,000,000 B at 20 Mbps/40 ms took 453.6/454.7/449.5/454.9 ms.
This resolves the prior measured throttle bypass for this page-session test,
not a city measurement or full live gate. Mock root reservations 1–20 were
persisted before server receipt, 302/503 consumed reservations, root 21 blocked,
and redirect destination never reached. One expected exhausted-ledger rejection
in errors, not an operational failure. Actual Google ledger byte-identical,
0/20, $0; no credentials read or paid traffic. Worker/popup coverage remains
unproven, so do not enable live traffic. Direct calibration disables interception
only on the controlled local static page. No second failed transport approach.

Actual check.cjs GPU saved checks/cycle21-gpu.log: Chromium 149.0.7827.55,
ANGLE Metal Apple M2. Host Apple M2 / 8 GiB, not midrange; desktop 1280×800
DPR 1 and separate phone-sized 390×844 DPR 2, not physical phone. Build/tests/
lint completed before native calibration and production-startup-1798614075049.
Fresh contexts, cold caches, 20 Mbps/40 ms, fixed onboarding/common camera.
Contexts closed and browser clients disconnected. No endpoint logged.

Normal-production desktop/phone FCP 2240/2224 ms; first draw 3262.3/3174.7 ms;
fetch→draw 571.7/739.7 ms; worker compute 15.6/13.5 ms. Moving rendered FPS
60.036/60.052; 100,516 triangles/4,029 ranges. Main tasks 89/227/55 ms desktop,
88/217 ms phone; zero errors. Resources 6,804,581 B + 10,029 B navigation each;
GLB encoded 1,099,548 B. Final used heap 35,879,820/27,637,676 B, not a bound.
All 33/33 external attempts blocked. First-draw deltas −33.2/−84.4 ms versus
cycle 20: single samples establish no regression. Raw cycle21-last-good-production.
Inspected both 5 s screenshots; coverage remains cropped. 1500 target captures
actually bracket 2201.8–2826.5 / 2183.7–2841.4 ms. No precise 1.5 s screenshot,
recognition/detail/first-pixel or baseline parity claim. Historical 408 ms stall
remains unresolved. Six traces scanned: zero sensitive patterns, cycle21-trace-scan.

Validation: production build 4.02 s; repository lint (same three warnings),
new script lint, 21 geo/EPT and 17 benchmark/budget tests passed. Inventory 26/26.
Logs checks/cycle21-*. Product sources/dependencies unchanged versus c6b93c43;
no product regression to revert. No Git writes, uploads, messages, pushes,
deployment, sandbox bypass, controller edits, saved scenes or step 1.

Cycle failures: two recovered operations: premature tail of pending test log,
and unmatched initial render configuration (retained, corrected explicitly).
No three consecutive failures; one historical rejected transport approach, native
calibration successful, full coverage pending. No missing owner input yet.
Next smallest action: verify worker/popup/redirect coverage for browser-native
interception using local mocks and persistent reservations, then controlled
Google/original Boston baselines. Equivalent quantized 2/8 km replacement LODs,
terrain/datum and format decision remain required. Step 0 only.

## Cycle 22 · measured native target gaps, ASK after two approaches

Read four rules/design first, requested local guidance/code and cached issue/PR,
prior-art and Boston bake/engine sources as data. Cached cities index read once.
Stayed on living/00-proof; municipal route retired; controller untouched.
First substantive action rendered existing pinned geometry before edits:
geometry-1798614191673, 3,286 buildings, 738 ground fragments, 100,516 triangles.
Inspected desktop-first-geometry.png. GLB fetch→draw 759.3/781.8 ms desktop/phone,
−6.9/+11.2 versus matched cycle 21, byte-identical screenshots. Raw comparison
cycle22-last-good-geometry.json. No new acquisition or public-site requests.

Substantive milestone: bounded local check-native-scope.cjs captured actual
page/dedicated/shared-worker/popup dispatch, redirect and reservation behavior.
Raw native-scope-1798614334665/result.json and calibration.png. Page/dedicated
returned [200, blocked, blocked]; shared/popup [200, 500, 500]. Four mock roots
reached the server; only two reservations existed. Shared/popup redirects and
explicit forbidden requests reached /forbidden. This is a measured scope failure,
not Google data or a passing live gate. Actual Google ledger byte-identical,
0/20 and $0; credentials never read, no paid traffic. Existing native page
throttle calibration remains valid but is insufficient. route.fetch previously
failed timing; page-native now fails complete coverage. Two gate approaches
rejected: ASK under owner's explicit rule before attempting a third design.
Proposed choice: context-wide native continuation gate, or defer Google and
prioritize controlled original Boston. No missing credentials claimed.

A multi-target attachment prototype failed initialization twice, then stalled.
Stopped the third invocation with Ctrl-C and changed approach to the bounded
scope audit; no further retries. Prototype source retained privately at
checks/cycle22-rejected-target-experiment.cjs. Its failure evidence directories
native-scope-1798614259832 and native-scope-1798614266941 retain initialization
observations; native-scope-1798614279113 contains the interrupted mock ledger
without a completed result. No successful coverage claim. Final audit has five-second worker timeouts and normal context
cleanup/disconnect. A read-only ps diagnostic was sandbox-denied; no bypass.

Actual check.cjs GPU recorded checks/cycle22-gpu.log: Chromium 149.0.7827.55,
ANGLE Metal Apple M2; host Apple M2 / 8 GiB, not midrange. Desktop 1280×800
DPR 1 and separate phone-sized 390×844 DPR 2 on same GPU, not physical phone.
Build 4.79 s, repository lint (same three warnings), script lint, 17 benchmark/
budget tests and 21 geo/EPT tests passed. Inventory 26/26. Logs checks/cycle22-*.

Production-startup-1798614313540 overlapped scope-audit work and is retained but
excluded from controlled timing claims. A sequential run after all scripts and
checks finished, production-startup-1798614349609, used fresh contexts, cold
caches, 20 Mbps/40 ms, fixed onboarding and common camera. Contexts closed and
client disconnected. Desktop/phone FCP 2196/2188 ms; first draw 3168.4/3244.7 ms;
fetch→draw 735.3/584.7 ms; worker compute 14.6/15.2 ms; moving rendered FPS
60.045/60.023. Both 100,516 triangles/4,029 ranges. Main tasks 76/214 ms desktop,
89/212 ms phone; zero page errors. Resources 6,804,581 B + 10,029 B navigation;
GLB encoded 1,099,548 B. Final heaps 27,669,008/27,752,152 B, not a memory bound.
All 33/34 external attempts blocked. Last-good deltas −93.9/+70.0 ms first draw,
−44/−36 ms FCP; single samples establish no regression. Raw comparison
cycle22-last-good-production.json. Inspected both 5 s screenshots, still cropped.
1500 target captures actually bracket 2159.9–2765.0 / 2154.1–2712.9 ms.
No precise 1.5 s screenshot, recognition/detail/first-pixel, memory/unload,
hidden-download or parity pass. Historical 408 ms stall remains unresolved.
Six geometry/production traces: zero sensitive patterns in cycle22-trace-scan.

Cycle failures: five operations (two initialization failures, one stalled
prototype, sandbox-denied process listing, overlapping first production sample).
After three prototype failures changed approach; independent work finished.
Two transport approaches now rejected; ask for direction, never loosen gates.
Product sources/dependencies unchanged versus c6b93c43; no product regressions
to revert. No Git writes, uploads, messages, pushes, deployment, sandbox bypass,
saved scene changes, controller edits or step 1. Original Boston/Google baselines,
equivalent quantized 2/8 km replacement LODs, measured terrain/alignment and
format decision remain outstanding. Decision record updated, not REVIEW.

## Cycle 23 · owner deferred Google; actual delayed replacement measured

Read log/four rules and design first, then requested repository guidance/code
and cached issue/PR, prior-art and Boston engine/bake material as data. Read
cached cities index once. Stayed on living/00-proof; no controller changes.
Owner decision resolves the prior ASK: defer Google, preserve 0/20 ledger,
$0, no paid requests or more interception work. No new acquisition this cycle.

Original Boston remains specifically blocked, not substituted. Cached tiles.ts
init requires original height/shore/metadata; lines 160–161 preload all far tiles
after first view at quality ≥0.7, and far tiles are excluded from eviction.
Research cache is not a complete bounded original app/data package. No verified
common-camera hook; a filtered visit would change original behavior. No public
visit or full archive download attempted. A bounded original package/camera
is still needed; this assessment is not a second failed browser approach.

Substantive milestone: benchmark-only bake-replacement plus production harness
mode renders actual coarse→fine replacement from existing licensed 2 km data.
Parent snaps horizontal positions to 2 m, vertical to 6.25 cm; fine to 6.25 cm.
Zero-area triangles removed: parent 85,283 triangles / 4,028 ranges; four fine
partitions total 99,940 triangles. GLB/LBT2 decode byte equality plus matching
materials/ranges asserted for every payload. Parent maximum coordinate error
0.999992 m, fine 0.03125 m relative to existing fixture, NOT survey alignment.
One whole parent range collapses; complete stable identity gate remains open.
Triangle-centroid partitions overlap geometrically; not clipped 1 km cells.
Coordinates are quantized but transport remains Float32; not final integer
codec/TilesRenderer candidate. Source geometry and MIT/ODbL notices retained.
Raw bake manifest: replacement-bake.json. No saved scene or product change.

Normal production UI/render loop, fixed camera [-6000,8000,6000] toward origin
for both formats/profiles, fresh contexts/cold caches, 20 Mbps/40 ms. Fourth
child HTTP response delayed 2500 ms. All children hidden until ready; one rAF
callback enables children/disables parent, which is disposed. Children unload
2500 ms later with 1000 ms absent observation. No manual renderer loop.
Sequential GLB/LBT2 raw directories: production-startup-1798615273388 and
production-startup-1798615314313. Summary: cycle23-replacement-summary.json.
Contexts closed and browser disconnected; no endpoint/credentials logged.

Actual check.cjs: Chromium 149.0.7827.55, ANGLE Metal Apple M2. Host Apple M2 /
8 GiB, not midrange; desktop 1280×800 DPR1, phone-sized 390×844 DPR2 on same
GPU, not physical phone. Layer-on→parent draw GLB 385.8/377.3 ms, LBT2
541.8/427.8 ms. All children drawn GLB 3102.6/3112.3 ms, LBT2 3313.3/3163.1 ms.
Parent gzip GLB/LBT2 578,791/726,936 B; all five payload transfers
1,370,675/1,925,301 B excluding shell/worker. Worker parent compute GLB
11.5/12.4 ms, LBT2 20.5/23.4 ms. Stationary rendered FPS 59.739/59.328 and
59.319/59.143; max frame intervals 74.7/74.7 and 62.6/66.1 ms. No parity claim.

Parent retained for 161–164 sampled frames until swap; zero blank visibility
samples. This does not prove every presented frame. Inspected GLB desktop
delayed/phone children and LBT2 desktop children/phone delayed screenshots:
full footprint visible, no cropping, same camera. Some parent screenshots have
normal app loading UI. Parent capture time brackets from layer-on GLB
417.3–541.9/400.5–534.0 ms, LBT2 567.6–683.8/446.3–567.8 ms. These show
visible geometry, not first presented pixels or recognizable coverage latency.
Recognition/useful detail remain null. Phase screenshots and capture sidecars
are in each run beside raw JSON/traces, including unloaded captures.

GLB active-interval tasks 60/58 ms; LBT2 none observed. Attribution unresolved;
no >50 ms gate pass. Peak sampled heaps GLB 55.91/53.52 MB, LBT2 50.54/58.73 MB.
Unloading changes renderer geometry count 11→7 in all profiles; zero fixture
requests start afterward during observation. Heap does not return to a proven
bound. No fixed-memory, cancellation/hidden-layer, failed-child or 8 km pass.
Zero page errors. Six traces scanned with zero sensitive patterns, recorded
in cycle23-trace-scan.json. All external traffic remains blocked.

Last-good whole-mesh production control, run sequentially after replacement:
production-startup-1798615350072, first draw 3150.5/3152.8 ms,
−17.9/−91.9 versus cycle22; tasks max 213/213 ms, zero errors. Raw deltas
cycle23-last-good.json. Single samples establish no regression; product source
and dependencies still match c6b93c43. No regression to revert. Old camera
control is distinct from the new full-footprint replacement camera.

Validation: production build 4.63 s; repository lint passes with same three
warnings; final benchmark script lint passes; 13 existing benchmark tests and
21 geo/EPT tests pass. Offline bake pair/range coverage assertions and four
browser retention/no-blank visibility assertions pass. Logs checks/cycle23-*.
Five recovered operation failures: one optional eslint config path lookup,
four lint validations needing declaration/braces/lifetime fixes. Replaced
formatter/fixer alternation with explicit brace edits; final validation passes.
An overbroad metadata print was truncated; narrowed subsequent reporting.
No failed rendering approaches, no unresolved consecutive failures, no new
owner input needed for independent work. Performance failures retained.

Next smallest action: replace Float32 transport with equivalent integer
quantized payloads and clipped nested bounds; preserve collapsed feature mappings,
then extend the pinned 8 km source window. Original Boston/Google parity,
surveyed positioning/heights, recognition/detail and memory gates remain required.
One-page decision updated; CONTINUE, not REVIEW, never step 1. No Git writes,
PR messages, uploads, pushes, merge, deployment, paid usage or unrelated changes.
Reproduction/evidence summary is in README for owner's PR; no PR published.

## Cycle 24 · clipped nested cells rendered; increased costs retained

Read log/four rules and design first, required local guidance/geospatial code,
cached #2090/#2320 (lessons only), prior-art and Boston bake/engine material
as data. Cached cities index read once; no source reacquisition or public-site
requests. Stayed on living/00-proof; controller untouched. Google remains
owner-deferred, persistent ledger 0/20, $0; no gate work or paid dispatch.
Original Boston remains blocked by missing bounded runnable original app/data
and verified common-camera access. Cached init needs original height/shore;
update preloads all far tiles at quality >=0.7 and exempts far tiles from
cache eviction. No filtered/unrestricted visit or bulk archive request; no
substitution of our fixture for that baseline. No new failed baseline approach.

Substantive milestone: benchmark-only triangle clipping of the existing real
2 km source into a parent and four nested 1 km cells. Clip and quantize in the
pinned Boston east/up/south frame, then WGS84/ECEF transform to scene. This
replaces overlapping centroid partitions. Parent 85,325 triangles, children
102,497 total. Half-open internal-edge ownership avoids duplicated coplanar
walls; tests cover area conservation, interpolated elevations, edge ownership
and outside rejection. Bounds asserted for every snapped output vertex in the
source frame. Source hash verified; all original identity/provenance fields
asserted unchanged. All 4,029 range records remain in every payload; zero-vertex
records explicitly identify clipping/quantization absence (two in parent).
This preserves metadata, not selectable geometry or a complete edits gate.
GLB/LBT2 byte equality of decoded positions/materials/ranges passes for all five
pairs. Parent grid 2 m horizontal/6.25 cm vertical; fine 6.25 cm. Maximum source
coordinate snap errors 0.999969/0.03125 m, not surveyed alignment. Float32
transport remains; tile-local integer codec and TilesRenderer still outstanding.

Actual check.cjs recorded checks/cycle24-gpu.log: Chromium 149.0.7827.55,
ANGLE Metal Apple M2. Host Apple M2 / 8 GiB, not midrange. Desktop 1280x800 DPR1;
phone-sized 390x844 DPR2 on same host/GPU, not a physical phone. Build 4.85 s;
repository lint passes (same three warnings); script lint, 14 benchmark tests
and 21 geo/EPT tests pass. Bake source/range/bounds/equivalence assertions pass.
Raw logs checks/cycle24-*. No product/dependency diff versus c6b93c43.

First GLB run production-startup-1798615583918 overlapped the tail of validation;
retained and excluded from controlled timings. Sequential controlled GLB/LBT2:
production-startup-1798615625525 / production-startup-1798615662003. Same existing
production harness, camera [-6000,8000,6000] toward origin, cold contexts/caches,
20 Mbps/40 ms, normal UI/render loop, fourth child delayed 2500 ms. Browser
contexts closed and client disconnected. External requests blocked; endpoint
not logged. Raw profiles, traces, parent/delayed/children/unloaded screenshots
and actual capture-time sidecars retained. Inspected GLB desktop delayed/phone
children and LBT2 desktop children/phone delayed: full footprint, no cropping.

Layer-on -> parent draw GLB 650.1/508.6 ms desktop/phone; LBT2 861.7/871.2 ms.
All children first drawn GLB 3354.7/3210.7 ms; LBT2 3664.7/3678.5 ms. Worker
parent compute 12.5/14.1 and 25.4/25.7 ms. Gzip parent bodies GLB 926,737 B;
LBT2 1,781,084 B. All five payload transfers 2,337,166 / 4,368,914 B excluding
shell/worker, exceeding ideal 2 MB. Float32 transformation loses exact grid
byte patterns; repeated empty child metadata also costs bytes. Larger/slower
results retained as evidence, not hidden or reverted to overlapping geometry.
Compared with cycle23, parent draw +264.3/+131.3 ms GLB, +319.9/+443.4 LBT2;
transfer +966,491/+2,443,613 B. Changed geometry/quantization frame/metadata
means these are descriptive deltas, not matched regression proof. Raw deltas:
cycle24-replacement-deltas.json; bake pinned cycle24-replacement-bake.json.

Stationary rendered FPS GLB 59.352/59.347, LBT2 59.360/59.169; maximum intervals
75.4/68.0 and 67.4/67.3 ms. Overlapping active long tasks GLB 58/53 ms, LBT2
53/52 ms, attribution unresolved; no >50 ms pass. Zero page errors. Parent
retained 159–166 sampled frames; zero blank visibility samples, not proof of
every presented frame. Peak sampled heaps GLB 55.91/56.05 MB, LBT2 48.44/48.26 MB.
All unload geometry counts 11->7; zero fixture requests start in following 1 s.
Not fixed memory, cancellation, failed-child or hidden-layer proof. First visible
pixels, recognizable coverage and useful detail remain unmeasured; draw times
are not substituted. Summary/assertions: cycle24-replacement-summary.json.

Unchanged whole-mesh production control run after both candidates:
production-startup-1798615696746. First draw 3150.5/3246.4 ms desktop/phone,
0/+93.6 ms vs cycle23; max tasks 214/211 ms, zero errors. Single samples do not
establish a regression. Raw cycle24-last-good.json. Six controlled traces scanned:
zero sensitive patterns, cycle24-trace-scan.json. No product regression to revert.

Cycle failures: four recovered operations: initial nonexistent optional research
path; premature check-log reads; overlapping first browser sample; Python summary
used len() on integer error count. Research path corrected, completed checks
read, sequential browser run retained, summary type corrected. No three
consecutive failures or two new failed approaches; no new owner input required
for independent work. Historical blocked routes not retried. No Git writes,
uploads, PR messages, pushes, merge, deployment, saved-scene changes, sandbox
bypass, controller edits or step 1. Reproduction/PR evidence summary in README;
one-page decision updated. CONTINUE, format decision pending, not REVIEW.

Next smallest action: encode equivalent tile-local integer quantized payloads
with explicit transforms and sparse identity mappings, then extend pinned 8 km
licensed bounds. Preserve this slower bounded control. Original Boston/Google
parity, surveyed positioning/heights, recognition/detail, stable selectable LOD
features and memory/performance gates remain required before owner review.

## Cycle 25 · failed-child retention rendered in production

Read log/four rules and design first, required local guidance/geospatial code,
cached issue/PR lessons and prior-art/engine/bake material as data. Cached
cities index read once. Stayed on living/00-proof; controller untouched.
Original Boston still lacks bounded runnable original app/data and verified
common-camera access; its far preload/eviction caveats persist. No new public
visit, acquisition, inventory cycle or failed baseline approach. Google remains
owner-deferred, ledger 0/20, $0, no paid requests or interceptor work.

Smallest substantive milestone: benchmark-only failed-child lifecycle using
unchanged cycle24 clipped 2 km GLB/LBT2 payloads. LIVING_FAIL_CHILD=1 returns
HTTP 503 for fourth child after 2500 ms. Loader checks HTTP status; all settled
results preserve three prepared hidden children and retain parent another
2500 ms, then dispose all geometry/materials. No retries. Existing success mode
still swaps when all four children are ready. No product or saved-scene changes.

Actual check.cjs: Chromium 149.0.7827.55, ANGLE Metal Apple M2; Apple M2 / 8 GiB,
not midrange. Desktop 1280x800 DPR1 and separate phone-sized 390x844 DPR2 on
same GPU, not physical phone. Production normal UI/render loop, cold caches,
20 Mbps/40 ms, same full-footprint camera [-6000,8000,6000]. Failure evidence:
production-startup-1798615853093 GLB and -1798615890658 LBT2. LBT2 navigation
overlapped brief local summary/lint work; excluded from controlled startup
comparisons, retained for lifecycle observations. Contexts closed and browser
client disconnected. All external requests blocked; no endpoint printed.

Four browser assertions pass: exactly five unique payload requests, one 503,
three prepared children, no child draw, parent draws >=2 s after failure,
zero blank visibility samples (300–303 retained-parent samples). Not proof of
every presented frame. Inspected GLB desktop/phone failed screenshots, LBT2
phone failed, successful GLB desktop children and GLB unloaded screenshot:
full footprint retained then absent on unload. Screenshots/capture-time sidecars,
raw profile JSON and traces are local. Summary: cycle25-failure-summary.json.
Layer-on parent draw GLB 485.8/510.3 ms, LBT2 1002.5/1000.9 ms desktop/phone.
Failure observed GLB 3091.2/3074.7 ms, LBT2 3595.3/3595.4 ms. Failure-scenario
payload transfer 2,111,985 / 3,990,048 B; not successful-detail transfer.
Rendered FPS GLB 59.138/59.142; LBT2 59.348/59.333. GLB active tasks 57/50/51 ms
and 58 ms; LBT2 none observed. Attribution unresolved, no >50 ms gate pass.
Peak sampled heaps 49.08/56.15 MB and 49.43/58.74 MB. Renderer geometries 8→7:
only parent uploaded; hidden children never allocated GPU buffers. CPU disposal
is not proven heap reclamation or fixed memory. No fixture requests in 1 s
post-unload; no hidden cancellation/timeout/retry gate claim. Zero page errors.
Recognition, first visible pixels and useful detail remain null, not substituted.

Sequential successful GLB replacement control -1798615930571: parent draw
611.7/596.3 ms, children 3332.4/3304.7 ms, FPS 59.375/59.290, unchanged transfer.
Versus cycle24: parent -38.4/+87.7 ms, children -22.3/+94.0 ms; zero blanks/errors,
58 ms active task both. Single samples establish no regression/parity. Summary
and raw deltas: cycle25-success-summary.json, cycle25-success-deltas.json.
Whole-mesh production control after replacement -1798615969005: first draw
3152.9/3156.3 ms, +2.4/-90.1 ms vs cycle24, tasks max 210/209 ms, zero errors.
Raw cycle25-last-good.json. Product/dependencies unchanged versus c6b93c43;
no product regression to revert. Eight traces scanned; one case-insensitive
key-like pattern conservatively redacted without printing its value. Final
sensitive-pattern count zero; standalone PNGs unchanged. cycle25-trace-scan.json.

Validation: production build 4.75 s; lint passes with same three warnings;
script lint and diff whitespace checks pass; 14 benchmark tests and 21 geo/EPT
tests pass. Raw logs checks/cycle25-*. Six profile lifecycle assertions pass
(four failure, two success). Cycle failures: one recovered lint brace error,
one premature test-log read, one overlapping LBT2 navigation sample excluded
from controlled startup claims, one conservative trace-pattern redaction.
No repeated failed approach or unresolved consecutive failure; independent
work can continue without owner input. No Git writes, messages, PR publication,
uploads, merge, pushes, deployment, sandbox bypass or step 1.

Decision/reproduction docs updated with private evidence paths for owner's PR.
Next: equivalent tile-local integer transport with explicit transforms/sparse
identity mappings, then pinned 8 km extension. This cycle closes an independent
failed-child control only; it does not replace that priority. Original Boston/
Google parity, measured terrain/alignment, recognition/detail, selectable feature
identity and memory/performance gates remain outstanding. CONTINUE, not REVIEW.

## Cycle 26 · equivalent integer payloads rendered in production

Read log/four rules and design first; consulted required repository guidance,
geospatial code, cached #2090/#2320 lessons and prior-art/Boston bake/engine
material as data. Cached cities index read once; no inventory/acquisition or
public-site requests. Stayed on living/00-proof; controller untouched.
Original Boston remains specifically blocked by missing bounded runnable original
app/data and verified common-camera access, with original height/shore and far
preload/eviction requirements unchanged. No failed route retried or fixture
substituted for that baseline. Google owner-deferred; ledger 0/20, $0, no paid
requests or interception work.

Substantive milestone: optional LIVING_INTEGER=1 bake encodes the existing clipped
2 km parent/four children as signed int16 tile-local positions. GLB uses
KHR_mesh_quantization, SHORT VEC3 with 8-byte aligned stride and explicit node
scale/translation. LBT2 uses equivalent padded i2×4 component deltas, zigzag and
byte planes, adapted from pinned MIT codec with notice retained. Worker expands
to Float32 and computes normals; no GPU memory reduction claimed. Both decoders
match byte-for-byte, including groups/materials/4,029 typed source range records.
Installed GLTFLoader independently verifies all five tiles' world positions.
Overflow/truncation rejected. Sparse mappings and TilesRenderer remain pending.
Original source and no-flag Float32 bake remain reproducible.

Additional scene-space 6.25 cm quantization follows source clipping/snapping and
WGS84/ECEF conversion. Translation lies on that grid; maximum extra coordinate
error 0.03125 m per axis in all tiles, not geographic accuracy. Triangle counts
unchanged: parent 85,325, children 102,497. Offline quality audit found four newly
zero-area fine triangles (0/1/1/2 by child, parent 0), retained in measured data.
This is an unresolved quantization quality limitation, not alignment or geometry
quality passed. Source identities remain, including empty records; not selectable
feature parity. Raw audit cycle26-quantization-degeneracy.json. Bake transforms,
payload/decoded hashes and sizes in cycle26-replacement-bake.json.

Actual check.cjs: Chromium 149.0.7827.55, ANGLE Metal Apple M2; host M2 / 8 GiB,
not midrange. Desktop 1280×800 DPR1; separate phone-sized 390×844 DPR2 on same
GPU, not physical phone. All validation finished before sequential browser runs:
GLB production-startup-1798616168056, LBT2 -1798616203032; whole-mesh control
-1798616237284. Cold contexts/caches, 20 Mbps/40 ms, same full-footprint camera
[-6000,8000,6000], normal production UI/render loop, child four delayed 2500 ms.
All external traffic blocked; contexts closed and browser client disconnected.
No endpoint/keys printed. Raw profiles, traces and parent/delayed/children/unloaded
PNGs with actual capture-time sidecars retained locally.

Layer-on→parent draw GLB 405.0/358.4 ms, LBT2 283.8/266.3 desktop/phone.
All children drawn GLB 3106.0/3045.6 ms, LBT2 2987.6/2974.3 ms. Worker parent
compute 13.4/15.6 and 18.5/18.0 ms. Parent gzip GLB/LBT2 561,099/382,079 B;
all five payload transfers 1,609,333/1,320,996 B, excluding shell/worker.
Compared to cycle24 Float32, transfers −727,833/−3,047,918 B. Coordinates changed
by additional quantization; descriptive deltas only, not matched quality/parity
proof. cycle26-replacement-summary.json and cycle26-replacement-deltas.json.

Stationary rendered FPS GLB 59.707/59.533, LBT2 59.326/59.284. Max intervals
72.2/77.4 and 78.4/77.7 ms. Active tasks GLB 57/61 ms, LBT2 62/62 ms;
attribution unresolved, no >50 ms gate pass. Peak sampled heaps GLB
57.12/49.70 MB, LBT2 56.38/56.07 MB. Unload geometry counts 11→7 in all profiles;
zero fixture requests start in following 1 s. Not fixed memory, CPU reclamation,
hidden-layer/cancellation or 8 km proof. Zero page errors; parents retained
158–160 sampled frames, zero blank visibility samples. Inspected GLB desktop
delayed, LBT2 phone delayed and desktop children: full uncropped footprint,
normal loading UI crossing early views. Draw callbacks are not presented pixels;
first visible pixels, recognizable coverage and useful detail remain unmeasured.

Whole-mesh production control first draw 3238.7/3289.9 ms, +85.8/+133.6 vs cycle25;
max tasks 211/213 ms, zero errors. Slower observations retained in
cycle26-last-good.json. Single samples establish no regression. Product sources/
dependencies unchanged versus c6b93c43; no product regression to revert. Six
traces conservatively scanned/redacted for nine pattern matches (including
already-redacted URL fields); final zero matches, cycle26-trace-scan.json.
Matched values never printed; standalone PNGs unchanged.

Validation: production build 4.66 s; repository lint passes with same three
warnings, final script lint passes; 16 benchmark tests and 21 geo/EPT tests pass.
Four browser retention/no-blank assertions pass. Raw checks/cycle26-*.
Failures: integer byte assertion exposed signed-zero mismatch; canonicalized
zero before JSON encoding and final bake/tests pass. One lint brace error fixed.
One premature geo-test log read and one overbroad geometry print corrected by
waiting/narrowing output. No repeated failed approach, no three consecutive
failures, no unresolved operational blocker requiring owner input. Quantization
triangle loss remains a recorded candidate limitation for next work.

Decision/reproduction docs updated for owner's PR; no public PR message or raw
upload. No Git writes, saved-scene changes, pushes, merges, deployment, paid
usage, sandbox bypass or step 1. CONTINUE, not REVIEW: format approval pending.
Next smallest action: resolve additional integer-grid triangle loss with explicit
range preservation, then sparse identity metadata and pinned 8 km extension.
Original Boston/Google parity, surveyed positioning/heights, recognition/detail,
fixed memory and performance gates remain required before owner review.

## Cycle 27 · triangle-preserving integer payloads rendered

Read log/four rules and design first; consulted required guidance/geospatial code
and cached issue/PR, prior-art and Boston bake/engine material as data. Cached
cities index read once. Stayed on living/00-proof, controller untouched. No source
acquisition, public visit, paid request or interceptor work. Original Boston
remains blocked by missing bounded runnable original app/data and common-camera
access; no failed approach retried, no substituted fixture baseline. Google stays
owner-deferred, ledger 0/20, $0; required parity unmeasured.

Substantive milestone: benchmark-only adaptive int16 precision preserves all four
triangles additionally collapsed in cycle26. Halve the scene grid when a nonzero
input triangle becomes zero-area; reject overflow/precision exhaustion rather
than removing faces. Three children select 1/32 m, parent/child 0 retain 1/16 m.
Every triangle/order/group and 4,029 source range records preserved, both formats
byte-equivalent; independent GLTFLoader world-position checks pass. This is not
source snapping recovery, topology, seam or geographic accuracy proof. Mixed
precision boundaries need a seam audit. Bake pinned cycle27-replacement-bake.json.

Actual check.cjs recorded in checks/cycle27-gpu.log: Chromium 149.0.7827.55,
ANGLE Metal Apple M2, host M2 / 8 GiB, not midrange. Separate desktop 1280×800
DPR1 and phone-sized 390×844 DPR2 profiles on same GPU, not physical phone.
Validation finished before sequential production browser runs: GLB
production-startup-1798616457088; LBT2 -1798616493784; unchanged whole-mesh
control -1798616530494. Cold contexts/caches, 20 Mbps/40 ms, same camera
[-6000,8000,6000], normal editor UI/render loop, fourth child delayed 2500 ms.
External requests blocked; contexts closed and client disconnected. Endpoint
never printed. Raw measurements, phase screenshots/capture sidecars and six
sanitized traces local; final scan zero sensitive-pattern matches.

Layer-on parent draws GLB 454.2/404.8 ms desktop/phone; LBT2 458.7/493.1 ms.
All children drawn 3137.6/3103.2 and 3192.1/3243.3 ms. Five payload transfers
1,617,389 / 1,336,482 B, excluding shell/worker, +8,056/+15,486 vs cycle26.
Parent gzip unchanged 561,099/382,079 B. Parent timing deltas +49.2/+46.4 and
+174.9/+226.8 ms; slower results retained. Changed child precision and one sample
per profile prevent causal regression/parity claims. Raw cycle27-replacement-
summary.json and cycle27-replacement-deltas.json; four retention assertions pass.

Rendered FPS GLB 59.537/59.729, LBT2 58.768/59.383; max intervals 65.3/72.5 and
69.6/63.3 ms. Active tasks GLB none/56 ms, LBT2 53/50 ms; attribution unresolved,
no >50 ms gate pass. Peak heaps 49.65/57.28 and 50.48/51.52 MB. Unload geometries
11→7; no fixture request starts in following second. Not fixed memory or hidden
cancellation proof. Zero page errors/blank visibility samples, parent retained
158–163 samples. Inspected GLB desktop delayed, LBT2 phone delayed/desktop
children: uncropped footprint, loading UI overlaps early capture. First presented
pixels, recognition and useful detail remain null; callbacks are not substituted.

Whole-mesh control first draw 3336.1/3155.7 ms, +97.4/−134.2 vs cycle26; max tasks
218/214 ms, zero errors. cycle27-last-good.json. Product/dependencies unchanged
versus c6b93c43; no product regression to revert. Build 4.51 s, repository lint
passes (same three warnings), script lint passes, 17 benchmark plus 21 geo/EPT
tests pass. Raw checks/cycle27-*. One recovered lint brace failure; one wrong
optional research path recovered; one overbroad geometry summary print narrowed.
No repeated failed approach or unresolved operational failure requiring input.
No Git writes, uploads, messages, pushes, merge, deployment, scene format changes,
sandbox bypass or step 1. Decision/PR reproduction summary updated locally.

Next smallest action: audit shared clipped boundaries under mixed integer grids,
then sparse identity mappings and pinned 8 km extension. Original Boston/Google,
recognition/detail, surveyed alignment/heights, fixed memory and performance gates
remain required. CONTINUE, not REVIEW; format approval pending.

## Cycle 28 · shared child grid removes measured transport gaps

Read log/four rules and design first; consulted required local guidance and
geospatial code, cached #2090/#2320 lessons and prior-art/Boston engine/bake
material as data. Cached cities index read once. Stayed on living/00-proof;
controller untouched. No acquisition, public visits, paid requests or interceptor
work. Original Boston remains blocked by missing bounded runnable original
app/data and verified common-camera access. No failed route retried or fixture
substituted. Google owner-deferred, ledger preserved 0/20, $0, parity unmeasured.

Substantive milestone: new benchmark-only shared-position audit found 111/345
and 123/335 mismatches on child pairs 0–1 and 0–2, max gaps 0.0441942/0.03125 m.
Other pairs had none. Raw input/output positions and payload hashes retained in
cycle28-seams.json. LIVING_SHARED_GRID=1 starts all children on 1/32 m; parent
retains 1/16 m. Triangle-preserving adaptive quantization remains; bake rejects
shared-position gaps. After correction, all 1,252 pairwise shared positions
match exactly. Both codecs equivalent, independent GLTFLoader checks pass,
triangles/order/materials/4,029 typed ranges unchanged. Raw after audit:
cycle28-shared-grid-seams.json; bake cycle28-replacement-bake.json. This does not
validate unmatched tessellation/T-junctions, source snapping, parent-child seams,
source accuracy or surveyed heights. No product code or scene format changed.

Actual check.cjs: Chromium 149.0.7827.55, ANGLE Metal Apple M2, host M2 / 8 GiB,
not midrange. Desktop 1280×800 DPR1; separate phone-sized 390×844 DPR2 on same
GPU, not physical phone. Validation finished before sequential browser runs:
production-startup-1798616721455 GLB, -1798616756746 LBT2, -1798616796844 unchanged
whole-mesh control. Cold caches/contexts, 20 Mbps/40 ms, same full-footprint camera
[-6000,8000,6000], normal production UI/render loop, fourth child delayed 2500 ms.
External traffic blocked. Contexts closed/client disconnected, endpoint not logged.
Raw profiles, traces, parent/delayed/children/unloaded PNGs and capture sidecars
retained. Inspected GLB desktop delayed/phone children, LBT2 phone delayed/desktop
children: uncropped full footprint; loading indicator overlaps early geometry.

GLB parent draw 418.6/360.4 ms desktop/phone, all children 3122.0/3048.3 ms;
LBT2 parent 425.0/429.5 ms, children 3178.6/3185.6 ms. Five payload transfers
1,623,148 / 1,343,977 B excluding shell/worker, +5,759/+7,495 B versus cycle27.
Parent gzip unchanged 561,099/382,079 B. Parent draw deltas −35.6/−44.4 and
−33.7/−63.6 ms. Single observations and changed child precision are not causal
improvement or parity proof. Summary/deltas cycle28-replacement-{summary,deltas}.json.
Four browser retention/no-blank assertions pass, 159–161 parent samples, zero
page errors. First presented pixels, recognition and useful detail remain null.

Rendered FPS GLB 59.488/59.532, LBT2 58.930/59.119; max frame intervals
71.8/75.5 and 80.8/73.7 ms. Active tasks GLB 53/58 ms, LBT2 65+53/57 ms;
attribution unresolved, >50 ms gate not passed. Peak sampled heaps
57.09/55.84 and 50.41/53.85 MB. Unload geometries 11→7 in all profiles; zero
fixture request starts in following second. Not fixed memory, CPU reclamation
or hidden cancellation proof. Whole-mesh control first draw 3287.3/3133.5 ms,
−48.8/−22.2 vs cycle27; max tasks 218/213 ms, zero errors, cycle28-last-good.json.
Six traces scanned: zero sensitive-pattern matches, cycle28-trace-scan.json.

Validation: build 4.33 s, repository lint passes with same three warnings,
script lint and diff whitespace pass; 19 benchmark and 21 geo/EPT tests pass.
Raw checks/cycle28-*. Product/dependencies unchanged versus c6b93c43; no product
regression to revert. Cycle operational failures: 0, failed approaches: 0.
Measured seam defect corrected on first approach. Historical blocked routes not
retried. No Git writes, uploads, messages, PR publication, pushes, merge,
deployment, sandbox bypass or step 1. Decision and PR reproduction summary updated.

Next smallest action: extend to pinned 8 km bounds with equivalent licensed data
and sparse identity mapping. Original Boston/Google parity, recognition/detail,
surveyed alignment/heights, full seam topology, fixed memory and performance gates
remain required. CONTINUE, not REVIEW; format decision pending.

## Cycle 29 · sparse identity payloads rendered in production

Read log/four rules and design first; consulted required repository guidance/code,
cached #2090/#2320 lessons and prior-art/Boston bake/engine material as data.
Cached cities index read once. Stayed on living/00-proof; controller untouched.
No acquisition, public visit, paid request or interceptor work. Original Boston
remains blocked by missing bounded runnable original app/data and verified common
camera; failed routes not retried, fixture not substituted. Google owner-deferred,
ledger preserved 0/20, $0, required parity unmeasured.

Substantive milestone: optional LIVING_SPARSE=1 integer bake carries nonempty
ranges with typed IDs/versions/fragments and sourceRangeIndex. Full 4,029-record
tile reports retain empty records offline; manifest explicitly lists absence
indices. Parent/children carry 4,027/1,783/1,053/923/391 ranges. Exact nonempty
range mapping, uniqueness, vertex coverage, both decoder equality, independent
GLTFLoader world positions and shared-grid seams pass. All decoded geometry
hashes equal cycle28. Indices are mapping aids, not persistent IDs. Not selectable
runtime identity, topology, source accuracy or surveyed height proof.

Actual check.cjs: Chromium 149.0.7827.55, ANGLE Metal Apple M2, host M2 / 8 GiB,
not midrange. Desktop 1280×800 DPR1; separate phone-sized 390×844 DPR2 on same GPU,
not physical phone. First GLB run production-startup-1798616946693 overlapped
identity test/lint and GPU check; excluded explicitly, retained raw evidence.
Clean sequential runs after validation: GLB -1798616981712, LBT2 -1798617018489,
unchanged whole-mesh control -1798617055271. Cold caches/contexts, 20 Mbps/40 ms,
same full-footprint camera [-6000,8000,6000], normal production UI/render loop,
fourth child delayed 2500 ms. External traffic blocked; contexts closed and
client disconnected. Endpoint never printed. Raw profiles, traces, phase PNGs
and capture sidecars retained locally. Eight traces scanned/redacted, final zero
sensitive-pattern matches; screenshots unchanged.

GLB parent callbacks 488.4/353.0 ms desktop/phone, children 3121.7/2988.9 ms;
LBT2 parent 407.3/413.7 ms, children 3126.8/3119.1 ms. Five payload transfers
1,375,514/1,099,125 B excluding shell/worker, −247,634/−244,852 versus cycle28.
Parent gzip grows 11,376/12,117 B to 572,475/394,196 B. Parent callback deltas
+69.8/−7.4 and −17.7/−15.8 ms. Slower sample retained; one sample per profile
cannot establish causal improvement or parity. Summary, deltas, payload hashes
and identity comparison in cycle29-*.json.

Rendered FPS GLB 59.323/59.349, LBT2 59.355/58.912; max frame intervals
73.6/77.7 and 65.1/79.8 ms. Active tasks GLB 56 and 61+50 ms; LBT2 none and
63+51 ms. Attribution unresolved; >50 ms gate not passed. Peak heaps
50.76/50.51 and 56.10/57.79 MB. Unload geometries 11→7, no fixture requests
start during following second. Not fixed-memory/CPU reclamation or hidden
cancellation proof. Four retention assertions pass, 154–161 parent samples,
zero blank visibility samples/page errors. Inspected GLB desktop delayed, LBT2
phone delayed/desktop children: full uncropped footprint; loading UI crosses
early geometry. Presented pixels, recognition and useful detail remain null.

Whole-mesh control first draw 3142.2/3157.6 ms (−145.1/+24.1 versus cycle28),
max tasks 212/210 ms, zero errors. Product/dependencies unchanged versus c6b93c43;
no product regression to revert. Build 3.88 s; repository lint passes with same
three warnings, script lint passes; 19 benchmark plus 21 geo/EPT tests pass,
three identity tests rerun after stronger exact-count assertion. Checks/cycle29-*.
Failures: one overlapping sample excluded/repeated cleanly; one premature log
read; one overbroad host JSON print; one missing summary.json read corrected by
reading raw profiles. No repeated failed approach or three consecutive failures.
No unresolved new operational blocker requiring input. Historical routes not retried.

Decision and local PR reproduction summary updated. No Git writes, raw uploads,
messages, pushes, merge, deployment, saved-scene changes, sandbox bypass or step 1.
Next smallest action: extend equivalent licensed data to pinned 8 km bounds;
retain this 2 km control. Original Boston/Google parity, recognition/detail,
surveyed alignment/heights, full topology, fixed memory and performance gates
remain required. CONTINUE, not REVIEW; format approval pending.

## Cycle 30 · hide during delayed loading measured in production

Read log/four rules and design first; consulted required repository guidance,
geospatial code, cached #2090/#2320 lessons and prior-art/Boston bake/engine
material as data. Cached cities index read once. Stayed on living/00-proof,
controller untouched. No acquisition, public visit, paid request or interceptor
work. Original Boston still lacks bounded runnable original app/data and verified
common-camera access; no failed route retried or fixture substituted. Google
owner-deferred, ledger unchanged 0/20, $0; required parity remains unmeasured.

Substantive independent milestone: benchmark-only LIVING_HIDE_DURING_LOAD=1
hides its group 500 ms after parent draw, aborts fetches, terminates/rejects
pending worker jobs, disposes loaded meshes and observes 3500 ms after unload.
Server records response dispatch/cancellation and sends no delayed body after
connection destruction. check-hidden.cjs verifies four actual browser profiles:
no child draw, post-hide preparation or new benchmark request; delayed child
cancelled before dispatch. This is not a product lifecycle implementation.
Already decoded hidden children were never uploaded: geometry counts 8→7,
not full replacement's 11→7. Cancellation during active transfer/decode, CPU
reclamation and fixed memory remain unproven.

Actual check.cjs recorded Chromium 149.0.7827.55, ANGLE Metal Apple M2; host
M2 / 8 GiB, not midrange. Desktop 1280×800 DPR1; phone-sized 390×844 DPR2 on
same GPU, not physical phone. Tests/lint/build completed before browser runs.
Sequential hide runs GLB production-startup-1798617230015, LBT2 -1798617268539;
matched replacement GLB -1798617308305, LBT2 -1798617339924; unchanged whole-mesh
control -1798617371426. Cold contexts/caches, 20 Mbps/40 ms, fixed full-footprint
camera [-6000,8000,6000], normal UI/render loop, fourth child delayed 2500 ms.
External traffic blocked; contexts closed/client disconnected, endpoint never
printed. Raw profiles, server transfer logs, traces, PNGs and capture sidecars
local. Ten traces scanned/redacted, zero remaining sensitive-pattern matches.

Hide runs: GLB parent callbacks 420.1/493.4 ms desktop/phone; LBT2 333.3/280.4 ms.
Hide-to-unload GLB 1.6/1.5 ms, LBT2 0.9/1.5 ms. Observation after unload
3501–3503 ms, 210–211 hidden samples. No >50 ms tasks in these short windows,
zero page errors. Peak sampled heaps 48.48/48.16 and 49.46/48.68 MB. Inspected
GLB desktop and LBT2 phone delayed/hidden screenshot pairs: complete uncropped
parent before hide, absent afterward; normal loading UI crosses early geometry.
Raw cycle30-hidden-summary.json; this finite case does not certify zero hidden
downloads for every lifecycle, worker cancellation under load or memory limits.

Matched normal replacement: GLB parent 498.3/492.8 ms, all children
3150.4/3129.7 ms; LBT2 parent 309.5/281.8, children 2980.3/2956.8 ms.
Payload transfers unchanged 1,375,514/1,099,125 B excluding shell/worker;
all ten payload hashes and manifest equal cycle29. Parent deltas +9.9/+139.8
and −97.8/−131.9 ms. Slower results retained. Single samples establish no causal
improvement/regression or parity. FPS 58.946/58.921 and 59.714/59.306;
max intervals 68.3/69.2 and 64.0/78.1 ms. Active tasks GLB 52+50/53 ms,
LBT2 none/63 ms. Attribution unresolved; >50 ms gate not passed. Peak heaps
56.10/56.65 and 55.92/50.56 MB. Four retention/no-blank assertions pass,
zero errors, unload counts 11→7. Inspected LBT2 desktop children screenshot:
complete footprint. First presented pixels, recognition and useful detail
remain null. Raw cycle30-replacement-{summary,deltas}.json.

Whole-mesh control first draw 3143.7/3257.3 ms, +1.5/+99.7 versus cycle29;
max tasks 212/214 ms, zero errors. Raw cycle30-last-good.json. Product source/
dependencies unchanged versus c6b93c43; no product regression to revert.
Build 4.44 s, repository lint passes with same three warnings; script lint,
19 benchmark tests, 21 geo/EPT tests and diff whitespace pass. Raw checks/cycle30-*.
Operational failures 0; failed approaches 0; no new blocker requiring input.
Historical failed routes not retried. No Git writes, messages, PR publication,
raw uploads, pushes, merge, deployment, saved-scene changes, sandbox bypass or
step 1. Decision/reproduction docs updated for owner's PR.

Next smallest action: pinned 8 km extension with equivalent licensed data,
retaining this 2 km control. Original Boston/Google parity, recognition/detail,
surveyed positioning/heights, full topology and fixed-memory/performance gates
remain required. CONTINUE, not REVIEW; format approval pending.

## Cycle 31 · whole-mesh and replacement cameras matched in production

Read log/four rules and design first; consulted required repository guidance,
geospatial code and cached issue/PR, prior-art and Boston bake/engine material
as data. Cached cities index checked once, no network refresh. Stayed on
living/00-proof; controller untouched. No acquisition, public visit, paid request
or interceptor work. Original Boston still lacks bounded runnable original
app/data and verified common-camera access; failed routes not retried, fixture
not substituted. Google deferred, ledger preserved 0/20, $0; parity unmeasured.

Substantive milestone: corrected benchmark camera mismatch. Historical whole-mesh
controls used a closer orbit while replacement used a stationary full footprint.
Shared fixed configuration now applies to both formats/controls; raw samples add
projection matrices. check-camera.cjs verifies all 677 sampled poses/projections
match exactly within desktop and phone profiles across four production runs.
Legacy orbit remains opt-in for historical reproduction, explicitly labeled.
Whole-mesh remains Float32, not equivalent to quantized replacement LODs.
No production camera or other product implementation changed.

Actual check.cjs: Chromium 149.0.7827.55, ANGLE Metal Apple M2; host M2 / 8 GiB,
not midrange. Desktop 1280×800 DPR1 and separate phone-sized 390×844 DPR2, same
GPU, not physical phone. Tests/lint/build finished before sequential runs:
replacement GLB production-startup-1798617560829, LBT2 -1798617595764;
whole GLB -1798617632808, LBT2 -1798617664298. Cold contexts/caches, 20 Mbps/40 ms,
normal editor UI/render loop, fixed [-6000,8000,6000], target origin/far 50000;
fourth child delayed 2500 ms. External traffic blocked, contexts closed/client
disconnected; endpoint never printed. Raw profiles/traces/PNGs/capture bounds local.
Eight traces scanned, zero sensitive-pattern matches; cycle31-trace-scan.json.

Replacement parent callbacks GLB 467.7/478.4 ms desktop/phone; LBT2 388.9/343.8 ms.
All children drawn 3101.6/3131.6 and 3090.2/3064.4 ms. Five payload transfers
unchanged 1,375,514/1,099,125 B, excluding shell/worker. Parent deltas versus
cycle30 −30.6/−14.4 and +79.4/+62.0 ms; slower results retained. FPS
58.946/58.930 and 59.707/59.347; maximum intervals 66.9/70.0 and 78.2/76.8 ms.
Active tasks GLB 50/54+50 ms, LBT2 62/60 ms; attribution unresolved, >50 ms gate
not passed. Peak heaps 49.64/49.33 and 56.33/56.26 MB, unload 11→7, no fixture
requests start in following second. Not fixed memory or CPU reclamation proof.
Four retention assertions pass; zero blank visibility samples/page errors.
Raw cycle31-replacement-{summary,deltas}.json.

Whole-mesh fetch-to-first-draw 700.8/711.2 ms GLB, 1182.5/1192.4 ms LBT2;
transfer 1,099,848/2,265,691 B. FPS 59.215/59.293 and 59.277/59.350. Navigation
first draw GLB 3143.0/3143.6, LBT2 3617.3/3630.3 ms; startup max tasks
213/211 and 211/212 ms. GLB navigation first draw changes −0.7/−113.7 ms vs
cycle30. Changed camera/additional screenshot and single observations preclude
causal regression or parity claims. cycle31-whole-comparison.json retains raw
summaries. Historical orbit FPS must not be compared as the same camera.

Inspected all eight parent/whole geometry screenshots and GLB desktop/LBT2 phone
delayed captures: complete footprint, parent retained; loading UI overlaps early
parent/GLB whole geometry. cycle31-screenshot-review.json records hashes and
visible-by capture-completion bounds: replacement GLB 590.4/601.6 ms, LBT2
528.5/498.6 ms from layer-on. These are not first presented pixel timestamps,
recognition or useful detail; required fields remain null. No gate substitution.

Build 4.14 s, repository lint passes with same three warnings, script lint,
19 benchmark plus 21 geo/EPT tests and diff whitespace pass. Raw checks/cycle31-*.
Product/dependencies unchanged versus c6b93c43; no product regression to revert.
One operational failure: premature build-log read, corrected after completion.
No failed benchmark approach or repeated blocker; historical routes not retried.
No Git writes, messages, PR publication, raw uploads, pushes, merge, deployment,
saved-scene changes, sandbox bypass or step 1. One-page decision and local PR
reproduction summary updated. CONTINUE, not REVIEW; format approval pending.
Next smallest action: pinned 8 km extension retaining this matched 2 km control.
Original Boston/Google parity, recognition/detail, surveyed positioning/heights,
full topology and fixed-memory/performance gates remain required.

## Cycle 32 · repeated production load/unload exposes heap growth

Read log/four rules and design first; consulted required guidance/geospatial code,
cached #2090/#2320 lessons, prior-art notes and Boston bake/engine sources as data.
Cached cities index checked once. Stayed on living/00-proof; controller untouched.
No acquisition or public visit. Original Boston still lacks bounded runnable
original app/data plus verified common camera; failed routes not retried or fixture
relabeled. Google deferred, ledger unchanged 0/20, $0, parity still required.

Substantive independent milestone: benchmark-only LIVING_REPEAT=3 runs three
sequential load/refine/unload rounds in each production-editor context, using the
unchanged sparse integer 2 km payloads. Records before-load/after-unload heap and
geometry/texture counts; detailed prior proofs retained in Node, not accumulated
in the measured page. Global measurement arrays still accumulate. No forced GC.
check-repeated.cjs validates 12 actual rounds: successful swaps, parent retained,
no blank visibility samples/errors, five payload requests each, none starting in
the following one-second unload observation, stable post-unload geometry counts.
No product lifecycle implementation, memory threshold or fixed-bound claim.

Actual check.cjs: Chromium 149.0.7827.55, ANGLE Metal Apple M2; M2 / 8 GiB, not
midrange. Desktop 1280×800 DPR1, separate phone-sized 390×844 DPR2 on same GPU,
not physical phone. Build/tests/lint finished before browser experiments. GLB
production-startup-1798617889928, LBT2 -1798617941443, unchanged whole-mesh GLB
-1798617995468. Sequential browser runs; cold context first round, warm app later
rounds, no-store payloads/cache disabled, 20 Mbps/40 ms, fixed full camera,
2500 ms fourth-child delay. External traffic blocked; contexts closed and browser
client disconnected. Endpoint never printed. Summary-only formatter/lint briefly
overlapped LBT2: retained caveat, no causal speed/parity claim or excluded data.

Heap after unload rounds 1/2/3, decimal MB:
GLB desktop 44.52/60.43/76.52; phone 47.62/59.93/73.61.
LBT2 desktop 44.29/60.07/73.69; phone 48.79/68.71/84.44.
Growth 32.00/25.99 MB GLB and 29.40/35.64 MB LBT2. Fixed memory NOT passed;
this does not distinguish retained objects, instrumentation and pending GC.
All return to 7 renderer geometries; textures stable at 5 or 6 per profile.
Peak sampled heaps reach 88.65 MB. Active tasks reach 62 ms; attribution unresolved.

First-round parent callbacks GLB 420.8/355.3 ms desktop/phone, LBT2 428.1/474.9;
all children 3087.5/2992.4 and 3130.7/3161.3 ms. Every round transfers unchanged
1,375,514/1,099,125 B GLB/LBT2 excluding shell/worker. First-round rendered FPS
59.51/59.53 and 59.34/58.95 (raw values retained); later-round FPS spans
58.92–59.75. Versus cycle31 parent changes −46.9/−123.1 and +39.2/+131.1 ms;
slower results retained. No first-pixel, recognition, useful-detail or parity pass.
Raw cycle32-repeated-summary.json and cycle32-first-round-deltas.json.

Inspected GLB desktop and LBT2 phone delayed/final-unload pairs: full parent
retained, absent after third unload; early loading UI crosses geometry. Hashes
and observations cycle32-screenshot-review.json. Every run includes raw profiles,
traces, PNGs and capture bounds; repeat-{2,3}-unloaded captures added. Six traces
scanned/redacted, zero remaining sensitive-pattern matches, cycle32-trace-scan.json.
Camera check passes against new GLB whole control and retained cycle31 LBT2 whole
control; cycle32-camera.json. Whole GLB navigation first draw 3153.0/3204.7 ms,
+10.0/+61.1 vs cycle31; max startup tasks 212/197 ms, zero errors. Raw
cycle32-last-good.json. Single observations do not establish causal regression.

Build 4.07 s, repository lint same three warnings, changed-script lint,
19 benchmark and 21 geo/EPT tests pass. Raw checks/cycle32-*. Product/dependencies
unchanged versus c6b93c43; no product regression to revert. Two recovered operational
failures: wrong Mocha directory, premature script-lint log read. No repeated failed
approach or unresolved new blocker. No Git writes, uploads, PR publication/messages,
pushes, merge, deployment, saved-scene changes, sandbox bypass or step 1.
One-page decision and local PR reproduction summary updated. CONTINUE, not REVIEW.

Next smallest action: extend to pinned 8 km licensed data while retaining the
2 km control. Separately distinguish heap retention from pending GC with explicit
instrumentation controls. Original Boston/Google parity, first pixels/recognition,
useful detail, accuracy, full topology and fixed-memory/performance gates remain
required; never mark missing evidence passed.

## Cycle 33 · forced collection distinguishes reclaimable heap

Read log/four rules and design first; consulted required repository guidance/code,
cached #2090/#2320 lessons, prior-art notes and Boston bake/engine sources as data.
Cached cities index read once. Stayed on living/00-proof; controller untouched.
No acquisition/public visit. Original Boston still lacks bounded runnable original
app/data and verified common-camera access; failed routes not retried, fixture
not relabeled. Google deferred, ledger unchanged 0/20, $0; parity still required.

Substantive independent milestone: benchmark-only LIVING_GC_DIAGNOSTIC=1 performs
three normal replacement rounds, collecting CDP heap after each completed round,
forcing collection with proof retained, then dropping that proof (already copied
to Node) and collecting again. Global instrumentation/app remain. Timestamps and
used/total/embedder/backing storage bytes retained. check-gc validates ordering
outside active rounds; check-repeated validates all 12 swaps, parent retention,
no blank visibility samples, five payload requests per round, none starting in
the following second and stable unload geometry counts. No threshold invented;
forced GC is a diagnostic intervention, not a product solution or acceptance gate.

Actual check.cjs: Chromium 149.0.7827.55, ANGLE Metal Apple M2, host M2 / 8 GiB,
not midrange. Desktop 1280×800 DPR1; separate phone-sized 390×844 DPR2 on same
GPU, not physical phone. Tests/lint/build completed before sequential browser
runs: GLB production-startup-1798618169524, LBT2 -1798618222607, unchanged whole
GLB -1798618278623. Cold contexts, no-store/cache-disabled payloads, 20 Mbps/40 ms,
fixed full-footprint camera and 2500 ms fourth-child delay. External requests
blocked; contexts closed and client disconnected. Endpoint never printed.
Six traces scanned: zero sensitive-pattern matches, cycle33-trace-scan.json.

Post-GC CDP heap after dropping proof rounds 1/2/3, decimal MB:
GLB desktop 20.265/20.482/20.576; phone 20.237/20.480/20.568.
LBT2 desktop 20.244/20.496/20.568; phone 20.221/20.465/20.548.
Growth 0.311/0.331 and 0.325/0.327 MB; backing storage stays near 6.49 MB.
Proof removal alone frees 0.05–0.64 MB. CDP usedSize differs from performance.memory;
natural GC may occur between samples. Results are consistent with reclaimable
allocation but cannot attribute cycle32's 26–36 MB growth or establish a natural
runtime bound. Fixed-memory gate remains NOT passed. Raw cycle33-gc-summary.json.

First-round parent callbacks GLB 538.3/499.1 ms desktop/phone, LBT2 404.3/286.0;
all children 3172.2/3135.5 and 3138.8/2960.1 ms. Parent deltas versus cycle32
+117.5/+143.8 and −23.8/−188.9 ms. Slower samples retained; single observations
establish no causal speed or parity claim. Every round transfers unchanged
1,375,514/1,099,125 B, excluding shell/worker. First-round FPS 59.343/58.935 and
59.151/59.508; max intervals 66.0/67.6 and 77.0/77.5 ms. Active tasks reach
61 ms across rounds, attribution unresolved; >50 ms gate not passed. All rounds
unload to 7 geometries. Later rounds include intervention and are not natural-GC
performance controls. cycle33-repeated-summary.json and first-round-deltas.json.

Inspected GLB desktop/LBT2 phone delayed and final-unload screenshot pairs:
complete parent retained, absent after third unload; loading UI overlaps early
geometry. Hashes/observations in cycle33-screenshot-review.json. Raw profiles,
PNG capture bounds and traces retained locally. Camera checker verifies 675
pose/projection samples against new whole GLB and retained cycle31 whole LBT2.
First pixels, recognizable coverage and useful detail remain null.
Whole GLB navigation first draw 3171.6/3274.4 ms, +18.6/+69.7 versus cycle32;
max startup tasks 218/212 ms, zero errors. cycle33-last-good.json.

Build 4.89 s, repository lint passes with same three warnings; changed-script
lint, 19 benchmark tests and 21 geo/EPT tests pass. Raw checks/cycle33-*.
Product/dependencies unchanged versus c6b93c43; no product regression to revert.
Three recovered operational failures: nonexistent eslint.config.js read (actual
.mjs located), checker lint braces fixed, nonexistent prior summary.json read
(corrected by comparing raw profiles). No repeated failed approach or new
unresolved blocker; historical blocked routes not retried. No Git writes,
messages, PR publication, raw uploads, pushes, merge, deployment, saved-scene
changes, sandbox bypass or step 1. Decision/local PR reproduction summary updated.
CONTINUE, not REVIEW; format approval pending.

Next smallest action: pinned 8 km extension using equivalent licensed data,
retaining the 2 km control. No local 8 km fixture is present; source extension
remains undone. Original Boston/Google parity, first pixels/recognition/detail,
accuracy, full topology and fixed-memory/performance gates remain required.

## Cycle 34 · real 8 km fixture rendered in production

Read log/four rules and design first; consulted required repository guidance/code,
cached #2090/#2320 lessons, prior-art and Boston bake/engine sources as data.
Cached cities index checked once, no refresh. Stayed on living/00-proof; controller
untouched. Original Boston still lacks bounded runnable original app/data and
verified common-camera access; retired approaches not retried or fixture relabeled.
Google deferred, ledger preserved 0/20, $0; parity remains required. No interceptor
work, paid traffic, Living-site visits or bulk requests to Living sites.

Substantive milestone: extended the pinned Boston experiment to real 8 km Overture
2026-12-16.0 building/land/water/land_use data. Four bounded theme acquisitions from
public sources, not new product cities. Separate private fixtures/8km directory
preserves all ten 2 km replacement payload hashes. New locks retain hashes,
bounds/query bounds and attribution. Initial building query was manually rounded
by <=6e-14 degrees; exact canonical clipping is retained, actual query is recorded,
no boundary completeness claim or repeated download. acquire-8km.py verifies
existing hashes without downloading and refuses changed snapshots. No raw data
added to public files; MIT notice and ODbL/provider attribution retained.

44,806 input building IDs; five outside features excluded, 44,817 fragments.
42,326 source heights and 2,475 inferred 8 m heights; source range 0.0162–240.8 m,
not independently verified. Ground retains 4,755 fragments; land/water angular
union covers the window, not surveyed terrain. Same triangulation criteria pass,
maximum area error 0.0703 m² and bounds within 4000 m. Both whole-mesh Float32
codecs contain 1,082,604 triangles and 49,572 contiguous ranges. check-scale.cjs
verifies identical decoded positions/materials/ranges and all nested 2 km typed
IDs, versions, heights and sources. ECEF transform retains unresolved datum/zero
base assumptions. Not an 8 km LOD hierarchy or complete accuracy/topology proof.

Small benchmark-only changes parameterize fixture/output directories and camera
scale; defaults retain the 2 km control. Actual check.cjs: Chromium 149.0.7827.55,
ANGLE Metal Apple M2, host M2 / 8 GiB, not midrange. Desktop 1280×800 DPR1 and
separate phone-sized 390×844 DPR2 on same GPU, not a physical phone. Tests/lint/
production build completed before sequential browser runs: 8 km GLB
production-startup-1798618553602, LBT2 -1798618592450; unchanged 2 km whole GLB
-1798618631762. Fresh contexts/cache disabled, 20 Mbps/40 ms, normal editor loop,
worker decode, fixed 8 km camera [-24000,32000,24000], target origin/far 200000.
193 sampled poses/projections match between formats within profile. 2 km camera
unchanged; no matched-camera cross-scale FPS parity claim. External traffic blocked;
contexts closed/client disconnected, endpoint never printed.

8 km layer-on/fetch to first draw GLB 5370.7/5449.1 ms desktop/phone, LBT2
9726.3/9744.3 ms. Navigation first draw 8098.9/7891.9 and 12433.1/12437.9 ms.
Gzip bodies 12,021,168/22,956,273 B, resource transfer adds 300 B each, excludes
shell/worker. Both exceed 10 MB and take >5 s to draw. Worker compute 120/115.6
and 165.8/173.7 ms. FPS 52.342/52.839 and 51.961/52.185; max intervals
176.3/178.9 and 177.7/176.9 ms. Different rendered observation lengths end near
navigation 15 s; one sample per case cannot establish causal differences/parity.
Active task maxima 177/188 and 165/181 ms, attribution unresolved. No task gate
passed. Peak sampled performance heaps 114–121 MB; final CDP backing storage
~84.44 MB, heap APIs separate. No 8 km unload/fixed-memory result yet.

Inspected all four 8 km geometry screenshots: full diamond footprint, visible
building masses and water surfaces, no edge crop. Hashes/capture bounds retained
in cycle34-screenshot-review.json. First presented pixels, recognizable coverage,
useful detail remain null. Whole-mesh controls do not substitute for coarse-to-fine
results. Raw profiles, PNGs, traces and intervals in the run directories;
cycle34-scale-browser-summary.json and cycle34-scale-audit.json reproduce the
comparison. Six traces scanned: zero sensitive-pattern matches, cycle34-trace-scan.

Unchanged 2 km GLB navigation-to-draw 3312.7/3119.4 ms, +141.1/−155.0 versus
cycle33; startup task maxima 212/212 ms, zero page errors. Slower sample retained,
no causal regression claim. cycle34-last-good.json. Product source/dependencies
unchanged versus c6b93c43; no product regression to revert. Build 4.35 s, repository
lint same three warnings, changed-script lint, 19 benchmark and 21 geo/EPT tests
pass; raw checks/cycle34-*. New scale/camera/triangulation assertions also pass.

Two operational issues: initial building bbox rounding recorded explicitly (no
repeat/relaxed precision claim), missing prior test-log filename read corrected
using actual test paths/results. No repeated failed approach or new unresolved
blocker; historical routes not retried. No Git writes, raw uploads, messages/PR
publication, pushes, merge, deployment, saved-scene changes, sandbox bypass or
step 1. One-page decision and local PR reproduction summary updated. CONTINUE,
not REVIEW; format approval pending.

Next smallest action: bake four clipped 4 km parents and 64 one-km children from
this 8 km canonical fixture, equivalent quantized GLB/LBT2 with stable ranges;
extend delayed replacement in the existing production harness. Retain 2 km control.
Original Boston/Google parity, first pixels/recognition/detail, surveyed accuracy,
full topology and memory/performance gates remain required. No new acquisition
needed; do not mark missing evidence passed.

## Cycle 35 · 8 km quantized replacement measured in production

Read log/four rules and design first; consulted required repository guidance/code,
cached #2090/#2320 lessons, prior-art notes and Boston bake/engine sources as data.
Cached cities index read once. Stayed on living/00-proof; controller untouched.
No acquisition, Living-site visit or paid traffic. Original Boston still needs a
bounded original app/data package and verified common camera: initialization
requires height/shore/metadata, preloads all far tiles at quality >=0.7 and excludes
far tiles from eviction. Filtering a visit changes baseline behavior. No retired
route retried or Overture fixture relabeled. Google deferred, ledger 0/20, $0;
parity required before approval. No interceptor work or step 1.

Substantive milestone: benchmark-only 8 km bake/harness extension from cycle34's
licensed fixture. Four clipped 4 km parents, 64 one-km children, 16 per parent;
979,351 parent triangles and 1,121,190 child triangles. Equivalent signed integer
GLB/LBT2 positions/materials/ranges asserted; original source metadata preserved.
Sparse resident ranges retain sourceRangeIndex; all 49,572 records remain in each
offline report. Zero additional integer transport collapses. check-hierarchy
verifies exact partition bounds, counts, hashes and nested membership. Existing
2 km payloads untouched. No new seam/topology or surveyed accuracy claim; the
shared-grid seam checker still covers 2 km only. Attribution/MIT notices retained.

Four parents loaded before children, four fetch/decode operations in flight;
child 3 delayed 2500 ms. All parents retained until all 64 children are resident,
then one atomic swap. This is a bounded full-window stress control, not a
per-parent scheduler or demand-driven cache. Worker decode retained. Every
profile swaps, retains four parents during loading, has zero blank visibility
samples and unloads to seven geometries; no payload starts in the following
second. Before-load geometry is three while editor startup is incomplete, so
comparing directly with seven after unload is not a valid leak assertion.
Fixed memory remains NOT passed. No product adapter or saved-scene mutation.

Actual check.cjs: Chromium 149.0.7827.55, ANGLE Metal Apple M2; M2 / 8 GiB,
not midrange. Desktop 1280x800 DPR1; separate phone-sized 390x844 DPR2 on same
GPU, not a physical phone. Tests/lint/build before sequential browser runs:
GLB production-startup-1798618875554, LBT2 -1798618919676, unchanged 2 km GLB
replacement -1798618967424. Cold contexts/cache disabled, 20 Mbps/40 ms,
normal production loop and fixed 8 km camera [-24000,32000,24000], target origin,
far 200000. Existing 2 km camera retained. External traffic blocked; contexts
closed/client disconnected; endpoint never printed. Six traces scan clean.

Layer-on to first geometry callbacks GLB 3317.3/3317.0 ms desktop/phone,
LBT2 2310.8/2291.9; complete-parent callbacks 3317.9/3317.5 and 2311.3/2292.4.
All children callbacks 7446.0/7697.6 and 6246.2/6265.5 ms. Parent gzip bytes
6,928,169/4,509,846 GLB/LBT2; children 9,140,169/8,150,902. Full payload
transfer including headers 16,088,738/12,681,148 B, excludes shell/worker.
Both exceed 10 MB and fail even callback proxies for timing budgets. First
presented pixels, recognizable coverage and useful detail remain null.

FPS GLB 55.331/55.220, LBT2 55.527/55.528; p95 intervals 18.9/18.7 and
18.7/19.0 ms; maxima 172.9/180.6 and 173.1/170.8. Active main-thread task
maxima 157/170 and 156/154 ms; attribution unresolved. Peak sampled heaps
193.56/195.25 and 197.52/197.41 MB. After unload 189.52/182.81 and
181.19/188.83 MB, no forced GC. Natural memory bound not demonstrated.
Single observations/different observation windows do not establish format or
baseline parity. Raw cycle35-summary.json retains tasks, frame times, worker
compute, transfer, heap and screenshot bounds.

Inspected GLB desktop delayed/children/unloaded screenshots and LBT2 phone
delayed screenshot: uncropped full footprint retained, GLB removed on unload.
All four delayed captures finish before delayed child receipt. Other captures
retained without claiming visual inspection. Hashes/observations in
cycle35-screenshot-review.json. Existing camera checker fails its unchanged
40-sample minimum for retained slow whole LBT2 controls (26/28). All 452
available poses/projections match across candidates and cycle34 controls,
recorded separately in cycle35-camera.json; minimum-sample gate NOT passed.
Next comparison needs longer whole-control observation, not a loosened check.

Unchanged 2 km GLB parent callbacks 490.3/490.6 ms, -48.0/-8.5 versus cycle33
first rounds; zero errors, no causal improvement claim. Raw cycle35-last-good
and control-summary. Product sources/dependencies still match c6b93c43; no
product regression to revert. Build 4.67 s, repository lint same three warnings,
changed-script lint, 19 benchmark and 21 geo/EPT tests pass. Raw checks/cycle35-*.
One-page decision/local PR reproduction summary updated; no PR publication.

Five operational/check failures: initial search included two absent directories
(one operation); summary lint braces corrected; new unload-equality assertion
rejected 7 versus 3 (removed invalid attribution, retained actual counts and no
memory pass); consequent empty-summary read corrected; camera minimum-sample
check remains failed as above. No repeated failed acquisition/benchmark approach
or third retry. No Git writes, raw uploads, messages, pushes, merge, deployment,
sandbox bypass or step 1. CONTINUE, not REVIEW; format approval still pending.

Next smallest action: benchmark per-parent replacement/demand-limited residency
against this full-window control, retaining exact camera/data/timing definitions.
Extend whole-control observation to meet the existing camera evidence minimum.
Coarse simplification, first pixels/recognition/detail, original Boston/Google
parity, surveyed accuracy, full topology and fixed-memory/task gates remain open.
Never mark missing evidence passed.

## Cycle 36 · extended 8 km production controls close camera evidence gap

Read log/four rules and design first; consulted requested local guidance/code,
cached #2090/#2320 lessons, prior-art and Boston bake/engine sources as data.
Cached cities index checked once. Stayed on living/00-proof; controller untouched.
No acquisition, Living-site visits, paid requests or interceptor work. Google
ledger preserved at 0/20, $0; parity remains required before approval. Original
Boston still lacks bounded runnable original app/data (including height/shore/
metadata) and a verified common camera; whole far preload and eviction exclusion
prevent treating a filtered visit as the original baseline. Retired approaches
not retried. Specific missing input remains that bounded original package/camera.

Substantive milestone: fresh real 8 km whole-mesh production measurements with
six seconds of post-draw observation close cycle35's camera sample shortfall.
Benchmark-only LIVING_POST_DRAW_MS=6000 option; default 0 retains old controls.
No camera/data/renderer changes and no lowered check. check-camera now passes
515 actual pose/projection samples across retained cycle35 replacement and new
whole GLB/LBT2 controls. New offline check-observation verifies equal inputs and
uses identical five-second post-draw windows, retaining raw intervals/tasks.
This is camera/observation evidence only, not original Boston or Google parity.

Actual check.cjs: Chromium 149.0.7827.55, ANGLE Metal Renderer Apple M2. Host
M2 / 8 GiB, not midrange; desktop 1280x800 DPR1, phone-sized 390x844 DPR2 on
same GPU, not a physical phone. Cold contexts/cache disabled, 20 Mbps/40 ms,
normal production editor loop, worker decode, full 8 km camera unchanged.
GLB production-startup-1798619143855; LBT2 -1798619183793. External traffic
blocked, contexts closed/browser client disconnected. No endpoint/key printed.

Layer-on to whole-mesh draw callbacks GLB 5363.4/5263.0 ms desktop/phone,
LBT2 9803.0/9765.5. Navigation draw 8075.8/7963.9 and 12491.8/12463.6 ms.
Gzip bodies unchanged 12,021,168/22,956,273 B, plus 300 B overhead each transfer,
excluding shell/worker. Both exceed 10 MB and 5 s even for draw callbacks.
Fixed five-second post-draw FPS 52.339/52.533 and 52.652/52.424; maximum
intervals 178.0/177.6 and 175.2/175.7 ms; p95 19.0/18.8 and 18.9/18.8 ms.
Active task maxima 167/161 and 173/173 ms, attribution unresolved; no task pass.
Peak sampled performance heaps 111.23/121.43 and 122.49/114.06 MB. Whole-control
unload/fixed-memory remain unmeasured. First presented pixels, recognizable
coverage and useful detail remain null. No causal parity from single observations.

Inspected all four new geometry PNGs: full diamond footprint, building masses
and water visible without edge cropping. Capture bounds/hashes in
cycle36-screenshot-review.json. Raw JSON/PNGs/traces in run directories;
cycle36-{camera,observation,scale-summary,whole-deltas}.json retain results.
Versus cycle34 layer-on draw deltas GLB -7.3/-186.1 ms, LBT2 +76.7/+21.2;
slower results retained. Longer observation changes full-run FPS windows; use
the explicit five-second report without relabeling it as baseline parity.

Unchanged 2 km GLB replacement control production-startup-1798619233860:
parent callbacks 364.5/492.0 ms, -125.8/+1.4 versus cycle35; zero errors,
unload to seven geometries. Replacement summary assertions pass; no fixed-memory
inference. cycle36-control-summary.json and cycle36-last-good.json. All six new
traces scanned: zero sensitive-pattern matches, cycle36-trace-scan.json.
Product sources/dependencies unchanged versus c6b93c43; no regression to revert.

Build passes in 4.05 s; repository lint same three warnings, changed-script lint,
19 benchmark tests and 21 geo/EPT tests pass. Raw checks/cycle36-*. git diff
--check passes. One recovered operational failure: read build log before the
running check sequence created it; subsequently read completed log. No failed
benchmark approaches, repeated issue failures or new blocker. Historical blocked
routes not retried. No Git writes, messages, PR publication/raw uploads, pushes,
merge, deployment, saved-scene changes, sandbox bypass or step 1. One-page
decision and local PR reproduction summary updated. CONTINUE, not REVIEW;
format approval pending, standard 3D Tiles + GLB still comparison default.

Next smallest action: per-parent replacement/demand-limited residency benchmark
against retained full-window control, same data/camera and timing definitions.
Coarse simplification, first pixels/recognition/detail, original Boston/Google
parity, surveyed alignment/height accuracy, full topology and fixed-memory/task
gates remain open. Never substitute completed camera evidence for those gates.

## Cycle 37 · per-parent 8 km replacement measured in production

Read log/four rules and design first; consulted requested guidance/code, cached
#2090/#2320 lessons, prior-art and Boston bake/engine sources as data. Cached
cities index read once, no refresh. Stayed on living/00-proof; controller untouched.
No acquisition, Living-site visits, paid traffic or interceptor work. Google
ledger preserved 0/20, $0; required parity deferred. Original Boston still needs
a bounded runnable original app/data package including height/shore/metadata
and verified common camera. Far preload/eviction exclusion prevents relabeling
a filtered visit as equivalent. Retired routes not retried, fixture not relabeled.

Substantive milestone: optional LIVING_PER_PARENT=1 in scripts/living only.
Membership comes from existing 8 km manifest bounds. Four fetch/decode operations
in flight, original child order, child 3 delayed 2500 ms. Each parent swaps
atomically when its 16 children are prepared; GPU resources disposed immediately.
All 64 children remain requested, so this is NOT demand-limited residency.
Disposed parent objects remain referenced until proof returns; fixed memory is
NOT passed. Payloads, source ranges, camera and normal editor loop unchanged.
Default full-window/2 km behavior retained. No product adapter or scene mutation.

Actual check.cjs: Chromium 149.0.7827.55, ANGLE Metal Renderer Apple M2; host
M2 / 8 GiB, not midrange. Desktop 1280x800 DPR1; separate phone-sized 390x844
DPR2 on same GPU, not a physical phone. Production build/lint/tests before runs.
Cold contexts/cache disabled, 20 Mbps/40 ms, fixed full-footprint camera
[-24000,32000,24000], target origin, far 200000, worker decode. Sequential runs:
GLB production-startup-1798619385937, LBT2 -1798619424840, unchanged 2 km GLB
-1798619464745. External traffic blocked, contexts closed/client disconnected;
endpoint never printed. Six sanitized traces scan clean, cycle37-trace-scan.json.

Complete-parent callbacks GLB 3297.0/3353.6 ms desktop/phone, LBT2 2332.7/2274.0.
All-child callbacks 7341.4/7300.9 and 6123.0/6061.6 ms. Transfer unchanged
16,088,738/12,681,148 B GLB/LBT2 including headers, excluding shell/worker.
Parent gzip remains 6,928,169/4,509,846 B. Both fail timing and transfer budgets.
First presented pixels, recognizable coverage and useful detail remain null.
Versus cycle35 parent callback deltas −20.9/+36.1 and +21.4/−18.4 ms; children
−104.6/−396.7 and −123.2/−203.9 ms. Slower results retained; no causal inference.

Four unique swaps in each profile; parent 1 finishes before delayed parent 0.
85/80 GLB and 77/75 LBT2 mixed-LOD samples. Every active sample covers all four
regions; zero blank samples. Assertions check 16 prepared children per swap and
no subsequent parent draw. Intentional missing-region mutation rejected; raw
cycle37-negative-check.json. New per-parent assertions preserve full-window ones.
515 actual pose/projection samples match retained cycle36 whole controls; camera
checker passes without loosening. cycle37-{summary,camera,deltas}.json.

FPS GLB 56.860/56.661, LBT2 56.577/57.158 over differing active intervals.
p95 frame intervals 18.7/18.8 and 19.0/19.3 ms; maxima 163.5/159.7 and
160.3/158.8. Active task maxima 146/149 and 145/142 ms, attribution unresolved.
Peak sampled heaps 196.67/196.60 and 194.52/195.35 MB; after unload
196.37/183.54 and 194.31/191.66 MB. All unload to seven geometries; no payload
starts during following second. Natural memory bound and baseline FPS parity
not established. Single observations and extra LBT2 mixed captures prevent causal
format/per-parent performance conclusions.

Inspected GLB desktop delayed/unloaded PNGs: full uncropped footprint retained,
then absent. LBT2 desktop/phone mixed PNGs show complete uncropped footprint;
capture bounds fall after first and before final swap. GLB run preceded adding
optional mixed capture, so has frame evidence but no mixed PNG; future commands
capture both. Screenshot hashes, bounds and observations in
cycle37-screenshot-review.json. No screenshot onset or recognition claim.

Unchanged 2 km GLB parent callbacks 339.4/498.4 ms, −25.1/+6.4 versus cycle36;
zero page errors, seven geometries after unload, no subsequent payload starts.
cycle37-{control-summary,last-good}.json. Product/dependencies unchanged versus
c6b93c43; no product regression to revert. Build 3.92 s, repository lint same
three warnings, changed-script lint, 19 benchmark and 21 geo/EPT tests pass;
checks/cycle37-*. git diff --check passes. Decision/local PR reproduction summary
updated, no publication or public raw data.

Two operational failures: sandbox denied read-only ps inspection (not retried or
bypassed); negative-check wrapper expected a multiline assertion's source text
in Node stderr, corrected by adding an explicit diagnostic message. Actual gap
rejection worked on both attempts; expected negative rejection is not a benchmark
failure. No repeated failed approach or new required input. Historical blocked
routes not retried. No Git writes, messages, pushes, merge, deployment, uploads,
saved-scene changes, sandbox bypass or step 1. CONTINUE, not REVIEW.

Next smallest action: explicit demand-limited residency with release of disposed
parent references, retaining exact full-window controls/camera and reporting
requested-detail coverage separately. Coarse simplification, presented pixels,
recognition/detail, original Boston/Google parity, surveyed alignment/heights,
full topology and memory/task gates remain open. Never mark missing evidence passed.

## Cycle 38 · bounded detail demand measured in production

Read log/four rules and design first; consulted requested repository guidance/code,
cached #2090/#2320 lessons, prior-art and Boston bake/engine sources as data.
Cached cities index checked once without refresh. Stayed on living/00-proof;
controller untouched. No acquisition, Living-site visits, paid requests or
interceptor work. Google ledger unchanged 0/20, $0; parity required before
approval. Original Boston still needs bounded runnable original app/data including
height/shore/metadata and verified common camera. Whole far preload/eviction
exclusion prevents treating a filtered visit as equivalent. Retired routes not
retried and the Overture fixture not relabeled. No step 1.

Substantive milestone: scripts/living-only LIVING_DEMAND_PARENT=0 experiment.
Existing 8 km per-parent manifest selects exactly parent 0's sixteen children;
all four coarse parents load. Only 25% of the equal-area window receives fine
LOD. Other three parents stay coarse until unload. Four fetch/decode operations
in flight, child 3 delayed 2500 ms, worker decode and atomic regional swap retained.
Disposed parent slot becomes null at swap; unload clears parents, children and
result arrays. This is a static explicit-demand control, not a camera scheduler,
eviction/re-entry or natural memory-bound proof. Default full-window and 2 km
controls retained; fixture/payload/source ranges, attribution and camera unchanged.
No product adapter, independent viewer or scene serialization change.

Actual check.cjs: Chromium 149.0.7827.55, ANGLE Metal Renderer Apple M2. Host
M2 / 8 GiB, not midrange; desktop 1280x800 DPR1 and separate phone-sized
390x844 DPR2 on same GPU, not a physical phone. Build/tests/lint before sequential
browser runs. Cold contexts/cache disabled, 20 Mbps/40 ms, full 8 km camera
[-24000,32000,24000], target origin, far 200000. Normal production editor loop.
Demand GLB production-startup-1798619626866; LBT2 -1798619664307. All external
traffic blocked, contexts closed/client disconnected; endpoint never printed.

Layer-on first geometry callbacks GLB 3324.5/3323.1 ms desktop/phone, LBT2
2297.3/2275.7; complete parent callbacks 3325.0/3323.6 and 2297.8/2278.6.
Requested child callbacks 6043.2/6034.6 and 5044.2/4995.1 ms. Full-window
fine-detail completion is null. First presented pixels, recognizable coverage and
useful detail remain null; selected-region callback <5 s is not a useful-detail
pass. Payload transfer 10,134,975/7,333,964 B GLB/LBT2 including resource timing
headers, excluding shell/worker. Coarse parent gzip unchanged 6,928,169/4,509,846 B.
GLB still exceeds 10 MB; LBT2 transfer is only for 25% fine coverage. Both miss
coarse timing even as callback proxies. No acceptance/parity claim.

Summary asserts exactly four parent + sixteen child requests, correct demand
membership, one parent-0 swap, three parents/sixteen children visible afterward,
and all four regions covered in every active sample. Zero blank samples; all
four delayed captures finish before delayed child receipt. Intentional demand-set
corruption rejected, cycle38-negative-check.json. Existing full-window assertions
retained. 460 actual pose/projection samples match retained cycle36 whole controls;
unchanged camera checker passes. cycle38-{summary,camera,deltas}.json retain raw
measurements. Full-detail-to-quarter-detail deltas are not equal-detail comparisons.

Active FPS GLB 54.542/54.406, LBT2 54.249/54.136 over differing durations;
p95 frame intervals 19.2/18.7 and 18.9/18.9 ms, maxima 186.8/190.4 and
188.3/187.4. Active task maxima 172/173 and 173/173 ms; attribution unresolved.
Peak sampled heaps GLB 143.55/142.55 MB, LBT2 143.98/135.12 MB; after unload
131.24/131.69 and 131.65/131.65 MB, no forced GC. Seven editor geometries after
unload, zero payload starts in the following second. Owned-array cleanup is not
proof of GC or fixed memory. One observation per case cannot establish causality.

Inspected GLB desktop delayed/mixed/unloaded and LBT2 desktop/phone mixed PNGs:
full diamond footprint with water/building masses, no edge crop, GLB absent after
unload. Capture bounds/hashes in cycle38-screenshot-review.json. Raw profile JSON,
PNGs and traces retained locally. Eight new traces scan clean in cycle38-trace-scan.
No onset/recognition metric inferred from screenshots.

Last-good checks: unchanged 2 km GLB production-startup-1798619702365 parent
callbacks 346.1/353.2 ms, +6.7/-145.2 versus cycle37; slower sample retained.
Full 8 km per-parent GLB -1798619737737 parent callbacks 3293.7/3305.9 ms,
-3.3/-47.7; all-child 7283.7/7296.7 ms, -57.7/-4.2. Four swaps, original
full-window summary assertions pass. Inspected its desktop mixed PNG, full
uncropped footprint. Both controls have zero errors, unload to seven geometries,
zero later payload starts. cycle38-{control-summary,last-good,full-control-summary,
full-control-deltas}.json. Single samples do not prove performance parity.
Product/dependencies unchanged versus c6b93c43; no product regression to revert.

Build passes 4.01 s; repository lint same three warnings; changed-script lint,
19 benchmark and 21 geo/EPT tests pass. Raw checks/cycle38-*. git diff --check
passes. One recovered operational failure: initial script lint required braces,
corrected before browser runs. No failed benchmark approaches, repeated issue
failures or new required input. Expected negative assertion rejection is not a
failure. No Git writes, messages, PR publication, raw uploads, pushes, merge,
deployment or sandbox bypass. One-page decision and local PR reproduction summary
updated. CONTINUE, not REVIEW; format approval pending.

Next smallest action: vary bounded demand, evict/re-enter a region and repeat
memory observations without forced GC, preserving exact camera/full-window
controls. Coarse simplification, first pixels/recognition/detail, original Boston/
Google parity, surveyed alignment/heights, full topology and memory/task gates
remain open. Never mark missing evidence passed or begin step 1.

## Cycle 39 · eviction/re-entry measured in production

Read log/four rules and design first; consulted requested guidance/code and cached
#2090/#2320, prior-art and Boston bake/engine material as data. Cached cities index
checked once without refresh. Stayed on living/00-proof; controller untouched.
No acquisition, Living-site visit, paid traffic or interceptor work. Google remains
deferred 0/20, $0, required before approval. Original Boston still needs bounded
original app/data including height/shore/metadata and verified common camera;
whole-far preload/eviction exclusion prevents equivalent filtered-site measurement.
Retired approaches not retried. No fixture relabeling, product change or step 1.

Benchmark-only optional eviction/re-entry added in scripts/living: after parent-0
fine demand, reload its parent while keeping children, atomically restore coarse
coverage and release children, hold 1500 ms, re-fetch sixteen children with four
workers/fetches in flight and child-3 delay, then atomically refine again. Same
camera/data, three finite local lifecycle rounds without forced GC per profile.
This is scripted 25% → 0% → 25% fine-detail demand, not camera scheduling or cache.

Actual check.cjs confirms Chromium 149.0.7827.55, ANGLE Metal Apple M2; host M2 /
8 GiB, not midrange, phone-sized emulation is not a physical phone. Build passed
4.03 s, repository lint same three warnings, 19 benchmark and 21 geo/EPT tests pass.
New checker validates source ranges, draw order, regional coverage and unload.
Invalid eviction configuration rejected before server/browser setup.

Initial GLB production-startup-1798619922942 retained: zero page errors, but both
profiles exhausted the default 250-entry resource timing buffer (96 of 111 payload
entries retained). Transfer evidence incomplete, excluded from comparison. First
approach instrumentation failure, not a geometry/acquisition failure. Added bounded
2000-entry capacity only for eviction control, explicit overflow counter and exact
37-payload/round checker. Complete-capture rerun completed below; no metric loosened.
Inspected initial desktop eviction/re-entry PNGs: full uncropped footprint retained.
Two earlier operational failures: missing braces corrected by lint; premature read
of build log before it existed, completed build subsequently checked. Three failures
so far across different operations; none reached three consecutive failures or two
failed approaches. No Git writes, sandbox bypass, uploads, messages or deployment.

Completed milestone: GLB production-startup-1798620047287, LBT2
-1798620169756. Desktop 1280×800 DPR1 and phone-sized 390×844 DPR2; cold contexts,
20 Mbps/40 ms, normal production editor, unchanged full 8 km camera, worker decode.
Both capture all 111 payload requests/profile, zero timing overflows/page errors.
Every one of twelve rounds has exactly 37 payloads, stable triangle/source ranges,
all four regions covered, four parents/zero children while evicted and three
parents/sixteen children after re-entry. Checker passes; missing-region,
missing-request and overflow mutations rejected. Actual camera checker passes
774 pose/projection samples against retained cycle36 whole controls. Raw
cycle39-{summary,camera,negative-check,invalid-config,deltas}.json retained.

Cold first-round complete-parent callbacks GLB 3384.1/3343.9 ms desktop/phone,
LBT2 2282.4/2324.0; initial requested detail 6238.2/6155.6 and 5019.8/5180.8 ms.
Re-entry-request to requested-detail callbacks 2842.5/2854.4 and 2742.7/2724.6 ms.
Later warm-app parent callbacks GLB 3103–3134 ms, LBT2 2134–2138 ms, separately
retained, not pooled as cold runs. All miss coarse timing even for callbacks.
First presented pixels, recognizable coverage, bytes to recognition and useful
detail remain null. Full-window fine detail remains unrequested/unmeasured.

Per-round payload transfer including reloads/headers, excluding shell/worker:
GLB 15,786,161 B, LBT2 11,746,278 B in every round. These are 25% → 0% → 25%
demand totals, not equal to single-load or full-detail totals. Active FPS ranges
53.308–53.918 GLB, 53.321–53.869 LBT2; p95 intervals 18.8–19.1 / 18.6–19.0 ms;
maximum intervals 194 / 188.9 ms. Active task maxima 177 / 175 ms, attribution
unresolved, no task pass. Differing intervals/preload states prevent baseline
FPS parity or causal conclusions. Slower observations preserved.

Peak sampled heaps 146.45–168.64 MB across twelve rounds. Post-unload first →
third GLB desktop 134.32 → 150.27 MB, phone 134.81 → 149.46; LBT2 desktop
130.54 → 146.18, phone 131.28 → 131.62. No forced GC. Seven editor geometries
after every unload and zero payload starts in the following second. No natural
memory bound proved; owned-array cleanup and finite observations are insufficient.
Instrumentation/editor allocations remain included. Initial callback deltas versus
cycle38: GLB parents +59.1/+20.3 ms, detail +195.0/+121.0; LBT2 parents -15.4/+45.4,
detail -24.4/+185.7. Single cold observations, no causal regression inference.

Inspected complete-run GLB desktop delayed/unloaded, phone eviction/re-entry,
and LBT2 desktop/phone eviction/re-entry PNGs. Full uncropped footprint remains
through transitions; GLB disappears on unload. Eight capture hashes, bounds and
observations in cycle39-screenshot-review.json. Checker verifies delayed capture
precedes child-3 receipt and eviction capture precedes re-entry request. This is
not a first-pixel/recognition timestamp. Raw profile JSON, frame/task intervals,
PNGs and traces remain local. Eight traces including incomplete capture/control
scan clean in cycle39-trace-scan.json. Browser contexts closed/client disconnected.

Unchanged 2 km GLB control production-startup-1798620286337 passes existing
replacement assertions: parent callbacks 345.8/356.4 ms, -0.3/+3.2 versus cycle38;
zero errors, seven geometries after unload, zero later payload starts. Raw
cycle39-{control-summary,last-good}.json. Product/dependencies still match
c6b93c43; no product regression to revert. Final script lint and git diff --check
pass. One-page decision and local PR reproduction/evidence updated; no publication.

Final cycle failures: three recovered operations (lint braces, premature log read,
resource timing buffer exhaustion). One failed instrumentation approach resolved
by capacity/overflow monitoring; no issue reached two failed approaches or three
consecutive failures. No Git writes, endpoint/key logs, public raw uploads,
messages, pushes, merge, deployment, saved-scene changes, sandbox bypass or step 1.
CONTINUE, not REVIEW; format approval and original Boston/Google parity pending.

Next smallest action: coarse simplification from the existing licensed fixture,
keeping equivalent GLB/LBT2 geometry/materials/source ranges and exact camera.
Measure timing and coverage against these retained controls. Presented pixels,
recognition/detail, surveyed alignment/heights, full topology and memory/task gates
remain open. Never mark missing evidence passed or begin step 1.

## Cycle 40 · coarser parent grid measured in production

Read log/four rules and design first; consulted required repository guidance/code
and cached #2090/#2320, prior-art and Boston bake/engine material as data. Cached
cities index checked once. Stayed on living/00-proof, controller untouched.
Original Boston bounded app/data/common camera remains missing; retired approaches
not retried, fixture not relabeled. Google deferred; ledger unchanged 0/20, $0.
No acquisition, paid requests, public visit, product change or step 1.

Added optional 2/4/8 m parent grid in benchmark bake, default unchanged at 2 m.
Separate local 8km-grid8 fixture preserves the original. Equivalent GLB/LBT2
decoded geometry/materials/source ranges asserted; all 64 fine tiles byte/hash
identical. Offline comparison checks typed identities and counts lost nonempty
parent ranges. Parent triangles 979,351 → 710,335; 693 parent feature ranges lose
all geometry, up to 4 m source-frame coordinate error. This is vertex clustering
and collapsed-triangle removal, not topology-preserving simplification or an
approved coarse representation. Original bounds, heights and camera retained.

check.cjs confirms Chromium 149.0.7827.55, ANGLE Metal Apple M2, host M2 / 8 GiB,
not midrange. Phone-sized profile is same-host emulation, not a physical phone.
Build 5.14 s, repository lint same three warnings, script lint, 19 benchmark and
21 geo/EPT tests pass. Hierarchy/equivalence checker passes; intentionally changed
fine triangle count correctly rejected. Two operational failures: premature
optional lint-log read, and isolated fixture missing harness whole-mesh metadata.
Copied existing local metadata; failed browser attempt produced no samples, was
terminated/disconnected before rerun. No issue reached two failed approaches.
Complete browser runs and final checks follow.

Completed GLB production-startup-1798620508159 and LBT2 -1798620548392. Cold
contexts/cache disabled, 20 Mbps/40 ms, full 8 km camera unchanged, normal editor
loop. Four swaps/profile, exactly 68 payloads, zero page errors/blank region
samples. 512 actual camera samples pass retained controls. All delayed captures
finish before child-3 receipt. First geometry callbacks GLB 2301.4/2394.3 ms,
LBT2 1890.4/1828.2 desktop/phone. Complete parents 2301.9/2394.8 and
1891.1/1828.6; all-child callbacks 6364.3/6580.8 and 5613.6/5566.6 ms.
Presented first pixels, recognizable coverage/bytes and useful detail remain
null. Both formats miss timing budgets even as callback proxies.

Coarse gzip GLB 4,902,744 B, LBT2 3,354,771 B; full payload transfer including
headers/excluding shell/worker 14,063,313 / 11,526,073 B, above 10 MB. Parent
callback deltas versus cycle38 GLB -991.8/-911.1 ms, cycle37 LBT2 -441.6/-445.4.
Single observations/changed content, no causal claims. Active FPS GLB
57.636/57.503, LBT2 57.442/57.117; phone LBT2 -0.041 versus retained control.
Frame p95 18.7–19 ms, maxima 138.9 ms; task maxima 113/122 and 115/121 ms,
attribution unresolved. Peak sampled heaps 146–154 MB; post-unload GLB
143.63/141.91 MB, LBT2 142.60/134.26. Seven geometries after unload, no later
payload starts in one second. No fixed-memory/task/recognition or parity pass.

Inspected GLB desktop delayed/mixed/unloaded, LBT2 desktop mixed/phone delayed
PNGs: full uncropped footprints retained, GLB absent after unload. Hashes/capture
bounds in cycle40-screenshot-review.json. Six traces scan clean; raw profile
JSON, PNGs and traces stay local. Complete-run contexts closed/client disconnected.
cycle40-{coarse,hierarchy,summary,camera,deltas,request-check,negative-check}.json
retain checks; corrupted fine count rejected. Default grid remains 2 m; 8 m
experiment not promoted due to disappearing features and missed budgets.

Unchanged 2 km GLB production-startup-1798620588632: callbacks 374.4/497.6 ms,
+28.6/+141.2 versus cycle39. Slower samples retained; summary assertions pass,
zero errors, seven geometries after unload, no later payload starts. Raw
cycle40-{control-summary,last-good}.json. Product/dependencies unchanged versus
c6b93c43; no product regression to revert. Final script lint and diff check pass.
One-page decision/local PR evidence updated; no publication. Final failures: two
recovered operations noted above, no issue reached two failed approaches. No Git
writes, messages, pushes, merge, deployment, public uploads, saved-scene changes,
sandbox bypass or step 1. CONTINUE, not REVIEW; format approval pending.

Next smallest action: classify disappearing parent source ranges and test
feature-preserving coarse reduction on existing inputs. Keep exact cameras,
controls and full detail. Original Boston/Google parity, first pixels/recognition,
surveyed alignment/heights, topology and memory/task gates remain open.

## Cycle 41 · erased coarse ranges restored and measured

Read log/four rules and design first, consulted required repository guidance/code
and cached #2090/#2320 lessons, prior-art and Boston bake/engine material as data.
Cached cities checked once, no refresh/acquisition/public visit. Stayed on
living/00-proof; controller untouched. Original Boston bounded app/data with
height/shore/metadata/common camera still missing; whole far preload/eviction
exclusion prevents equivalent filtered-site measurement. Retired approaches not
retried, Overture not relabeled. Google deferred; ledger unchanged 0/20, $0,
parity required before approval. No product changes or step 1.

Substantive milestone: scripts/living/restore-coarse.cjs creates isolated
8km-restored from existing fixtures, restoring only ranges erased by 8 m parent
quantization with retained 2 m scene vertices. 693 restored: 407 buildings,
23 land, 254 land-use, 9 water. Other parent range bytes and all fine GLB/LBT2
bytes unchanged. Independent check-restored.cjs verifies those properties;
intentional corrupt range count rejected. Stable identities/materials preserved,
GLB/LBT2 decode equivalence asserted. Parent triangles 715,952 versus 710,335
unrestored / 979,351 original. Coarse gzip 4,955,727 / 3,399,836 B GLB/LBT2.
Zero newly empty ranges relative to 2 m; partial collapses/preexisting losses and
topology not repaired. Default fixture unchanged, not an approved representation.
Raw cycle41-{restoration,restored-check,coarse,hierarchy,negative-check}.json.

Actual check.cjs: Chromium 149.0.7827.55, ANGLE Metal Apple M2. M2 / 8 GiB,
not midrange; desktop 1280x800 DPR1, phone-sized 390x844 DPR2 same-host emulation,
not physical phone. Production build 6.77 s; repository lint same three warnings,
new-script lint, 19 benchmark and 21 geo/EPT tests pass. One recovered operational
failure: read optional test logs before the running validation sequence created
them; completed tests then checked. No failed benchmark approach or repeated
issue failures. No Git writes, sandbox bypass or paid traffic.

GLB production-startup-1798620768120; LBT2 -1798620810222. Cold contexts/cache
disabled, 20 Mbps/40 ms, exact full 8 km camera [-24000,32000,24000], target origin,
far 200000, existing production renderer, four concurrent fetch/worker decodes,
child 3 delayed 2500 ms. All external traffic blocked. 68 payloads, four swaps,
zero page errors/blank regional samples per profile. Camera checker passes 514
actual samples including retained cycle36 controls. Delayed capture ends before
child receipt; raw frames/tasks, screenshots/capture bounds and traces retained.
Contexts closed/client disconnected; no endpoint/key output.

First geometry callbacks GLB 2340.5/2478.1 ms, LBT2 1720.1/1828.6 desktop/phone;
complete parents 2341.0/2478.7 and 1720.6/1829.1. All-child callbacks
6334.7/6564.8 and 5585.5/5633.6 ms. Presented pixels, recognizable coverage,
bytes to recognition and useful detail remain null. Full payload transfer
14,116,296 / 11,571,138 B including timing headers/excluding shell and worker.
Both miss budgets even as callback proxies. Versus cycle40 parent deltas
+39.1/+83.9 GLB, -170.5/+0.5 LBT2; child -29.6/-16.0 and -28.1/+67.0 ms.
Single observations/changed content do not establish causality or parity.

Active FPS GLB 57.632/57.627, LBT2 57.417/57.331 over differing intervals;
desktop -0.004/-0.025 versus cycle40, slower results retained. Frame p95
18.7–19 ms, max 139.5 ms. Active tasks 115/115 and 121/120 ms, attribution
unresolved. Peak sampled heap 143–154 MB; after unload GLB 143.53/115.21 MB,
LBT2 124.45/142.39 MB. Seven editor geometries and zero later payload starts
in one second; no forced GC or fixed-memory pass. cycle41-{summary,deltas}.json.

Inspected GLB desktop delayed/mixed/unloaded, LBT2 desktop mixed/phone delayed:
full uncropped footprint with water/building masses, fixture absent after unload.
Five hashes/capture bounds in cycle41-screenshot-review.json. Six new traces
scan clean, cycle41-trace-scan.json. No screenshot-derived onset/recognition claim.
Unchanged 2 km GLB production-startup-1798620849677 passes retained assertions:
parent callbacks 354.8/464.1 ms, -19.6/-33.5 versus cycle40. Zero page errors,
seven geometries after unload, no later payload starts. cycle41-{control-summary,
last-good}.json. Product/dependencies unchanged versus c6b93c43; no regression
to revert. Final lint/diff check pass. Decision and local PR reproduction summary
updated; no PR publication, raw uploads, messages, pushes, merge or deployment.
One recovered operation, zero failed benchmark approaches; no issue reached two
failed approaches or three consecutive failures. CONTINUE, not REVIEW.

Next smallest action: instrument presented-pixel timing separately from draw
callbacks with exact cameras and retained controls. Recognition/detail, original
Boston/Google parity, surveyed alignment/heights, full topology and memory/task
gates remain open. Never mark missing evidence passed or begin step 1.

## Cycle 42 · compositor captures aligned to layer-on

Read log/four rules and design first; consulted required guidance/code and cached
issue2090/PR2320, prior-art and Boston engine/bake material as data. Cached cities
read once, no refresh. Stayed on living/00-proof; controller untouched. No paid
requests or interceptor work, ledger unchanged 0/20, $0. Original Boston bounded
app/data (height/shore/metadata) and common camera remain unavailable; whole-far
preload/eviction exclusion prevents equivalent filtered-site comparison. Retired
approaches not retried, Overture not relabeled. No product change or step 1.

Substantive milestone: explicit living-layer-on performance mark in benchmark
only; offline extract-presented.cjs requires that single clock anchor, extracts
four compositor trace JPEGs around first geometry callback, preserves timestamps
and expected display times separately. It never infers recognition. Old trace
without anchor correctly rejected. No dependency added. Actual check.cjs confirms
Chromium 149.0.7827.55 / ANGLE Metal Apple M2; M2 / 8 GiB, not midrange.
Phone-sized 390x844 DPR2 is same-host emulation; desktop 1280x800 DPR1.

Existing restored 8 km fixtures, cold production editor, 20 Mbps/40 ms, same full
camera, workers, delayed child, four per-parent replacements. GLB evidence
production-startup-1798620983840, LBT2 -1798621022099 under .local-living/evidence.
Raw profiles, tasks/frames, PNGs, traces and extracted JPEGs retained locally.
Inspected both adjacent trace images for all four cases: absent then full
uncropped fixture footprint. Desktop GLB absent 2453.162 ms / visible 2553.015,
LBT2 1658.451 / 1745.947; phone GLB 2371.635 / 2454.672, LBT2 1757.203 /
1855.565. These are compositor capture observations, not exact physical-display
onset, recognition or useful detail. Small trace images do not establish those
quality gates. Point timing/recognition fields remain null; no metric substituted.

Complete parent callbacks GLB 2537.3/2442.0, LBT2 1736.2/1843.5 ms; all child
callbacks 6596.1/6398.3 and 5652.8/5666.3. Both miss budgets. Payload transfer
unchanged 14,116,296 / 11,571,138 B including headers, excluding shell/worker.
FPS GLB 57.230/57.520, LBT2 57.261/57.170; active tasks to 118 ms, attribution
unresolved. Peak sampled heaps 146–152 MB, after unload 125–143 MB. Seven editor
geometries, zero later payload starts in one second. No fixed memory/parity pass.
68 payloads/profile, four swaps, zero errors/blank regional samples. Existing
summary and camera assertions pass; cycle42-{summary,camera,screenshot-review,
trace-scan}.json record evidence. Four 8 km traces scan clean. Contexts closed,
client disconnected. No secrets/endpoints printed or uploaded.

Versus cycle41 parent callbacks +196.3/-36.7 ms GLB, +15.6/+14.4 LBT2. Slower
observations retained; single samples cannot establish causality. Unchanged 2 km
GLB production-startup-1798621061080: 349.8/353.7 ms callbacks, -5.0/-110.4 versus
cycle41, zero errors, existing summary assertions pass. Raw cycle42-control-summary.
Build 4.02 s, repository lint same three warnings, changed-script lint, 19 benchmark
and 21 geo/EPT tests pass; diff check passes. Product/dependencies unchanged versus
c6b93c43; no product regression to revert. Decision and local PR reproduction
summary updated. No Git writes, messages, pushes, merge, deployment or raw uploads.

Two recovered operational failures: optional sharp dependency probe unavailable
(no dependency needed for raw JPEG extraction), camera checker initially given
two instead of four directories (corrected invocation passes). No failed benchmark
approaches; no issue reached two failed approaches or three consecutive failures.
CONTINUE, not REVIEW. Next smallest action: defensible recognition/detail review
of retained full-resolution captures, separating visibility from useful coverage.
Original Boston/Google parity, surveyed heights/alignment, topology, task and
memory gates remain open. Never mark missing evidence passed or begin step 1.

## Cycle 43 · full-resolution layer deadline observations

Read log/four rules and design first, consulted requested local guidance/code and
cached issue2090/PR2320, prior-art and Boston bake/engine data. Cached cities read
once, no refresh/acquisition. Stayed on living/00-proof; controller untouched.
Original Boston bounded original app/data (height/shore/metadata) and common camera
remain missing; whole-far preload/eviction exclusion prevents equivalent filtered
site comparison. Retired approaches not retried, Overture not relabeled. Google
deferred, no interceptor work or paid requests; ledger unchanged 0/20, $0.

Substantive milestone: optional layer-relative full-resolution deadline captures
in production-startup.cjs, independent clock-integrity/dimension/hash checker.
Capture before/after bounds retained; never assert screenshot equals target time.
Wrong +1 ms layer anchor rejected. No product implementation, format approval,
scene change or step 1. Default capture behavior unchanged. Host option field was
added after runs started; actual sidecars establish this run's capture setting.

check.cjs confirms 149.0.7827.55 / ANGLE Metal Apple M2. M2 / 8 GiB, not midrange;
desktop 1280×800 DPR1, phone-sized 390×844 DPR2 is emulation, not physical phone.
GLB production-startup-1798621185492, LBT2 -1798621225400. Existing restored 8 km
fixture, cold production editor, 20 Mbps/40 ms, exact full camera, workers and
2500 ms child delay unchanged. Full captures add overhead, reported separately
from retained controls. Contexts closed/client disconnected, all external blocked.

Inspected all eight deadline images. At 1.5 s target, captures span GLB desktop
1507.6–1601.1 ms, phone 1505–1589.5; LBT2 desktop 1507.1–1569.2, phone
1502.5–1577.9: no fixture geometry. At 5 s target, GLB 5015.5–5191.4 /
5006.2–5241.9, LBT2 5007.8–5135.7 / 5005.8–5156.8: full uncropped footprint,
land/water and building masses visible. Nearby detail not established by this
camera. No exact onset, recognition time, bytes-to-recognition or useful-detail
pass. GLB desktop delayed and children images also inspected: full footprint.
Hashes/observations in cycle43-screenshot-review.json; PNGs and traces stay local.

Parent callbacks GLB 2445.4/2463.2 ms, LBT2 1736.2/1780.5; all children
6500.1/6565.8 and 5598.7/5530.7. Transfer 14,116,296 / 11,571,138 B includes
payload timing headers/excludes shell and worker. Still miss budgets. FPS
57.553/57.451 and 57.114/57.011; frame p95 18.8–19.5 ms, max 146 ms. Active
tasks to 129 ms, attribution unresolved. Sampled peak heap 144–146 MB, after
unload 133–145 MB; seven geometries, zero payload starts during one second after
unload. No fixed-memory or baseline parity pass. 68 payloads/profile, four swaps,
zero page errors/blank regional samples; replacement/camera/deadline checks pass.

Versus cycle42 parents −91.9/+21.2 GLB, 0/−63 LBT2. FPS +0.323/−0.069 and
−0.146/−0.159; slower results retained. Single observations and capture overhead
prevent causal conclusions. Unchanged 2 km GLB production-startup-1798621268328:
347.3/354.5 ms, −2.5/+0.8; assertions pass, zero errors, seven geometries after
unload, no later payload starts. cycle43-{summary,deadlines,camera,deltas,
control-summary,last-good,negative-check,trace-scan,gpu}.json retain raw checks.
All six traces scan clean; no keys/endpoints printed or uploaded.

Build 4.68 s, repository lint same three warnings, script lint, 19 benchmark and
21 geo/EPT tests pass. Product/dependencies unchanged versus c6b93c43; no product
regression to revert. Decision/local PR reproduction evidence updated. One
recovered operation: initial research-directory lookup used absent path, corrected
to existing evidence/research cache. No failed benchmark approach or repeated
issue failure. No Git writes, messages, pushes, merge, deployment, public uploads,
sandbox bypass, paid usage or step 1. CONTINUE, not REVIEW.

Next smallest action: attribute >50 ms tasks in retained traces before further
geometry changes. Recognition/nearby detail needs a separately declared common
close-view path, retaining this overview control. Original Boston/Google parity,
surveyed heights/alignment, topology, memory and task gates remain open.

## Cycle 44 · navigation-probe samples explain recurring long tasks

Read log/four rules and design first, consulted requested guidance/code and cached
issue2090/PR2320, prior-art and Boston engine/bake sources as data. Cached cities
read once, no refresh/acquisition. Stayed on living/00-proof, controller untouched.
Original Boston bounded original app/data including height/shore/metadata and a
common camera remain missing; whole-far preload/eviction exclusion prevents an
equivalent filtered-site baseline. Retired approaches not retried, Overture not
relabeled. Google deferred, ledger unchanged 0/20, $0; no interceptor work or paid
requests. No product change or step 1.

Substantive milestone: opt-in 1 ms CPU sampling in production benchmark, default
unchanged. Offline attribute-tasks joins explicit layer clock, main-thread trace
intervals and CPU samples; preserves full hottest stacks and inclusive counts.
Two tests verify thread/active-window filtering and self/inclusive distinction,
reject missing/ambiguous/mismatched anchors and unaligned profiles. CPU URLs
reduced to local paths. Statistical samples are not causal millisecond accounting.

check.cjs confirms Chromium 149.0.7827.55 / ANGLE Metal Apple M2, M2 / 8 GiB,
not midrange. Desktop 1280×800 DPR1; phone-sized 390×844 DPR2 same-host emulation,
not physical phone. Existing restored 8 km fixture, cold production editor,
20 Mbps/40 ms, exact retained overview camera, workers and 2500 ms child delay.
GLB production-startup-1798621424599, LBT2 -1798621464613. Eight CPU/trace files
scan clean; all raw profiles, tasks/frames, PNGs and reports stay local. Contexts
closed/client disconnected. All external traffic blocked; no hidden paid requests.

18/22 active long tasks have 84–96% of CPU samples beneath navigation sensor
update, with triangle-intersection work prominent. Source map maps update to
situationSensor.js:119 and delegator ExperimentalControls.js:1483. Four other
tasks have rendering stacks. Full sampled stacks, source-map/bundle hashes and
counts in cycle44-source-attribution.json and per-run task-attribution.json.
Sensor remains enabled; no product edits or task gate pass. Old traces identified
long animation frames but lacked sampled JS stacks; new diagnostics add evidence.

Parent callbacks GLB 2329.8/2373.0 ms, LBT2 1760.8/1753.8 desktop/phone; all
children 6580.6/6350.6 and 5637.5/5668.6. Transfer 14,116,296 / 11,571,138 B
includes payload timing headers, excludes shell/worker. FPS 57.250/57.595 and
57.130/56.977; active tasks to 122 ms. Peak sampled heap 145–179 MB, after unload
137–176 MB; seven geometries and zero later payload starts during one second.
Profiler overhead included; not pooled with retained deadline controls. Both
formats miss timing/transfer budgets; no fixed memory, recognition/detail or
baseline parity pass. Versus cycle43 parent deltas −115.6/−90.2 GLB, +24.6/−26.7
LBT2; FPS −0.302/+0.143 and +0.016/−0.034. Slower samples retained, no causality.

Replacement/camera assertions pass: four swaps, 68 payloads/profile, zero page
errors/blank regional samples. Inspected GLB desktop delayed/unloaded and LBT2
phone delayed PNGs: full uncropped footprint during delay; GLB absent after unload.
No onset/recognition inferred. cycle44 summary/camera/deltas/screenshot-review
retain checks. Unchanged uninstrumented 2 km GLB production-startup-1798621513901:
455.2/475.1 ms parent callbacks, +107.9/+120.6 versus cycle43; slower retained.
Assertions pass, zero errors, seven geometries, no later payload starts.

Build 4.87 s; repository lint same three warnings, script lint, 21 benchmark
(19 existing + 2 attribution) and 21 geo/EPT tests pass. Product/dependencies
unchanged versus c6b93c43; no regression to revert. One recovered operational
failure: unmatched optional research glob in a search, corrected to exact file.
Inclusive ranking expanded before final reporting to avoid hiding deeper sensor
stacks; no failed benchmark approach, no issue reached two failed approaches or
three consecutive failures. Decision/local PR reproduction evidence updated;
no PR publication, Git writes, messages, pushes, merge, deployment, public raw
uploads, saved-scene changes or sandbox bypass. CONTINUE, not REVIEW.

Next smallest action: bounded benchmark-only probe-cost isolation retaining
normal-editor controls, without changing product behavior or claiming task parity.
Recognition/nearby detail needs a separately declared common close-view path.
Original Boston/Google parity, surveyed heights/alignment, topology, task and
fixed-memory gates remain open. Never mark missing evidence passed or start step 1.

## Cycle 45 · fixture hit-test cost isolated from rendering

Read log/four rules and design first, consulted requested guidance/code and cached
issue2090/PR2320 lessons, prior-art and Boston bake/engine sources as data. Cached
cities checked once, no refresh/acquisition. Stayed living/00-proof, controller
untouched. Original Boston bounded app/data including height/shore/metadata and
common camera remain missing; whole-far preload/eviction exclusion prevents an
equivalent filtered-site baseline. Retired approaches not retried, Overture not
relabeled. Google deferred, ledger unchanged 0/20, $0, no interceptor work/traffic.

Substantive milestone: benchmark-only opt-in skips fixture mesh raycast triangle
tests while counting calls. Rendering and editor sensor stay enabled; normal
controls leave methods unchanged. Explicit host/profile/summary flags prevent
mixing diagnostic with normal results. Offline compare-raycasts checks camera,
profiling, payload transfer/path equality, zero errors and intervention counts;
wrong intervention order rejected. No product implementation or step 1.

check.cjs confirms Chromium 149.0.7827.55 / ANGLE Metal Apple M2, M2 / 8 GiB,
not midrange. Desktop 1280x800 DPR1; phone-sized 390x844 DPR2 same-host emulation.
Cold production editor, 20 Mbps/40 ms, existing restored 8 km fixture, identical
full overview camera, workers, child 3 delayed 2500 ms and four parent swaps.
Diagnostic GLB production-startup-1798621660595, LBT2 -1798621695000; normal GLB
-1798621735118, LBT2 -1798621768384. All external blocked, contexts closed/client
disconnected. Raw profiles/tasks/frames, PNGs, CPU/trace files retained locally.

Diagnostic skips 486/512 GLB and 482/458 LBT2 calls desktop/phone. FPS
60.098/60.194 and 60.112/60.240; one active task each, 131/93 and 99/96 ms.
Remaining stacks include bounding-sphere/render work. Normal FPS 57.280/57.557
and 57.180/57.280; 6/6 and 5/5 tasks, maxima 113/121 and 121/118 ms. Removing
hit testing removes navigation semantics: no production task or parity pass.
Single sequential runs and CPU-profiler overhead prohibit causal timing claims.

Diagnostic parents 2423.8/2348.9 and 1748.3/1878.6 ms, children 6543.1/6322.2
and 5366.3/5517. Normal parents 2324.8/2324.2 and 1781.4/1758.9, children
6373.5/6624.8 and 5585.3/5673.4. Payload transfer 14,116,296 / 11,571,138 B
including timing headers, excluding shell/worker. Both still miss budgets.
Versus cycle44 normal parent deltas −5/−48.8 and +20.6/+5.1 ms, FPS
+0.029/−0.038 and +0.050/+0.303; slower retained. Diagnostic heap peaks
144–146 MB, post-unload 126–143 MB. No fixed-memory proof or recognition/detail
measurement. All eight profiles zero errors/blank regions, 68 payloads, four
swaps, seven geometries after unload, no later payload starts in one second.

Inspected diagnostic GLB desktop delayed/unloaded and LBT2 phone delayed images:
full uncropped footprint retained during delay, absent after unload. No onset
inferred. cycle45 screenshot-review hashes, summary/control-summary, comparison,
camera/control-camera, last-good, negative-check and trace-scan retain checks.
16 CPU/trace files scan clean. All camera/replacement assertions pass. Reproduction
and local PR evidence in scripts/living/README; one-page decision updated.

Build 4.87 s; repository lint same three warnings, script lint, 21 benchmark and
21 geo/EPT tests pass. Product/dependencies unchanged versus c6b93c43; no product
regression to revert. Two recovered inspection errors: wrong controls source path,
reading test logs before running sequence produced them. No failed benchmark
approach, issue at two failed approaches or three consecutive failures. No Git
writes, messages, pushes, merge, deployment, public raw data, saved-scene changes,
sandbox bypass or paid use. CONTINUE, not REVIEW; format approval pending.

Next smallest action: isolate remaining bounding-sphere/render task cost in
benchmark only, retaining normal controls. Recognition/nearby detail needs a
separately declared common close-view path. Original Boston/Google parity,
surveyed heights/alignment, topology, task/fixed-memory gates remain open.
Never mark missing evidence passed or start step 1.

## Cycle 46 · worker bounding spheres isolate render preparation

Read log/four rules and design first; consulted requested guidance/code and cached
issue2090/PR2320 lessons, prior-art and Boston bake/engine material as data.
Cached cities checked once, no refresh or acquisition. Stayed living/00-proof;
controller untouched. Original Boston bounded app/data (height/shore/metadata)
and common camera remain missing; whole-far preload/eviction exclusion prevents
an equivalent filtered-site baseline. Retired routes not retried; Overture not
relabeled. Google deferred, ledger unchanged 0/20, $0; no paid traffic/interceptors.

Substantive milestone: benchmark-only optional worker bounding spheres, supplied
to fixture BufferGeometry before rendering. Default off. Exact center/radius
match against installed Three for all 68 restored parent/child tiles; bundled
worker reply tested. No geometry/payload/material/range change. Host, profile and
summary record option; offline comparison verifies matching camera/profiling/
raycast settings, payload paths/transfer and zero errors. Wrong intervention order
rejected. No product implementation, saved-scene changes or step 1.

check.cjs confirms Chromium 149.0.7827.55 / ANGLE Metal Apple M2. M2 / 8 GiB,
not midrange; desktop 1280×800 DPR1, phone-sized 390×844 DPR2 same-host emulation,
not physical phone. Cold production editor, 20 Mbps/40 ms, retained full 8 km
camera, existing restored fixture, workers, child 3 delayed 2500 ms. Diagnostic
GLB production-startup-1798621909971, LBT2 -1798621949685; normal hit-test GLB
-1798622002382, LBT2 -1798622043413. All external traffic blocked, contexts closed
and client disconnected. Sixteen CPU/trace files scan clean, raw JSON/PNG local.

Diagnostic omits fixture hit testing: no active >50 ms tasks in four observations,
FPS 60.21–60.23. Cycle45 corresponding controls had one 93–131 ms task each.
Parents GLB 2374.5/2293.2 ms, LBT2 1669/1747.7; children 6385/6320.2 and
5315.8/5422.8. This omits navigation semantics, never a production task pass.
Normal hit testing retained: parents 2291.7/2345 and 1685.6/1835.2; children
6301.8/6340.2 and 5530.6/5544.9. FPS 58.048/58.040 and 57.854/57.830; three
>50 ms tasks/profile, maxima 96/98 and 103/102 ms, plus a 50 ms LBT2 desktop
entry. Remaining stacks include navigation triangle intersection. Profiling
and single sequential runs prohibit causal timing claims. No task/parity pass.

Payload transfer unchanged 14,116,296 / 11,571,138 B including timing headers,
excluding shell/worker. Both miss callback/transfer targets. Normal peak sampled
heaps 147–156 MB, post-unload 116–145 MB. Seven geometries, zero subsequent
payload starts in one second. No fixed-memory proof. All eight profiles: 68
payloads, four swaps, zero errors/blank regions; camera/replacement checks pass.
Inspected GLB desktop delayed/unloaded and LBT2 phone delayed PNGs: full footprint
under delay, absent after unload. No first-pixel/recognition/detail onset inferred.
Screenshot hashes retained. Versus cycle45 normal parents −33.1/+20.8 ms GLB,
−95.8/+76.3 LBT2; FPS +0.768/+0.483 and +0.674/+0.549. Slower results retained.

cycle46 summary/control-summary, bounds-comparison/normal-comparison, camera/
control-camera, last-good, negative-check, screenshot-review, trace-scan and GPU
files retain evidence; per-run task-attribution.json preserves sampled stacks.
One-page decision/local PR reproduction updated. Build 4.11 s, repository lint
same three warnings, changed-script lint, 22 benchmark and 21 geo/EPT tests pass.
Product/dependencies unchanged versus c6b93c43; no product regression to revert.
One recovered inspection failure: read pending test logs before sequence finished;
read after completion. No failed benchmark approach or issue reaching two failed
approaches/three consecutive failures. Expected negative rejection not a failure.
No Git writes, messages, pushes, merge, deployment, public raw uploads or sandbox
bypass. CONTINUE, not REVIEW; format approval pending.

Next smallest action: declare a common close-view camera path for nearby-detail
observations, retaining the full overview control. Original Boston/Google parity,
surveyed positioning/heights, topology, memory and normal task gates remain open.
Never mark missing evidence passed or begin step 1.

## Cycle 47 · common post-load close-view observations

Read log/four rules and design first, consulted requested guidance/code and cached
issue2090/PR2320 lessons, prior-art and Boston bake/engine sources as data. Cached
cities checked once, no acquisition or refresh. Stayed living/00-proof; controller
untouched. Original Boston bounded app/data including height/shore/metadata and
common camera still missing; whole-far preload/eviction exclusion prevents an
equivalent filtered-site comparison. Retired approaches not retried; Overture not
relabeled. Google deferred, ledger unchanged 0/20, $0, no paid traffic/interceptors.

Substantive milestone: optional benchmark-only close view following unchanged
full overview hold, then restoration/unload. Fixed [-600,800,600], target origin,
2500 ms hold, same camera/projection per profile across GLB/LBT2. Default off.
Offline checker verifies actual samples, stage/capture bounds, PNG dimensions
and hashes; wrong host flag rejected. No product implementation or step 1.

check.cjs confirms Chromium 149.0.7827.55 / ANGLE Metal Apple M2. M2 / 8 GiB,
not midrange; desktop 1280×800 DPR1, phone-sized 390×844 DPR2 emulation, not phone.
Cold production editor, 20 Mbps/40 ms, existing restored 8 km fixture, workers,
normal hit testing, worker bounds, CPU profiling, delayed child 3 and four swaps.
Accepted GLB production-startup-1798622196673, LBT2 -1798622282740. All external
blocked, contexts closed/client disconnected; eight accepted CPU/trace files scan
clean. Raw JSON, PNGs, profiles/traces local, no endpoint/keys printed or uploaded.

Inspected all four close images: individual building masses/footprints,
street-shaped gaps and park/water surfaces visible. GLB captures 9203–9290 /
9193–9292 ms; LBT2 8303–8401 / 8406–8505 from layer-on. Supplemental subset view,
not full coverage, roof/facade accuracy, onset or useful-detail <=5s proof.
Inspected GLB delayed overview: full uncropped footprint; unloaded: fixture absent.
Overview retained as control, no camera/crop substitution for coverage.

Parents GLB 2358.5/2344.8 ms, LBT2 1687.0/1687.1; all child callbacks
6349.9/6338.6 and 5442.0/5551.8. Transfer 14,116,296 / 11,571,138 B includes
payload timing headers, excludes shell/worker. Both budgets still missed. Combined
sequence FPS 58.274/58.496 and 58.351/57.984, p95 18.7–19 ms, max 119.4 ms.
Three >50 ms tasks/profile, maxima 101/98 and 97/102 ms; additional 50 ms LBT2
phone entry. Peak sampled heaps 148–157 MB, post-unload 133–138 MB. Seven
geometries and zero later payload starts in one second. No fixed-memory/task/
parity pass. Four swaps, 68 payloads/profile, zero errors/blank regional samples.

Versus retained cycle46 normal controls parents +66.8/−0.2 GLB, +1.4/−148.1 ms
LBT2; slower retained. Combined FPS not comparable to overview-only control.
Single sequential observations and CPU overhead preclude causal interpretation.
cycle47 summary/close/last-good/screenshot-review/trace-scan/negative-check retain
checks. README local PR evidence/reproduction and one-page decision updated.

Operational failures: three offline readers ran before LBT2 phone JSON finalized;
one prematurely concurrent overview control failed; one sandbox-denied process
inventory (not retried); one formatting-induced lint error corrected. Six failed
operations, four groups. Changed orchestration to await process completion before
reading or starting another run. LBT2 -1798622236159 and failed control
-1798622266447 excluded, retained privately in cycle47-exclusions.json. Sequential
LBT2 rerun succeeded. Retained cycle46 overview control used, failed control not
retried. No issue exhausted two distinct approaches; no unresolved consecutive
failure. No sandbox bypass. Unrelated formatting reverted before final checks.

Build 5.15 s; repository lint same three warnings, script lint, 22 benchmark and
21 geo/EPT tests pass. Product/dependencies unchanged versus c6b93c43; no product
regression to revert. No Git writes, messages, pushes, merge, deployment, public
raw uploads or saved-scene changes. CONTINUE, not REVIEW; format approval pending.
Next smallest action: separately declared close-view five-second deadline
observation while retaining overview and post-load close controls. Original
Boston/Google parity, surveyed positioning/heights, topology, normal task and
fixed-memory gates remain open. Never mark missing evidence passed or start step 1.

## Cycle 48 · fixed close-start deadline observations

Read log/four rules and design first; consulted requested guidance/code and cached
issue2090/PR2320 lessons, prior-art and Boston engine/bake sources as data. Cities
cache checked once; no acquisition or refresh. Stayed living/00-proof, controller
untouched. Original Boston bounded app/data including height/shore/metadata and
common camera remain missing; whole-far preload/eviction exclusion prevents an
equivalent filtered-site comparison. Retired routes not retried; Overture not
relabeled. Google deferred, ledger unchanged 0/20, $0, no interceptor work/traffic.

Substantive milestone: optional benchmark-only fixed close camera from layer-on,
with existing 1500/5000 ms captures. Default off; incompatible options rejected.
Camera [-600,800,600], target origin, same actual pose/projection per profile for
GLB/LBT2. Existing overview/post-load close controls retained separately, no
cropping or full-coverage substitution. Portable endpoint/launch behavior retained.

check.cjs confirms Chromium 149.0.7827.55 / ANGLE Metal Apple M2; M2 / 8 GiB,
not midrange. Desktop 1280×800 DPR1, phone-sized 390×844 DPR2 emulation, not phone.
Cold production editor 20 Mbps/40 ms, existing restored 8 km fixture, normal hit
testing, worker bounds, CPU profiling, child 3 delayed 2500 ms. Sequential GLB
production-startup-1798622454584, LBT2 -1798622494686. External blocked; contexts
closed/client disconnected. Raw JSON/PNG/profiles/traces local, eight CPU/trace
files scan clean. No endpoint/key printed or uploaded.

All four 1500 ms captures show no fixture, at 1505–1614 ms. Five-second captures
show local building masses/footprints, street gaps, park/water: GLB 5016–5194 /
5015–5188 ms, LBT2 5017–5127 / 5016–5170. Not exact onset or useful detail <=5s
proof. Full overview/post-load controls retained. First geometry callbacks GLB
2431/2306 ms, LBT2 1692/1672; parent complete 2432/2306 and 1693/1673. Swap
6551/6482 and 5501/5581 ms. 42 desktop / 52 phone children have no draw callback
in the close frustum. Full-overview summarizer correctly rejected all-child draw
assertion; left unchanged. No all-child/full-coverage pass for close runs. Dedicated
checker verifies actual poses, prepared tiles, four swaps and logical regions.

Transfer unchanged 14,116,296 / 11,571,138 B including payload timing headers,
excluding shell/worker. Completed payload responses at 5s GLB 10,500,104 /
10,533,248 B, LBT2 10,204,927 both; excludes in-flight bytes, not recognition
bytes. FPS 57.253/57.518 and 57.365/56.751; p95 18.5–18.6 ms, max 136.6 ms.
Active tasks GLB 4/5 (max 118/114 ms), LBT2 4/4 (114/118 ms). Heap peaks
143–175 MB, after unload 131–172 MB; seven geometries and zero later payload
starts in one second. No fixed-memory/task/parity pass. Zero page errors.

Versus cycle47 parent deltas +73.6/−38.4 ms GLB, +5.7/−14.5 LBT2; different
camera/capture overhead, descriptive only. FPS not compared; slower retained.
cycle48 close-start/deadlines/last-good/screenshot-review/trace-scan/negative-check
retain checks. Wrong prior-run flag rejected. Default-off 2 km GLB control
production-startup-1798622540531 passes unchanged replacement assertions, parents
477.1/498.6 ms (+21.9/+23.5 versus cycle44 same control); zero errors, seven
geometries after unload, no later payload starts. No default behavior regression.

Build 4.15 s, repository lint three existing warnings, changed-script lint,
22 benchmark and 21 geo/EPT tests pass. Product/dependencies unchanged versus
c6b93c43; no product regression to revert. Two operational failures: unmatched
optional research README glob; full-overview summarizer applied to close-frustum
runs. Exact existing bake files read; separate declared subset checker used without
loosening overview assertions. No repeated failed approach or issue reaching two
failed approaches/three consecutive failures. Expected negative rejection excluded.
No Git writes, messages, pushes, merge, deployment, public raw uploads, saved-scene
changes or sandbox bypass. Decision and local PR reproduction updated.
CONTINUE, not REVIEW; format approval pending. Next smallest action: bound local
visible-detail onset with captures before and around five seconds, retaining full
overview and post-load close controls. Original Boston/Google parity, surveyed
positioning/heights, topology, normal task and fixed-memory gates remain open.
Never mark missing evidence passed or begin step 1.

## Cycle 49 · bounded close-view appearance

Read log/four rules and design first; consulted requested guidance/code and cached
issue2090/PR2320 lessons, prior-art and Boston bake/engine sources as data. Cities
cache checked once, no refresh/acquisition. Stayed living/00-proof; controller
untouched. Original Boston requires bounded original app/data (height/shore/
metadata) and common camera; whole-far preload/eviction exclusion still prevents
an equivalent filtered-site comparison. Retired routes not retried; Overture not
relabeled. Google deferred, ledger unchanged 0/20, $0; no paid/interceptor work.

Substantive milestone: benchmark-only optional LIVING_ONSET_CAPTURES adds bounded
1500/3000/4000/4700/5000 ms captures to fixed close-start mode. Default unchanged;
incompatible option rejected before browser connection. Offline checker validates
schedule/capture intervals, PNG dimensions/hashes, actual common camera and
replacement. Old cycle48 captures still pass updated checker. No product change.

check.cjs confirms Chromium 149.0.7827.55 / ANGLE Metal Apple M2. M2 / 8 GiB,
not midrange; desktop 1280×800 DPR1, phone-sized 390×844 DPR2 same-host emulation,
not a phone. Sequential cold production GLB production-startup-1798622683513,
LBT2 -1798622721929: 20 Mbps/40 ms, existing restored 8 km fixture, normal hit
testing, worker bounds, CPU profiling, delayed child 3. External traffic blocked,
contexts closed/client disconnected. Raw JSON/PNG/profiles/traces local; eight
CPU/trace files scan clean. No endpoint/keys logged or uploaded.

Visually inspected all four 1500/3000 pairs: no fixture first; building masses,
street-shaped gaps, park/water second. Three-second capture intervals GLB
3002–3172 / 3030–3222 ms, LBT2 3004–3174 / 3010–3219. These establish local
visible detail before five seconds in these observations, not exact first pixels,
full coverage, roof/facade accuracy or complete useful-detail gate approval.
Conservative observation intervals and screenshot hashes retained. Existing
full overview and post-load close controls remain separate, no cropping.

First geometry callbacks GLB 2411/2290, LBT2 1679/1686 ms; parent complete
2411/2291 and 1680/1687; swaps 6438/6385 and 5605/5546. Payload transfer
14,116,296 / 11,571,138 B including headers, excluding shell/worker, unchanged.
Both exceed total budget. FPS 57.448/57.460 and 57.129/56.413; p95 18.5–18.8 ms,
max 136.1 ms. Active tasks 4/5 and 4/4, maxima 114/109 and 115/120 ms. Sampled
heap peaks 145–155 MB, post-unload 130–142 MB. Seven geometries, no later payload
starts in one second. Four swaps, 68 payloads, zero errors. No task/fixed-memory/
parity pass. Close-frustum all-child/full-coverage claim remains excluded.

Versus cycle48 paths/bytes match; parents −20.7/−15.7 GLB, −12.8/+14.1 LBT2 ms.
LBT2 phone FPS 56.413 versus 56.751; slower retained. Extra captures/profiling
and single sequential samples preclude causality. cycle49 close-start/deadlines/
last-good/screenshot-review/trace-scan retain evidence. One-page decision and
local PR reproduction updated. No PR publication or public raw data.

Build 4.56 s, repository lint same three warnings, changed-script lint,
22 benchmark and 21 geo/EPT tests pass. Product/dependencies unchanged versus
c6b93c43; no regression to revert. One recovered inspection failure: read check
logs before sequential test process completed, then waited and read final logs.
An rg inventory returned 1 for no AGENTS matches, not a benchmark failure.
Expected invalid-option rejection excluded. No failed benchmark approach or issue
at two approaches/three consecutive failures. No Git writes, messages, push,
merge, deployment, saved-scene changes or sandbox bypass. CONTINUE, not REVIEW.
Next smallest action: isolate navigation ray-intersection cost in benchmark only,
preserving hit-test results and normal overview controls. Original Boston/Google
parity, surveyed positioning/heights, topology, task/fixed-memory gates remain
open. Never mark missing evidence passed or begin step 1.

## Cycle 50 · worker boxes retain hits but do not clear task gate

Read log/four rules and design first; consulted requested guidance/code and cached
issue2090/PR2320 lessons, prior-art and Boston bake/engine material as data.
Cities cache checked once, no refresh/acquisition. Stayed living/00-proof;
controller untouched. Original Boston requires bounded original app/data including
height/shore/metadata and common camera; whole-far preload/eviction exclusion
prevents an equivalent filtered visit. Retired routes not retried; Overture not
relabeled. Google deferred, ledger unchanged 0/20, $0, no paid/interceptor work.

Substantive milestone: optional benchmark-only worker boxes supply Three's normal
Mesh.raycast broad phase; no skipped/custom raycast. Default off, requires worker
bounds and normal hit testing. Exact boxes/spheres match installed Three on all
68 tiles; 272 sampled rays preserve distance/face/point results including misses
and translated meshes. Finite tests are not exhaustive navigation proof.
No payload, geometry, material, feature range, product or saved-scene change.

check.cjs confirms Chromium 149.0.7827.55 / ANGLE Metal Apple M2. M2 / 8 GiB,
not midrange; desktop 1280×800 DPR1, phone-sized 390×844 DPR2 emulation, not phone.
Sequential production GLB production-startup-1798622888823, LBT2 -1798622927229:
cold 20 Mbps/40 ms, restored 8 km fixture, identical full overview camera,
normal hit testing, worker bounds, profiler, child 3 delayed 2500 ms. External
traffic blocked, contexts closed and client disconnected. Eight CPU/trace files
scan clean; raw JSON/PNG/profiles/traces local, no endpoint/key logged/uploaded.

Parents GLB 2448.8/2339.9 ms, LBT2 1690.8/1691.6; all child callbacks
6520.8/6351.0 and 5469.3/5586.5. Transfer unchanged 14,116,296 / 11,571,138 B
including payload timing headers, excluding shell/worker. Both exceed budgets.
FPS 57.959/58.358 and 57.647/58.024; p95 18.7–19.1 ms, max 119.9 ms. Three
>50 ms tasks/profile, maxima 99/94 and 103/98 ms; GLB desktop also 50 ms.
Boxes do not clear task gate. Peak sampled heaps 145–152 MB, after unload
125–145 MB; seven geometries, no subsequent payload starts in one second.
No fixed-memory, first-pixel, recognition/detail or baseline parity pass.

All profiles: 68 payloads, four swaps, zero errors/blank region samples.
Inspected GLB desktop delayed/unloaded and LBT2 phone delayed screenshots:
full footprint retained under delay, absent after unload. No onset inferred.
Comparison checks actual sampled poses, payload paths/transfer and intervention
flags. Versus cycle46 normal controls parent deltas +157.1/−5.1 GLB,
+5.2/−143.6 LBT2 ms; FPS −0.089/+0.318 and −0.207/+0.194. Slower retained;
single sequential profiled samples preclude causal claims. cycle50 summary,
comparison, last-good, screenshot-review, trace-scan and negative-check retain
checks. One-page decision and local PR reproduction updated, not published.

Build 3.99 s; repository lint three existing warnings; changed-script lint,
22 benchmark and 21 geo/EPT tests pass. Product/dependencies unchanged versus
c6b93c43; no product regression to revert. Two recovered inspection/check failures:
wrong research directory (correct cache read), older control missing default-off
close flags (explicit false/absent checked plus actual poses). No failed benchmark
approach or issue reaching two approaches/three consecutive failures. Expected
negative rejection excluded. No Git writes, messages, pushes, merge, deployment,
public raw uploads, sandbox bypass or step 1. CONTINUE, format approval pending.
Next smallest action: audit coarse payload contributions against timing/transfer
budgets without removing feature coverage. Original Boston/Google parity,
surveyed positioning/heights, topology, task/fixed-memory gates remain open.

## Cycle 51 · coarse payload accounting and fresh production controls

Read log/four rules then design; consulted requested local guidance/code, cached
issue2090/PR2320 lessons, prior-art and Boston bake/engine sources as data. Cached
cities checked once, no refresh/acquisition. Stayed living/00-proof; controller
untouched. Original Boston needs bounded original app/data (height/shore/metadata)
and common camera; whole-far preload/eviction exclusion prevents an equivalent
filtered visit. Retired approaches not retried, fixture not relabeled. Google
deferred, ledger unchanged 0/20, $0, no paid traffic/interceptor work.

Substantive milestone: offline audit-payload-budget.cjs verifies every coarse
browser response's compressed/decoded size against local payloads, equivalent
feature ranges and hashes; records metadata/geometry accounting and browser
fetch/worker/prepared/draw intervals. No fixture, IDs, geometry or runtime change.
Four parent bodies GLB 4,955,727 B / LBT2 3,399,836 B gzip. Raw geometry
17,182,848 B each, metadata 11,227,232 / 11,219,896 B. Separately gzipped geometry
3,394,646 / 1,842,556 B; ranges 1,548,758 B each. Separate gzip components are
not additive attribution. Shared 20 Mbps serialization calculation 1982/1360 ms
excludes latency/headers/decode/render, not measured onset or CDP aggregate proof.
One-byte response mismatch correctly rejected; no assertions relaxed.

check.cjs confirms Chromium 149.0.7827.55 / ANGLE Metal Apple M2. M2 / 8 GiB,
not midrange; desktop 1280×800 DPR1, phone-sized 390×844 DPR2 emulation, not phone.
Sequential fresh production GLB production-startup-1798623101339, LBT2
-1798623146466, 20 Mbps/40 ms, restored 8 km fixture, full overview, workers,
normal hit testing, worker boxes/profiler, delayed child 3. External blocked,
contexts closed/client disconnected. Eight CPU/trace files scan clean; raw
JSON/PNG/profiles/traces local, no endpoint/key printed or uploaded.

Parents GLB 2295.8/2362.2 ms, LBT2 1782.9/1747.3; all child callbacks
6371/6374.3 and 5525.5/5622.9. Transfer 14,116,296 / 11,571,138 B includes
payload timing headers, excludes shell/worker. FPS 58.399/58.029 and 57.684/57.900,
p95 18.5–19.2 ms, max 120.8 ms. Active >50 ms tasks 3/3 and 4/3, maxima
97/97 and 104/99 ms. Sampled heap peaks 151–179 MB, post-unload 131–177 MB.
Seven geometries, no later payload starts in one second. No timing/transfer/
task/fixed-memory/parity pass. Four swaps, 68 payloads, zero errors/blank samples.
Inspected GLB desktop delayed/unloaded and LBT2 phone delayed: full footprint
under delay, absent after unload. No presented first-pixel or recognition onset.

Exact host settings, actual sampled camera poses and payload paths/bytes match
cycle50. Parent deltas −153/+22.3 ms GLB, +92.1/+55.7 LBT2; slower retained.
Single sequential profiled observations preclude causal interpretation.
cycle51 summary/budget/budget-control/last-good/screenshot-review/trace-scan/
negative-check/GPU files preserve evidence. Decision and local PR reproduction
updated, not published. Standard remains default, not an approved format winner.

Build 4.43 s, repository lint three existing warnings, new script lint,
22 benchmark and 21 geo/EPT tests pass. Product/dependencies unchanged versus
c6b93c43, no product regressions to revert. One recovered inspection failure:
initial research directory absent; used the existing evidence/research cache.
No failed benchmark approaches or issue reaching two approaches/three consecutive
failures. Negative rejection expected. No Git writes, messages, pushes, merge,
deployment, public raw uploads, saved-scene changes or sandbox bypass.
CONTINUE. Next smallest action: lossless feature-range metadata compaction in
local equivalent bakes, preserving all IDs and geometry. Boston/Google parity,
surveyed positioning/heights, topology, task/fixed-memory gates remain open.
Never mark missing evidence passed or begin step 1.

## Cycle 52 · lossless dictionary metadata rejected on measured budgets

Read log/four rules then design; consulted required guidance/code and cached
issue2090/PR2320 lessons, prior-art and Boston engine/tools/bake sources as data.
Cities cache checked once, no refresh/acquisition. Stayed living/00-proof;
controller untouched. Original Boston still needs bounded original app/data
including height/shore/metadata and common camera; whole-far preload/eviction
exclusion prevents equivalent filtered-site measurement. Retired routes not
retried, Overture not relabeled. Google deferred, ledger unchanged 0/20, $0;
no paid requests or interceptor work.

Substantive milestone: benchmark-only lossless dictionary-column metadata bake,
new private 8km-compact fixture. Full decoded geometry, materials, groups and every
ID/range match the retained restored fixture and each other for all 68 tiles.
Missing fields/null retained, corrupt indices/duplicate columns rejected. Worker
reconstruction included in measurements. Original fixture/default retained.
No product or saved-scene format change. MIT and attribution preserved.

**Reject this optimization approach:** parent gzip grows from 4,955,727 to
5,108,565 B GLB, 3,399,836 to 3,552,867 B LBT2 despite smaller raw metadata.
Full transfer increases 151,298 / 154,045 B. New comparison checks actual poses,
host settings, every observed response against the appropriate bake. One-byte
mismatch correctly rejected. No performance assertion loosened.

check.cjs confirms Chromium 149.0.7827.55 / ANGLE Metal Apple M2. M2 / 8 GiB,
not midrange; desktop 1280×800 DPR1, phone-sized 390×844 DPR2 same-host emulation,
not a phone. Sequential cold production GLB production-startup-1798623319375,
LBT2 -1798623360352: 20 Mbps/40 ms, fixed full overview, normal hit testing,
worker boxes, CPU profiling, child 3 delayed 2500 ms. All external blocked;
contexts closed/client disconnected. Eight CPU/trace files scan clean; raw JSON,
PNGs/profiles/traces local, no endpoint or keys logged/uploaded.

Parents GLB 2460.3/2357.4 ms, LBT2 1768.6/1753.3; all child callbacks
6438.3/6435 and 5597.4/5677.1. Full payload transfer 14,267,594 / 11,725,183 B
includes timing headers, excludes shell/worker. FPS 58.200/58.082 and
58.160/57.898; p95 18.6–19.1 ms, max 115.6 ms. Three >50 ms tasks/profile,
maxima 98/96 and 97/97 ms. Sampled peak heap 145–150 MB, post-unload
140–144 MB; seven geometries and zero later payload starts in one second.
Four swaps, 68 payloads/profile, zero errors/blank regional samples. No timing,
transfer, task, fixed-memory or parity pass. Inspected GLB desktop delayed/unloaded
and LBT2 phone delayed screenshots: full footprint under delay, absent after
unload. No exact first-pixel/recognition/detail onset inferred.

Compared with cycle51, parents +164.5/−4.8 ms GLB, −14.3/+6.0 ms LBT2; slower
retained. Single sequential profiled samples do not establish causality.
Default 2 km GLB control production-startup-1798623402917 passes replacement
assertions, exact camera/payload comparison, zero errors, seven geometries after
unload, no later payload starts. Parents 537.4/512.6 ms, +60.3/+14.0 versus
cycle48 retained control; not hidden or called a speedup. No demonstrated causal
product regression; product/dependencies unchanged versus c6b93c43.

Build 4.02 s, repository lint same three warnings, changed-script lint,
24 benchmark and 21 geo/EPT tests pass; diff check clean. Raw cycle52 compaction,
summary, comparison, control-summary/comparison, screenshot-review, trace-scan,
negative-check and GPU files retain evidence. One-page decision and local PR
reproduction updated; no PR publication or public raw data. One oversized host
inspection output; corrected to selective field reads. No failed browser operation.
One failed metadata optimization approach; do not retry dictionary columns.
No issue reaches two approaches or three consecutive operational failures.
No Git writes, messages, push, merge, deployment, sandbox bypass or step 1.
CONTINUE. Next smallest action: test a different lossless representation offline
(e.g. only dictionary-code low-cardinality columns), requiring byte savings and
exact identity/geometry before another browser trial. Boston/Google parity,
surveyed positioning/heights, topology, task/fixed-memory gates remain open.

## Cycle 53 · second metadata approach rejected; independent controls completed

Read log/four rules then design; consulted requested guidance/code, cached issue
2090/PR2320 lessons, prior-art and Boston tools/bake/engine sources as data.
Cached cities checked once; no acquisition or remote execution. Stayed
living/00-proof; controller untouched. Original Boston remains blocked on bounded
original app/data (height/shore/metadata) and common camera; whole-far preload
and eviction exclusion prevent equivalent filtered visit. Retired routes not
retried; fixture not relabeled. Google deferred, ledger unchanged 0/20, $0.

Substantive milestone: second lossless metadata representation shares keys and
retains row locality, no value dictionary. Missing fields/null remain distinct.
Private 8km-rows bake verifies every decoded geometry/material/ID/range against
restored source and equivalent other format, all 68 tiles. Corrupt widths/keys/
missing cells rejected. **Reject offline:** coarse gzip grows 28,819 B GLB /
29,995 B LBT2; full bodies grow 58,008 / 72,075 B. No browser trial of rejected
fixture. Defaults/source unchanged, attribution retained. Two failed approaches
for metadata optimization including cycle52: stop issue, no third attempt.

Independent browser work completed: check.cjs confirms Chromium 149.0.7827.55 /
ANGLE Metal Apple M2, M2 / 8 GiB, not midrange. Desktop 1280×800 DPR1;
phone-sized 390×844 DPR2 emulation, not phone. Sequential fresh cold production
controls use unchanged restored 8 km fixture: GLB production-startup-1798623557238,
LBT2 -1798623596272. 20 Mbps/40 ms, identical full overview, workers, normal hit
testing, boxes/profiler, child 3 delayed 2500 ms. External blocked; contexts
closed/client disconnected. Eight CPU/trace files scan clean; raw JSON/PNG/
profiles/traces local. No endpoint/key printed or uploaded.

Parents GLB 2369.6/2290.8 ms, LBT2 1698.7/1745.8; all child callbacks
6395.6/6317.6 and 5475.3/5607.6. Transfer unchanged 14,116,296 / 11,571,138 B
including payload headers, excluding shell/worker. FPS 58.235/58.364 and
57.499/58.021; p95 18.8–19.2 ms, max 119.4 ms. Active tasks 3/3 and 4/3,
maxima 96/97 and 103/99 ms. Sampled heap peaks 149–155 MB, after unload
124–146 MB; seven geometries, zero later payload starts in one second.
Four swaps, 68 payloads/profile, zero errors/blank regional samples. Inspected
GLB desktop delayed/unloaded and LBT2 phone delayed: full footprint retained
under delay, absent on unload. No onset, fixed-memory, task or parity pass.

Against cycle51 exact actual poses/settings and response sizes match. Parent
deltas +73.8/−71.4 GLB, −84.2/−1.5 LBT2 ms. LBT2 desktop FPS 57.499 versus
57.684; slower retained, no causal claim from single sequential observations.
cycle53 compaction/budget-decision/control-budget/summary/comparison/screenshot-
review/trace-scan/GPU files retain evidence. Decision/local PR reproduction updated,
not published. Standard remains comparison default, not approved format winner.

Build 9.44 s, repository lint three existing warnings, changed-script lint,
32 benchmark and 21 geo/EPT tests pass; diff check clean. Product/dependencies
unchanged versus c6b93c43; no product regressions to revert. Zero execution
failures; one newly rejected optimization approach, cumulative two for this
issue. Oversized read output did not affect experiments. No Git writes,
messages, push, merge, deployment, public raw upload, saved-scene changes,
sandbox bypass or step 1.

ASK after completing independent controls: provide local path to bounded original
Boston app/data including height/shore/metadata and reproducible common-camera
setup. Next action is validate that supplied comparison input, not retry retired
routes or either metadata optimization. Google parity remains deferred and required
before approval; positioning/heights, topology, task/memory gates remain open.

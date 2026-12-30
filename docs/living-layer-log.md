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

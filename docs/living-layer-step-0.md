# Living base: step 0 decision record

**CONTINUE — failed-child retention measured; format decision pending; no step 1.**
Standard 3D Tiles + GLB remains the comparison default, not a measured tiled
winner. Living is one ground/building base; retain parents through refinement,
keep runtime facts out of saved scenes, and create overrides only by user edits.

**New evidence.** The existing licensed Overture fixture now clips a 2 km parent
and four 1 km children in the pinned Boston frame before WGS84/ECEF conversion.
Parent: 85,325 triangles; children: 102,497. Both formats decode to identical
geometry/materials/ranges. All 4,029 source records survive in each payload,
including explicit zero-vertex records (two in the parent). This preserves
identity metadata, not selectable geometry for collapsed features. Parent snaps
at 2 m horizontally/6.25 cm vertically; children at 6.25 cm. Transport still
uses Float32, not integer quantization or a TilesRenderer plugin. Elevation is
assumed ellipsoidal zero plus relative heights, not measured terrain.

**Production editor, layer-on timings.** Fixed common camera, normal UI/render
loop, workers, cold caches, 20 Mbps/40 ms; fourth child delayed 2500 ms:

| Measurement | GLB desktop / phone-sized | LBT2 desktop / phone-sized |
| --- | --- | --- |
| Parent first draw | 650 / 509 ms | 862 / 871 ms |
| All children first drawn | 3355 / 3211 ms | 3665 / 3679 ms |
| Rendered FPS, stationary camera | 59.35 / 59.35 | 59.36 / 59.17 |
| Active-interval long tasks | 58 / 53 ms | 53 / 52 ms |
| Peak sampled JS heap | 55.91 / 56.05 MB | 48.44 / 48.26 MB |

Parent gzip bodies: 926,737 / 1,781,084 B GLB/LBT2. All five payload transfers:
2,337,166 / 4,368,914 B excluding shell/worker, above the ideal 2 MB. Both are
slower/larger than cycle 23's different overlapping-partition representation;
retain this cost, not a matched performance regression claim. Single samples
cannot choose a format. Screenshots show uncropped footprints; draw callbacks
are not presented pixels. Recognition/useful-detail times remain unmeasured.

**New failure/unload evidence (cycle 25).** With the same payloads and camera,
the fourth child returns HTTP 503 after 2500 ms. Both formats/profiles retain
the parent for 300–303 sampled frames, including >2 s after failure; zero blank
visibility samples, zero child draws, exactly five requests, no retries or page
errors. Inspected failed-parent screenshots show the full footprint. Parent draw
GLB 486/510 ms; LBT2 1003/1001 ms. These are failure-scenario observations,
not recognition or successful-detail times. LBT2 navigation overlapped brief
local validation, so it is excluded from controlled startup comparisons.
GLB active tasks reach 58 ms; LBT2 none observed, attribution unresolved.
Rendered geometry counts fall 8→7; three prepared hidden children never uploaded
GPU buffers. No post-unload fixture requests in 1 s. Sampled peak heaps span
49.08–58.74 MB, not fixed memory or proven CPU reclamation. Cancellation and
hidden-layer behavior remain untested. Successful GLB replacement still works:
612/596 ms parent, 3332/3305 ms children, 59.37/59.29 FPS; versus cycle 24,
parent −38/+88 ms, children −22/+94 ms, unchanged bytes. Single samples cannot
establish a regression or parity; both active intervals contain a 58 ms task.

**Baselines and hardware.** Original Boston remains unmeasured: cached source
requires original height/shore data and preloads all far tiles at quality ≥0.7;
no bounded runnable original package or verified common-camera hook is present.
A filtered visit changes behavior; no public visit/full archive download or
substitution was made. Google deferred by owner, ledger **0/20, $0**, parity
required before approval. Actual check.cjs: Chromium 149.0.7827.55, ANGLE Metal
Apple M2; host Apple M2 / 8 GiB, **not midrange**. Desktop 1280×800 DPR1;
phone-sized 390×844 DPR2 on the same GPU, not a physical phone. Unchanged
whole-mesh control: 3152.9/3156.3 ms first draw, +2.4/−90.1 ms versus cycle 24;
single samples establish no regression (`cycle25-last-good.json`).

**Evidence and remaining decision.** [Reproduction and attribution](../scripts/living/README.md#cycle-25-failed-child-retains-the-coarse-parent).
Private failure runs: `production-startup-1798615853093` (GLB),
`production-startup-1798615890658` (LBT2); successful GLB control
`production-startup-1798615930571`. Raw JSON/traces and
`{desktop,phone-sized}-{parent,delayed,failed,unloaded}.png` include time sidecars.
`cycle25-failure-summary.json` / `cycle25-success-deltas.json` retain assertions
and deltas. Build 4.75 s, lint, 35 tests pass. Next: equivalent tile-local integer
payloads, then pinned 8 km data. Original Boston/Google parity, surveyed
positioning/heights, first pixels, recognition/detail and memory remain open.
Require recognizable coarse ≤1.5 s, <10 MB ideally <2 MB, useful detail ≤5 s,
worker decode, no attributable task >50 ms, fixed memory/unload, zero hidden
downloads and first-pixel/FPS parity. Missing evidence is not passed. Owner
review is required before step 1.

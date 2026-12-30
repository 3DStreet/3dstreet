# Living base: step 0 decision record

**CONTINUE — replacement control measured; format decision pending; no step 1.**
Keep standard 3D Tiles + GLB as the comparison default, not a measured tiled
winner. Living is one ground/building base; keep parents through refinement,
keep runtime facts out of saved scenes, and create overrides only by user edits.

**New evidence.** The existing licensed Overture 2 km fixture now has a snapped
coarse parent (85,283 triangles) and four finer partitions (99,940 triangles).
Both formats decode to identical geometry/materials/source ranges. Parent grid:
2 m horizontal, 6.25 cm vertical; fine grid: 6.25 cm. This is a replacement
control using Float32 transport and overlapping triangle-centroid partitions,
**not** the planned integer quantized, clipped 1 km TilesRenderer comparison.
One parent feature range collapses; complete identity coverage remains open.
Source elevation is assumed ellipsoidal zero plus relative heights, not terrain.

**Production editor, layer-on timings.** Fixed common camera, normal UI/render
loop, workers, cold caches, 20 Mbps/40 ms; fourth child delayed 2500 ms:

| Measurement | GLB desktop / phone-sized | LBT2 desktop / phone-sized |
| --- | --- | --- |
| Parent first draw | 386 / 377 ms | 542 / 428 ms |
| All children first drawn | 3103 / 3112 ms | 3313 / 3163 ms |
| Rendered FPS, stationary camera | 59.74 / 59.33 | 59.32 / 59.14 |
| Active-interval long tasks | 60 / 58 ms | none observed |
| Peak sampled JS heap | 55.91 / 53.52 MB | 50.54 / 58.73 MB |

Parent gzip bodies: 578,791 / 726,936 B GLB/LBT2. All five payload transfers:
1,370,675 / 1,925,301 B, excluding shell/worker. Single samples, not a format
verdict. Visible-parent screenshot brackets from layer-on: GLB 417–542 /
401–534 ms; LBT2 568–684 / 446–568 ms. These bound captures showing geometry,
not the first presented pixel or recognizable coverage. Some show app loading
UI. Footprints are uncropped. Recognition and useful-detail times remain null.

**Replacement/unload.** Parent retained for 161–164 visibility samples while
children waited; zero blank visibility samples. Screenshots capture delayed
parent and complete children. Renderer geometry counts fall 11→7 on unload;
no fixture requests start during the following 1 s. This is one finite lifecycle,
not proof of every presented frame, fixed memory, cancellation or hidden-layer
behavior. GLB's overlapping long tasks need trace attribution; budget not passed.

**Baselines and hardware.** Original Boston is unmeasured: cached engine source
requires original height/shore data and preloads all far tiles after first view at quality ≥0.7; no complete bounded
app/data package or verified common-camera hook exists locally. No unrestricted
public visit or whole-city package download; this fixture is not that baseline.
Google deferred by owner, ledger **0/20, $0**, parity required before approval.
Actual check.cjs: Chromium 149.0.7827.55, ANGLE Metal Apple M2; host Apple M2 /
8 GiB, **not midrange**. Desktop 1280×800 DPR 1; phone-sized 390×844 DPR 2 on
same GPU, not a physical phone. Unchanged whole-mesh control first draw:
3150.5/3152.8 ms, −17.9/−91.9 ms versus last good; no regression established.

**Evidence and remaining decision.** [Local reproduction and attribution](../scripts/living/README.md#cycle-23-delayed-coarse-parent-replacement-in-the-production-editor).
Private evidence: `production-startup-1798615273388`, `production-startup-1798615314313`
(raw JSON, traces, parent/delayed/children/unloaded screenshots),
`cycle23-replacement-summary.json`, `replacement-bake.json`, `cycle23-last-good.json`.
Build 4.63 s; 34 existing tests plus bake equivalence/visibility assertions pass.
Next: integer quantized equivalent payloads, clipped nested bounds and complete
ID mapping, then pinned 8 km data. Require surveyed positioning/heights, both
baselines, coarse ≤1.5 s, <10 MB ideally <2 MB, detail ≤5 s, worker decode,
no attributable task >50 ms, fixed memory/unload, zero hidden downloads and
first-pixel/FPS parity. Missing evidence is not passed. Owner review before step 1.

# Living base: step 0 decision record

**CONTINUE — shared-camera production controls measured; format decision pending.**
Standard 3D Tiles + GLB remains the comparison default, not a measured winner.
No step 1. Living is one ground/building base; retain parents during refinement,
keep runtime facts out of saved scenes, create overrides only through edits.

**Experiment.** Existing licensed 2 km sparse integer fixture: parent/four
1 km children, 85,325/102,497 triangles, equivalent GLB/LBT2 geometry, materials
and typed ranges. Parent grid 1/16 m, children 1/32 m, worker expansion to Float32.
Independent GLTFLoader and shared-position checks pass. Ground assumes
ellipsoidal zero; missing heights are inferred. Surveyed positioning/heights,
full topology and selectable identity remain unverified. MIT notices retained.

**Corrected comparison.** Previous whole-mesh controls had a closer, moving
camera and cannot establish parity with replacement. Both now use the same
fixed full-footprint camera [-6000,8000,6000], target origin, far 50000.
All **677 sampled poses/projection matrices** match exactly within each profile
across four runs; screenshots confirm uncropped geometry. Whole-mesh controls
remain Float32 payloads, not equivalent quantized LODs or original Boston.
Cold contexts/caches, 20 Mbps/40 ms, normal production editor UI/render loop;
replacement delays the fourth child 2500 ms. Single samples, cycle31:

| Measurement (desktop / phone-sized) | GLB | LBT2 |
| --- | --- | --- |
| Replacement layer-on → parent callback | 468 / 478 ms | 389 / 344 ms |
| Replacement → all children drawn | 3102 / 3132 ms | 3090 / 3064 ms |
| Replacement rendered FPS | 58.95 / 58.93 | 59.71 / 59.35 |
| Replacement max active task | 50 / 54 ms | 62 / 60 ms |
| Whole-mesh fetch → first draw | 701 / 711 ms | 1183 / 1192 ms |
| Whole-mesh rendered FPS | 59.22 / 59.29 | 59.28 / 59.35 |

Replacement transfers **1,375,514 / 1,099,125 B** GLB/LBT2, excluding shell/worker,
unchanged. Whole-mesh transfers 1,099,848 / 2,265,691 B. Versus cycle30, replacement
parent callbacks change −31/−14 ms GLB, **+79/+62 ms LBT2**. Single observations
cannot establish causal improvement/regression or first-pixel/FPS parity.
Attribution unresolved; the >50 ms task gate is not passed.

**Visible evidence and lifecycle.** Inspected parent screenshots contain geometry
by capture completion at 590/602 ms GLB and 529/499 ms LBT2 after layer-on.
These are upper bounds on observed visibility, **not first-pixel timestamps or
recognition**. Loading UI overlaps early geometry. Recognition and useful detail
remain unmeasured. No blank visibility samples/page errors; delayed parent retained.
Replacement peak sampled heap 49.64/49.33 MB GLB, 56.33/56.26 MB LBT2; unload
geometry counts 11→7, no fixture request starts in the following second.
Cycle30 separately demonstrated cancellation before delayed dispatch; active
transfer/decode cancellation, CPU reclamation and fixed memory remain unproven.

**Baselines/hardware.** Original Boston lacks bounded runnable original app/data
and verified common-camera access; failed routes not retried, fixture not
substituted. Google deferred, preserved ledger **0/20, $0**, parity required
before approval. Actual check.cjs: Chromium 149.0.7827.55, ANGLE Metal Apple M2;
M2 / 8 GiB, **not midrange**. Desktop 1280×800 DPR1; phone-sized 390×844 DPR2
uses the same GPU, not a physical phone.

**Evidence/next.** [Reproduction and private PR evidence](../scripts/living/README.md#cycle-31-shared-camera-production-controls).
Raw profiles, PNGs, traces and capture bounds remain in `.local-living/evidence`;
`cycle31-camera.json`, `cycle31-screenshot-review.json`, replacement summary/deltas
and whole comparison retain actual results. Eight traces scanned, zero matches.
Build 4.14 s, lint, 19 benchmark and 21 geo/EPT tests pass. No product changes,
paid traffic or uploads. Next: pinned 8 km extension retaining this 2 km control;
recognition/detail, surveyed accuracy, fixed memory and both baselines remain
required. Owner review is required before implementation; no format approval.

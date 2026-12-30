# Living base: step 0 decision record

**CONTINUE — equivalent integer payloads measured; format decision pending.**
Standard 3D Tiles + GLB remains the comparison default, not a measured winner.
No step 1. Living is one ground/building base; retain parents during refinement,
keep runtime facts out of saved scenes, and create overrides only by deliberate edits.

**New evidence.** The licensed 2 km fixture has a clipped parent and four 1 km
children (85,325 / 102,497 triangles). Adaptive tile-local int16 transport now
preserves every nonzero triangle from the scene-frame input: three children
use 3.125 cm grids; parent and remaining child use 6.25 cm. This repairs the four
additional collapsed faces in cycle26 without removing/reordering vertices or
changing any of 4,029 source ranges. GLB `KHR_mesh_quantization` and LBT2 i2
payloads decode identically; installed GLTFLoader independently verifies world
positions. Workers expand to Float32. No reduced GPU-memory claim. MIT notices
and attribution retained. Sparse/selectable identity and TilesRenderer remain open.

This is a narrow triangle-area check, not topology, seam, surveyed alignment or
height validation. Different tile grid precisions still need a boundary seam audit.
Earlier source-frame snapping remains. Ground assumes ellipsoidal zero; missing
building heights remain explicitly inferred. Do not interpret precision as accuracy.

**Production results.** Sequential cold contexts/caches, 20 Mbps/40 ms, same
full-footprint camera [-6000,8000,6000], normal UI/render loop, fourth child delayed
2500 ms. Desktop / separate phone-sized emulation, one sample each:

| Measurement | GLB | LBT2 |
| --- | --- | --- |
| Layer-on → parent draw | 454 / 405 ms | 459 / 493 ms |
| Layer-on → all children drawn | 3138 / 3103 ms | 3192 / 3243 ms |
| Stationary rendered FPS | 59.54 / 59.73 | 58.77 / 59.38 |
| Active task maximum | none observed / 56 ms | 53 / 50 ms |
| Peak sampled heap | 49.65 / 57.28 MB | 50.48 / 51.52 MB |

Five payload transfers: **1,617,389 B GLB / 1,336,482 B LBT2**, excluding shell
and worker (+8,056 / +15,486 B versus cycle26). Parent gzip unchanged at
561,099 / 382,079 B. Parent draws slower by 49/46 ms and 175/227 ms respectively;
retain these observations. Changed child precision and single samples preclude
causal timing claims or format/FPS parity. No attributable >50 ms gate pass.

Parents retained for 158–163 sampled frames, zero blank visibility samples and
page errors. Inspected delayed/children screenshots show uncropped geometry;
loading UI overlaps early views. Draw callbacks are not presented pixels,
recognizable coverage or useful detail: all three remain **unmeasured**.
Unload geometry counts 11→7; no fixture requests start in following second.
This is not fixed memory, CPU reclamation or hidden-layer cancellation proof.

**Baselines/hardware.** Original Boston is unmeasured: missing bounded runnable
original app/data and verified common-camera access; original height/shore and
far preload/cache behavior prevent substituting this fixture. Failed routes not
retried. Google owner-deferred, ledger **0/20, $0**, parity required before approval.
Actual check.cjs: Chromium 149.0.7827.55, ANGLE Metal Apple M2; M2 / 8 GiB host,
**not midrange**. Desktop 1280×800 DPR1; phone-sized 390×844 DPR2 on same GPU,
not a physical phone. Unchanged whole-mesh control first draw 3336/3156 ms
(+97/−134 ms versus cycle26); max tasks 218/214 ms; zero errors.

**Evidence/next.** [Reproduction and PR evidence](../scripts/living/README.md#cycle-27-preserve-triangle-area-with-adaptive-integer-precision).
Private runs under `.local-living/evidence/`: `production-startup-1798616457088`
(GLB), `1798616493784` (LBT2), `1798616530494` (control), raw profile JSON,
traces and phase PNGs/capture sidecars; `cycle27-replacement-{bake,summary,deltas}.json`
and `cycle27-last-good.json`. Build 4.51 s, lint and 38 tests pass. No product diff.
Next: boundary seam audit, sparse mappings and pinned 8 km extension. Required
recognizable coarse ≤1.5 s, useful detail ≤5 s, transfer, worker, long-task,
fixed-memory/unload, zero-hidden-download and both-baseline first-pixel/FPS gates
remain incomplete. Owner review required; no missing evidence passes.

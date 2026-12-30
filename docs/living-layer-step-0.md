# Living base: step 0 decision record

**CONTINUE — shared-grid correction measured; format decision pending.** Standard
3D Tiles + GLB remains the comparison default, not a measured winner. No step 1.
Living is one ground/building base; retain parents during refinement, keep runtime
facts out of saved scenes, create overrides only through deliberate edits.

**Quality finding.** The licensed 2 km fixture has one clipped parent and four
1 km children (85,325 / 102,497 triangles). Cycle27 mixed integer grids separated
234 shared boundary positions by up to **4.42 cm**. Starting every child at
1/32 m removes all measured mismatches across 1,252 pairwise shared positions.
Parent remains 1/16 m. Adaptive triangle preservation and all 4,029 typed source
range records remain intact. Bake rejects shared-position gaps. GLB quantization
and LBT2 decode identically; independent GLTFLoader verifies world positions.
Worker expands positions to Float32, with no reduced GPU-memory claim.

This audit checks exact shared input vertices only, not unmatched tessellation,
T-junctions, topology or parent-child transition seams. Source snapping persists;
ground assumes ellipsoidal zero and missing building heights remain inferred.
Surveyed alignment/heights, selectable identity and TilesRenderer remain open.
MIT notices and attribution retained. No product or saved-scene change.

**Production evidence.** Sequential cold contexts/caches, 20 Mbps/40 ms, fixed
uncropped camera [-6000,8000,6000], normal editor UI/render loop, fourth child
response delayed 2500 ms. One sample per desktop / phone-sized profile:

| Measurement | GLB | LBT2 |
| --- | --- | --- |
| Layer-on → parent draw callback | 419 / 360 ms | 425 / 430 ms |
| Layer-on → all children drawn | 3122 / 3048 ms | 3179 / 3186 ms |
| Stationary rendered FPS | 59.49 / 59.53 | 58.93 / 59.12 |
| Maximum active long task | 53 / 58 ms | 65 / 57 ms |
| Peak sampled heap | 57.09 / 55.84 MB | 50.41 / 53.85 MB |

Five payload transfers **1,623,148 B / 1,343,977 B**, excluding shell/worker;
+5,759 / +7,495 B versus cycle27. Parent gzip unchanged, 561,099 / 382,079 B.
Parent callback deltas −36/−44 and −34/−64 ms; single samples and changed child
precision establish no causal performance gain or first-pixel/FPS parity.
Long-task attribution unresolved; no >50 ms gate pass.

Parents retained 159–161 visibility samples, zero blank samples/page errors.
Inspected delayed and children screenshots retain full footprint; early loading
UI crosses geometry. Draw callbacks are not presented pixels, recognition or
useful detail: those metrics remain **unmeasured**. Geometry counts fall 11→7
on unload; no fixture requests start in the following second. Fixed memory,
CPU reclamation, hidden-layer cancellation/download gates remain unproven.

**Baselines/hardware.** Original Boston is blocked: missing bounded runnable
original app/data and verified common-camera access; original height/shore and
far preload/cache behavior preclude fixture substitution. Failed routes not
retried. Google owner-deferred, ledger **0/20, $0**, parity required before approval.
Actual check.cjs: Chromium 149.0.7827.55, ANGLE Metal Apple M2; M2 / 8 GiB host,
**not midrange**. Desktop 1280×800 DPR1; phone-sized 390×844 DPR2 on same GPU,
not a physical phone. Unchanged whole-mesh control first draw 3287/3134 ms
(−49/−22 ms versus cycle27); max tasks 218/213 ms, zero errors.

**Evidence/next.** [Reproduction and private PR evidence](../scripts/living/README.md#cycle-28-shared-child-grid-removes-measured-transport-gaps).
Raw results/screenshots/traces: `.local-living/evidence/production-startup-1798616721455`
(GLB), `1798616756746` (LBT2), `1798616796844` (control); `cycle28-*.json` holds
seam positions, hashes, measurements and deltas. Build 4.33 s, lint and 40 tests
pass. Six traces scanned, zero sensitive-pattern matches. No product diff.
Next: pinned 8 km extension and sparse identity, then remaining recognition,
quality, fixed-memory and both-baseline gates. No missing evidence marked passed;
owner review required before step 1.

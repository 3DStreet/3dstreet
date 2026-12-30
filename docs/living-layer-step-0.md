# Living base: step 0 decision record

**CONTINUE — sparse identity transport measured; format decision pending.**
Standard 3D Tiles + GLB remains the comparison default, not a measured winner.
No step 1. Living is one ground/building base; retain parents during refinement,
keep runtime facts out of saved scenes, create overrides only through edits.

**Experiment.** Existing licensed 2 km fixture, one parent/four 1 km children,
85,325/102,497 triangles. Optional sparse payload metadata retains nonempty typed
IDs, versions and fragment ranges with indices into the full offline tile report.
Parent/children carry 4,027/1,783/1,053/923/391 ranges; all 4,029 original records
per tile remain offline, including explicit absence indices. Indices are local
mapping aids, never persistent source IDs. Both formats decode identically;
geometry hashes equal cycle28. Independent GLTFLoader positions and shared-grid
seam checks pass. This is not selectable identity or TilesRenderer integration.

Parent grid 1/16 m, children 1/32 m; adaptive triangle preservation retained.
Exact shared input vertices match, but unmatched tessellation, T-junctions and
parent-child seams remain unchecked. Ground assumes ellipsoidal zero; missing
heights are inferred. Surveyed positioning/heights remain unverified. Worker
expands positions to Float32. MIT notices and source attribution retained.

**Production measurements.** Cold contexts/caches, 20 Mbps/40 ms, fixed uncropped
camera [-6000,8000,6000], normal editor UI/render loop, fourth child delayed
2500 ms. One clean sequential sample per desktop / phone-sized profile:

| Measurement | GLB | LBT2 |
| --- | --- | --- |
| Layer-on → parent draw callback | 488 / 353 ms | 407 / 414 ms |
| Layer-on → all children drawn | 3122 / 2989 ms | 3127 / 3119 ms |
| Stationary rendered FPS | 59.32 / 59.35 | 59.36 / 58.91 |
| Maximum active long task | 56 / 61 ms | none observed / 63 ms |
| Peak sampled heap | 50.76 / 50.51 MB | 56.10 / 57.79 MB |

Five payload transfers **1,375,514 / 1,099,125 B**, excluding shell/worker:
−247,634 / −244,852 B versus cycle28. Parent gzip **increases** 11,376/12,117 B
to 572,475/394,196 B. GLB desktop parent callback worsens 69.8 ms; phone −7.4 ms.
LBT2 deltas −17.7/−15.8 ms. Single samples establish no causal improvement or
first-pixel/FPS parity. Active task attribution unresolved; >50 ms gate not passed.

Parents retained 154–161 samples, zero blank visibility samples/page errors.
Inspected delayed/children screenshots show the full footprint; early loading UI
crosses geometry. Presented first pixels, recognition and useful detail remain
**unmeasured**. Unload geometry counts 11→7; zero fixture requests start in the
following second. Fixed memory, CPU reclamation and hidden cancellation unproven.

**Baselines/hardware.** Original Boston lacks bounded runnable original app/data
and verified common-camera access; original height/shore and far preload/cache
behavior prevent fixture substitution. Failed routes not retried. Google deferred,
ledger **0/20, $0**, parity required before approval. Actual check.cjs: Chromium
149.0.7827.55, ANGLE Metal Apple M2; M2 / 8 GiB, **not midrange**. Desktop
1280×800 DPR1; separate phone-sized 390×844 DPR2 on same GPU, not a physical phone.
Unchanged whole-mesh control first draw 3142/3158 ms (−145/+24 ms versus cycle28);
max tasks 212/210 ms, zero errors. Product/dependencies unchanged.

**Evidence/next.** [Reproduction and private PR evidence](../scripts/living/README.md#cycle-29-sparse-identity-transport).
Raw results/screenshots/traces: `.local-living/evidence/production-startup-1798616981712`
(GLB), `1798617018489` (LBT2), `1798617055271` (control); `cycle29-*.json` holds
hashes, measurements and deltas. One overlapping preliminary sample excluded and
retained. Build 3.88 s, lint, 19 benchmark and 21 geo/EPT tests pass. Eight traces
scanned, zero remaining sensitive-pattern matches. Next: pinned 8 km extension,
recognition, quality, fixed-memory and both-baseline gates. Owner review required;
no missing evidence marked passed, no product changes or step 1.

# Living base: step 0 decision record

**CONTINUE — integer payloads measured; format decision pending; no step 1.**
Standard 3D Tiles + GLB remains the comparison default, not a measured winner.
Living is one ground/building base; retain parents through refinement, keep
runtime facts out of saved scenes, create overrides only through deliberate edits.

**New evidence.** The real licensed 2 km fixture has one clipped parent and four
1 km children: 85,325 / 102,497 triangles. Optional signed int16 tile-local
transport now compares GLB `KHR_mesh_quantization` against equivalent LBT2 i2
byte planes. Both worker decoders return identical positions/materials/ranges;
installed GLTFLoader independently matches world positions for all five tiles.
All 4,029 identity records remain, including empty records. Sparse/selectable
mappings and TilesRenderer integration are still pending. Workers expand to
Float32, so no reduced GPU-memory claim. MIT notices and attribution retained.

The additional 6.25 cm scene grid introduces at most 0.03125 m coordinate error
per axis beyond existing source-frame snapping. Four fine triangles become
zero-area; retained in these measurements, not a geometry-quality pass. This
is not surveyed alignment. Ground remains assumed ellipsoidal zero plus source
relative heights; missing building heights remain explicitly inferred.

**Controlled production editor results.** Cold contexts/caches, 20 Mbps/40 ms,
fixed full-footprint camera, normal UI/render loop, workers, fourth child delayed
2500 ms. Desktop / separate phone-sized emulation:

| Measurement | GLB | LBT2 |
| --- | --- | --- |
| Layer-on → parent draw | 405 / 358 ms | 284 / 266 ms |
| Layer-on → all children drawn | 3106 / 3046 ms | 2988 / 2974 ms |
| Stationary rendered FPS | 59.71 / 59.53 | 59.33 / 59.28 |
| Active-interval task maximum | 57 / 61 ms | 62 / 62 ms |
| Peak sampled heap | 57.12 / 49.70 MB | 56.38 / 56.07 MB |

Parent gzip bodies GLB/LBT2: 561,099 / 382,079 B; five payload transfers
1,609,333 / 1,320,996 B, excluding shell/worker. Both below ideal 2 MB for these
payloads only. Float32 cycle24 transfers were 2,337,166 / 4,368,914 B; added
quantization changes coordinates, so these are descriptive deltas. One sample
per profile/format cannot select a winner or establish FPS parity.

Parents retained for 158–160 sampled frames; zero blank visibility samples,
zero page errors. Inspected delayed/children screenshots show the full footprint;
early loading UI still overlaps it. Draw callbacks are not first presented
pixels or recognition. Those times and useful detail remain **unmeasured**.
Unload geometry counts 11→7, no fixture request starts in the following second;
not fixed memory, CPU reclamation or hidden-layer cancellation proof. Long-task
attribution remains unresolved; no >50 ms gate pass. Earlier Float32 failed-child
retention evidence remains separate from this successful integer experiment.

**Baselines/hardware.** Original Boston unmeasured: missing bounded runnable
original app/data and verified common-camera access; original height/shore and
far preload/cache behavior prevent treating our fixture as its baseline. No
bulk visit/download or retry. Google owner-deferred, ledger **0/20, $0**, parity
required before approval. Actual check.cjs: Chromium 149.0.7827.55, ANGLE Metal
Apple M2; host M2 / 8 GiB, **not midrange**. Desktop 1280×800 DPR1; phone-sized
390×844 DPR2 on that GPU, not physical phone. Whole-mesh control first draw
3239/3290 ms, +86/+134 ms versus cycle25; max tasks 211/213 ms, zero errors.
Slower samples retained; product/dependencies unchanged, no proven regression.

**Evidence/next action.** [Reproduction and attribution](../scripts/living/README.md#cycle-26-equivalent-tile-local-integer-transport).
Private GLB/LBT2 runs: `production-startup-1798616168056` / `1798616203032`;
control `1798616237284`. Raw profiles, traces, phase PNGs/capture sidecars;
`cycle26-replacement-summary.json`, `cycle26-replacement-bake.json`,
`cycle26-replacement-deltas.json`, `cycle26-last-good.json`. Build 4.66 s,
lint and 37 tests pass. Next: address integer geometry loss/sparse mappings and
extend pinned 8 km bounds. Still require surveyed positioning/heights,
recognizable coarse ≤1.5 s, <10 MB ideally <2 MB, useful detail ≤5 s, worker
decode, no attributable tasks >50 ms, fixed memory/unload, zero hidden downloads,
and no worse first pixels/FPS than both baselines. Missing evidence never passes;
owner review is required before step 1.

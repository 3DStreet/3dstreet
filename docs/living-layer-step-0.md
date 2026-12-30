# Living base: step 0 decision record

**CONTINUE — bounded detail residency measured; format approval pending.**
Standard 3D Tiles + GLB remains the comparison default, not an approved winner.
These payload benchmarks do not implement a TilesRenderer plugin. No step 1.
Living is one ground/building base; retain parents during refinement, keep runtime
facts out of saves, create overrides only through deliberate edits.

**Experiment.** Existing licensed Overture 2026-12-16.0 Boston fixture, unchanged
quantized GLB/LBT2 geometry, materials and source ranges. Four clipped 4 km parents
cover 8 × 8 km; request only parent 0's sixteen one-km children (25% detail area).
Keep three other parents visible. Four fetch/decode operations in flight, worker
decode, child 3 delayed 2500 ms. Atomic regional replacement releases its disposed
parent reference; unload clears owned mesh arrays. This is explicit static demand,
not camera-driven scheduling, eviction/re-entry, or a fixed-memory proof.

Production editor, cold contexts/cache disabled, 20 Mbps/40 ms, unchanged full-window
camera [-24000,32000,24000], target origin, far 200000. Actual GPU: ANGLE Metal
Apple M2, Chromium 149.0.7827.55; M2 / 8 GiB, **not midrange**. Desktop 1280×800
DPR1; separate phone-sized 390×844 DPR2 on that GPU, not a physical phone.

| 8 km, 25% requested detail (desktop / phone-sized) | GLB | LBT2 |
| --- | --- | --- |
| Layer-on → complete parent draw callback | 3325 / 3324 ms | 2298 / 2279 ms |
| Layer-on → requested detail draw callbacks | 6043 / 6035 ms | 5044 / 4995 ms |
| Payload transfer, excluding shell/worker | 10,134,975 B | 7,333,964 B |
| Rendered FPS over active interval | 54.54 / 54.41 | 54.25 / 54.14 |
| Maximum active main-thread task | 172 / 173 ms | 173 / 173 ms |

**Gates remain unmet.** Coarse callbacks exceed 1.5 s. First presented pixels,
recognizable coverage and useful detail remain unmeasured; a selected-region
callback below 5 s is not full-window useful detail. GLB exceeds 10 MB; LBT2's
smaller transfer only covers 25% at fine LOD. Every active sample covers four
regions, with three coarse parents and sixteen children after swap. All four
delayed captures finish before child 3 arrives. Inspected mixed/delayed images
show full uncropped footprints; unload image shows removal. Demand-set corruption
is rejected. 460 actual camera samples match retained whole controls.

Peak sampled heaps 135–144 MB, post-unload 131–132 MB; all unload to seven editor
geometries with zero new payload starts during the following second. No natural
memory bound, task-attribution, first-pixel or FPS parity pass. Versus cycle37's
full refinement, payload is 5.95/5.35 MB smaller (GLB/LBT2), but requested detail
and observation duration differ. Single samples establish no causal performance
advantage. Retain whole/full-refinement controls; never relabel as original Boston.

**Limits/baselines.** Coarse simplification, surveyed alignment/height accuracy,
vertical datum and full topology/seams remain open; 2,475 heights inferred.
MIT/data attribution retained. Original Boston needs a bounded runnable original
app/data package including height/shore/metadata and a verified common camera.
Its whole far preload/eviction exclusion prevents a filtered visit being equivalent;
retired approaches not retried. Google deferred, ledger **0/20, $0**; parity required
before approval. No product/dependency changes, acquisition or paid traffic.

**Evidence/next.** [Reproduction and local PR evidence](../scripts/living/README.md#cycle-38-bounded-detail-demand).
Raw JSON, screenshots and sanitized traces stay in `.local-living/evidence`.
Build 4.01 s, lint, 19 benchmark and 21 geo/EPT tests pass. Next: bounded demand
change/eviction/re-entry with repeated memory observations, preserving this camera
and the full-window controls. Missing gates and owner review remain required.

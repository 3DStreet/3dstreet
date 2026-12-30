# Living base: step 0 decision record

**CONTINUE — coarser parents measured; format approval pending.** Standard
3D Tiles + GLB remains the comparison default, not an approved winner. These
payload tests do not implement a TilesRenderer plugin. No step 1. Living remains
one ground/building base; parents cover refinement; runtime facts stay out of
saves; only deliberate edits create overrides.

**Experiment.** Existing licensed Overture 2026-12-16.0 Boston fixture, four
clipped 4 km parents and 64 nested 1 km children across 8 × 8 km. Isolated
8 m parent vertex grid versus retained 2 m controls; fine payloads unchanged.
GLB/LBT2 decode to equivalent geometry/materials/source ranges. Parent triangles
979,351 → 710,335, but **693 parent feature ranges lose all geometry**, with up
to 4 m horizontal coordinate error. This is collapsed-triangle removal, not
topology-preserving simplification. Do not promote it; default remains 2 m.
Four concurrent fetch/decode operations, worker decode, child 3 delayed 2500 ms,
atomic per-parent replacement and unload. No acquisition or product changes.

Production editor, cold contexts/cache disabled, 20 Mbps/40 ms, fixed camera
[-24000,32000,24000], target origin, far 200000. Actual GPU: ANGLE Metal Apple M2,
Chromium 149.0.7827.55; M2 / 8 GiB, **not midrange**. Desktop 1280×800 DPR1;
phone-sized 390×844 DPR2 is same-host emulation, not a physical phone.

| 8 m parent experiment (desktop / phone-sized) | GLB | LBT2 |
| --- | --- | --- |
| Layer-on → complete parent draw callback | 2302 / 2395 ms | 1891 / 1829 ms |
| Layer-on → all child draw callbacks | 6364 / 6581 ms | 5614 / 5567 ms |
| Full-load payload transfer | 14,063,313 B | 11,526,073 B |
| Active rendered FPS | 57.64 / 57.50 | 57.44 / 57.12 |
| Maximum active long task | 113 / 122 ms | 115 / 121 ms |

**Evidence and limits.** All four runs retain four covered regions through
replacement, with four swaps, exactly 68 payload requests and no page errors.
Delayed captures precede child 3 receipt; inspected delayed/mixed captures show
full uncropped footprints, GLB unload capture shows removal. Actual camera
checks pass against retained whole controls. Fine-payload mutation is rejected.
Coarse gzip totals fall from 6.93/4.51 MB to 4.90/3.35 MB GLB/LBT2. Complete-parent
callbacks improve 992/911 ms GLB versus cycle38 and 442/445 ms LBT2 versus cycle37;
these are single observations with changed coarse content, not causal parity.
Phone-sized LBT2 FPS is 0.04 lower than its retained control; preserve that result.

Peak sampled heaps 146–154 MB; after unload GLB 143.63/141.91 MB, LBT2
142.60/134.26 MB. Seven editor geometries remain; no payload starts during the
following second. **No fixed-memory pass.** Frame intervals reach 139 ms;
task attribution remains unresolved. Both formats miss coarse/detail callback
and full-load transfer targets. Presented first pixels, recognizable coverage,
bytes to recognition and useful detail remain unmeasured; callbacks do not pass
those gates. Transfer includes payload timing headers, excludes shell/worker.

**Required before approval.** Feature-preserving coarse geometry, surveyed
positioning/heights, vertical datum, full topology/seams, memory/task gates and
original Boston/Google parity remain open. 2,475 heights inferred; attribution
and MIT notices retained. Original Boston needs bounded original app/data
including height/shore/metadata and verified common camera; whole-far preload
and eviction exclusion prevent equivalent filtered-site measurement. Retired
routes not retried; never relabel this fixture as original Boston. Google deferred,
ledger **0/20, $0**; parity required before approval.

**Reproduce/next.** [Commands and local PR evidence](../scripts/living/README.md#cycle-40-coarser-parent-grid).
Raw JSON/PNGs/traces stay in `.local-living/evidence`. Build 5.14 s, lint,
19 benchmark and 21 geo/EPT tests pass. Next: audit which source features disappear
and test feature-preserving coarse reduction on these existing inputs, retaining
exact camera and controls. No publication, paid traffic, product change or step 1.

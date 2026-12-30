# Living base: step 0 decision record

**CONTINUE — eviction/re-entry measured; format approval pending.** Standard
3D Tiles + GLB remains the comparison default, not an approved winner. These
payload tests do not implement a TilesRenderer plugin. No step 1. Living remains
one ground/building base; parents cover refinement; runtime facts stay out of
saves; only deliberate edits create overrides.

**Experiment.** Existing licensed Overture 2026-12-16.0 Boston fixture, unchanged
quantized GLB/LBT2 geometry/materials/source ranges. Four clipped 4 km parents
cover 8 × 8 km. Refine parent 0's sixteen children, restore its coarse parent
before disposing children, hold 1500 ms, reload those children and refine again.
Fine demand is 25% → 0% → 25%, not full-window detail. Four fetch/decode operations
in flight, worker decode, child 3 delayed 2500 ms on each entry. Three finite
local rounds/profile, no forced GC; first cold app, later warm app/no-store payloads.
Scripted demand, not a camera scheduler, cache policy or product implementation.

Production editor, cache disabled, 20 Mbps/40 ms, unchanged full-window camera
[-24000,32000,24000], target origin, far 200000. Actual GPU: ANGLE Metal Apple M2,
Chromium 149.0.7827.55; M2 / 8 GiB, **not midrange**. Desktop 1280×800 DPR1;
phone-sized 390×844 DPR2 uses that GPU, not a physical phone.

| Cold first round (desktop / phone-sized) | GLB | LBT2 |
| --- | --- | --- |
| Layer-on → complete parent draw callback | 3384 / 3344 ms | 2282 / 2324 ms |
| Layer-on → initial requested detail callbacks | 6238 / 6156 ms | 5020 / 5181 ms |
| Re-entry request → requested detail callbacks | 2843 / 2854 ms | 2743 / 2725 ms |
| Payload transfer per round, including reloads | 15,786,161 B | 11,746,278 B |
| Active rendered FPS, all three rounds | 53.31–53.92 | 53.32–53.87 |

**Evidence and limits.** All twelve rounds retain all four regions in visibility
samples; exact reload membership/source ranges and draw ordering pass. Restored
coarse coverage survives delayed re-entry. Inspected eviction/re-entry captures
show complete uncropped footprints; GLB unload capture shows removal. 774 camera
samples match retained whole controls. Missing-region, missing-request and timing
overflow mutations are rejected. Original GLB capture exhausted its 250-entry
timing buffer: retained/excluded, then rerun with bounded capacity 2000. Both
complete captures retain 111 payload requests/profile, zero overflow/page errors.

Peak sampled heaps 146–169 MB; final-round post-unload heaps GLB 150.27/149.46 MB,
LBT2 146.18/131.62 MB, versus first-round 134.32/134.81 and 130.54/131.28 MB.
Seven editor geometries after every unload; zero subsequent payload starts during
one-second observations. **No fixed-memory pass.** Active tasks reach 177 ms,
attribution unresolved; frame intervals reach 194 ms. FPS windows differ; no
causal/baseline parity. Coarse callbacks miss 1.5 s. First presented pixels,
recognizable coverage, bytes to recognition and useful detail remain unmeasured.
Reload totals exclude shell/worker and are not single-load transfer comparisons.

**Required before approval.** Coarse simplification, surveyed positioning/heights,
vertical datum, full topology/seams, memory/task gates and original Boston/Google
parity remain open. 2,475 heights inferred; attribution/MIT notices retained.
Original Boston needs bounded original app/data including height/shore/metadata
and verified common camera; whole-far preload/eviction exclusion prevents an
equivalent filtered visit. Retired routes not retried. Google deferred, ledger
**0/20, $0**; parity remains required. Never relabel this fixture as original Boston.

**Reproduce/next.** [Commands and local PR evidence](../scripts/living/README.md#cycle-39-explicit-eviction-and-re-entry).
Raw JSON/PNGs/traces remain in `.local-living/evidence`. Build 4.03 s, lint,
19 benchmark and 21 geo/EPT tests pass. Next smallest experiment: simplify coarse
geometry from the existing licensed fixture, preserving equivalent format content,
source ranges and camera; measure its actual timing/coverage against these controls.
No product changes, acquisition, paid traffic, publication or step 1.

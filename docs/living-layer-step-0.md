# Living base: step 0 decision record

**CONTINUE — fixture raycast isolation narrows long-task cost; format approval pending.**
Standard 3D Tiles + GLB remains the comparison default, not an approved winner.
These payload tests do not implement a TilesRenderer plugin. No step 1. Living
remains one ground/building base; parents cover refinement; runtime facts stay
out of saves; only deliberate edits create overrides.

**Experiment.** Existing licensed Overture 2026-12-16.0 Boston fixture, four
clipped 4 km parents and 64 nested 1 km children across 8 × 8 km. Restore only
ranges erased by the experimental 8 m grid from retained 2 m parent geometry:
407 building, 23 land, 254 land-use and 9 water ranges. All 693 restored; other
parent ranges and fine payloads byte-identical to their selected inputs.
Parent triangles 979,351 → 715,952. Equivalent GLB/LBT2 geometry/materials/IDs,
worker decode, four concurrent operations, child 3 delayed 2500 ms, atomic
regional replacement. This preserves nonempty ranges relative to 2 m controls,
not topology or partially collapsed features. Default fixture remains unchanged.

Production editor, cold contexts/cache disabled, 20 Mbps/40 ms, fixed camera
[-24000,32000,24000], target origin, far 200000. Actual GPU: ANGLE Metal Apple M2,
Chromium 149.0.7827.55; M2 / 8 GiB, **not midrange**. Desktop 1280×800 DPR1;
phone-sized 390×844 DPR2 is same-host emulation, not a physical phone.

| Retained cycle43 deadline experiment (desktop / phone-sized) | GLB | LBT2 |
| --- | --- | --- |
| Layer-on → complete parent draw callback | 2445 / 2463 ms | 1736 / 1781 ms |
| Layer-on → all child draw callbacks | 6500 / 6566 ms | 5599 / 5531 ms |
| Full-load payload transfer | 14,116,296 B | 11,571,138 B |
| Active rendered FPS | 57.55 / 57.45 | 57.11 / 57.01 |
| Maximum active long task | 115 / 129 ms | 123 / 119 ms |

**Deadline evidence.** New opt-in full-resolution captures use layer-on time,
not navigation. All four images captured within 1502–1602 ms show no fixture;
all four within 5005–5242 ms show the full footprint. Capture intervals are
recorded, not asserted to equal deadlines. River/harbor and building masses are
visible later; this overview does not establish useful nearby detail or exact
recognition onset. Screenshot overhead is included; old controls remain separate.

**Evidence and limits.** Four swaps, 68 payloads/profile, zero blank regional
samples/errors; delayed captures precede child receipt. Inspected desktop and
phone screenshots retain full uncropped footprints; GLB disappears on unload.
Camera checks pass against retained whole controls. Independent range-byte
checker passes and rejects an intentionally corrupted range. Coarse gzip totals
4,955,727 / 3,399,836 B GLB/LBT2. Compared with cycle42, parent callbacks changed
−92/+21 ms GLB, 0/−63 ms LBT2; single observations cannot establish
causality or parity. Slower observations retained.

Peak sampled heaps 144–146 MB; post-unload 133–145 MB. Seven editor geometries
remain; zero subsequent payload starts in one second. **No fixed-memory pass.**
Cycle45 diagnostic disables hit testing only on benchmark meshes: 458–512
calls skipped per profile, FPS 60.10–60.24 and one 93–131 ms task each.
Fresh normal controls retain hit testing: FPS 57.18–57.56, 5–6 tasks each,
maximum 113–121 ms. Remaining diagnostic stacks include bounding-sphere/render
work. This intervention removes navigation semantics and cannot pass production
task gates. Single runs with profiling overhead do not establish causal timing.
Both formats miss coarse/detail callback
and full-load transfer targets. Presented first pixels, recognizable coverage,
bytes to recognition and useful detail remain unmeasured; callbacks do not pass
those gates. Transfer includes payload timing headers, excludes shell/worker.

**Required before approval.** Surveyed positioning/heights, vertical datum,
full topology/seams, memory/task gates and original Boston/Google parity remain
open. 2,475 heights inferred; attribution and MIT notices retained. Original
Boston needs bounded original app/data including height/shore/metadata and a
verified common camera; whole-far preload and eviction exclusion prevent an
equivalent filtered-site measurement. Retired routes not retried; this fixture
is not original Boston. Google deferred, ledger **0/20, $0**; parity required.

**Reproduce/next.** [Commands and local PR evidence](../scripts/living/README.md#cycle-45-fixture-raycast-cost-isolation).
Raw measurements, screenshots, CPU profiles and traces stay in local evidence.
Normal GLB parent callbacks 2325/2324 ms, LBT2 1781/1759; children 6374/6625
and 5585/5673. Versus cycle44 parents −5/−49 and +21/+5 ms; slower samples
retained. Diagnostic content/camera/transfer equality checks pass; no parity claim.
Build 4.87 s, lint, 21 benchmark and 21 geo/EPT tests pass; product unchanged.
Next: isolate remaining bounding-sphere/render tasks within benchmark only,
retaining normal controls. Recognition/detail needs a common close-view path.
Original Boston requires bounded original app/data; Google remains deferred.
No paid traffic, publication, product change or step 1.

# Living base: step 0 decision record

**CONTINUE — common close-view evidence collected; format approval pending.**
Standard 3D Tiles + GLB remains the comparison default, not an approved winner.
These payload tests do not implement a TilesRenderer plugin. No step 1. Living
remains one ground/building base; parents cover refinement; runtime facts stay
out of saves; only deliberate edits create overrides.

**Experiment.** Existing licensed Overture 2026-12-16.0 Boston fixture: four
clipped 4 km parents, 64 nested 1 km children across pinned 8 × 8 km bounds.
Equivalent GLB/LBT2 geometry/materials/IDs, worker decode, four concurrent
operations, child 3 delayed 2500 ms, atomic regional replacement. Restored coarse
geometry retains 693 ranges erased by the experimental 8 m grid, with 715,952
parent triangles. Nonempty ranges do not prove topology or surveyed accuracy.

Cold production editor, cache disabled, 20 Mbps/40 ms, fixed full-footprint camera
[-24000,32000,24000], target origin, far 200000. Chromium 149.0.7827.55, actual
ANGLE Metal Apple M2; M2 / 8 GiB, **not midrange**. Desktop 1280×800 DPR1;
phone-sized 390×844 DPR2 is same-host emulation, not a physical phone.

| Cycle46 worker bounds, normal hit testing (desktop / phone-sized) | GLB | LBT2 |
| --- | --- | --- |
| Layer-on → complete parent draw callback | 2292 / 2345 ms | 1686 / 1835 ms |
| Layer-on → all child draw callbacks | 6302 / 6340 ms | 5531 / 5545 ms |
| Full-load payload transfer | 14,116,296 B | 11,571,138 B |
| Active rendered FPS | 58.05 / 58.04 | 57.85 / 57.83 |
| Maximum active long task | 96 / 98 ms | 103 / 102 ms |

**New evidence (cycle47).** Supplemental close camera [-600,800,600], target
origin, follows the full overview child hold for 2.5 seconds, then restores the
overview. Actual poses/projections match GLB/LBT2 per profile. Full viewport
captures show individual building masses/footprints, street-shaped gaps and
park/water surfaces at 8.3–9.3 seconds from layer-on. This observes a subset after
loading, **not useful detail within five seconds** or whole-footprint coverage.
Parent callbacks GLB 2359/2345 ms, LBT2 1687/1687; child callbacks 6350/6339 and
5442/5552. Transfer unchanged; budgets still missed. Normal hit testing produces
three >50 ms tasks/profile, maxima 97–102 ms. Combined overview/close FPS
57.98–58.50 is not comparable to overview-only FPS. CPU profiling overhead
included. One overlapping LBT2 run and failed control excluded; sequential rerun
used. Slower observations retained; no causal or parity claim.

**Visibility and memory.** Four swaps, 68 payloads/profile, zero page errors or
blank regional samples. Actual camera checks match retained controls. Inspected
delayed screenshots retain the full footprint; unload screenshot shows it absent.
Seven editor geometries remain and no payload starts during the one-second
post-unload observation. Normal sampled peak heaps 147–156 MB, after unload
116–145 MB: **no fixed-memory pass**. Payload transfer includes timing headers,
excludes shell/worker. Retained cycle43 layer-relative captures show no fixture
at 1502–1602 ms and full ground/water/building footprint at 5005–5242 ms. Neither
callbacks nor overview captures establish exact presented first pixels,
recognizable-coverage onset, bytes to recognition or useful nearby detail.

**Required before approval.** Surveyed positioning/heights, vertical datum,
full topology/seams, memory/task gates and original Boston/Google parity remain
open. 2,475 heights inferred; attribution and MIT notices retained. Original
Boston needs bounded original app/data including height/shore/metadata and a
verified common camera; whole-far preload and eviction exclusion prevent an
equivalent filtered-site measurement. Retired routes not retried; this fixture
is not original Boston. Google deferred, ledger **0/20, $0**; parity required.

**Reproduce/next.** [Commands and local PR evidence](../scripts/living/README.md#cycle-47-supplemental-common-close-view).
Raw measurements, screenshots, CPU profiles and traces remain local. Build 5.15 s,
lint (three existing warnings), 22 benchmark and 21 geo/EPT tests pass; product
unchanged. Next: a separately declared close-view five-second deadline observation,
retaining the overview and post-load close controls. No paid traffic, publication,
product change, saved-scene change or step 1.

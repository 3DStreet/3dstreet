# Living base: step 0 decision record

**CONTINUE — coarse payload budget measured; timing/transfer/task gates still fail; format approval pending.**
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

| Cycle51 worker boxes, normal hit testing (desktop / phone-sized) | GLB | LBT2 |
| --- | --- | --- |
| Layer-on → complete parent draw callback | 2296 / 2362 ms | 1783 / 1747 ms |
| Layer-on → all child draw callbacks | 6371 / 6374 ms | 5526 / 5623 ms |
| Full-load payload transfer | 14,116,296 B | 11,571,138 B |
| Active rendered FPS | 58.40 / 58.03 | 57.68 / 57.90 |
| Maximum active long task | 97 / 97 ms | 104 / 99 ms |

**New evidence (cycle51).** Offline accounting verifies exact browser response
sizes and equivalent feature ranges without changing fixtures. Four parent bodies
alone: GLB 4,955,727 B, LBT2 3,399,836 B gzip. Their raw geometry is 17,182,848 B
in either format; raw metadata 11,227,232 / 11,219,896 B. Standalone gzip geometry
is 3,394,646 / 1,842,556 B, feature ranges 1,548,758 B each. Separate compressed
components are not additive attribution; IDs remain mandatory. A shared 20 Mbps
link needs a calculated 1982 / 1360 ms to serialize parent bodies alone, excluding
latency/headers/decode/render. This is not measured visibility or CDP aggregate
shaping proof. Byte-mismatch negative check rejects altered observations. Versus cycle50, parent
callbacks changed −153/+22 ms GLB, +92/+56 ms LBT2; slower results retained.
Single sequential profiled runs do not establish causality.

**Visibility and memory.** Four swaps, 68 payloads/profile, zero page errors or
blank regional samples. Actual camera checks match retained controls. Inspected
delayed screenshots retain the full footprint; unload screenshot shows it absent.
Seven editor geometries remain and no payload starts during the one-second
post-unload observation. New sampled peak heaps 151–179 MB, after unload
131–177 MB: **no fixed-memory pass**. Payload transfer includes timing headers,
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

**Reproduce/next.** [Commands and local PR evidence](../scripts/living/README.md#cycle-51-coarse-payload-budget-audit).
Raw measurements, screenshots, CPU profiles and traces remain local. Build 4.43 s,
lint (three existing warnings), 22 benchmark and 21 geo/EPT tests pass; product
unchanged. Next: test lossless feature-range metadata compaction in local equivalent bakes,
retaining all IDs, geometry and normal overview controls. No paid traffic, publication,
product change, saved-scene change or step 1.

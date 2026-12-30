# Living base: step 0 decision record

**CONTINUE — lossless dictionary experiment rejected; timing/transfer/task gates still fail; format approval pending.**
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

| Cycle52 dictionary metadata, normal hit testing (desktop / phone-sized) | GLB | LBT2 |
| --- | --- | --- |
| Layer-on → complete parent draw callback | 2460 / 2357 ms | 1769 / 1753 ms |
| Layer-on → all child draw callbacks | 6438 / 6435 ms | 5597 / 5677 ms |
| Full-load payload transfer | 14,267,594 B | 11,725,183 B |
| Active rendered FPS | 58.20 / 58.08 | 58.16 / 57.90 |
| Maximum active long task | 98 / 96 ms | 97 / 97 ms |

**New evidence (cycle52).** Lossless dictionary columns preserve every decoded
position, material, ID and feature range across all 68 equivalent tiles, verified
against the retained fixture. They reduce raw metadata but worsen gzip: four
parent bodies grow from 4,955,727 to 5,108,565 B GLB and 3,399,836 to 3,552,867 B
LBT2. Full payload transfer grows by 151,298 / 154,045 B. **Reject this approach;
retain the restored fixture as default.** Compact files remain private, explicitly
selected experiments. Worker reconstruction is included in measured timing.
Versus cycle51, parent callbacks change +164.5/−4.8 ms GLB, −14.3/+6.0 ms LBT2.
Single sequential profiled samples do not establish causality. Three >50 ms tasks
per profile remain; no performance gate is passed by this experiment.

**Visibility and memory.** Four swaps, 68 payloads/profile, zero page errors or
blank regional samples. Actual camera checks match retained controls. Inspected
delayed screenshots retain the full footprint; unload screenshot shows it absent.
Seven editor geometries remain and no payload starts during the one-second
post-unload observation. New sampled peak heaps 145–150 MB, after unload
140–144 MB: **no fixed-memory pass**. Payload transfer includes timing headers,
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

**Reproduce/next.** [Commands and local PR evidence](../scripts/living/README.md#cycle-52-rejected-lossless-metadata-experiment).
Raw measurements, screenshots, CPU profiles and traces remain local. Build 4.02 s,
lint (three existing warnings), 24 benchmark and 21 geo/EPT tests pass; product
unchanged. Next: evaluate a different lossless representation offline before another browser
trial; do not retry dictionary columns. Retain normal overview controls. No paid traffic, publication,
product change, saved-scene change or step 1.

# Living base: step 0 decision record

**ASK — two lossless metadata approaches rejected; timing/transfer/task gates still fail; format approval pending.**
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

| Cycle53 retained fixture, normal hit testing (desktop / phone-sized) | GLB | LBT2 |
| --- | --- | --- |
| Layer-on → complete parent draw callback | 2370 / 2291 ms | 1699 / 1746 ms |
| Layer-on → all child draw callbacks | 6396 / 6318 ms | 5475 / 5608 ms |
| Full-load payload transfer | 14,116,296 B | 11,571,138 B |
| Active rendered FPS | 58.23 / 58.36 | 57.50 / 58.02 |
| Maximum active long task | 96 / 97 ms | 103 / 99 ms |

**New evidence (cycle53).** Second lossless metadata approach (shared keys with
row values, no value dictionary) exactly preserves all decoded geometry/materials/
IDs/ranges across 68 tiles. It still increases coarse gzip by 28,819 B GLB /
29,995 B LBT2, full bodies by 58,008 / 72,075 B. Reject it offline; no browser
trial of the rejected fixture. Both metadata approaches failed; stop this issue
pending owner input. Fresh controls below use the unchanged restored fixture.
Versus cycle51 parent callbacks change +73.8/−71.4 ms GLB, −84.2/−1.5 LBT2.
Single sequential profiled samples do not establish causality. LBT2 desktop FPS
57.499 versus 57.684 previously; slower retained. No performance gate passed.

**Visibility and memory.** Four swaps, 68 payloads/profile, zero page errors or
blank regional samples. Actual camera checks match retained controls. Inspected
delayed screenshots retain the full footprint; unload screenshot shows it absent.
Seven editor geometries remain and no payload starts during the one-second
post-unload observation. New sampled peak heaps 149–155 MB, after unload
124–146 MB: **no fixed-memory pass**. Payload transfer includes timing headers,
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

**Reproduce/next.** [Commands and local PR evidence](../scripts/living/README.md#cycle-53-second-metadata-approach-stopped).
Raw measurements, screenshots, CPU profiles and traces remain local. Build 9.44 s,
lint (three existing warnings), 32 benchmark and 21 geo/EPT tests pass; product
unchanged. Required input: local path to the bounded original Boston app/data
including height, shore and metadata, with a reproducible common-camera setup.
Do not retry either metadata representation or retired Boston routes. Google
parity remains deferred and required before approval. No step 1.

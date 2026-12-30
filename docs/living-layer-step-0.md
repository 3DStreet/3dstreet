# Living base: step 0 decision record

**CONTINUE — erased coarse features restored; format approval pending.**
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

| Restored-parent experiment (desktop / phone-sized) | GLB | LBT2 |
| --- | --- | --- |
| Layer-on → complete parent draw callback | 2341 / 2479 ms | 1721 / 1829 ms |
| Layer-on → all child draw callbacks | 6335 / 6565 ms | 5586 / 5634 ms |
| Full-load payload transfer | 14,116,296 B | 11,571,138 B |
| Active rendered FPS | 57.63 / 57.63 | 57.42 / 57.33 |
| Maximum active long task | 115 / 115 ms | 121 / 120 ms |

**Evidence and limits.** Four swaps, 68 payloads/profile, zero blank regional
samples/errors; delayed captures precede child receipt. Inspected desktop and
phone screenshots retain full uncropped footprints; GLB disappears on unload.
Camera checks pass against retained whole controls. Independent range-byte
checker passes and rejects an intentionally corrupted range. Coarse gzip totals
4,955,727 / 3,399,836 B GLB/LBT2. Compared with cycle40, parent callbacks changed
+39/+84 ms GLB, −171/+1 ms LBT2; changed content and single observations cannot
establish causality or parity. Slower observations retained.

Peak sampled heaps 143–154 MB; post-unload 115–144 MB. Seven editor geometries
remain; zero subsequent payload starts in one second. **No fixed-memory pass.**
Task attribution remains unresolved. Both formats miss coarse/detail callback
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

**Reproduce/next.** [Commands and local PR evidence](../scripts/living/README.md#cycle-41-restore-erased-coarse-features).
Raw JSON/PNGs/traces stay in `.local-living/evidence`. Build 6.77 s, lint,
19 benchmark and 21 geo/EPT tests pass. Next: instrument presented-pixel timing
separately from draw callbacks, retaining exact camera and controls. No paid
traffic, publication, product change or step 1.

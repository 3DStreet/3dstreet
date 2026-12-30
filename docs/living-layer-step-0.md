# Living base: step 0 decision record

**CONTINUE — 8 km camera evidence complete; format approval pending.**
Standard 3D Tiles + GLB remains the comparison default, not an approved winner.
These benchmark payloads do not implement a TilesRenderer plugin. No step 1.
Living is one ground/building base; retain parents during refinement, keep runtime
facts out of saves, create overrides only through deliberate edits.

**Experiment.** Existing pinned Overture 2026-12-16.0 fixture, four clipped 4 km
parents and 64 one-km children. Both integer codecs decode identically, preserving
source metadata/ranges. Parent/child totals: 979,351/1,121,190 triangles; no new
integer-transport collapses. Four requests in flight, worker decode, fourth child
delayed 2500 ms. All parents remain until all children are resident, then swap
atomically. This full-window control is not a demand-driven cache or scheduler.

Production editor, cold contexts/cache disabled, 20 Mbps/40 ms; same full-footprint
camera [-24000,32000,24000], target origin, far 200000. Actual GPU: ANGLE Metal
Apple M2, Chromium 149.0.7827.55; M2 / 8 GiB, **not midrange**. Desktop
1280×800 DPR1; separate phone-sized 390×844 DPR2 on that GPU, not a physical phone.

| 8 km replacement (desktop / phone-sized) | GLB | LBT2 |
| --- | --- | --- |
| Layer-on → complete parent draw callback | 3318 / 3318 ms | 2311 / 2292 ms |
| Layer-on → all children draw callbacks | 7446 / 7698 ms | 6246 / 6266 ms |
| Parent gzip bytes | 6,928,169 | 4,509,846 |
| Total payload transfer, excluding shell/worker | 16,088,738 B | 12,681,148 B |
| Rendered FPS | 55.33 / 55.22 | 55.53 / 55.53 |
| Maximum active main-thread task | 157 / 170 ms | 156 / 154 ms |

**Gates remain unmet.** Both exceed 10 MB and take >1.5 s just to draw parents,
>5 s to draw children. First presented pixels, recognizable coverage and useful
detail are still unmeasured; callbacks cannot substitute. Zero blank visibility
samples; all four parents retained during loading. Screenshot capture bounds
precede delayed child receipt. Inspected GLB desktop delayed/children/unload and
LBT2 phone delayed screenshots show full footprints, then removal for GLB.
All unload to seven geometries, no requests start in the following second.
Sampled peak heaps 194–198 MB; post-unload 181–190 MB. Fixed memory and task
attribution remain unresolved. Single observations and differing windows prove
neither FPS nor baseline parity. Cycle36 extends whole-control observation to six
seconds after draw: the unchanged 40-sample check now passes, with 515 matching
pose/projection samples across replacement and whole controls.

Fresh whole-mesh layer-on draw callbacks: GLB 5363/5263 ms, LBT2 9803/9766 ms;
gzip bodies remain 12,021,168/22,956,273 B. Equal five-second post-draw windows
measure 52.34/52.53 FPS GLB and 52.65/52.42 LBT2, with maximum frame intervals
178/178 and 175/176 ms. Active tasks reach 173 ms; attribution unresolved.
Four full-footprint screenshots inspected; first pixels and recognition still null.

**Limits/baselines.** Coarse quantization removes detail, not enough triangles.
Surveyed alignment, vertical datum, full topology/seams and selectable identity
remain open; 2,475 building heights are inferred. MIT/ODbL attribution retained.
Original Boston needs a bounded original app/data package and verified common
camera: cached initialization requires height/shore/metadata and preloads all far
tiles, excluded from eviction. Filtering its visit would alter behavior. No retry
or substitution. Google owner-deferred, ledger **0/20, $0**; parity required before
approval. Unchanged 2 km GLB parent callbacks 365/492 ms, −126/+1 ms versus cycle35;
no causal improvement claim. Product sources/dependencies unchanged.

**Evidence/next.** [Reproduction and local PR evidence](../scripts/living/README.md#cycle-36-extended-production-observation).
Raw measurements, screenshots and traces remain in `.local-living/evidence`.
Build 4.05 s, lint, 19 benchmark and 21 geo/EPT tests pass; six traces scan clean.
Next: benchmark per-parent replacement and demand-limited residency against this
full-window control; preserve camera, data and timing definitions. Baseline parity,
presented-pixel/recognition evidence and owner review remain required.

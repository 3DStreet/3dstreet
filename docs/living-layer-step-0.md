# Living base: step 0 decision record

**CONTINUE — format decision pending; never step 1.** Standard 3D Tiles + GLB
remains the comparison default, not a measured winner. Living includes ground
and buildings, refines without blank replacement frames, keeps runtime facts
out of saved scenes, and creates overrides only through deliberate edits.

**Fixture and scope.** Municipal OBJ/I3S retired per owner resolution. Pinned
Overture 2.2.1 / `2026-12-16.0`, bounded 2 km: 3,286 buildings, 738 ground
fragments, 100,516 triangles, 4,029 typed ranges. Both lossless payloads use
production WGS84/ECEF scene coordinates. Elevation remains **assumed ellipsoidal
zero** plus relative heights/display offsets. No measured terrain, surveyed
1 m alignment, quantized LODs or TilesRenderer plugins yet.
[Reproduction and attribution](../scripts/living/README.md).

**New milestone: normal application rendering.** The local harness now starts
observing before navigation, retains the editor UI and A-Frame animation loop,
clicks New Blank Scene, and attaches the real GLB transiently. No saved scene,
product implementation or independent viewer. Static camera; external services
blocked; locally served shell is uncompressed. This is a production-build
control, **not Google or original Boston's production baseline**.

| Navigation-relative measurements | Desktop | Phone-sized |
| --- | ---: | ---: |
| Shell-only first contentful paint | 2,264 ms | 2,176 ms |
| Geometry-run first contentful paint | 2,264 ms | 2,188 ms |
| First geometry draw callback | 3,321.7 ms | 3,143.0 ms |
| Fixture fetch → first draw | 763.9 ms | 756.4 ms |
| Worker decode + normals | 15.0 ms | 15.0 ms |
| Rendered geometry FPS, static view | 59.281 | 59.369 |
| Maximum main-thread long task | 222 ms | 213 ms |

**Conditions/evidence.** Chromium 149.0.7827.55, actual ANGLE Metal Apple M2;
Apple M2 / 8 GiB host, **not midrange**. Desktop 1280×800 DPR 1; separate
390×844 DPR 2 emulation, not a physical phone. Fresh contexts/cold caches,
20 Mbps / 40 ms. Raw screenshots, traces, frame/heap/resource samples and
summaries: `.local-living/evidence/production-startup-1798613028558/`;
shell control `production-startup-1798612873622/`. Both profiles transferred
6,804,581 B in local resources plus 10,029 B navigation. GLB encoded body remains
1,099,548 B. Recognition bytes are unknown. Zero page errors; 33/32 external
attempts blocked. Screenshots record actual capture intervals, not nominal
filename times; the requested 1.5 s captures were late. Phone view crops coverage.

**Failures retained.** Initial normal-app run `production-startup-1798612939197`
drew at 3,529.9/3,300.6 ms and recorded a desktop 408 ms task overlapping first
draw (407.162 ms traced animation callback). It did not recur in the final
sample; root cause unresolved, not fixed. First draw already exceeds 1.5 s;
no recognition/detail pass. Tutorial UI varies between runs and must be
standardized for comparisons. No memory bound, unload or hidden-download pass.

**Prior format evidence.** Cycle 16 lossless LBT2/GLB fetch→draw:
1,270.7/804.9 ms desktop, 1,231.9/797.4 ms phone; encoded 2,265,391/1,099,548 B.
Pixel-equivalent isolated renders, single samples, no baseline parity claim.
This cycle's unchanged GLB control is pixel-identical to last good, with
−17.2/+0.2 ms draw deltas. Product sources/dependencies unchanged.

**Gate/next action.** Pin onboarding and common camera path, then obtain the
original Boston and gated Google baselines. Complete equivalent quantized
2/8 km replacement LODs and elevation/alignment evidence. Preserve coarse
≤1.5 s, <10 MB ideally <2 MB, detail ≤5 s, worker decode, no attributable task
>50 ms, fixed memory, unload, zero hidden downloads, and first pixels/FPS no
worse than either baseline. Prefer standard unless repeatable material
regressions exceed noise. Google remains 0/20 roots, $0; dispatch/spend gate
must be complete before traffic. Build 3.95 s, lint and 34 tests passed.

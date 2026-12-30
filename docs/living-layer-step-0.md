# Living base: step 0 decision record

**CONTINUE — format decision pending; never step 1.** Standard 3D Tiles + GLB
remains the comparison default, not a measured winner. Living is ground and
buildings together, refines without blank replacement frames, keeps runtime
facts out of saved scenes, and creates overrides only through deliberate edits.

**Fixture.** Municipal OBJ/I3S retired per owner resolution. Pinned Overture
2.2.1 / `2026-12-16.0`, bounded 2 km: 3,286 buildings, 738 ground fragments,
100,516 triangles, 4,029 typed feature ranges. Equivalent lossless GLB/LBT2
payloads use production geo-reference WGS84/ECEF north/up/east coordinates.
Elevation is **assumed ellipsoidal zero**, with relative heights/display offsets;
terrain, datum and surveyed 1 m alignment remain unresolved. These are neither
upstream quantized meshes nor TilesRenderer plugins. [Reproduction and
attribution](../scripts/living/README.md).

**Conditions.** Chromium 149.0.7827.55; actual ANGLE Metal Apple M2, host Apple
M2 / 8 GiB, not midrange. Desktop 1280×800 DPR 1; separate phone-sized 390×844
DPR 2 on the same GPU, not a physical phone. Fresh contexts, cold initial cache,
20 Mbps / 40 ms, external traffic blocked. Production-build renderer with app
UI/animation suspended: **not a production baseline**.

| Initial HTTP gzip diagnostic: LBT2 / GLB | Desktop | Phone-sized |
| --- | ---: | ---: |
| Fetch → draw submission | 1,270.7 / 804.9 ms | 1,231.9 / 797.4 ms |
| Worker decode + normals | 29.0 / 16.1 ms | 28.2 / 16.4 ms |
| Five-second orbit FPS | 59.977 / 59.956 | 59.988 / 59.996 |
| Main-thread long tasks | none / none | none / none |
| Post-GC heap growth over six reloads | 147,212 / 128,644 B | 154,044 / 145,928 B |

**Evidence.** `.local-living/evidence/geometry-1798612689345/` (LBT2) and
`geometry-1798612647697/` (GLB): raw timings/frames, per-cycle heap/resource
measurements, screenshots, sanitized traces and `lifecycle-summary.json`.
Initial screenshots pixel-identical. Browser encoded payloads 2,265,391 /
1,099,548 B; reported transfers add 300 B, workers add 4,233 / 5,322 B; shell
excluded. Initial LBT2 draws 465.8 / 434.5 ms later. Versus cycle 15, GLB
+38.8 / +15.0 ms and LBT2 −48.5 / −36.1 ms. Single cold samples: no parity or
repeatability claim. Raw `cycle16-payload-comparison.json` and
`cycle16-last-good.json` retain comparisons; product sources unchanged.

**Lifecycle finding.** Six local reloads per format/profile each drew all
100,516 triangles; geometry counts consistently 4→3 on disposal, textures 4→4.
Natural heaps and explicitly forced-GC heaps are separate. Heap still grows;
fixed memory is **not proven**. One desktop GLB one-second absent interval
attempted an external request, blocked; other intervals recorded zero attempts.
This is whole-mesh disposal, not hidden-layer cancellation or bounded tile-cache
proof. Reloads use warm application state and are not cold baselines. No page
errors/main-thread long tasks. Maximum traced message spans ≤29.907 ms;
other >50 ms spans and historical stall attribution remain unresolved.

**Gate and next action.** First pixels, recognizable coverage and useful detail
remain unmeasured. Keep coarse ≤1.5 s, <10 MB ideally <2 MB, detail ≤5 s, worker
decode, no attributable tasks >50 ms, fixed memory, unload, zero hidden downloads
and first pixels/FPS no worse than either baseline. Next prioritize the controlled
production baseline harness with normal app lifecycle and navigation-start
measurement; original Boston and gated Google baselines remain absent. Measured
elevation and equivalent quantized 2/8 km replacement LODs are also required.
Prefer standard unless repeatable material regressions exceed noise.

**Controls.** Google ledger unchanged 0/20, $0 usage; no traffic enabled before
complete dispatch/spend enforcement. Build 4.75 s, lint (three existing warnings),
21 geo/EPT and 13 benchmark tests passed; four invalid cycle counts rejected.
MIT notice retained. No product/controller changes or Git writes.

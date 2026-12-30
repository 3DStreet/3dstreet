# Living base: step 0 decision record

**CONTINUE — format decision pending; never step 1.** Standard 3D Tiles + GLB
remains the comparison default, not a measured winner. Living includes ground
and buildings, refines without blank replacement frames, keeps runtime facts
out of saved scenes, and creates overrides only through deliberate edits.

**Fixture.** Municipal OBJ/I3S retired per owner resolution after inaccessible
archives. Reused pinned Overture 2.2.1 / `2026-12-16.0`, bounded 2 km:
3,286 buildings, 738 ground fragments, 100,516 triangles, 4,029 typed ranges.
Both lossless payloads use production WGS84/ECEF scene coordinates. Elevation
is **assumed ellipsoidal zero** plus relative heights/display offsets.
No measured terrain, surveyed 1 m alignment, quantized LODs or TilesRenderer
plugins. [Reproduction and attribution](../scripts/living/README.md).

**Milestone: controlled normal-app camera path.** Benchmark-only harness pins
tutorial control group and English in fresh contexts, retains normal editor UI
and animation, and renders the real GLB transiently. A quarter orbit runs from
navigation 6–11 seconds; raw samples verify positions and quaternions. No scene
save or product changes. This is a production-build control, **not original
Boston or Google baseline evidence**. External services remain blocked.

| Navigation-relative measurements | Desktop | Phone-sized |
| --- | ---: | ---: |
| First contentful paint | 2,196 ms | 2,184 ms |
| First geometry draw callback | 3,149.5 ms | 3,234.4 ms |
| Fixture fetch → first draw | 716.3 ms | 563.6 ms |
| Worker decode + normals | 13.9 ms | 13.5 ms |
| Moving-camera rendered FPS, 6–11 s | 60.025 | 60.021 |
| Maximum main-thread long task | 212 ms | 214 ms |

**Conditions/evidence.** Chromium 149.0.7827.55; actual ANGLE Metal Apple M2,
Apple M2 / 8 GiB host, **not midrange**. Desktop 1280×800 DPR 1; separate
390×844 DPR 2 emulation on the same GPU, not a physical phone. Fresh contexts,
cold caches, 20 Mbps / 40 ms. Raw screenshots, traces, poses, frame/heap/resource
samples: `.local-living/evidence/production-startup-1798613236662/`.
Local resources transferred 6,804,581 B plus 10,029 B navigation per profile;
GLB encoded body 1,099,548 B. Recognition bytes unknown. Zero page errors;
33/32 external attempts blocked. Final heap 33,459,864/35,278,696 B is not a bound.

**Failures and uncertainty.** Draw already exceeds 1.5 s; recognition/detail
remain unmeasured. Startup tasks exceed 50 ms; attribution unresolved, including
historical 408 ms stall. Concurrent screenshot scheduling still misses 1.5 s:
actual capture brackets 2.158–2.780/2.153–2.736 s. Trace filmstrip samples bracket
that target at 17–2162/15–2159 ms; no exact 1.5 s screenshot claimed. Inspected
late early capture shows loading UI; final views show real geometry but crop
coverage. No fixed-memory, unload or hidden-download pass. Initial scheduler
experiment is retained separately, excluded from final timing claims.

**Comparison.** Versus cycle 17 first draw −172.2/+91.4 ms; onboarding, capture
and path changed, so these single samples do not prove regression or parity.
Unchanged isolated geometry control `geometry-1798613141167` is pixel-identical
to last good, fetch→draw 786.0/775.5 ms (−1.7/−22.1 ms). Prior cycle 16 lossless
LBT2/GLB: 1,270.7/804.9 ms desktop, 1,231.9/797.4 ms phone; encoded
2,265,391/1,099,548 B. Not an equivalent quantized tiled comparison.

**Gate/next action.** Obtain controlled original Boston and gated Google
baselines; complete equivalent quantized 2/8 km replacement LODs and measured
elevation/alignment. Keep coarse ≤1.5 s, <10 MB ideally <2 MB, detail ≤5 s,
worker decode, no attributable task >50 ms, fixed memory, unload, zero hidden
downloads, and first pixels/FPS no worse than either baseline. Prefer standard
unless repeatable material regressions exceed noise. Google 0/20 roots, $0;
full dispatch/spend enforcement required before traffic. Production build
5.21 s, lint and 34 tests passed. Owner review required before step 1.

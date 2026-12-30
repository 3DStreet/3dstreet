# Living base: step 0 decision record

**CONTINUE — format decision pending; never step 1.** Standard 3D Tiles + GLB
remains the comparison default, not a measured winner. Living includes ground
and buildings, refines without blank frames, keeps runtime facts out of saved
scenes, and creates overrides only through deliberate edits. No product change.

**Fixture.** Municipal OBJ/I3S remains retired per owner resolution. Pinned
Overture 2.2.1 / `2026-12-16.0` supplies the bounded 2 km fixture: 3,286 buildings,
738 real ground fragments, 100,516 triangles and 4,029 typed feature ranges.
New LBT2 `u1` byte-plane control preserves GLB Float32 positions, groups,
materials and ID/version/fragment ranges exactly. Both use HTTP gzip level 6
and bundled worker decoding without Three. This is a lossless payload
comparison, **not upstream quantized meshes, either TilesRenderer plugin,
terrain, LOD or the original Boston fixture**. Approximate Boston frame and
flat offsets remain unresolved. [Reproduction and terms](../scripts/living/README.md).

**Hardware and conditions.** Actual check: Chromium 149.0.7827.55, ANGLE Metal
Apple M2; host Apple M2 / 8 GiB, not classified as midrange. Desktop 1280×800
DPR 1 and separate phone-sized 390×844 DPR 2 use the same hardware, not a
physical phone. Fresh contexts, cold cache, 20 Mbps / 40 ms; external traffic
blocked. App UI/animation suspended: **not a controlled production baseline**.

| HTTP gzip diagnostic: LBT2 / GLB | Desktop | Phone-sized |
| --- | ---: | ---: |
| Fetch → draw submission | 1,283.2 / 776.4 ms | 1,251.9 / 712.4 ms |
| Worker decode + normals | 27.9 / 14.4 ms | 27.5 / 14.2 ms |
| First-render CPU wall | 28.6 / 23.0 ms | 25.7 / 26.7 ms |
| Five-second orbit FPS | 59.959 / 59.995 | 59.976 / 59.976 |
| Main-thread long tasks | none / one 52 ms | none / none |

**Evidence.** Raw frames, JSON, screenshots and sanitized traces:
`.local-living/evidence/geometry-1798612207042/` (LBT2),
`geometry-1798612231070/` (GLB), `payload-comparison.json` and
`payload-trace-audit.json`. First screenshots pixel-identical for both profiles;
exact triangle counts and zero page errors. Browser encoded bodies:
2,201,129 B LBT2 / 939,196 B GLB; reported transfer adds 300 B each. Bundled
workers add 4,233 / 5,322 B transfer; shell excluded. LBT2 draws 506.8 / 539.5 ms
later in single samples; no repeatability claim. Current GLB versus cycle 13
last-good: +8.6 / +1.8 ms. No product regression; product sources unchanged.

**Limits.** GLB's 52 ms task begins before fixture fetch; attribution unresolved.
Maximum message spans 32.6 / 27.7 ms LBT2, 24.3 / 28.2 ms GLB. Background parse
spans reach 336.2 ms; no all-task-budget pass. Historical 463 ms stall remains
open. Negative worker Resource Timing duration retained as a CDP anomaly.
Disposal removes one geometry; heaps rise 41–46 KB. Fixed memory, hidden
lifecycle and unload remain unproven. First pixels, recognition and useful
detail remain null; draw submission is not a substitute.

**Gate and next action.** Keep coarse ≤1.5 s, <10 MB ideally <2 MB, detail ≤5 s,
worker decode, no attributable tasks >50 ms, fixed memory, unload, zero hidden
downloads and first pixels/FPS no worse than either baseline. Resolve common
frame/elevation and equivalent quantization, then 2/8 km replacement LODs.
Original Boston and gated Google controlled production baselines remain
outstanding. Prefer standard unless repeatable material regressions exceed
noise. No missing owner input for local work; no step 1.

**Controls.** Google ledger unchanged 0/20, $0 paid usage; complete dispatch/spend
gate still required. Production build passed (6.63 s), repository/script lint
passed (three existing warnings), 21 geo/EPT and ten local tests passed.
MIT notice retained. No Git writes, controller edits, uploads, messages or pushes.

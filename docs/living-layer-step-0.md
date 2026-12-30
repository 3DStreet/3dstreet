# Living base: step 0 decision record

**CONTINUE — format decision pending; never step 1.** Standard 3D Tiles + GLB
remains the comparison default, not a measured winner. Living includes ground
and buildings, refines without blank replacement frames, keeps runtime facts
out of saved scenes, and creates overrides only through deliberate edits.

**Fixture and frame.** Municipal OBJ/I3S remains retired per owner resolution.
Pinned Overture 2.2.1 / `2026-12-16.0`: bounded 2 km, 3,286 buildings, 738 ground
fragments, 100,516 triangles, 4,029 typed feature ranges. Both lossless payloads
now use the unchanged production `geo-reference.js` WGS84/ECEF conversion with
north/up/east axes. Camera/light bearings rotate consistently. Independent
TilesRenderer ellipsoid/ENU checks and standard GLTFLoader pass. Maximum
change from the rotated approximation is 0.157 m; Float32 rounding ≤0.000031 m.
**Elevation remains assumed ellipsoidal zero plus relative heights/display
offsets**, not measured terrain, resolved datum or surveyed 1 m alignment.
[Reproduction and terms](../scripts/living/README.md).

**Hardware and conditions.** Chromium 149.0.7827.55, actual ANGLE Metal Apple M2;
host Apple M2 / 8 GiB, not classified as midrange. Desktop 1280×800 DPR 1;
separate phone-sized 390×844 DPR 2 on the same GPU, not a physical phone. Fresh
contexts, cold cache, 20 Mbps / 40 ms; external traffic blocked. Production
build renderer, but app UI/animation suspended: **not a production baseline**.

| HTTP gzip diagnostic: LBT2 / GLB | Desktop | Phone-sized |
| --- | ---: | ---: |
| Fetch → draw submission | 1,319.2 / 766.1 ms | 1,268.0 / 782.4 ms |
| Worker decode + normals | 28.5 / 16.5 ms | 26.7 / 16.4 ms |
| First-render CPU wall | 24.9 / 25.2 ms | 23.8 / 25.1 ms |
| Five-second orbit FPS | 59.977 / 59.978 | 59.977 / 59.980 |
| Main-thread long tasks | none / none | none / none |

**Evidence.** `.local-living/evidence/geometry-1798612433170/` (LBT2),
`geometry-1798612468593/` (GLB): raw frames, JSON, screenshots, sanitized traces.
First screenshots pixel-identical; exact triangle counts; zero page errors.
Browser encoded bodies 2,265,391 / 1,099,548 B; reported transfer adds 300 B.
Workers add 4,233 / 5,322 B; shell excluded. LBT2 draws 553.1 / 485.6 ms later
in single samples. New-frame GLB versus cycle 14: −10.3 / +70.0 ms; changed
geometry prevents a direct regression/parity claim. Raw comparisons:
`scene-frame-comparison.json`, `scene-frame-last-good.json`; coordinate audit:
`scene-frame-bake.json`. Production source/dependencies unchanged.

**Limits.** Maximum message spans 28.9 / 26.9 ms LBT2, 26.7 / 26.7 ms GLB;
background parsing spans reach 370.0 ms, attribution unresolved. Historical
463 ms stall stays open; no all-task-budget pass. Negative worker Resource
Timing duration retained as a CDP anomaly. Disposal removes one geometry;
heap rises 41–43 KB. Fixed memory, hidden lifecycle and unload remain unproven.
First pixels, recognition and useful detail remain null. These Float32 payloads
are not upstream quantized meshes, TilesRenderer plugins or replacement LODs.

**Gate and next action.** Keep coarse ≤1.5 s, <10 MB ideally <2 MB, detail ≤5 s,
worker decode, no attributable tasks >50 ms, fixed memory, unload, zero hidden
downloads and first pixels/FPS no worse than either baseline. Pin measured
elevation and its datum, then equivalent quantized 2/8 km replacement tiles.
Original Boston and gated Google controlled production baselines remain
outstanding. Prefer standard unless repeatable material regressions exceed
noise. No missing owner input for local work; no step 1.

**Controls.** Google cumulative ledger 0/20, $0 paid usage; full dispatch/spend
gate still required before traffic. Build passed (5.00 s), lint passed (three
existing warnings), 21 geo/EPT and 13 benchmark/budget tests passed. MIT notice
retained. No Git writes, controller edits, uploads, messages or pushes.

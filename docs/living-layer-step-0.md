# Living base: step 0 decision record

**CONTINUE — format decision pending; never step 1.** Standard 3D Tiles + GLB remains the comparison default, not a measured winner. Living includes ground and buildings, refines without blank frames, keeps runtime facts out of saved scenes, and creates overrides only through deliberate edits. No product or saved-scene change.

**Fixture and new milestone.** Municipal OBJ/I3S remains retired per owner resolution. Pinned Overture 2.2.1 / `2026-12-16.0` supplies the bounded 2 km fixture: 3,286 buildings, 738 real ground fragments, 100,516 triangles and 4,029 feature-fragment ranges. A reproducible GLB now preserves every position, material and typed ID/version/range; installed Three GLTFLoader independently verifies it. A restricted benchmark worker decodes this payload and prepares normals without Three. This is not yet 3D Tiles, an LBT2 comparison, municipal Boston or the original-site fixture. Flat offsets and approximate Boston frame remain explicit; terrain datum, ECEF alignment and ≤1 m accuracy are unresolved. [Reproduction and terms](../scripts/living/README.md).

**Actual hardware and conditions.** `node .local-living/check.cjs`: Chromium 149.0.7827.55, ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version). Host Apple M2 / 8 GiB, not classified as midrange. Desktop 1280×800 DPR 1 and separate phone-sized 390×844 DPR 2 run on the same hardware; no physical phone. Fresh contexts, cold HTTP cache, 20 Mbps / 40 ms. All external traffic blocked. App UI/animation is suspended for the local production-renderer diagnostic: **not a production baseline**.

| GLB diagnostic: bundled worker / import control | Desktop | Phone-sized |
| --- | ---: | ---: |
| Fetch → draw submission | 2,086.9 / 2,084.9 ms | 2,025.9 / 2,092.6 ms |
| Worker synchronous decode + normals | 15.4 / 20.3 ms | 15.9 / 21.7 ms |
| Blocking decoder import | 0 / 51.3 ms | 0 / 54.9 ms |
| Main geometry setup | 0.1 / 0.3 ms | 0.2 / 0.3 ms |
| First render CPU wall time | 27.0 / 29.6 ms | 26.6 / 31.2 ms |
| Five-second orbit FPS | 59.98 / 59.98 | 59.98 / 60.00 |
| Main-thread long tasks | none / none | none / none |

**Evidence and limits.** Raw JSON, frames, screenshots and sanitized traces:
`.local-living/evidence/geometry-1798611856857/` (bundled),
`geometry-1798611882664/` (control), `bundled-worker-comparison.json`.
Both profiles render 100,516 triangles with pixel-identical first screenshots.
Payload is unchanged: 4,220,724 B (4,221,024 B Resource Timing transfer including
reported overhead); bundled worker adds 5,099 B reported transfer. Offline gzip
939,196 B is not browser transfer. Bundling eliminates a blocking script import;
control worker message tasks remain 71.7 / 76.9 ms, while bundled maximum
HandlePostMessage spans are 29.0 / 28.0 ms. The prior 463 ms main-thread stall did
not recur in either mode: cause unresolved, failure retained. Bundled draw is
2.0 ms slower desktop and 66.7 ms faster phone-sized in single samples; no
repeatable speedup or parity claim. Worker Resource Timing duration is negative
under CDP in these samples; retained as an anomaly, not used as latency.
Geometry count drops 4→3 on disposal, heap rises ~41 KB; fixed memory unproven.

**Gate and next action.** Format remains deferred. First pixels, recognition and
useful detail remain null. Targets unchanged: coarse ≤1.5 s, <10 MB ideally
<2 MB, detail ≤5 s, worker decode, no attributable tasks >50 ms, fixed memory,
unload, zero hidden downloads and first pixels/FPS no worse than either baseline.
Next use the bundled worker for equivalent compressed LBT2/GLB payloads and
resolve common frame/elevation before 2/8 km replacement-LOD comparison.
Original Boston and controlled Google production baselines remain outstanding;
this diagnostic cannot substitute for them. Prefer standard unless repeatable
material regression exceeds noise. No missing owner input for local work.

**Controls.** Google ledger unchanged 0/20, $0 paid usage; full Photorealistic-only
dispatch/spend gate remains required before traffic. Build passed (4.56 s),
repository/script lint passed (three existing repository warnings), 21 geo/EPT
and eight local tests passed. Product sources/dependencies match `c6b93c43`.
No controller edits, Git writes, uploads, messages, pushes or deployment.

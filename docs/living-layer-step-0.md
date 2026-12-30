# Living base: step 0 decision record

**CONTINUE — format decision pending; never step 1.** Standard 3D Tiles + GLB remains the comparison default, not a measured winner. Living includes ground and buildings, refines without blank frames, keeps runtime facts out of saved scenes, and creates overrides only through deliberate edits. No product or saved-scene change.

**Fixture and new milestone.** Municipal OBJ/I3S remains retired per owner resolution. Pinned Overture 2.2.1 / `2026-12-16.0` supplies the bounded 2 km fixture: 3,286 buildings, 738 real ground fragments, 100,516 triangles and 4,029 feature-fragment ranges. A reproducible GLB now preserves every position, material and typed ID/version/range; installed Three GLTFLoader independently verifies it. A restricted benchmark worker decodes this payload and prepares normals without Three. This is not yet 3D Tiles, an LBT2 comparison, municipal Boston or the original-site fixture. Flat offsets and approximate Boston frame remain explicit; terrain datum, ECEF alignment and ≤1 m accuracy are unresolved. [Reproduction and terms](../scripts/living/README.md).

**Actual hardware and conditions.** `node .local-living/check.cjs`: Chromium 149.0.7827.55, ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version). Host Apple M2 / 8 GiB, not classified as midrange. Desktop 1280×800 DPR 1 and separate phone-sized 390×844 DPR 2 run on the same hardware; no physical phone. Fresh contexts, cold HTTP cache, 20 Mbps / 40 ms. All external traffic blocked. App UI/animation is suspended for the local production-renderer diagnostic: **not a production baseline**.

| GLB diagnostic: HTTP gzip / identity | Desktop | Phone-sized |
| --- | ---: | ---: |
| Fetch → draw submission | 767.8 / 2,013.7 ms | 710.6 / 2,038.0 ms |
| Worker synchronous decode + normals | 14.6 / 15.2 ms | 14.5 / 16.0 ms |
| First render CPU wall time | 26.4 / 26.2 ms | 25.7 / 27.8 ms |
| Five-second orbit FPS | 59.957 / 59.976 | 59.978 / 59.992 |
| Main-thread long tasks | none / none | none / none |

**Evidence and limits.** Raw JSON, frames, screenshots and sanitized traces:
`.local-living/evidence/geometry-1798612023722/` (gzip),
`geometry-1798612048531/` (identity), `transport-comparison.json` and
`transport-trace-audit.json`. Both profiles render 100,516 triangles with
pixel-identical first screenshots. Browser-measured GLB encoded body is
939,196 B gzip versus 4,220,724 B identity; reported transfer adds 300 B each.
Decoded body is exactly 4,220,724 B in both. Bundled worker adds 5,099 B reported
transfer; application shell excluded. This is measured HTTP gzip level 6, not
an offline size estimate. Draw submission is 1,245.9 / 1,327.4 ms faster in
single samples, with slightly lower measured FPS; no repeatability or parity
claim. Maximum traced HandlePostMessage spans: gzip 28.7 / 27.0 ms, identity
27.7 / 29.3 ms. Background script streaming/parse spans reach 326.4 ms;
attribution unresolved, no all-task-budget pass. The historical 463 ms stall
remains unresolved. Negative worker resource duration is retained as a CDP
anomaly. Geometry count drops 4→3 on disposal; gzip heap rises ~41 KB, so fixed
memory remains unproven. First pixels, recognition and detail are not measured.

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
dispatch/spend gate remains required before traffic. Build passed (4.76 s),
repository/script lint passed (three existing repository warnings), 21 geo/EPT
and eight local tests passed. Product sources/dependencies match `c6b93c43`.
No controller edits, Git writes, uploads, messages, pushes or deployment.

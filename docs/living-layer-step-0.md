# Living base: step 0 decision record

**CONTINUE — format decision pending; never step 1.** Standard 3D Tiles + GLB remains the comparison default, not a measured winner. Living includes ground and buildings, refines without blank frames, keeps runtime facts out of saved scenes, and creates overrides only through deliberate edits. No product or saved-scene change.

**Fixture and new milestone.** Municipal OBJ/I3S remains retired per owner resolution. Pinned Overture 2.2.1 / `2026-12-16.0` supplies the bounded 2 km fixture: 3,286 buildings, 738 real ground fragments, 100,516 triangles and 4,029 feature-fragment ranges. A reproducible GLB now preserves every position, material and typed ID/version/range; installed Three GLTFLoader independently verifies it. A restricted benchmark worker decodes this payload and prepares normals without Three. This is not yet 3D Tiles, an LBT2 comparison, municipal Boston or the original-site fixture. Flat offsets and approximate Boston frame remain explicit; terrain datum, ECEF alignment and ≤1 m accuracy are unresolved. [Reproduction and terms](../scripts/living/README.md).

**Actual hardware and conditions.** `node .local-living/check.cjs`: Chromium 149.0.7827.55, ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version). Host Apple M2 / 8 GiB, not classified as midrange. Desktop 1280×800 DPR 1 and separate phone-sized 390×844 DPR 2 run on the same hardware; no physical phone. Fresh contexts, cold HTTP cache, 20 Mbps / 40 ms. All external traffic blocked. App UI/animation is suspended for the local production-renderer diagnostic: **not a production baseline**.

| Corrected diagnostic: GLB / raw worker control | Desktop | Phone-sized |
| --- | ---: | ---: |
| Fetch → draw submission | 2,426.8 / 1,771.2 ms | 2,076.5 / 1,781.6 ms |
| Worker synchronous decode + normals | 19.2 / 3.7 ms | 19.9 / 3.9 ms |
| Worker decoder script load | 50.0 / 0 ms | 52.2 / 0 ms |
| Payload bytes | 4,220,724 / 3,618,576 | same |
| Five-second orbit FPS | 60.00 / 59.98 | 60.00 / 59.98 |
| Main-thread long tasks | one 463 ms / none | none / none |

**Evidence and limits.** Raw JSON, frames, screenshots and sanitized traces: `.local-living/evidence/geometry-1798611681346/` (GLB), `geometry-1798611713275/` (raw), `glb-comparison.json`, `glb-bake.json`. Both final first-geometry screenshots are pixel-identical to their raw controls. Late app objects contaminated earlier diagnostics; the corrected harness excludes them on every draw and renders exactly 100,516 triangles (previously 100,528). Earlier samples remain historical. Last-good cycle 10 worker draw was 1,839.8 / 1,799.8 ms, but isolation changed, so no direct parity inference. GLB is 655.6 / 294.9 ms slower than the fresh control in single samples. The 463 ms main-thread HandlePostMessage interval includes first-draw work; its precise cause remains unisolated. Worker HandlePostMessage also lasts 69.3 ms including blocking script loading. No ≤50 ms task pass. Geometry count falls 4→3 on disposal; heap rises slightly, so fixed memory is unproven. Offline gzip-6 size is 939,196 B, **not measured browser transfer**. Raw control omits identity metadata and is not an equivalent candidate-size comparison.

**Gate and next action.** First pixels, recognition and useful detail remain unmeasured. Targets unchanged: coarse ≤1.5 s, <10 MB ideally <2 MB, useful detail ≤5 s, worker decode, no attributable tasks >50 ms, fixed memory, unload, zero hidden downloads, first pixels/FPS no worse than either baseline. Next isolate the recorded first-draw task and package decoder loading without blocking importScripts; then equivalent LBT2/GLB metadata, compression, common frame and replacement LODs at 2 km, followed by 8 km. Original Boston and controlled Google production measurements remain outstanding. Prefer standard unless repeatable material regression exceeds noise. No missing owner input for local work; no format decision or step 1 approval requested.

**Controls.** Google ledger unchanged 0/20, $0 paid usage; full Photorealistic-only dispatch/spend gate remains required before paid traffic. Build passed (4.40 s); repository/script lint passed (three existing repository warnings); 21 geo/EPT and seven local tests passed. Product sources/dependencies match `c6b93c43`. No controller edits, Git writes, uploads, messages, pushes or deployment.

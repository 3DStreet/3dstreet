# Living base: step 0 decision record

**CONTINUE — delayed-load cancellation measured; format decision pending.**
Standard 3D Tiles + GLB remains the comparison default, not a measured winner.
No step 1. Living is one ground/building base; retain parents during refinement,
keep runtime facts out of saved scenes, create overrides only through edits.

**Experiment.** Unchanged licensed 2 km sparse integer fixture: parent/four
1 km children, 85,325/102,497 triangles, equivalent GLB/LBT2 geometry, materials
and typed source ranges. Parent grid 1/16 m, children 1/32 m, worker expansion
to Float32. Independent GLTFLoader and shared-position checks pass. This is not
TilesRenderer integration, selectable identity or full seam/topology validation.
Ground assumes ellipsoidal zero; missing heights are inferred. Surveyed
positioning/heights remain unverified. MIT notices and attribution retained.

**Production measurements.** Cold contexts/caches, 20 Mbps/40 ms, fixed uncropped
camera [-6000,8000,6000], normal editor UI/render loop, fourth child delayed
2500 ms. One sample per desktop / phone-sized profile, cycle30:

| Measurement | GLB | LBT2 |
| --- | --- | --- |
| Layer-on → parent draw callback | 498 / 493 ms | 310 / 282 ms |
| Layer-on → all children drawn | 3150 / 3130 ms | 2980 / 2957 ms |
| Stationary rendered FPS | 58.95 / 58.92 | 59.71 / 59.31 |
| Maximum active long task | 52 / 53 ms | none observed / 63 ms |
| Peak sampled heap | 56.10 / 56.65 MB | 55.92 / 50.56 MB |

Five payload transfers unchanged at **1,375,514 / 1,099,125 B**, excluding shell
and worker. Versus cycle29, GLB parent callbacks worsen 9.9/139.8 ms; LBT2
improves 97.8/131.9 ms. Single samples establish no causal gain/regression or
first-pixel/FPS parity. Task attribution unresolved; >50 ms gate not passed.
No blank visibility samples or page errors. Draw callbacks are not presented
pixels: first visible geometry, recognizable coverage and useful detail remain
**unmeasured**. Early screenshots retain the normal loading UI over geometry.

**New lifecycle evidence.** Separate runs hide the layer 500 ms after parent
draw and observe 3501–3503 ms after unload. All four profiles cancel the delayed
child before server dispatch, with no child draws, post-hide preparation or new
benchmark request starts. Hide-to-unload 0.9–1.6 ms; geometry counts 8→7;
210–211 hidden visibility samples. Inspected before/after screenshots confirm
parent visible, then absent. This does not establish cancellation during active
transfer/decode, CPU reclamation or fixed memory. No >50 ms task observed in
these short windows; full replacement still reaches 63 ms.

**Baselines/hardware.** Original Boston lacks bounded runnable original app/data
and verified common-camera access; original height/shore and far preload/cache
behavior prevent fixture substitution. Failed routes not retried. Google deferred,
ledger **0/20, $0**, parity required before approval. Actual check.cjs: Chromium
149.0.7827.55, ANGLE Metal Apple M2; M2 / 8 GiB, **not midrange**. Desktop
1280×800 DPR1; phone-sized 390×844 DPR2 uses the same GPU, not a physical phone.

Unchanged whole-mesh control first draw 3144/3257 ms (+1.5/+99.7 ms versus
cycle29), max tasks 212/214 ms, zero errors. Ten traces scanned, zero remaining
sensitive-pattern matches; all ten fixture payload hashes unchanged.

**Evidence/next.** [Reproduction and private PR evidence](../scripts/living/README.md#cycle-30-hide-during-delayed-child-loading).
Raw results, screenshots, traces and capture sidecars stay in
`.local-living/evidence`; `cycle30-hidden-summary.json` and
`cycle30-replacement-{summary,deltas}.json` retain measurements and assertions.
Build 4.44 s, lint, 19 benchmark and 21 geo/EPT tests pass. No product changes,
paid requests or uploads. Next: pinned 8 km extension, recognition/detail,
positioning/heights, fixed memory and both-baseline gates. Owner review remains
required; missing evidence is not passed and no format approval is claimed.

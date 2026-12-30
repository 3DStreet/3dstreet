# Living base: step 0 decision record

**CONTINUE — heap diagnostic measured; format decision pending.** Standard
3D Tiles + GLB remains the comparison default, not a measured winner. No step 1.
Living is one ground/building base; retain parents during refinement, keep runtime
facts out of saves, create overrides only through deliberate edits.

**Experiment.** Existing licensed 2 km sparse integer parent/four-child fixture;
GLB/LBT2 have equivalent geometry, materials and typed feature ranges. Independent
GLTFLoader/shared-grid checks pass. Ground assumes ellipsoidal zero; missing heights
are inferred. Surveyed accuracy, full topology and selectable identity remain
unverified. MIT notices/attribution retained. No 8 km result yet.

Production editor, fixed uncropped camera [-6000,8000,6000], 20 Mbps/40 ms,
2500 ms fourth-child delay. Three sequential load/unload rounds per profile;
first round cold app, later rounds warm, payload cache disabled throughout.
Cycle33 adds **diagnostic forced GC after each round**, first retaining its proof,
then dropping that proof after copying it to Node. Global instrumentation remains.

| Measurement (desktop / phone-sized) | GLB | LBT2 |
| --- | --- | --- |
| First-round layer-on → parent callback | 538 / 499 ms | 404 / 286 ms |
| First-round layer-on → all children drawn | 3172 / 3136 ms | 3139 / 2960 ms |
| First-round rendered FPS | 59.34 / 58.94 | 59.15 / 59.51 |
| Payload transfer per round | 1,375,514 B | 1,099,125 B |
| Post-GC CDP heap, round 1 | 20.26 / 20.24 MB | 20.24 / 20.22 MB |
| Post-GC CDP heap, round 3 | 20.58 / 20.57 MB | 20.57 / 20.55 MB |

**Memory gate still not passed.** Post-GC heap grows 0.31–0.33 MB across three
rounds; backing storage stays near 6.49 MB. This is consistent with substantial
reclaimable allocation, not proof of a natural runtime bound or attribution of
cycle32's 26–36 MB growth. CDP usedSize and performance.memory differ; natural
collection may occur between samples. Proof removal alone frees 0.05–0.64 MB.
All 12 rounds retain parents with no blank visibility samples/errors and return
to 7 renderer geometries. No payload request starts in the following one-second
unload observation. Active tasks reach 61 ms; attribution unresolved.

**Comparison limits.** First-parent callbacks versus cycle32 change **+118/+144 ms
GLB**, −24/−189 ms LBT2. Slower observations retained; one cold sample per case
cannot establish causal improvement or parity. Later rounds have forced-GC
interventions and cannot serve as natural-memory performance controls. Transfer
excludes shell/worker. Draw callbacks and screenshot bounds are not first
presented pixels, recognizable coverage or useful detail; these remain unmeasured.
Whole-mesh Float32 control navigation-to-draw 3172/3274 ms, +19/+70 ms versus
cycle32. No product sources/dependencies changed.

**Baselines/hardware.** Original Boston lacks bounded runnable original app/data
and verified common-camera access; failed routes not retried or fixture relabeled.
Google owner-deferred, ledger **0/20, $0**; parity required before approval.
Actual check.cjs: Chromium 149.0.7827.55, ANGLE Metal Apple M2, M2 / 8 GiB,
**not midrange**. Desktop 1280×800 DPR1; phone-sized 390×844 DPR2 on the same GPU,
not a physical phone. 675 sampled camera/projection comparisons pass.

**Evidence/next.** [Reproduction and local PR summary](../scripts/living/README.md#cycle-33-forced-gc-diagnostic).
Raw profiles, PNGs, traces and summaries remain under `.local-living/evidence`.
Build 4.89 s, lint, 19 benchmark and 21 geo/EPT tests pass. No paid traffic or
uploads. Next: pinned 8 km licensed fixture extension, retaining this 2 km control.
Required baselines, recognition/detail, accuracy and memory/performance gates
remain open. Owner review required before implementation; no format approval.

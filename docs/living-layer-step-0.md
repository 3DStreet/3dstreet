# Living base: step 0 decision record

**CONTINUE — repeated lifecycle measured; format decision pending.** Standard
3D Tiles + GLB remains the comparison default, not a measured winner. No step 1.
Living is one ground/building base; retain parents during refinement, keep runtime
facts out of saves, create overrides only through deliberate edits.

**Experiment.** Unchanged licensed 2 km sparse integer fixture, parent/four
children with equivalent GLB/LBT2 geometry, materials and typed ranges. Independent
GLTFLoader and shared-grid checks pass. Ground assumes ellipsoidal zero; missing
heights are inferred. Surveyed accuracy, full topology and selectable identity
remain unverified. MIT notices/attribution retained. No 8 km result yet.

Production editor, fixed uncropped camera [-6000,8000,6000], 20 Mbps/40 ms,
fourth child delayed 2500 ms. Three sequential load/unload rounds per profile;
first round cold app, later rounds warm app, payload cache disabled throughout.
Previous detailed proofs retained outside the measured page; global measurement
arrays still grow. No forced GC. Cycle32 first-round observations:

| Measurement (desktop / phone-sized) | GLB | LBT2 |
| --- | --- | --- |
| Layer-on → parent draw callback | 421 / 355 ms | 428 / 475 ms |
| Layer-on → all children drawn | 3088 / 2992 ms | 3131 / 3161 ms |
| Rendered FPS | 59.51 / 59.53 | 59.34 / 58.95 |
| Payload transfer, each round | 1,375,514 B | 1,099,125 B |
| Heap after unload, round 1 | 44.52 / 47.62 MB | 44.29 / 48.79 MB |
| Heap after unload, round 3 | 76.52 / 73.61 MB | 73.69 / 84.44 MB |

**Memory gate not passed.** Heap grows 32.0/26.0 MB GLB and 29.4/35.6 MB LBT2.
These include application/instrumentation and pending GC; not an attributable leak
measurement or a fixed bound. All 12 rounds return to 7 renderer geometries;
texture counts stay at 5 or 6 within each profile. Five payload requests per round,
none starting after unload during the one-second observation; parent retained,
no blank visibility samples/page errors. Inspected delayed/final-unload captures
show complete geometry then absence. Finite checks do not prove all lifecycle
cases. Active tasks reach 62 ms; attribution unresolved, >50 ms gate not passed.

**Comparison limits.** First parent callbacks versus cycle31 change −47/−123 ms
GLB and **+39/+131 ms LBT2**; slower samples retained. One cold sample per case
and subsequent warm rounds cannot establish causal gains or parity. A short
summary formatter/lint overlapped the LBT2 experiment; retained explicitly with
this caveat. Transfer excludes shell/worker. Draw callbacks/capture bounds are
not first presented pixels, recognizable coverage or useful detail; these remain
unmeasured. Historical whole-mesh Float32 controls are not equivalent LODs or
original Boston; the shared camera correction from cycle31 remains in place.

**Baselines/hardware.** Original Boston lacks bounded runnable original app/data
and verified common-camera access; failed routes not retried or fixture relabeled.
Google owner-deferred, ledger **0/20, $0**; parity still required before approval.
Actual check.cjs: Chromium 149.0.7827.55, ANGLE Metal Apple M2, M2 / 8 GiB,
**not midrange**. Desktop 1280×800 DPR1; phone-sized 390×844 DPR2 on the same GPU,
not a physical phone.

**Evidence/next.** [Local reproduction/PR summary](../scripts/living/README.md#cycle-32-repeated-loadunload-memory-experiment).
Raw profiles, PNGs, traces and summaries remain under `.local-living/evidence`.
Build 4.07 s, lint, 19 benchmark and 21 geo/EPT tests pass. No product changes,
paid traffic or uploads. Next: pinned 8 km licensed fixture extension, retaining
the 2 km control; separately distinguish retained heap from pending GC. Required
baselines, recognition/detail, accuracy and memory/performance gates remain open.
Owner review required before implementation; no format approval.

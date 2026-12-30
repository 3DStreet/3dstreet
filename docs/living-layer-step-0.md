# Living base: step 0 decision record

**CONTINUE — format decision pending; never step 1.** Standard 3D Tiles + GLB
remains the comparison default, not a measured tiled winner. Living includes
ground and buildings, refines without blank replacement frames, keeps runtime
facts out of saved scenes, and creates overrides only through deliberate edits.

**Fixture.** Municipal OBJ/I3S retired after inaccessible archives, per owner.
Pinned Overture 2.2.1 / `2026-12-16.0`, bounded 2 km: 3,286 buildings,
738 ground fragments, 100,516 triangles, 4,029 typed ranges. Both lossless
payloads use WGS84/ECEF coordinates, **assumed ellipsoidal zero** plus relative
heights/display offsets. No measured terrain, surveyed 1 m alignment, quantized
LODs or TilesRenderer plugins. [Reproduction/attribution](../scripts/living/README.md).

**Production controls.** Fresh contexts, normal editor/animation, fixed onboarding,
quarter orbit at navigation 6–11 s. These are local payload controls, not original
Boston or Google baselines. Cycle 19 paired lossless GLB/LBT2 first draw ranges:

| Navigation-relative ms | GLB | LBT2 |
| --- | --- | --- |
| Desktop | 3159–3392 | 3611–3786 |
| Phone-sized | 3157–3357 | 3625–3755 |

GLB/LBT2 gzip bodies: 1,099,548/2,265,391 B; resource transfers
6,804,581/7,969,335 B plus 10,029 B navigation. LBT2 was 393–468 ms slower
in both orders. Two samples/profile cannot choose quantized tiled formats.
Recognition bytes remain unknown; reverse-pair screenshots were pixel-identical.

**Cycle 21 production check.** Desktop/phone first draw 3262.3/3174.7 ms
(−33.2/−84.4 versus cycle 20); FCP 2240/2224 ms; worker compute 15.6/13.5 ms;
moving rendered FPS 60.036/60.052. Max main tasks 227/217 ms; zero page errors.
Final JS heap 35.88/27.64 MB is not a bound. All 33/33 external attempts blocked.
Single samples establish no product regression. Product code is unchanged.

**Transport milestone.** Native CDP request/response interception measured
449.5/454.7 ms for 1 MB versus direct 453.6/454.9 ms at 20 Mbps / 40 ms.
Unlike the rejected route.fetch adapter (17.2/19.9 ms), these samples preserve
throttling. Local MOCK ledger receipts prove all 20 reservations preceded
dispatch, failed roots consumed reservations, root 21 blocked, and no redirect
was followed. This page-session experiment does not certify worker/popup
coverage or live Google integration. Actual Google ledger remains **0/20, $0**;
no paid traffic enabled. Finish target coverage before using the existing
$0.25/root conservative envelope ($5 total). Original Boston baseline is also
still outstanding; no format or city-performance decision follows from mocks.

**Hardware/evidence.** Apple M2 / 8 GiB, actual ANGLE Metal Apple M2,
Chromium 149.0.7827.55; **not midrange**. Desktop 1280×800 DPR 1; separate
390×844 DPR 2 emulation on the same GPU, not a physical phone. Cold caches,
20 Mbps / 40 ms for production controls. Private `.local-living/evidence/`:
`production-startup-1798614075049` (raw traces, poses, screenshots, measurements),
`native-transport-1798614068005` (mock receipts/calibration/screenshot),
`cycle21-last-good-production.json`; cycle 19 pair evidence remains retained.
Build 4.02 s, lint and 38 tests passed.

**Gate remains unmet.** Recognition/detail/first pixels unmeasured; requested
1.5 s captures actually bracket 2.184–2.841 s. Startup tasks and historical
408 ms stall unresolved. No fixed-memory, unload, hidden-download, replacement
or baseline-parity pass. Require both city baselines, equivalent quantized
2/8 km LODs and measured elevation/alignment. Preserve coarse ≤1.5 s,
<10 MB ideally <2 MB, detail ≤5 s, worker decode, no attributable task >50 ms,
fixed memory/unload, zero hidden downloads and first pixels/FPS no worse than
either baseline. Owner review required before step 1.

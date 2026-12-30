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

**Cycle 20 production check.** Desktop/phone first draw 3295.5/3259.1 ms
(+136.5/+101.9 versus last GLB); FCP 2240/2188 ms; worker compute 13.7/14.6 ms;
moving rendered FPS 60.047/60.044. Max main tasks 239/215 ms; zero page errors.
Final JS heap 35.85/28.66 MB is not a bound. All 33/32 external attempts blocked.
Same geometry; initial isolated-render screenshots remain pixel-identical.
Single-sample changes establish no product regression. Product code is unchanged.

**New blocker measured.** The Google dispatcher passes local unit/browser tests:
fsynced reservations precede receipt, failures consume reservations, request 21,
redirects and other services block. Existing real ledger remains **0/20, $0**.
Conservative reservation: $0.25/root, $5 total. Published price observed:
[$6/1000 roots](https://developers.google.com/maps/billing-and-pricing/pricing);
[child tiles uncharged](https://developers.google.com/maps/documentation/tile/usage-and-billing).
However, 1 MB loopback calibration at 20 Mbps / 40 ms measured direct downloads
446.2/447.0 ms versus routed 19.9/17.2 ms. **Reject route.fetch for controlled
baseline timing: it bypasses throttling.** No paid sample taken. Next use
browser-native interception, retain cumulative reservations and prove redirects,
worker requests and all other services cannot escape before live use.

**Hardware/evidence.** Apple M2 / 8 GiB, actual ANGLE Metal Apple M2,
Chromium 149.0.7827.55; **not midrange**. Desktop 1280×800 DPR 1; separate
390×844 DPR 2 emulation on the same GPU, not a physical phone. Cold caches,
20 Mbps / 40 ms for production controls. Private `.local-living/evidence/`:
`production-startup-1798613874779` (raw traces, poses, screenshots, measurements),
`google-gate-1798613925331` (mock receipts/calibration/screenshot),
`geometry-1798613738334`, `cycle20-last-good-{geometry,production}.json`;
cycle 19 pair evidence remains retained. Four traces scanned with no sensitive
key/endpoint pattern matches. Build 4.13 s, lint and 38 tests passed.

**Gate remains unmet.** Recognition/detail/first pixels unmeasured; requested
1.5 s captures actually bracket 2.158–2.908 s. Startup tasks and historical
408 ms stall unresolved. No fixed-memory, unload, hidden-download, replacement
or baseline-parity pass. Require both city baselines, equivalent quantized
2/8 km LODs and measured elevation/alignment. Preserve coarse ≤1.5 s,
<10 MB ideally <2 MB, detail ≤5 s, worker decode, no attributable task >50 ms,
fixed memory/unload, zero hidden downloads and first pixels/FPS no worse than
either baseline. Owner review required before step 1.

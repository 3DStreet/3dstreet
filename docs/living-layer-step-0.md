# Living base: step 0 decision record

**CONTINUE — format decision pending; never step 1.** Standard 3D Tiles + GLB
remains the comparison default, not a measured tiled winner. Living includes
ground and buildings, refines without blank replacement frames, keeps runtime
facts out of saved scenes, and creates overrides only through deliberate edits.

**Fixture.** Municipal OBJ/I3S retired after inaccessible archives, per owner.
Pinned Overture 2.2.1 / `2026-12-16.0`, bounded 2 km: 3,286 buildings,
738 ground fragments, 100,516 triangles, 4,029 typed ranges. Both lossless
payloads use WGS84/ECEF scene coordinates, **assumed ellipsoidal zero** plus
relative heights/display offsets. No measured terrain, surveyed 1 m alignment,
quantized LODs or TilesRenderer plugins. [Reproduction/attribution](../scripts/living/README.md).

**New evidence: paired normal-app payload controls.** Fresh production-build
contexts retain editor UI and animation, fixed onboarding and quarter orbit at
navigation 6–11 s. Sequential GLB/LBT2 then LBT2/GLB; two samples per profile.
No scene saves, product changes or external traffic. This does not replace
original Boston or Google baselines. Values below are actual sample ranges.

| Measurement | Desktop GLB / LBT2 | Phone-sized GLB / LBT2 |
| --- | --- | --- |
| First geometry draw, navigation ms | 3159–3392 / 3611–3786 | 3157–3357 / 3625–3755 |
| Fetch → first draw, ms | 650–733 / 1085–1179 | 661–712 / 1073–1199 |
| Worker decode + normals, ms | 14.2–14.9 / 27.1–27.6 | 14.0–14.1 / 21.6–27.4 |
| Moving rendered FPS | 60.013–60.038 / 60.018–60.064 | 60.038–60.042 / 60.046–60.047 |
| Maximum main task, ms | 211–233 / 214–222 | 213–223 / 212–213 |

**Transfer/comparison.** GLB/LBT2 gzip bodies 1,099,548/2,265,391 B;
local resource transfers 6,804,581/7,969,335 B plus 10,029 B navigation.
Recognition bytes unknown. Paired LBT2 first-draw deltas +393/+452 ms desktop,
+398/+468 ms phone. Lossless LBT2 is slower here in both orders; this cannot
choose the quantized tiled format. FCP ranges 2188–2336 ms across all samples.
Two samples provide no statistical confidence or baseline parity. Reverse-pair
5/15 s screenshots pixel-identical; first-pair desktop differs in tooltip UI.

**Conditions/raw evidence.** Chromium 149.0.7827.55, actual ANGLE Metal Apple M2;
Apple M2 / 8 GiB host, **not midrange**. Desktop 1280×800 DPR 1; separate
390×844 DPR 2 emulation, same GPU, not a physical phone. Cold caches,
20 Mbps / 40 ms. Under `.local-living/evidence/`: `production-startup-`
`1798613461615`, `1798613500328`, `1798613549658`, `1798613588906` contain
raw traces/screenshots/poses/resources/heaps; `cycle19-production-pair{1,2}.json`
contains checked comparisons. Zero page errors; 32–35 external attempts blocked
per profile. Final JS heap 27.60–36.28 MB is not a fixed-memory bound.

**Failures.** First draw exceeds 1.5 s; recognition/detail/first pixels remain
unmeasured. GLB phone first sample has a 51 ms task overlapping first draw;
trace FireAnimationFrame 50.851 ms, precise cause unresolved. Startup tasks
and historical 408 ms stall remain open. Requested 1.5 s screenshots actually
span 2.161–3.043 s across runs; no exact early capture claimed. No fixed-memory,
unload, hidden-download, replacement or baseline-parity pass. Initial geometry
control is pixel-identical to cycle 18; normal GLB first draw changed by
+243/+10 ms desktop, +123/−77 ms phone. No product regression established.

**Next/gate.** Controlled original Boston and fully gated Google baselines;
equivalent quantized 2/8 km replacement LODs; measured elevation/alignment.
Keep coarse ≤1.5 s, <10 MB ideally <2 MB, detail ≤5 s, worker decode,
no attributable task >50 ms, fixed memory, unload, zero hidden downloads,
and first pixels/FPS no worse than either baseline. Google ledger 0/20 roots,
$0; traffic disabled until sole dispatch/spend gate is complete. Build 4.13 s,
lint and 34 tests passed. Owner review required before step 1.

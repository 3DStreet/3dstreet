# Living base: step 0 decision record

**CONTINUE — real 8 km controls measured; format decision pending.** Standard
3D Tiles + GLB remains the comparison default, not an approved winner. No step 1.
Living is one ground/building base; retain parents during refinement, keep runtime
facts out of saves, create overrides only through deliberate edits.

**New evidence.** Pinned Overture 2026-12-16.0 data extends the original bounds to
8 × 8 km: 44,817 building and 4,755 ground fragments, 1,082,604 triangles and
49,572 contiguous feature ranges. Both Float32 whole-mesh codecs decode to
identical geometry, materials and ranges. All nested 2 km IDs, versions, heights
and source records match. This is an 8 km control, **not an 8 km LOD result**.
Existing 2 km quantized parent/child payloads and delayed-retention proofs remain.

Production editor; fresh contexts, disabled caches, 20 Mbps/40 ms, worker decode.
Both 8 km formats use fixed camera [-24000,32000,24000], target origin, far 200000;
193 actual pose/projection samples match within profile. Full footprints are
visible in all four inspected geometry screenshots. The 2 km control retains its
previous camera; cross-scale FPS is not a matched-camera parity measurement.

| 8 km whole-mesh measurement (desktop / phone-sized) | GLB | LBT2 |
| --- | --- | --- |
| Layer-on/fetch → first draw callback | 5371 / 5449 ms | 9726 / 9744 ms |
| Navigation → first draw callback | 8099 / 7892 ms | 12433 / 12438 ms |
| Gzip payload bytes, excluding shell/worker/headers | 12,021,168 | 22,956,273 |
| Worker compute | 120 / 116 ms | 166 / 174 ms |
| Rendered FPS | 52.34 / 52.84 | 51.96 / 52.19 |
| Maximum active main-thread task | 177 / 188 ms | 165 / 181 ms |

**Budgets not passed.** Both whole-mesh controls exceed 10 MB and take over 5 s
just to draw. Attribution of main-thread tasks remains unresolved. FPS observation
windows differ because every run ends around navigation 15 s; single samples
cannot establish repeatability or format parity. Peak sampled performance heaps
are 114–121 MB; final CDP backing storage is approximately 84.44 MB. Different
heap APIs are retained separately. No 8 km unload or fixed-memory result yet.
First presented pixels, recognizable coverage and useful detail remain null;
draw callbacks and screenshot bounds do not substitute for them.

**Data limits.** 2,475 buildings use explicitly inferred 8 m heights; other heights
are source values, including implausibly short ones. Land/water union covers the
angular window; flat display offsets are not terrain. Surveyed alignment, vertical
datum, full topology and selectable identity remain unresolved. Initial building
query rounding differs from pinned bounds by at most 6e-14 degrees; exact canonical
clipping is retained, without claiming boundary completeness. MIT notices and
ODbL/provider attribution remain. Raw data stays private.

**Baselines/hardware.** Original Boston lacks bounded runnable original app/data
and verified common-camera access; failed routes were not retried or fixture
relabeled. Google owner-deferred, ledger **0/20, $0**; parity required before
approval. Actual check.cjs: Chromium 149.0.7827.55, ANGLE Metal Apple M2,
M2 / 8 GiB, **not midrange**. Desktop 1280×800 DPR1; separate phone-sized
390×844 DPR2 on the same GPU, not a physical phone. Unchanged 2 km whole GLB
navigation first draw 3313/3119 ms, **+141/−155 ms** versus cycle33; slower sample
retained, no causal regression claim. Product sources/dependencies unchanged.

**Evidence/next.** [Reproduction and local PR evidence](../scripts/living/README.md#cycle-34-real-8-km-production-controls).
Raw JSON, screenshots and traces remain under `.local-living/evidence`.
Build 4.35 s, lint, 19 benchmark and 21 geo/EPT tests pass; six traces scanned
without sensitive-pattern matches. Next: four clipped 4 km parents and 64 one-km
children from this fixture, equivalent quantized codecs and delayed replacement
in the existing production harness. Required baselines and remaining gates stay
open; owner review is required before implementation.

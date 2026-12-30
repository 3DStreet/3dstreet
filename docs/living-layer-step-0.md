# Living base: step 0 decision record

**CONTINUE — per-parent replacement measured; format approval pending.**
Standard 3D Tiles + GLB remains the comparison default, not an approved winner.
These benchmark payloads do not implement a TilesRenderer plugin. No step 1.
Living is one ground/building base; retain parents during refinement, keep runtime
facts out of saves, create overrides only through deliberate edits.

**Experiment.** Pinned Overture 2026-12-16.0 Boston fixture: four clipped 4 km
parents, 64 one-km children, equivalent integer GLB/LBT2 geometry and source
ranges. No acquisition or payload changes. Four fetch/decode operations in flight,
worker decode, child 3 delayed 2500 ms. Each parent now swaps independently once
its 16 children are ready and disposes its GPU resources. All 64 children are
still requested: this is not demand-limited residency. Disposed parent objects
remain referenced until the proof returns; no JavaScript-memory bound claimed.

Production editor, cold contexts/cache disabled, 20 Mbps/40 ms, fixed full-window
camera [-24000,32000,24000], target origin, far 200000. Actual GPU: ANGLE Metal
Apple M2, Chromium 149.0.7827.55; host M2 / 8 GiB, **not midrange**. Desktop
1280×800 DPR1; phone-sized 390×844 DPR2 on that GPU, not a physical phone.

| 8 km per-parent replacement (desktop / phone-sized) | GLB | LBT2 |
| --- | --- | --- |
| Layer-on → complete parent draw callback | 3297 / 3354 ms | 2333 / 2274 ms |
| Layer-on → all children draw callbacks | 7341 / 7301 ms | 6123 / 6062 ms |
| Parent gzip bytes | 6,928,169 | 4,509,846 |
| Total payload transfer, excluding shell/worker | 16,088,738 B | 12,681,148 B |
| Rendered FPS over active interval | 56.86 / 56.66 | 56.58 / 57.16 |
| Maximum active main-thread task | 146 / 149 ms | 145 / 142 ms |

**Gates remain unmet.** Both exceed 10 MB and callback timing budgets. First
presented pixels, recognizable coverage and useful detail remain unmeasured;
callbacks cannot substitute. All four region-coverage flags remain true in active
samples; 85/80 GLB and 77/75 LBT2 mixed-LOD samples. Parent 1 swaps before delayed
parent 0. LBT2 mixed screenshots show complete uncropped footprints; GLB delayed
and unload captures show retained geometry then removal. Region-gap corruption
is rejected by the checker. All unload to seven geometries with no payload starts
in the following second. Peak sampled heaps 195–197 MB, post-unload 184–196 MB;
fixed memory and task attribution unresolved. 515 camera samples match retained
whole controls. No first-pixel, FPS or city-baseline parity claim.

Against cycle35 full-window controls, parent callback deltas GLB −21/+36 ms,
LBT2 +21/−18 ms; all-child deltas −105/−397 and −123/−204 ms. Slower results
retained. Single observations, differing active durations and extra LBT2 mixed
captures prevent causal interpretation. Whole controls remain GLB 5363/5263 ms,
LBT2 9803/9766 ms to draw; equal five-second windows 52.34/52.53 and 52.65/52.42
FPS. These are fixture controls, never original Boston substitutes.

**Limits/baselines.** Coarse simplification, surveyed alignment/height accuracy,
vertical datum and full topology/seams remain open; 2,475 heights inferred.
MIT/ODbL attribution retained. Original Boston requires a bounded runnable original
app/data package including height/shore/metadata and verified common camera.
Its far preload/eviction behavior prevents a filtered visit being an equivalent
baseline; retired approaches not retried. Google deferred, ledger **0/20, $0**;
parity remains required before approval. Product sources/dependencies unchanged.

**Evidence/next.** [Reproduction and local PR evidence](../scripts/living/README.md#cycle-37-per-parent-replacement).
Raw JSON, screenshots and sanitized traces remain under `.local-living/evidence`.
Build 3.92 s, lint, 19 benchmark and 21 geo/EPT tests pass. Next: demand-limited
residency with explicit bounds and release of disposed parent references; retain
full-window controls and camera. Missing gates and owner review remain required.

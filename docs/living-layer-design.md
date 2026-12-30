# Living cities as a base map · step 0 proposal

**Decision pending measurements.** Start from 3DStreet main c6b93c43. PR #2320 demonstrated a transit overlay and an example scene. Neither supplies a streamed base. Reuse the existing source registry, geo-layer lifecycle, credits, geo-reference and TilesRenderer cache.

## Ownership and activation

The existing base-map picker gets one Living cities choice beside Google 3D Tiles and 2.5D OSM. Boston is automatic. Show supported display controls in the selected view’s settings. No second picker or imported UI.

Option A in geo-data-sources-design keeps the base row over street-geo.maps. Option B migrates bases to real layer entities and changes old saves, map readiness and editor consumers. Propose A for existing bases and a real geo-layer for Living only. A single effective-base resolver gives a visible, covered Living layer priority without rewriting street-geo. Route the base picker, readiness, terrain, credits and tools through it. Resolve coverage before switching. Keep the previous base until coarse ground and buildings are drawable, then suspend it completely. Living must also work from no base. Outside coverage keep the previous selection and explain why. Hidden or zero opacity cancels work. Test that no fallback requests run behind an active Living base. Get approval before any serialized schema change.

## Data and refinement

One registry entry points to a small versioned coverage manifest. Deduplicate places and intersect actual coverage polygons. Bake independently from licensed public sources with a common config-driven pipeline. Serve immutable URLs locally for tests, later from our own CORS-enabled storage with explicit approval. Record source snapshots, attribution and licenses per city. Boston’s [code](https://github.com/RealMithrandir/living-boston/blob/main/LICENSE) is MIT. Its [tile package](https://github.com/RealMithrandir/living-boston/blob/main/DATA_LICENSES.md) is ODbL 1.0. Preserve MIT notices, credit OSM, Overture, Living Boston and all used sources, and publish applicable data terms separately. Skip unclear inputs.

Invert each city's projection to WGS84 and use geo-reference.js through ECEF and local ENU. Resolve the vertical datum explicitly. Check surveyed or OSM control points across the extent within 1 m. Use tile-local buffers, worker decode and a bounded cache. Start with 4 km f/l ground and buildings, then 1 km m simplified buildings and g/b/t detail. Add a coarser root only if measured necessary. Unlike EPT's additive points, use replacement per covered cell, keeping parents until all required child surfaces are resident. Test delays, failures and eviction.

## Identity and edits

Preserve typed source IDs before geometry merging, with version, feature ranges and fragment mappings at every selectable LOD. Boston's building SELECT in bake.py omits id. Verify upstream extraction and municipal IDs too. Boston proper uses city models, so Overture IDs alone are insufficient. Never persist tile offsets. Hover and click use transient state. Edit atomically suppresses every copy and creates one ordinary editable object. Delete suppresses only. Reset reverses the override. Preserve user geometry and flag missing IDs after rebake. Test exact undo, copy and reload. Generate Street needs a provenance mask in merged ground, with replacement surface coverage. Defer tree edits.

## Experiment and gate

Bake identical Boston footprints at two scales with equivalent IDs, materials, geometry and compression. Compare LBT2 via a plugin against standard 3D Tiles with GLB. Prefer standard unless repeatable transfer or render regressions exceed measurement noise and matter to the budgets. Report raw deltas and uncertainty. Do not choose on file size alone.

Use production builds, fresh browser contexts, cold HTTP caches, 20 Mbps and 40 ms latency. Record hardware, GPU, viewport, browser, camera trace and raw screenshots. Compare Google, original Boston and both candidates from the same start and camera path. Distinguish first city pixels, recognizable coverage, bytes to recognition, nearby detail, FPS, long tasks and peak memory. No bulk requests to public demos. If camera control or billing prevents comparison, mark it blocked.

**Local browser controls measured; required city baselines and equivalent tiled comparison remain incomplete.** See [step 0 decision record](living-layer-step-0.md). Require complete evidence and owner review before step 1.

# Streets and geospatial components

[Back to the codebase guide](../../CLAUDE.md). Source paths start at the
repository root; bare filenames name modules within this subsystem.

**Curved streets (prototype):** assign a drawn polyline (shape) to a street via `managed-street.path` and the whole street bends along it — the PATH owns the curve controls (`shape.curveType`: linear default / smooth catmull-rom / arc fillets; the schema-less `street-path` role component reads them off the shape). One shared straight→curved mapping (`src/tested/street-path-utils.js`, unit-tested) bends surfaces (as `street-ribbon` geometry: segment, striping, rail, ground) and placements (clones/stencils/pedestrians remapped + tangent yaw); street-align lateral offsets and all straight-space layout code stay untouched. Entry point: [docs/curved-street-path.md](../curved-street-path.md).

**Generated clone slots and holes (#2011):** `street-generated-clones`, `-stencil`
and `-pedestrians` number their clones in creation order (`data-clone-index`),
stamp each with its straight-space placement (`data-clone-key`, `"x z"` before
any curve bending) and honor a `skip` array of placement holes left by
per-object detach — a layout change that no longer lands on a hole forgets
it; seeded draws must run before the slot counter so a hole never shifts the
clones after it (`src/tested/clone-slots.js`; doc:
[docs/per-object-detach.md](../per-object-detach.md)).

**Geospatial:** `street-geo`, `google-maps-aerial`, `tiled-basemap` (tiled 2D raster basemap on 3d-tiles-renderer; providers/keys via `src/tested/basemap-providers.js` + `config/.env.*`, MapTiler primary — #1962; legacy `mapbox2d` migrates to it at load), `osm-buildings` (2.5D extruded OSM buildings from the basemap provider's vector tiles — MapTiler `tiles/v3` building layer, decoded in `src/tested/vector-tile-buildings.js`; worker pipeline in `src/osm/`, load radius centered on the camera's look-at ground point; the Overpass fetch/cache modules there are no longer used by buildings but are kept for the phase-6 hydrator (#1930); worker code must never import `three`), `osm-streets` (#1930 demo path: streams decoded transportation way records near the camera, draws them as flat class-width ribbons above the ground — one merged vertex-colored mesh per tile from `src/tested/osm-street-ribbon.js`, tint/stacking in `src/tested/osm-street-style.js` — and powers **click-to-upgrade** — an empty-space editor click near a way offers "Generate Street" via `OsmUpgradeChip` (UI copy never says "upgrade", that word means the paid plan; the code keeps the LOD term) and highlights the stretch it would create, minting real `playable` managed streets: the stretch splits at junctions with other ways (`junctionsAlongStretch`/`splitStretchAtJunctions` in `src/tested/osm-street-import.js`), each piece one path-following street via the curved-street path shape (`stretchForWindow`; straight when a piece is a single chord), plus a `managed-intersection` per junction where ≥2 generated ends meet (proximity-reused by later generates; pathed streets connect to intersections as geometry-only arms) — cross-section from the way's Overpass tags when they arrive in time (`src/tested/osm-way-tags.js`: lanes/oneway/sidewalk/parking/cycleway/name exact where tagged, chip previews what it found), else class+subclass+oneway rules in `src/tested/osm-street-import.js`; roadmap: `docs/osm-street-lod.md`), `geojson`, `geo-flatten`

The base map components load on first use (#2314): `street-geo` imports
`src/aframe-components/map-tile-layers.js` before it creates a map layer, so
`google-maps-aerial`, `tiled-basemap`, `osm-buildings` and `osm-streets` are not
registered in a scene without a base map.

**2D source and failed tiles:** read `street-geo`'s provider and style through
`supportedBasemap` (`src/tested/basemap-providers.js`), never on their own: one
can be set without the other, and the map and the picker must agree.
`tiled-basemap` retries brief failures itself (`retryFailed`, with backoff, and
at once on tab return or reconnect); don't call `tiles.resetFailedTiles()`
there, it can throw. A tile the provider doesn't have (404) keeps its parent on
screen and is only asked for again on tab return or reconnect.

**Data layers (#2090):** overlay Geospatial Data Sources (first: Yelamu, SF
c. 1769) are `geo-layer` entities under `#reference-layers`, saved with the
scene; their meshes are rebuilt from the source. Registry
`src/tested/geo-data-sources.js` (descriptor → format adapter → kind
renderer); every vertex goes through `src/tested/geo-reference.js` (source CRS
→ lon/lat → the exact ellipsoid tangent frame Google 3D Tiles use, +X north,
+Z east). The SF 2023 lidar (#2263) is the `point-cloud` kind, streamed by
3d-tiles-renderer through `src/point-cloud/ept-plugin.js`; its worker must never
import `three`. Living Cities (`src/living/`, one source per city) is the one
kind with its own ground: it hides the base map, and placement and street
flattening use it.
`#reference-layers` now saves its non-autocreated children. Read
[docs/geo-data-layers.md](../geo-data-layers.md) before adding a source or a
layer kind, or changing how geo entities save.

**Base map row:** `street-geo` holds one base map (`maps`), shown as a fixed
row under Geospatial. `street-geo.mapVisible: false` (the row's eye) hides it
without losing the choice or its opacity. Read the state with `baseMapType` /
`baseMapOpacity` (`src/tested/base-map.js`), never `maps` and `opacity` alone:
a hidden map is drawn at opacity 0, where the layers stop downloading.

**Layer opacity (#1754):** `street-geo.opacity` (percent) fans out to every
map layer as a 0–1 fraction. Each layer keeps its stock materials, flips
`transparent` only below 1, keeps depth writes on (a translucent layer still
occludes itself) and, while translucent, moves its meshes to the reference
overlay `renderOrder` so they blend over Gaussian splats instead of hiding
them. Apply opacity through `applyReferenceLayerOpacity` /
`referenceLayerRenderOrder` in `src/tested/transparent-layering.js` (read its
header first), never by hand-setting `transparent`/`opacity` on tile
materials.

**Terrain flattening (#1476):** any number of entities may carry `geo-flatten` (`mode: mesh` = flatten onto the entity's own mesh, for simple primitives; `mode: auto` = invisible footprint proxy plane at local y=0, for complex subtrees). A scene-level `geo-flatten` registry system feeds `google-maps-aerial`, which reconciles shapes in tick with per-entry matrix-change detection and a 150ms throttle (every shape update re-flattens all active tiles on CPU). Managed streets auto-attach `geo-flatten` (mode: auto) in init — same pattern as `street-align`/`street-ground` — so streets flatten terrain under their footprint by default. A closed drawn shape (`shape`) can carry it too (Add Component → Flatten Terrain, offered only when closed): whatever the mode, geo-flatten then flattens onto an off-graph polygon built from the shape's ring (`shape.getFlattenRing()` + `flattenRingVersion`, the same interior as its fill and area, at the first ring point's height) — never the outline tubes (mesh mode's first mesh) nor the bounding rectangle (auto); an open or self-crossing shape flattens nothing. `street-geo.enableFlattening` (default true) is the master gate; the legacy single-shape `street-geo.flatteningShape` reference is migrated to a `geo-flatten` component at load (`migrateLegacyFlatteningShape` in `src/json-utils_1.1.js`). Never raycast a street's real meshes for flattening — slow, and terrain would snap to the tops of vehicles/trees.

**Prior art:** external pipelines that compile open data into streamable city layers (procedural-tokyo, zoningviz, strassenraumkarte, ...) are summarized, pinned to the commit read, in a separate repo, [kfarr/3d-geospatial-prior-art](https://github.com/kfarr/3d-geospatial-prior-art) (moved out of `docs/prior-art/`). Check it before designing a new data pipeline, tile layer, lane or building heuristic; add new entries there, not in this repo.

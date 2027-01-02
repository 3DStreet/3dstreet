# Geospatial data layers

[Back to the codebase guide](../CLAUDE.md) · related:
[streets and geospatial guidance](agent-context/streets-and-geospatial.md),
[prior art](https://github.com/kfarr/3d-geospatial-prior-art),
[design proposal: catalog, discovery, streaming](geo-data-sources-design.md),
[#2090 context tile layers](https://github.com/3DStreet/3dstreet/issues/2090)

A **data layer** draws one Geospatial Data Source (an open dataset with a
known location, such as a historical terrain reconstruction, parcels or
zoning) over the scene's base map. The first source is Yelamu, San Francisco
around 1769 ([Yelamu](https://github.com/ThomasParas/yelamu)). This is a first slice of #2090:
the registry, the georeferencing path, and the layer entity, with these layer
kinds: `terrain-grid` (Yelamu), `point-cloud` (the 2023 San Francisco lidar
survey, #2263), `street-heat` (Bike Bureau reports, #2266), `bike-lanes` and
`street-photos` (Mapillary, #2103, prototype), and the `living` kind for
[Living Cities](#living-cities).

An image the user pins to the map is a [plan layer](plan-layers.md): listed
beside these, but not a registry source.

## The model

```
#reference-layers   street-geo = base map + origin (lat, lon, heights)
 ├─ (autocreated)   Google 3D Tiles / 2D tiles / 2.5D OSM, built by street-geo
 └─ a-entity        geo-layer="source: yelamu-1769; opacity: 70"   ← saved
     └─ mesh        built from the source, never saved
```

- **One base map, any number of overlays.** `street-geo.maps` still picks the
  single base map. Each data layer is its own entity with its own opacity,
  so an overlay cross-fades against the base map (1769 vs today).
- **Intent in scenes, facts in sources.** A scene saves the layer entity
  (source id, opacity, radius, feature toggles). The data is fetched from the
  source's pinned URL at load and never serialized.

## Pieces

| Piece                 | File                                                      | Role                                                                                                                                                                                                                 |
| --------------------- | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Registry              | `src/tested/geo-data-sources.js`                          | One descriptor per source: kind, format, pinned `baseUrl` + `version`, CRS, vertical datum, coverage box, license, attribution, confidence, caveat, opt-in features. `sourcesForLocation` lists what covers a scene. |
| Georeferencing        | `src/tested/geo-reference.js`                             | CRS → lon/lat (EPSG:4326, 3857, UTM 326zz/327zz) → the scene frame, per vertex.                                                                                                                                      |
| Kind model + adapters | `src/tested/terrain-grid.js`                              | The normalized `TerrainGrid`, the format adapter per source format (`yelamu-real-city@1`), windows, vertical anchoring, mesh/texture/ribbon builders. Pure, unit-tested.                                             |
| Kind renderer         | `src/aframe-components/geo-layer-terrain-grid.js`         | Fetch + cache a source, build three meshes for an origin.                                                                                                                                                            |
| Layer entity          | `src/aframe-components/geo-layer.js`                      | The component: finds the origin on the parent's `street-geo`, rebuilds on origin or setting changes, opacity, credits, load indicator.                                                                               |
| UI: finding           | `src/editor/components/elements/GeoDataLayersSection.jsx` | Geospatial panel → Data Layers: one switch per source covering the location (or already in the scene); the name of an added one selects it.                                                                          |
| UI: scene graph       | `src/editor/components/scenegraph/WorldRow.jsx`           | The Geospatial row expands to the scene's data layers, each with an eye. No drag, rename or context menu.                                                                                                            |
| UI: properties        | `src/editor/components/elements/GeoLayerSidebar.jsx`      | A selected layer's opacity, the settings of its kind (`KIND_SETTINGS`), About this source, Advanced.                                                                                                                 |

A source resolves in three swappable steps:
**descriptor → format adapter → kind renderer.** A second terrain source in
another format (a Cloud-Optimized GeoTIFF, terrain-RGB tiles) needs only an
adapter; a parcel or zoning source needs a new kind.

## Georeferencing

The scene frame is the plane tangent to the WGS84 ellipsoid at the street-geo
origin, **+X north, +Y up, +Z east**, with y = 0 at the origin's ellipsoidal
height: what `google-maps-aerial` builds with ReorientationPlugin (azimuth
90°) and its `-ellipsoidalHeight` offset. `createSceneFrame` reproduces it
with doubles (ECEF → ENU), including earth curvature, so a layer needs no
tiles to be loaded.

Every vertex goes source CRS → lon/lat → scene. A projected grid is not the
scene frame: in UTM 10N over San Francisco grid north is about 0.35° off true
north, which is 6 m of drift 1 km out, and a single rotation of the layer
cannot remove it.

**Heights** (#2090 leaves the long-term choice open). A terrain layer is
inherently absolute, so `resolveVerticalAnchor` picks:

- `geo` (street-geo activated, `ellipsoidalHeight` known): orthometric source
  heights + the origin's geoid undulation → ellipsoidal → scene. Unchanged
  ground meets the Google tiles; the origin's undulation is used for the whole
  window (it varies by centimetres to decimetres over a few km).
- `self` (no elevation yet): the source's own ground at the origin goes to
  y = 0, like a flat scene.

The 2D/2.5D OSM layers use a Mercator-conformal approximation
(`latLonToLocal`, osm-street-import.js) instead; the two agree to well under
a metre within a couple of kilometres. New layers should use
geo-reference.js.

## Street heat (#2266)

`bike-bureau-reports` draws where people reported vehicles parked in bike lanes,
from [Bike Bureau](https://loudbicycle.com/bb)'s CSV export: one row per
piece of street with counts for all time and the last year, month and week, and
the piece's shape as WKT
([columns](https://loudbicycle.com/bb/heat-data/export/README.txt)). There is
one file per piece length; each covers the whole world in about 700 KB, so it is
fetched whole and cut to `radius`.

- **Code:** model, format adapter and strip geometry in
  `src/tested/street-heat.js` (pure, unit-tested); renderer in
  `src/aframe-components/geo-layer-street-heat.js`. Another source of counts along
  streets (crashes, say) needs a descriptor and a format adapter.
- **Drawing:** 8 m wide raised strips with darker sides, one mesh and colour per
  tier (1, 2, 5 and 10 reports on 25 m, the colours of Bike Bureau's own map).
  `height` is how far the top tier sticks up; the others are lower in proportion.
  Consecutive pieces in one tier are joined. A report that matched no street is a
  dot.
- **`period`** picks the count; the tiers apply to it.
- **`pieceLength`** (25 to 400 m, default 100) picks the file. Short pieces look
  like scattered dots from above. Tier thresholds grow with the square root of the
  length, as on Bike Bureau's map. Pieces with no reports are not in the files, so
  long pieces can't be made by joining short ones.
- **Live, not pinned:** the file is rebuilt daily at a fixed URL, so the
  descriptor says `live: true` and a saved scene shows current data.
- **Worldwide coverage:** reports can come from anywhere, so the source is offered
  everywhere, and its panel says when there is nothing near the scene.
- **Heights:** the source has none. On flat scenes and 2D base maps, strips start
  0.3 m above y = 0. On Google 3D Tiles they follow the ground: each time tiles
  finish streaming in, the layer reads the surface under its strips (4 km around the
  camera) from the tiles' triangles, a few milliseconds per frame. That surface
  includes trees and trucks, so `roadProfile` lowers any point that a 20% grade
  could not reach from its neighbours. Overpasses and long rows of trees can still
  lift a strip.

## Bike lanes

`bike-bureau-lanes` draws bike lanes in over 100 cities, coloured by how well they
are protected (painted, protected, separated), from the per-city OpenStreetMap
extracts behind Bike Bureau's own map. Only cities within `radius` are fetched.

- **Code:** model, format adapter and line joining in `src/tested/bike-lanes.js`;
  renderer in `src/aframe-components/geo-layer-bike-lanes.js`. Strip geometry and
  ground following are shared with `street-heat` (`src/tested/street-strips.js`,
  `src/aframe-components/street-strip-meshes.js`).
- **Under the reports:** strips are wider (20 m, against 8 m) and only a 1 m curb,
  so `street-heat` is on top whatever order the layers were added in.
- **Sharrows** (`shared`) are in the files but not drawn: they are not lanes.
- **`legend`** on the descriptor lists the colours for the layer's panel.

## Point clouds (#2263)

`usgs-lidar-sf-2023` streams the USGS survey `CA_SanFrancisco_1_B23` (13
billion points) from its public bucket as
[Entwine Point Tiles](https://entwine.io/entwine-point-tile.html), an octree of
small LAZ files. Nothing is hosted or preprocessed by us.

**3d-tiles-renderer does the streaming**, as it does for Google 3D Tiles: which
nodes the camera needs, download order, the cache and unloading, and drawing
(`PointCloudEffectsPlugin`: each point sized by the finest node loaded around
it). It cannot read EPT or LAZ, so we add:

| File                                              | Role                                                                                                                                         |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/point-cloud/ept-plugin.js`                   | `EptPlugin`, modeled on the library's `PotreePlugin`: presents the octree as an additive tileset whose geometric error is the point spacing. |
| `src/point-cloud/ept.worker.js`, `ept-decoder.js` | Decode one node per request off the main thread (laz-perf, WASM). The worker must never import `three`.                                      |
| `src/tested/ept.js`                               | The format and the maths: hierarchy files, node boxes, LAZ decode and reprojection, colours. Pure, unit-tested.                              |
| `src/aframe-components/geo-layer-point-cloud.js`  | The layer kind: renderer setup, settings, vertical anchor.                                                                                   |

- **`detail`** (`POINT_CLOUD_DETAIL`) is a quality target, not a point count: load
  until points are at most 10, 6 or 3 px apart on screen, keeping at most 60, 120
  or 300 MB in memory. At medium, a street-level view of the Ferry Building is
  2.7 million points and a 28 MB download at 1280 × 800.
- **Its own cache and parse queue.** Renderers share the library's defaults, so
  a limit set on those would also apply to Google 3D Tiles.
- **Tiles are added as soon as a hierarchy file lists them**, several levels at
  once. `PotreePlugin` waits for each parent to load, which costs a round trip
  per level.
- **Node boxes are converted one by one.** The scene is not an affine image of
  Web Mercator; across the city a single transform is off by metres.
- **Code loads on demand too.** Each layer kind is its own chunk
  (`GEO_LAYER_KINDS` in `geo-layer.js`), fetched when a scene first has one.
- **Hidden or at opacity 0**, a layer does not download.
- **Nothing is saved with the scene** but the source id and settings. A reload
  fetches again, from the browser's HTTP cache where it kept the files.
- **Colour:** the survey has no RGB. `colorBy` is height above the origin's
  ground, laser intensity or class.
- **Classes are thin:** the nodes sampled hold only ground, water, bridge deck,
  noise, ignored ground and _unclassified_; buildings and trees are all
  unclassified, so they cannot be told apart by class.
- **Noise** (classes 7 and 18) and withheld points are dropped.
- **Heights** are orthometric metres: 2.95 m at the Ferry Building, and Mt
  Davidson's top at its published 283 m. They use the same `geo` / `self`
  anchors as terrain; `self` takes the ground point nearest the origin.

- **Datum:** US surveys are in NAD83 and Google 3D Tiles in WGS84, 1 to 2 m apart.
  `nad83ToWgs84Offset` moves the layer sideways by the difference. Only
  surveys with ellipsoidal heights get the vertical part too: street-geo's EGM96
  geoid height already absorbs most of it for the rest.
- **Largest dot:** `MAX_POINT_PX` at point size 1. The library's own limit (50)
  let the points next to a street-level camera hide the view.

### The other USGS surveys

2,217 of the 2,287 surveys in the [USGS index](https://usgs.entwine.io/) are
offered the same way, wherever a scene is inside a survey's outline, newest first.

- **Too many for the registry.** `src/usgs-lidar-index.json` (about 350 KB
  compressed) lists their names, point counts and outlines, and
  `src/usgs-lidar-sources.js` registers each as a data source. It is a chunk of
  its own, fetched when the Geospatial panel opens or a scene has such a survey.
  Until then `getDataSource` does not know their ids: check `isUnloadedSurvey`.
- **Ids** are `usgs-lidar-` and the survey's name in lowercase. Scenes save them,
  so don't change `surveyId`.
- **Heights differ, and nothing in the files says so.** `npm run geo:usgs-lidar`
  builds the index and measures them: it compares each survey's ground points
  with public terrain tiles. Most are metres above sea level. 53 match NOAA's geoid
  offset, so they are ellipsoidal (`ellipsoidalHeights`: no geoid is added).
  70 are left out, and the script prints why: in feet, misplaced, no
  classified ground to check, or heights that don't match the terrain.
- **To update,** run the script again (about 2 minutes, a few GB) and review the
  diff: one survey per line. Never drop a survey that scenes may already use.
- **San Francisco 2023** keeps its own registry entry, and the index skips it.

## Living Cities

Detailed 3D models of whole cities (terrain, buildings, streets, trees, water)
made by a community with one shared format. Code in `src/living/`, loaded with
the first city. Beta.

- **One source per city**, `living-<slug>`, made by `livingCitySource` from the
  catalog in `src/living/cities.js`. A city is offered only inside its own
  ground coverage, and only in a build that has an address for the files:
  `LIVING_CITIES_HOST`, empty until they are published. Getting the files,
  running them locally and adding a city:
  [living-city-releases.md](living-city-releases.md).
- **It replaces the base map** (`coversBaseMap`): it has its own ground, so
  turning it on also hides the base map, and removing it shows the map again,
  each as one undo step. `street-geo.maps` is never changed.
- **It is ground to place on.** Placement and gizmos cast rays at its
  terrain (hits marked `livingGround`), and streets with terrain flattening cut it. Anything that must
  know "is this a city?" uses `isLivingCity` in `dataLayers.js`, never a source
  id. Flattening shapes, bike lanes and street heat follow Google 3D Tiles only.
- **Heights:** the scene's elevation above sea level places the city. When a
  scene has none, it samples the city's own ground at the pin.
- **Tiles that fail** are asked for twice more, then the city shows without
  them. If nothing arrives the layer reports an error and its panel offers
  another try. Do not use `tiles.resetFailedTiles()`; it throws on tiles that
  were never visited.
- **Display options** (`citySettings`) are kept per device, not in the scene.

## Why each layer is an entity

The first draft used multi-instance components on `#reference-layers`
(`geo-layer__yelamu-1769`). The case for each side:

**Components on the street-geo entity**

- A layer has no pose of its own; geography places it. A component cannot be
  moved by accident.
- One instance per source falls out of the name.
- No change to how `#reference-layers` saves.

**An entity per layer** (chosen)

- A data layer has its own identity and lifecycle: users show, hide, select,
  rename, reorder and delete it. The scene graph, properties panel, undo,
  copy, save and the AI tools already do all of that for entities, and a
  component gets none of it without new UI.
- #2090's per-layer state belongs to the layer: skips of features detached by
  source ID, and detached entities pointing back at their layer. That is
  entity-shaped data ("skips live on the layer entity").
- Draw and list order is child order.
- The "no pose" argument is answered by the existing capability system, not
  by the choice of container: the `geo-layer` transform kind
  (`src/tested/transform-kinds.js`) declares no-scale, yaw-only and
  no-reparent at the command layer, and `data-no-transform` hides the gizmo
  and transform rows.

So the UI is not choosing the data model. A data layer is a thing with an
identity, and in A-Frame and 3DStreet the unit of identity is an entity.

**Costs we took on:**

- `#reference-layers` now saves its children (`getElementData`). Everything
  street-geo builds is `autocreated` and still skipped. `newScene` removes
  data layers from the reused entity.
- The command layer has no "never translate" marker, so a scripted
  `entityupdate` of `position` would move a layer. Nothing in the UI offers
  one. A fourth marker (or a "pinned" kind flag) is a follow-up.
- A layer has one place and no second copy: duplicate, copy and cut are
  refused (`isDataLayer` in `src/editor/lib/geo/dataLayers.js`), and removing one
  selects Geospatial rather than a generated map sibling.

## Display and credits

- Unlit (the source's shade is baked in), shadow-receiving via `flat-shadow`
  like 3D Tiles. Opacity through `applyReferenceLayerOpacity`, so a
  translucent layer moves to the reference-overlay `renderOrder` band and
  blends over splats. The layer reports its opacity (`setReferenceOpacity`) each
  tick, so shape fills above it are repainted over it. Opacity 0 skips the draw
  on the layer's own inner group; the entity's `visible` remains the user's hide
  toggle.
- Selecting a layer behaves like selecting the base map: no orbiting about it, no
  framing, no selection box. Its origin is only the scene's (`isBackdrop` in
  `src/editor/lib/geo/dataLayers.js`).
- Credits: every built layer adds its source's short `credit` (linked; the full
  attribution and caveat are its tooltip) to `#geo-layer-credits`, after the base
  map's in one line. Google's policy wants its credit complete and apart from others.
- Load state: `stream-active` / `stream-idle` with `kind: 'geo-layer'` feed
  the asset-load indicators.

## Street photos (`street-photos`, prototype)

Mapillary's photos around the scene as cameras in the editor: hover a marker
for its picture, click it to look from where it was taken, with the photo,
date, author and an overlay slider in the layer's panel.

- **Code:** `src/tested/street-photos.js` (poses, lens, thinning, stepping; pure),
  `src/aframe-components/geo-layer-street-photos.js` (`load` / `build`, finding and
  placing photos), `src/editor/lib/geo/streetPhotoMarkers.js` (markers, picking,
  overlay), `src/editor/components/elements/StreetPhotos.jsx` (hover card, panel,
  arrows), `src/editor/lib/mcp/streetPhotoTools.js` (agent tools,
  [WebMCP](webmcp.md#street-photos-2103)).
- **Another provider** (Google Street View, a user's own photos) needs a
  descriptor and an entry in `src/aframe-components/street-photo-providers.js`,
  the only file that calls a provider's API. The layer, panel and agent tools then
  work with it. `parsePhoto` reads OpenSfM's camera model: a provider with
  another one converts to it.
- **Editor only.** `build` returns an empty object with the photos in
  `userData.photos`; the markers live in `inspector.sceneHelpers`, which
  captures hide. The kind is `editorOnly`: the viewer never runs the search, and
  the layer loads when the editor opens.
- **A live API.** The descriptor has `live: true` (not pinned) and
  `requiresToken`: without `MAPILLARY_ACCESS_TOKEN` in `config/.env.*` the
  source is not offered.
- **Never save picture URLs:** they are signed and expire. They are fetched
  per photo, by id.
- **Where:** around the scene's location, or around where the user looks after
  _Search this area_ in the layer's panel (`geo-layer`'s `searchAround`; not
  saved). Stepping past the edge of a search searches again around the photo one
  is at. Agents pass a `center`. Loading by tile as the camera moves is a follow-up.
- **Search:** at most 250 m, 360° photos left out, four boxes of up to 500
  photos in parallel, then thinned to the best per 4 m cell and 45° of
  heading, 400 at most.
- **Pose:** `computed_rotation` is OpenSfM's world → camera axis-angle; its
  heading equals `computed_compass_angle` exactly. The API serves pictures
  upright, so quarter turns of roll are taken out. The overlay undoes the lens
  distortion (`camera_parameters`: focal, k1, k2).
- **Height:** `computed_altitude` is above sea level, so it goes through the
  origin's geoid undulation. Some are metres off: one that disagrees with the
  median within 30 m is replaced by it (`steadyAltitudes`). Every photo found
  counts for that, not only the shown ones, and the result is kept for the
  session, so the layer and the agent tools give a photo one height. Without a
  scene elevation, y = 0 is the ground under the photos nearest the origin,
  wherever one searches (`groundAltitude`).
- **Logo:** the descriptor's `logo` shows in the panel's About this source, linked
  to their homepage (their terms, section 11). The footer credit is text, like
  every other source's.
- **Stepping:** while the view is a photo's, arrows on the road and the up and down
  keys go to the nearest shown photo 3 to 25 m ahead or behind that looks about the
  same way, on the same drive (`sequence`) unless another is 10 m nearer
  (`photoAhead`). No arrow means no photo there. No turning at intersections yet.
- **Tokens:** development and production each have their own Mapillary application.
- **Not yet:** 360° photos.

## Adding a source

1. Add a descriptor to `GEO_DATA_SOURCES`; the registry test validates every
   field. Pin `baseUrl` to an immutable version (a commit, a dated archive)
   and put the `version` in it, or mark a source of current data `live: true`.
   The host must send CORS headers.
   `homepage` and `dataUrl` are pages people open from the panels (More info,
   Source data).
2. Give it an `icon` of its own, in `src/editor/lib/geo/dataLayerIcons.jsx`. The
   Geospatial icon is for the Geospatial row only.
3. If the format is new, add an adapter to `TERRAIN_GRID_FORMATS` (or a new
   kind with its own model and renderer in `GEO_LAYER_KINDS`).
4. Record the license and attribution as published, and a short `credit` that
   still names everyone the license requires; mark anything that needs
   consent (cultural sites) in `optInFeatures` and do not read it by default.
5. Add a note to the prior-art repo if the source has its own pipeline worth
   learning from.

## Follow-ups

- **Point clouds:** eye-dome lighting (`edlStrength`, built into the library's
  plugin, at the cost of a second pass); offering
  `EptPlugin` upstream.
- **Parcels / zoning kind** (#1784): vector polygons, picking, the PMTiles
  container from #2090; custom sources from a URL (GeoJSON, PMTiles, COG,
  ArcGIS FeatureServer) behind the same descriptor shape.
- A "pinned" transform marker.
- **Own hosting for Yelamu's files**: jsDelivr rate-limits (design proposal).
- **Pro gating and activation**: the Data Layers section shows once
  geospatial is activated (same gate as the map controls); whether some
  sources are Pro-only is open in #2090.
- **Tiling large sources** rather than one archive; IndexedDB caching.
- **Geoid model** per vertex if a source spans enough area to need it.
- **AI tools**: `entityCreate` with a `geo-layer` component works today;
  a `listDataSources` read tool would let an agent discover sources.

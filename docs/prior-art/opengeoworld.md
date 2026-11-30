# OpenGeoWorld (perezjoan/opengeoworld)

[Prior-art index](README.md)

- **Repo:** https://github.com/perezjoan/opengeoworld (Urban Geo Analytics).
  Live at https://urbangeoanalytics.com/opengeoworld/.
- **Read at:** `2c42aa2` (v1.0.1, 2026-11-25), three commits since the first
  public release that same day. No pull requests or other branches when we
  read it. We read the README, the changelog and the whole 3-step web app
  (`apps/web/src/`, about 4,100 lines of plain ES modules): `roofs.js`,
  `roads.js`, `mesh.js` (bridge decks, terrain and quays, buildings, trees),
  `vectortiles.js`, `data.js`, `facades.js`, `nature.js`, `export.js` and the
  export code in `app.js`. We skimmed the file list of the walkable world
  (`apps/world`, Next.js on the awe engine) and `packages/engine`. We did not
  run the app or its tests.
- **License:** **MIT** (`LICENSE`), copyright Urban Geo Analytics and
  contributors, plus oncyber for the awe engine it is based on. That is the
  clearest license in this folder: MIT code can be adapted into AGPL-3.0
  3DStreet code, provided we keep the copyright and permission notice with
  what we take. The README says the generated photo-facade library in
  `apps/web/assets/facades/` is "released with the repo, no attribution
  needed". Its data comes from IGN (Etalab 2.0), OSM (ODbL), USGS (public
  domain) and others; the attribution goes into every export.
- **Shape:** no server and no API key. The web app has no build step (three.js
  and MapLibre come from `vendor/`); the world app is a static Next.js export.
  Everything is built in the visitor's browser and handed between the two
  pages through IndexedDB.

## What it is

Pick a point anywhere on Earth and a radius (100 m to 1 km). The browser
queries about ten open-data services in parallel, builds a city as three.js
meshes in a local metric frame, previews it, and opens it in a walkable or
flyable game world (Rapier physics, a VRM avatar, a drone). A 300 m radius in
central Paris (about 500 buildings) builds in 4 to 6 s; 1 km (about 5,700
buildings) in about 8 s.

It is the cleanest small example we have read of **open data → one textured
GLB**, and the parts are separate pure-ish functions rather than an engine:

```
fetchers (per source, best-first with fallback)  →  plain records in lat/lon  →  buildModel()  →  THREE.Group  →  GLTFExporter (GLB)
data.js, vectortiles.js                              { outer, holes, height,      mesh.js          (named meshes,    + GeoJSON, 3D Tiles
                                                       roofShape, roofRise, … }                    userData)
```

- **Sources, best first per layer.** France gets IGN BD TOPO buildings
  (measured eaves heights and roof rises) and roads (measured carriageway
  width, lane count), plus RGE ALTI 1 m terrain. Elsewhere: OpenFreeMap vector
  tiles (OpenMapTiles schema, z14, decoded by a hand-written protobuf reader in
  `vectortiles.js`), USGS 3DEP or GSI terrain where available, else AWS
  Terrarium tiles. Imagery takes the sharpest national orthophoto that answers
  and isn't blank (`looksEmpty`), then Esri, then Sentinel-2. Overpass is used
  only for things the tiles lack (street trees, roof shapes as an option),
  raced across five servers with a short timeout. The build doesn't wait for
  it: trees are added in a quick re-mesh when they arrive.
- **One frame for everything:** glTF Y-up, X east, −Z north, metres, origin at
  the picked point on the ground. The GLB root's `extras` carry `origin`
  (lat/lon), `origin_alt_m`, `altitude_datum`, `attribution` and
  `provenance`.
- **Meshes are merged by material and named by layer** (`walls`, `roofs`,
  `roads`, `sidewalks`, `railways`, `trees`, `trees-generated`, `water`). A
  layer toggle hides meshes, and `GLTFExporter` with `onlyVisible` leaves the
  hidden ones out of the file, so the export always matches what's on screen.

## The algorithms worth reusing

### Pitched roofs as the lower envelope of planes (`roofs.js`, 144 lines)

The roof is `height(p) = eaves + min_k f_k(p)`, where each `f_k` is a linear
function over the footprint, one per roof face:

- flat: no planes; skillion: 1; gabled: 2 (the long sides of the minimum-area
  oriented bounding box);
- hipped: one plane per edge for a convex footprint, else the four sides of
  the oriented box; pyramidal, dome and mansard all fall back to hipped.

Each face's polygon is the footprint clipped by the half-planes where its plane
is the lowest (`f_k − f_j ≤ 0` for every other `j`), so faces are exact convex
clips with crisp ridges and no straight-skeleton code. Hipped slopes start at
unit slope and are scaled so the highest face vertex sits at the wanted rise.
**Walls take their top from the same function:** `wallTop(p0, p1)` returns the
piecewise-linear roof height along a wall, with breakpoints where two planes
cross. That gives real triangular gable ends for free.

The guard rails matter as much as the maths:

- footprints with holes are flat;
- a footprint whose oriented box is under 3 m wide is flat;
- a non-convex footprint is flat unless it fills over 80% of its oriented box
  (55% for houses, so L-shapes still get a roof);
- the rise is capped at 0.7 × width and 12 m;
- `auto` means gabled when the box is 1.8 × longer than wide, else hipped;
- shape known but height unknown means a rise of `min(4, 0.35 × width)`.

Roof UVs run down the slope (`v` along the plane's gradient, stretched by
`sqrt(1 + g²)`), so tile rows and zinc seams follow the eaves.

### Roads draped on the terrain mesh (`roads.js`)

- **Resample** every centreline at 2.5 m, just below the ~3 m terrain cell
  size, because a straight OSM segment can cut through a hill.
- **Ribbons** are offsets from the centreline along averaged, miter-clamped
  normals. The carriageway, each sidewalk and each rail bed are separate
  ribbons between two offsets. Ribbons wider than 3.5 m get inner rows so
  they bend with the ground.
- **Height comes from the terrain mesh's own triangles** (`terrain.heightAt`,
  not the raw DEM), sampled at each ribbon edge point, so a wide road on a
  slope tilts with it.
- **A fixed stacking ladder settles overlaps:** carriageway +0.16 m,
  sidewalk +0.11 m, rail ballast +0.22 m, tram +0.19 m. The carriageway wins
  where streets cross. After the roads are laid, `terrain.sink(onRoad, 0.3)`
  lowers terrain vertices under every road corridor by 0.3 m, so no ground
  triangle pokes through.
- **Sidewalks are inferred.** IGN roads flagged `urbain` get sidewalks on both
  sides; each one-way half of a dual carriageway gets a sidewalk on its outer
  side only. On OSM, `sidewalk=*` decides, else primary to residential classes
  default to both sides. Width is a constant 2.2 m, with the curb drawn into
  the texture at the street edge (`v ≈ 1`).
- **Width:** measured (IGN `largeur_de_chaussee`), else OSM `width`, else
  `lanes × 3.2 m`, else a per-class table (motorway 14 m … residential 6 m,
  footway 2 m). Every road records whether its width was measured.

### Bridges and ramps as a small graph solve (`mesh.js` `assignBridgeDecks`)

Bridge pieces are joined at shared ends (1.5 m snap) into networks. An end
that meets ordinary streets is fixed at the higher of the ground there and the
ground 25 m into those streets, because the elevation model shows the river
under the bridge. Near water, the upper quartile of the land 15–25 m around is
used too. The free ends (pieces cut mid-river at commune boundaries) iterate
to the length-weighted average of their neighbours, so the deck runs straight
from bank to bank. Streets meeting a bridge get a `ramp` and descend from the
deck at no more than 12%. The water level under a bridge is clamped to 3.5 m
below the deck. The README says that roads overlap at junctions, which this
solve doesn't address.

### Terrain cut into quay walls (`buildTerrain`)

The terrain is a regular grid (128 cells by default). Cells crossed by a water
edge are cut marching-squares style at bisected crossing points into a land
part and a carved bed, joined by a vertical wall mesh. Walls are never cut
across a road corridor or a steep road stretch (over 1.5 m in 20 m), so ramps
down to lower quays keep their slope.

### Provenance on every value

Every layer and every exported feature says whether it is **measured**,
**mapped**, **estimated** or **generated** (`height_from`, `roof_from`,
`width_from`, `position_from`, …). The same summary goes into the GLB's
`extras.provenance` and the build report. A building with the
OpenMapTiles placeholder height (5 m, no min height) is marked as estimated.
Generated details (facade photos, guessed house roofs, trees planted in parks,
sidewalks, markings) each have a toggle and drop out of the exports.

### Smaller heuristics

- **House detection** (`chooseStyle`): OSM house types; or a free-standing
  `building=yes|residential` of at most 2 floors, ≤ 9 m and 30–220 m²; or a
  small garage or shed. `touchingBuildings` marks attached buildings, which
  stay flat-roofed townhouses.
- **Heritage without a building type:** a vector-tile building containing a
  `place_of_worship`, `castle` or `monument` POI is heritage, and the flag
  spreads to touching parts within about 55 m (church towers and apses).
- **Facades:** whole bays per wall segment (stretched slightly so a window
  never splits at a corner). The floor height comes from the real floor count,
  clamped to 2.6–4.2 m. A 4.2 m shopfront band goes on commercial buildings
  over 8 m.
- **Trees** come from mapped points and rows plus seeded planting in woods and
  parks. They are kept off carriageways (half width + 0.3 m, using a grid
  index of segments), buildings and water.
- **3D Tiles export:** `tileset.json` with an ENU transform at the origin;
  height = altitude + an EGM96 undulation from a 0.5° grid (520 KB, loaded
  only for this export).

## How it relates to our topics

### #2083 (buildings) and `osm-buildings`

- **Our buildings are flat extrusions** (`src/tested/osm-building-geometry.js`
  extrudes a flat roof at the osm4vr height). `roofs.js` is a
  drop-in-sized upgrade path: it is pure 2D maths (no THREE apart from
  triangulation, which our module already does with earcut). It takes the
  inputs we already decode: footprint ring, holes, `roof:shape`,
  `roof:height`/levels. It returns faces plus a `wallTop` function. It could
  run inside the buildings worker, which must not import `three`. A port
  would need two changes: an east/north → our x = north, z = east frame swap,
  and per-tile clipping, because our tiles clip footprints at the tile edge
  and a roof must be computed on the whole footprint before clipping.
- **Copy the guard rails, not only the maths.** The flat fallbacks (holes,
  narrow, non-convex) and the rise caps are what keep a city of guessed roofs
  from looking broken.
- **Provenance per building** (`height_from: measured|mapped|estimated`)
  matches what #2090 wants from facts layers, and it is cheap to record at
  decode time. OpenMapTiles' 5 m placeholder is the same trap our MapTiler
  `tiles/v3` decode faces.

### #1930 / #2004 (street graph, cross-section fidelity) and `osm-streets`

- **The stacking ladder and terrain sink** are a simpler answer than ours to
  "which surface wins where ribbons overlap". `osm-streets` uses flat
  class-width ribbons above the ground. A fixed per-kind lift, plus sinking
  the ground under every corridor afterwards, is worth considering for
  draped streets on 3D Tiles or DEM terrain. Compare our `geo-flatten`
  approach, which flattens the terrain under a footprint instead of lifting
  the road.
- **Width and sidewalk defaults:** their table and inference rules
  (measured > `width` > `lanes × 3.2` > class table; urban flag or class →
  both sidewalks; dual carriageway → outer side only) are close to
  `src/tested/osm-street-import.js`. The dual-carriageway outer-side rule is
  one we should check we have.
- **Bridge-deck network solve** is the clearest prior art we've seen for
  "structures" in #1930: snap pieces into a graph, fix ends that land on
  streets, relax the free ends, ramp the meeting streets. It works on
  centrelines alone, without a DEM that knows about bridges.
- **What it does not have:** no junction geometry (ribbons overlap), no lane
  model, no markings beyond a dashed centre line. For those, see
  [slop-newyork](slop-newyork.md) (curbs → lane graph → paint) and
  strassenraumkarte. OpenGeoWorld is the reference for draping and structures,
  not for intersections.

### #2090 (context tile layers) and exports

- **This is the "no offline step" counter-example** to the pattern in the
  index. It works because the radius is capped at 1 km and the visitor waits
  4–8 s for one place. Its fallback chains (first non-blank source wins, a
  short race for Overpass, a build that doesn't wait for slow layers) are
  still how a hydrator should behave when a tile layer is missing.
- **GLB export conventions worth matching** if we export a scene's context:
  one documented local frame, the georeference and attribution in root
  `extras`, named meshes per layer, hidden layers left out via `onlyVisible`,
  and an optional 3D Tiles wrapper with geoid-corrected height.

### Play mode

The world half (awe engine: Rapier character controller, drone rig, VRM
avatar, animated water from polygons handed over in `userData`) is a separate
engine from A-Frame. We didn't evaluate it beyond its file list. The handoff
is the reusable idea: the builder saves `{ glb, spawn, origin, water }`; the
player reads it, adds the GLB as one merged collision mesh (every mesh is
indexed with identical attributes, so merging works) and finds an open spawn
point (`findSpawn`: nearest spot with 6, 4 or 2 m of clearance from
footprints and water).

## Not verified

- We did not run the build, so the timings and visual quality are the
  README's claims.
- Roof correctness on real non-convex footprints: by the code, they mostly
  fall back to flat, and the README lists L/U shapes and courtyards as flat.
- Whether the facade library's "no attribution needed" covers reuse outside
  the project: the facades README says so, but we would confirm before
  shipping any of the tiles.

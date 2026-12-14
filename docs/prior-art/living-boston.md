# Living Boston (RealMithrandir/living-boston)

[Prior-art index](README.md)

- **Repo:** https://github.com/RealMithrandir/living-boston (Philip Anderson).
  Live at https://boston.pja.fyi; other cities built on it are listed on the
  globe at https://world.pja.fyi ("Living World").
- **Read at:** `a0ba8ba` (2026-12-13), 46 commits since 2026-12-05. The
  history starts at the engine/city split: `docs/NEW_CITY.md` has a section
  for forks made before 5 December, so older work exists outside this
  history. We read the README, `ARCHITECTURE.md`, `docs/NEW_CITY.md`,
  `docs/ADAPTERS.md`, `DATA_LICENSES.md`, `ROADMAP.md`, the shared model
  (`shared/model.ts`), the tile codec (`tools/bake/codec.py`,
  `web/src/engine/codec.ts`), the worldwide bake's roads, heights and
  buildings (`tools/bake/bake.py`), the side layers (`web/src/live/records.ts`,
  `future.ts`, `overlays.ts`, `cities/boston/bake/records.py`, `years.ts`),
  the device tiers, the adapter contract, a source record and the Seattle
  example city. We skimmed the renderer and fleet code. We did not run it,
  download the 200 MB tile package or run the bake.
- **License:** **MIT** for the code (`LICENSE`, "Living Boston
  contributors"). The worldwide bake says it was adapted from
  seanhorgan/living-kerry and living-dublin (MIT). The baked tile package is
  offered under **ODbL** as a whole because it contains OSM and Overture data
  (`DATA_LICENSES.md`). Some live feeds are non-commercial only: the default
  aircraft feed (adsb.fi) and Open-Meteo's free tier. Those terms rule them
  out for 3DStreet as a paid product.
- **Shape:** TypeScript, three.js r187 with hand-written `ShaderMaterial`s,
  Vite, no UI framework. One Node process (`better-sqlite3`, `ws`, server-sent
  events), a Python bake (`uv`), Docker deploy. Built "with AI-assisted
  development". The code is very dense (one-line functions hundreds of
  characters wide), so expect to re-read rather than skim when porting.

## What it is

A miniature metro Boston running on live public data: 700 to 900 MBTA
vehicles plus aircraft, ships and ferries moving where they really are, with
sun, moon, cloud, rain, snow and the tide driving the scene. It has a public
record card for each of Boston's 116,000 buildings, a year slider from 1800,
approved and under-construction buildings, historic atlases laid on the
ground, narrated National Park Service tours and a ride-along camera. These
figures come from the README.

Since 2026-12-05 it is an **engine plus a city folder**. The engine names no
place; `cities/<id>/` holds `city.json` (centre, bounds, time zone, airport,
views, words), the city's feeds and source records, its rules and an optional
bake recipe. `npm run new-city -- lisbon "Lisbon" 38.72 -9.14` writes the
folder. A city without its own recipe is baked from worldwide data (OSM,
Overture, Terrarium) in 5 to 15 minutes. `cities/seattle/` is the small
worked example: two JSON files and one 25-line tide feed.

```
 public sources ──► adapters ──► store ──► SSE (1 Hz deltas) ──► browser
                       │           ├──► rules ──► observations
                       │           └──► SQLite history
 OSM · I3S · LiDAR ──► bake ──► ~200 MB of compressed tiles ──► browser
                              └► side layers: records, years, future, overlays, past maps, tours
```

### Bake and tiles

- **Two recipes, best first per place.** Boston's own recipe
  (`cities/boston/bake.sh`) decodes the City's official I3S 3D scene layer
  (116,000 buildings and bridges), takes heights and tree positions from USGS
  LiDAR height-above-ground, and fills the metro from Overture and OSM. The
  worldwide recipe (`tools/bake/world.sh`) uses OSM, Overture buildings and
  water, and Terrarium elevation.
- **Tile kinds:** `g` ground 1 km (land cut to the coast, land use,
  sidewalks, roads, rail), `f` far ground 4 km, `b` full buildings, `m`
  simplified, `l` far buildings 4 km, `t` trees and street lamps. Plus
  `height.bin` (int16 at 1/16 m), a shore distance raster and route shapes.
- **Local frame:** metres east and south of the city centre, y up, set by
  `city.json` and read by both the Python bake (`geo.py`) and the client
  (`shared/geo.ts`).
- **Vertex format:** `SNORM16×4` plus `UNORM8×4`, 12 bytes. Positions are
  quantized at `Q = 16`, a **6.25 cm grid** over a 1 km tile (coarser than our
  1 cm). Normals come from screen-space derivatives, so none are stored.
- **The `LBT2` codec** (`codec.py`, 39 lines; `codec.ts`, 20 lines): a JSON
  header lists named sections (offset, count, dtype, width). Each section is
  stored as per-component delta, zigzag, then byte planes (all low bytes,
  then all high bytes) before gzip. The README says this more than halves the
  city losslessly, and a tile decodes in a worker in about 0.2 ms. Unknown
  sections are skipped by name, as in Valdrada's `CTL1`.
- **Versioning by content hash:** `meta.json` carries `v`, the first 10 hex
  characters of a SHA-256 over every tile file, and URLs carry `?v=`. A city's
  tiles are packed into one file whose checksum is pinned in
  `cities/<id>/tiles.env` (`tools/pack-city.sh`, `tools/get-city.sh`).

### Layers beside the tiles

Six optional layers sit next to the tiles. Each has its own version, so it
can be rebuilt and deployed without touching the tiles. The client shows
whichever exist.

| Layer | Files | What the client does |
|---|---|---|
| Building records | `r/meta.json`, `r/<tx>_<ty>.json` | card on click |
| Years | `years/<kind>/<tx>_<ty>.bin` | year slider hides buildings in the shader |
| The city to come | `future/meta.json`, `future/mesh.bin` | approved (blue) and rising (amber) buildings, with floor lines |
| Overlays | `o/meta.json`, `o/<id>.json` | lines and dots draped on terrain, drawn through the city |
| Past maps | `past/maps.json` | historic atlas and air-photo tiles relayed from their makers, laid on the ground |
| Tours | `tours/tours.json` | camera flies stop to stop with text, picture and narration |

### Live side

- **Adapter = `{ id, intervalMs, poll | stream }`**, discovered from the file
  system. An adapter gets a context (fetchers with conditional requests,
  `setEntities`, `env`, a small SQLite cache, declared secrets), never the
  store. The runner adds jitter, backoff, `Retry-After` and stale marking. A
  city's adapter replaces an engine adapter of the same name.
- **Every item carries a `basis`:** `observed`, `estimated`, `scheduled`,
  `historical` or `simulated`. Rules output (`rules.ts`, no LLM) is marked
  `observed`, `correlation` or `inferred` and lists its evidence IDs.
- **Every source has a `SourceRecord`** in `registry/*.json`: provider,
  endpoint, auth, pricing, rate limit, **observed** latency, license, status
  (`integrated`, `needs-key`, `baked`, `verified`, `restricted`,
  `unavailable`, `rejected`) and the date and result of the last manual test.
  `npm test` fails for an adapter without a record, and `DATA_SOURCES.md` is
  generated from the records. Boston records 447 sources investigated, 182 in
  use.

## How it relates to our topics

### #2090 (context tile layers)

- **"Layers beside the tiles" is #2090's facts/geometry split, shipped.**
  Records, years and the future mesh are separate, separately versioned files
  keyed to the geometry tiles. Geometry rebakes and record refreshes ship
  independently. That is the deployment shape #2090 wants for facts layers.
- **But the key is positional, not a source ID.** A building is
  `"<tx>_<ty>:<index>"`, its place in the tile's `info` list. The records
  file maps each index to a record (`b[]`), and the years file is runs over
  the vertex order. Any rebake that reorders buildings breaks all three
  together, which is why they are rebuilt together at the end of the bake.
  This is the same gap as TKY1 and Valdrada: nothing a scene stored could pin,
  skip or override a building across rebakes. It confirms #2090's rule that
  each feature carries its source ID (here it would be the parcel ID or the
  I3S object ID).
- **The parcel join is a bake step, at metro scale.** `records.py` matches a
  building to a parcel when the centre of the building's box falls inside the
  parcel (shapely `STRtree`). Every building on a lot shares the lot's record
  (a garage shows its house's record). Same join as zoningviz and #1744, with
  a known failure mode stated in the README.
- **The source registry is worth copying for "Geospatial Data Sources".** A
  typed record per source, including restricted and rejected ones, with
  observed latency and a dated test result, enforced by a test. Our
  `src/tested/basemap-providers.js` and per-jurisdiction source notes could
  use the same shape: the record is what lets a later reader trust or drop a
  source without redoing the research.
- **Licensing confirms keeping OSM in its own archive.** The tile package is
  ODbL as a whole because OSM and Overture are inside it. Records, overlays
  and the future mesh are separate layers with their own (mostly PDDL)
  terms. Same lesson as Valdrada's compiled city.
- **The byte-plane codec is a cheap win for any binary layer we ship
  ourselves.** If a #2090 layer is not MVT (for example, prebuilt building
  meshes or terrain), per-component delta, zigzag and byte planes before gzip
  is about 60 lines in total for both ends and halves the payload. It
  doesn't apply to MVT, which has its own encoding.
- **Engine/place split.** `city.json` is validated at startup with a
  version field. A place gets the worldwide recipe by default and a local
  recipe (official model plus LiDAR) where one exists. This matches the
  "best source per jurisdiction, global fallback" approach in our
  geospatial plan.

### #2083 (buildings) and `osm-buildings`

- **Height chain (worldwide bake):** Overture `height` when over 2 m → the
  largest OSM `height` among intersecting OSM buildings → floors × 3.2 + 1.2 m
  → name and class guesses (lighthouse 21 m, church 19, castle 16, hospital
  or university 14, industrial or retail 7.5 or 9.5 by area, town-centre
  9.8, small footprints 3.4 or 6.8–9.0) → clamp to 2.6–120 m. Ours
  (`src/tested/osm-building-geometry.js`, carried over from osm4vr) is
  levels × 3 m with no Overture step. `NEW_CITY.md` admits towers with no
  recorded height come out too short. Where a city publishes an official 3D
  model or LiDAR, Boston's recipe replaces all of this.
- **Pitched roofs, the cheap version.** Only for the wood, brick and
  brownstone styles, footprints under 500 m² that fill over 58% of their
  minimum oriented box, height 4–14.5 m and box width over 3.8 m. Footprints
  that fill over 82% become a gable or hip on the oriented box; the rest get
  an extruded body under a shrunken gable. The rise is
  `min(0.38 × width, 0.38 × height, 3.6 m)`, scaled by a per-building random
  value. This is far simpler than [OpenGeoWorld](opengeoworld.md)'s lower
  envelope of planes, and its guard rails are similar. It is a fallback-grade
  answer if we want pitched roofs before porting `roofs.js`.
- **Style from facts, detail in the shader.** A small classifier
  (`style()`: class, height, area, whether the area is a town centre) picks
  one of about ten materials. Windows, floors and night occupancy are
  procedural in the fragment shader, per style. Named landmarks get a style
  and tint from a regex list in `bake.json`. Same split as
  [slop-newyork](slop-newyork.md)'s neighbourhood profiles: facts in the
  tile, look in the shader.
- **Seed from position, not ID:** `rnd01(x, n)` is a sine hash of the
  footprint centroid. It is stable across rebakes only while the footprint
  doesn't move. San Francisco seeds per building ID, which survives edits.
- **A building record card is a product idea for parcel tools (#1744).**
  Assessor year, use, floors, homes, area, assessed value, energy reporting,
  landmark and historic-inventory entries, any development project on the
  parcel, and a Wikidata link. The bake applies privacy choices: it drops the
  owner's mailing address and the owner-occupancy flag.

### Time: past and proposed buildings (new in our prior art)

None of our other entries has a time dimension. Two parts are directly
useful to a planning tool:

- **Year per vertex, filtered in the shader** (`cities/boston/bake/years.ts`,
  `web/src/engine/buildings.ts`). Each tile has a side file of runs of
  `[count, year]` in vertex order. The vertex shader moves a vertex outside
  clip space when its year is later than the `uYear` uniform, so the shadow
  pass agrees. Tiles are unchanged, and nothing loads until the slider moves.
  Because the mesh doesn't record which building a vertex belongs to, the
  bake finds connected pieces with union-find and gives each one to the
  smallest building box that contains it. This is the per-vertex sibling of
  San Francisco's "alive" texture: a cheap way to hide buildings without
  touching geometry. The same mechanism, given a stable ID, would serve
  #2090's "skip by source ID" and #1744's Remove.
- **"The city to come" as a context layer.** Approved and under-construction
  projects from the City's own development models are one mesh with a status
  attribute (approved blue, rising amber, floor lines). 3DStreet scenes are
  proposals, so a jurisdiction's pipeline of approved projects is the
  natural context for one. Their own limits (README): future buildings stand
  among the buildings they will replace and cast no shadows. Hiding the
  replaced ones is the next roadmap item, and it needs the stable IDs above.

### Provenance

- **Basis on every live item, and a stated list of what is not observed.**
  `ARCHITECTURE.md` lists everything simulated: cars on streets, window
  lights, lamps outside Boston, tree species, roof pitch and lane counts
  where OSM has none. These are "never presented as data". Our play-mode
  traffic and generated clones are the same kind of thing. If context layers
  start mixing measured and generated content, a visible label like this is
  the honest default.
- **Buildings are weaker here than in [OpenGeoWorld](opengeoworld.md):**
  provenance is two credit strings in `city.json` (`buildingCore`,
  `buildingRest`), not a per-building `height_from`. Per-building provenance
  is still the better model for #2090.

### Rendering and performance (WebGL 2, so it transfers to A-Frame)

- **Vertex formats matter on Windows and macOS:** non-normalized integer
  attributes are converted on the CPU by Direct3D and Metal drivers, which
  they measured at ten times the cost. `future.ts` notes that a lone byte
  attribute per vertex was converted every frame and "once cost more than
  drawing the whole rest of the city", so it uses a float. Worth checking in
  our merged `osm-buildings` and `osm-streets` meshes.
- **No `flat` interpolation in shaders:** Direct3D emulates it with geometry
  shaders.
- **Four device tiers, guessed from the GPU string, then corrected by the
  frame loop.** The loop sheds internal resolution in small steps before
  dropping a tier and climbs back after a calm spell. A contrast-adaptive
  sharpening pass resamples to full resolution, so the canvas never resizes.
  This matters to us because a canvas resize blanks the frame with splats
  (see CLAUDE.md's splat streaming note).
- **The shadow map is fixed in the world and redrawn only when the view, the
  sun or the loaded city changes.** This fits our `render-on-demand` system.
- **Picking by boxes, not meshes:** a ray is marched through the per-building
  boxes in the `info` section of loaded tiles. This matches our rule never to
  raycast real meshes for terrain or picking at city scale.
- **Sun and moon from ephemeris for the scene's place and time.** Observed
  cloud, visibility, precipitation, snow depth and tide alter the light. Our
  `src/tested/sun-direction.js` sets the sun by hand. In a geolocated scene,
  "sun at this place and time" is a small, well-defined addition.

### Play mode and viewer

- **Motion that never invents fixes** (`web/src/live/fleet.ts`). Each fix is
  projected onto its route shape, and the displayed position chases the
  latest fix over one reporting interval. Aircraft and vessels dead-reckon
  for at most 25 s. Nothing is extrapolated along a route past the last
  report. If play mode ever shows real transit (GTFS-realtime is one
  `city.json` entry here), this is the pattern.
- **Altitude compression:** above 250 m, aircraft altitude is scaled by 0.22
  so traffic stays in the diorama while approaches stay true.
- **Tours** fly the camera stop to stop with narration and a picture per
  stop. This is close to our focus hotspots and Starting View glide
  ([play-mode guidance](../agent-context/play-mode.md),
  [focus-hotspots](../focus-hotspots.md)). The difference is that a tour is
  an ordered list baked as data. A tour built from hotspots is a natural
  extension of ours.
- **Ride along:** a follow camera behind any vehicle, with the ground opening
  when a train enters a tunnel.

### Not for us

- **The live server** (SSE with one deflated delta shared by every viewer,
  SQLite history, per-visitor token buckets). It is well built (the README
  claims 400 viewers on under 7% of a core), but 3DStreet has no live-data
  server, and Firebase is our backend. Read it if that changes.
- **Live feeds with non-commercial terms** (adsb.fi aircraft, Open-Meteo free
  tier). Check each record's `license` before considering any feed.

## Cautions

- Young and moving fast: a forced engine/city split on 2026-12-05 and 46
  commits in the following eight days. Pin the SHA.
- Alpha by its own account: tuned on desktop Chrome with discrete GPUs;
  Safari, Firefox and integrated graphics are barely tested.
- Building records include the assessor's owner of record and assessed
  value. These are public data, but showing them in a 3DStreet layer would be
  a product and privacy decision, not a technical one.
- three.js r187 against our r184 (A-Frame 1.8). The shaders are plain GLSL
  `ShaderMaterial`s, so the version gap matters little for ideas, but nothing
  should be imported directly.

## Not verified

- We did not run the app, the bake or the tests. Timings, sizes, the codec's
  compression ratio and the load-test figures are the README's and
  `ARCHITECTURE.md`'s claims.
- We did not check the `years.ts` piece-to-box assignment against real
  tiles. Its own comments say simplified mid and far shapes need a fallback
  rule, and its accuracy is printed at bake time, not recorded in the repo.
- We read the device-tier settings but did not test how they behave on our
  target hardware.

## Related

- [OpenGeoWorld](opengeoworld.md): per-value provenance and better roofs.
- [San Francisco on WebGPU](sanfrancisco-webgpu.md): per-building IDs and the
  "alive" texture, the ID-keyed version of the year filter here.
- [Valdrada](valdrada.md) and [procedural-tokyo](procedural-tokyo.md): the
  same offline bake to binary tiles, with the same building-ID gap.
- [zoningviz](zoningviz.md): the parcel join and parcel records as a
  simulation input rather than a card.

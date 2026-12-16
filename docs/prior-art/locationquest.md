# LocationQuest (gelb2/LocationQuest)

[Prior-art index](README.md)

- **Repo:** https://github.com/gelb2/LocationQuest (one developer, posting
  on Reddit as Gelb8492). Live maps:
  https://locationquest-self.vercel.app/game-map/index.html?city=seoul&view=3d
  (also `city=gwangju`). Posted to r/threejs on 2026-12-16 as "Closing down
  sale: open-sourcing my failed attempt"
  (https://www.reddit.com/r/threejs/comments/1ym4oxm/). We could not fetch
  Reddit from our session. We read the comments from the screenshots the
  author saved in `records/reddit-20261216/` and from their own review,
  `en/records/REDDIT-REVIEW-20261216.en.md`.
- **Read at:** `a683d7b` (2026-12-16). 1,410 commits between 2026-12-02 and
  2026-12-16, one author, mostly written by agents (`AGENTS.md`, `.claude/`,
  `.agents/`, dozens of `*-CANON.md` specs). Docs are in Korean with English
  translations under `en/`. We read the English README, the technical record
  (`en/records/PROJECT-20261216.en.md`), the map README
  (`en/game-map/README.en.md`) and most of the terrain data spec
  (`en/design/TERRAIN-DATA-CANON.en.md`). We also inspected the shipped tile
  files (`game-map/public/tiles/`, 558 tiles, 122 MB) and one test
  (`gis-ids.test.js`). We did not read the renderer (`game-map/src/world-real/`,
  about 19,000 lines) beyond file names. We did not run it.
- **License:** **MIT** for the code and docs (`LICENSE`, gelb2). Data keeps
  its own terms: Korean public data portals (varies by dataset), OSM and
  Overture (ODbL; Overture's CC BY attribution is also shown), Copernicus,
  ESA WorldCover, Poly Haven CC0 textures. `references/` holds copies of
  other repositories under their own terms (`en/SOURCE-INDEX.en.md`).
- **Shape:** Next.js 16 and React 19 app (quests, photo review, an operator
  CMS, Neon Postgres, MCP) with a separate three.js r187 and Vite map served
  at `/game-map/`. The map needs no database or login. Seoul tiles are served
  from Cloudflare R2. Python bake (`game-map/tools/geography/`).

## What it is

A mobile web game: find real places on a map of Gwangju (Gyeonggi-do) or
Seoul, photograph them before a timer runs out, and have an operator approve
the photo. The game side was suspended on 2026-12-12. What survives is a 2D
pixel map and a 3D map of both cities built from Korean public data: about
67,000 buildings in Gwangju's 558 tiles, and the Namsan and Jongno areas of
Seoul.

### Why it "failed" (the useful part)

From the author's reply on Reddit and the README's "Status when development
stopped":

> "Bridges were a pain, but that wasn't what killed it. The hard part was
> accuracy at scale: matching every building's shape, height and entrance to
> the real one. In the Namsan area alone, only 5 of 5,103 buildings passed my
> full check. Too much for one person."

Each building around Namsan was to be checked against photos for shape,
height, windows, eaves and entrance (`verification/namsan/`, `proofs.json`).
At the end, 5 passed, 2,894 had no height and 1,005 had no floor count. This
is the same lesson as [fable51-worlds](fable51-worlds.md) and
[Teleoperator](teleoperator.md), measured on a real project: a per-building
visual check against reality does not scale, even with agents.

The thread converged on the fix. One commenter generates about 95% of
buildings procedurally, hand-models only the unique ones, and "spent the
first few months building the editor + the procedural part" (about 50
facades, adornments, window and door styles, roof types). Another builds a
similar driving game of Bonn from OSM and the state's official 3D building
model (about 62,000 buildings with real roofs). They "started out chasing
realism too and dropped it". They keep "what people actually recognize
(street layout, building heights, roofs, the river, landmarks)", generate the
rest in a committed style, and test on a real phone from the start. The
author's own review adopts the 95/5 split, a per-building settings file with
an editor, overpass heights, and phone testing, in that order.

### Pipeline and tiles

- **Pinned, reproducible inputs.** Every source file is checked against a
  SHA-256 in a collection catalog before the build runs. OSM and Overture
  extracts are pinned, and `geodata/builds.json` records inputs, commands and
  output hashes per region. A rebuild into a fresh folder is compared byte
  for byte with what is checked in.
- **Tiles are JSON facts, not meshes.** The grid is 960 m in EPSG:5186 (12 m
  elevation cells, 80 per tile), IDs `<east>_<south>`, local metres with
  x east, z south, y up. Each tile has seven gzipped JSON layers: `elevation`,
  `surface`, `mobility`, `structures`, `vegetation`, `street` and `edge`.
  Files are named by content (`structures-<sha12>.json`). One
  `tiles/index.json` lists each tile's centre, water level, and each layer's
  hash and byte count. The client builds geometry from the layers.
- **A building record** (from `structures`):
  `{ id: "gis_buildings/82033:0", sourceId: "gis_buildings/82033", ring,
  holes, point, role, floors, heightM, heightQuality, baseY, roof, year, use,
  structure, shops: [[floor, name], …] }`.
- **Whole features, not clipped ones.** Each building, bridge, tree or
  crosswalk is kept whole in the tile that holds its representative point,
  using a 160 m assembly buffer. Only ground-draped surfaces (water, green,
  roads) are clipped at tile edges. A separate `edge` layer copies neighbours'
  features within 32 m. It is used only for contact shadows, paving, forest
  placement and bridge approaches, and the renderer never draws from it.
- **Far field:** one 512×512 elevation grid at 75 m (uint16 decimetres,
  512 KB), one 2048×2048 land-cover texture (WorldCover plus tile features)
  and **9 bytes per building** (oriented box centre, width, depth, angle,
  height, pitched-roof flag: 605 KB for 67,307 buildings), covering 38.4 km.
  The shader gets a 1-bit-per-tile mask for the 5×5 tiles around the viewer,
  so far terrain fills only where near tiles are missing or still building.
  Seoul's far buildings use delta coding with low and high bytes split, the
  same trick as [Living Boston](living-boston.md)'s `LBT2`.

## How it relates to our topics

### #2090 (context tile layers)

- **The closest match yet to #2090's shape.** Streamable per-tile facts
  (JSON, not meshes) carry the source ID, provider and version on every
  feature, with geometry built in the client. Content-hashed file names plus
  one index make caching and partial redeploys trivial. Compare TKY1, `CTL1`
  and `LBT2`, which ship meshes and lose the source ID.
- **Overrides keyed by source ID, and how they fail.** Landmark models are
  attached by official building number (`gis_buildings/<14 digits>`). When
  Seoul's numbering changed, models that asked for old short numbers
  "silently" fell back to plain blocks. `gis-ids.test.js` now fails the build
  if any model asks for a number that no tile has, with a `pending` list for
  known gaps. This is a cheap guard #2090 needs for scenes that store
  overrides by source ID: check every reference against the current layer
  version, and say which ones no longer resolve.
- **"Source values" and "rendering values" as an explicit table.** The
  terrain spec lists, for each feature, what is verified against source data
  and what is invented for display. Examples: water levels below ground, lane
  counts derived from width, wall fixtures, signs without letters, deck
  heights. The rule is "Do not record them as field-verified values". It is
  the most complete version of [OpenGeoWorld](opengeoworld.md)'s
  measured/estimated/generated provenance, and the right format for
  documenting what each #2090 layer guarantees.
- **Per-building height provenance, measured.** Over the 67,307 Gwangju
  buildings, `heightQuality` is `register_height` 55%, `display_estimate`
  25%, `register_floors` 19%, `source_height` 0.7% and `levels_estimate`
  0.03%. A quarter of the buildings have estimated heights even with an
  official register. That is a realistic expectation for any jurisdiction's
  building layer.
- **Source priority per feature** ("Which Sources Take Priority"): an
  official vector source first, OSM for recent buildings missing from the
  register (removing older buildings at those locations), and a surface model
  (Copernicus) never used for ground, embankments or decks. That last rule is
  a pitfall for our terrain: DSMs include buildings and trees.

### #2083 (buildings) and `osm-buildings`

- **Don't clip buildings at tile edges.** Our tiles clip footprints at the
  edge (see the [OpenGeoWorld](opengeoworld.md) notes on roofs). Assigning
  each building whole to the tile of its representative point is simpler and
  is what any roof or facade generator needs.
- **Heights from a register:** height, else floors × 3.2 + 0.6 m, else
  3.8 m under 120 m² and 5.2 m otherwise. Roofs are mostly `flat` (95%), plus
  `pitched` and `hanok` from register classifications.
- **Facade rules from register facts, at stated rates.** Window rows come
  from floor count. Awnings go on 35% of windows on buildings of five floors
  or fewer built before 2000. AC units go on 22% of residential windows from
  the second floor up on buildings of ten floors or fewer. Ground-floor shop
  names come from business listings, one per bay, and names that could be a
  person's name are skipped. This is the "rules over data" layer that
  [Valdrada](valdrada.md)'s typologies and
  [buildings-generator](buildings-generator.md)'s recipes also describe.
  Here, every invented detail is listed as a rendering value.
- **The editor lesson is our product.** The Reddit advice amounts to: build
  a procedural generator plus an editor that tweaks one building's settings,
  then hand-model only landmarks. Selecting a context building and adjusting
  its parametric recipe is what #2083 and #1744 aim at. The author's review
  shows why the settings must live in data keyed by source ID: the Seoul
  Museum of History (94 m × 133 m, 14.85 m in the data) wrongly got a
  small-museum model, and fixing it needed a code change.

### #1930 (structures: bridges and overpasses)

- **They drew road overpasses on the ground**, because Korean data has no
  deck heights. Pedestrian overpasses get a rule: deck 5.5 m above the
  highest ground under the centreline, 3 m wide, stairs at both ends.
- **Their review points to FableFlight's bridge solve** (MIT, Rust): follow
  connected `bridge` pieces to where each end meets the ground, join the
  ground heights with a line, raise the middle by 1.2% of the length (up to
  5 m), and keep it at least 6 m above the ground, tapering to the ends. Use
  `layer` for multi-level interchanges. It is a simpler sibling of
  [OpenGeoWorld](opengeoworld.md)'s deck network solve.

### Rendering and process

- **Memory-safe bake on a laptop** (`build_tiles.py`): two workers, each
  recycled after 8 tiles, a 3 GB per-worker cap, and a pause when swap grows
  or free memory drops under 20%. A useful pattern if our builds move from
  the browser to a local or CI bake.
- **KTX2 (ETC2/BC1) textures first, WebP fallback.** Matches our asset
  loading direction.
- **Process cost:** about 100 commits a day, a gatekeeper tool
  ("Lubyanka") blocking merges, and dozens of canonical specs. The
  bookkeeping is impressive, but in their own retrospective the time went to
  verification that could not converge. The 3D map stayed below their own
  quality bar, and phone performance was never documented.

## Cautions

- Abandoned (development ended 2026-12-15), so expect no fixes.
- Korea-specific data and terms (VWorld, building register, Seoul Open Data
  Plaza). The patterns transfer, the sources don't, as the author says about
  scaling worldwide.
- The repo holds other people's code under `references/` and three.js skill
  docs under `.agents/skills/`. Check `en/SOURCE-INDEX.en.md` before copying
  anything that isn't the author's own.
- Tile data mixes ODbL (OSM, Overture) with public-data terms in the same
  JSON layers, so the ODbL share-alike lesson from [Valdrada](valdrada.md)
  applies.

## Not verified

- We did not run the maps or the bake. Counts not computed by us (5 of 5,103,
  156 data types, memory figures) are the repo's claims. We computed the
  `heightQuality` and roof distributions ourselves from the shipped Gwangju
  tiles.
- We did not read how the client turns layers into meshes, so we can't say
  how much the in-browser build costs per tile.
- The Bonn game in the thread had no link we could follow. Its description
  is from the comment alone.

## Related

- [fable51-worlds](fable51-worlds.md) and [Teleoperator](teleoperator.md):
  the same per-building visual matching, and why it doesn't scale.
- [Living Boston](living-boston.md): same delta and byte-plane coding, but
  ships meshes keyed by position. This repo ships facts keyed by source ID.
- [OpenGeoWorld](opengeoworld.md): per-value provenance and the bridge-deck
  solve.

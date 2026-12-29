# Geospatial data sources: design proposal

[Back to the codebase guide](../CLAUDE.md) · what exists today:
[geo-data-layers.md](geo-data-layers.md) ·
[#2090](https://github.com/3DStreet/3dstreet/issues/2090),
[#2263](https://github.com/3DStreet/3dstreet/issues/2263)

**Status: proposal** (2026-12-22), except the parts marked _built_. One pattern
for the maps 3DStreet ships with (Google 3D Tiles, satellite, 2.5D OSM), Yelamu,
the 2023 SF lidar survey, and whatever comes next. All sources are assumed
public; auth is out of scope.

## The pattern

1. **A source is a catalog entry.** `src/geo-catalog.json`, in the repo, like
   `catalog.json` for models. Facts only, no code.
2. **A source in a scene is an entity** under Geospatial. It is selected,
   hidden, undone and saved like any entity.
3. **The catalog entry's `kind` picks the code**: a renderer and a settings
   panel. A new dataset in a known format is a JSON entry and nothing else.

## 1. Catalog

```json
{
  "id": "usgs-lidar-sf-2023",
  "name": "San Francisco lidar 2023",
  "provider": "USGS 3DEP / City of San Francisco",
  "description": "Airborne laser survey, 13 billion points.",
  "role": "overlay",
  "kind": "point-cloud",
  "format": "ept@1",
  "url": "https://s3-us-west-2.amazonaws.com/usgs-lidar-public/CA_SanFrancisco_1_B23/ept.json",
  "version": "2024-08",
  "crs": "EPSG:3857",
  "verticalDatum": "NAVD88",
  "coverage": {
    "west": -122.516,
    "south": 37.697,
    "east": -122.326,
    "north": 37.837
  },
  "date": "2023",
  "license": "...",
  "attribution": "...",
  "img": "thumbnails/geo/usgs-lidar-sf-2023.jpg"
}
```

| Fields                                                                            | Applies to                                               |
| --------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `id`, `name`, `provider`, `description`, `role`, `kind`, `license`, `attribution` | every source, built-in ones included                     |
| `format`, `url`, `version`, `crs`, `coverage`                                     | sources we read ourselves; no `coverage` means worldwide |
| `date`, `verticalDatum`, `resolutionM`, `confidence`, `caveat`, `homepage`, `img` | optional, shown when present                             |
| update cadence, accuracy, feature ID scheme, plan gating                          | later, when something uses them                          |

- **`role`** is `base` or `overlay`. A scene has at most one base and any number
  of overlays.
- **Built-in maps get entries too** (`google-3d-tiles`, `satellite`,
  `osm-2.5d`). Their keys and tile URLs stay in `basemap-providers.js`; the entry
  carries the name, provider, license and thumbnail that are hardcoded in
  `GeoSidebar.jsx` today.
- The existing registry test validates the JSON, so a bad entry fails CI. Its
  descriptor (`geo-data-sources.js`) is already nearly this shape.
- A database can replace the file later without touching scenes, which save only
  the `id`.

## 2. Scene graph and panels

```
WORLD
▾ Geospatial                      [+]     location, elevation, flattening
    Google 3D Tiles          base   👁    opacity
    San Francisco c. 1769           👁    opacity, radius, water, creeks
    San Francisco lidar 2023        👁    opacity, point size, color by, detail
  Environment
```

- _Built:_ the Geospatial row expands, overlays are listed with an eye, and
  selecting one opens its own panel: settings for its kind, then About this source.
- **Geospatial's own panel shrinks** to what the location owns: where, how high,
  what flattens.
- **The base map becomes a row as well** (_built_ as A, except that the row
  selects Geospatial with only the map choices in its panel, since switching
  maps replaces the generated entity). street-geo already builds it as a child
  entity, but an `autocreated` one, with its state in `street-geo.maps` and
  `street-geo.opacity`. Two ways to show it:
  - **A. A row over the existing state (recommended first).** The row selects
    the generated map; its panel writes `street-geo`. No saved scene changes, and
    the ten or so files that read `street-geo.maps` stay as they are.
  - **B. A real `geo-layer` entity** with `source: google-3d-tiles`, and
    `street-geo.maps` migrated at load. One model instead of two, but it touches
    the activation gate, map readiness, the AI tools and every saved scene. Worth
    it once something needs it, such as two base maps in a comparison.

## 3. How users find a source

The **+** on the Geospatial row opens the Assets tab at a new **Geospatial**
folder of the 3DStreet Library, so there is still one library and one card
design.

- Sources covering the scene's location come first; the rest are under
  "Elsewhere", with their place name and no Add button.
- A card shows the thumbnail, name, provider and date. Clicking adds it under
  Geospatial and selects it; nothing is placed by dragging, because geography
  places it.
- With no location set, the folder offers the existing location prompt.
- The Geospatial panel keeps the short list of sources covering this location
  (_built_), which is where someone who has just set a location will look.

## 4. Getting big data to the browser

Each format belongs to one of three delivery classes. **The rule: adding a layer
must not download more than about 10 MB before something is on screen.**

| Class                  | When                                             | Examples                                        |
| ---------------------- | ------------------------------------------------ | ----------------------------------------------- |
| Whole file             | under ~10 MB compressed                          | Yelamu                                          |
| Already streamable     | upstream publishes tiles or an octree, with CORS | Google 3D Tiles, vector tiles, USGS lidar (EPT) |
| We preprocess and host | large, and not streamable upstream               | parcels as PMTiles, rasters as COG              |

### Yelamu: leave whole, change the host

9.1 MB raw, about 3 MB compressed (measured from jsDelivr, except `shade.u8`,
counted at its raw size). Tiling it would gain nothing. **The host is the
problem:** jsDelivr answered some of these files with HTTP 429 while this was
being written, one with a 40-hour `Retry-After`. The requests came from a shared
cloud address, so users may fare better, but a free CDN in front of someone's git
repo should not be a production dependency. Copy the six files to our own asset
host under a versioned path, with the GPL notice.

### SF lidar: stream from USGS, not from the city's server

The files linked in #2263 cannot be used from a browser:

| On gis.sf.gov                          | Size  | Problem             |
| -------------------------------------- | ----- | ------------------- |
| Point cloud archive (`ca_sf_1_b23.gz`) | 86 GB | one compressed file |
| 25 cm ground model (DEM)               | 23 GB | see below           |
| 25 cm surface model (DSM)              | 20 GB | see below           |
| 50 cm surface heights                  | 5 GB  | see below           |

The rasters are uncompressed 68,000 × 64,000 TIFFs (34,000 × 32,000 at 50 cm)
stored one row per strip, inside a zip. The server honors byte ranges but sends no
CORS header. Even with CORS, a 500 m window at 25 cm is 2,000 separate rows
spread over 544 MB.

**USGS already hosts the same survey in streamable form.** `CA_SanFrancisco_1_B23`
is in the public `usgs-lidar-public` bucket as Entwine Point Tiles (EPT), an octree
of small LAZ files, with `Access-Control-Allow-Origin: *`. For a 250 m radius around
the Ferry Building:

| Point spacing | Points | Download |
| ------------- | ------ | -------- |
| 1 m           | 1.6 M  | ~9 MB    |
| 0.5 m         | 5.5 M  | ~31 MB   |
| 0.25 m        | 19.8 M | ~89 MB   |

Counts are from the published hierarchy and include whole nodes that touch the
circle; sizes are extrapolated from the largest node at each level. The coarse
levels are under 5 MB, so something shows at once and sharpens. A point budget
caps the rest, as the splat budget does.

- **No preprocessing and no hosting for a first version**, and it is not only
  San Francisco: the same reader opens all 2,287 surveys in the USGS index. Each is
  one catalog entry, and could later be generated from that index.
  (_Built:_ [the other USGS surveys](geo-data-layers.md#the-other-usgs-surveys).)
- **What to build:** a `point-cloud` kind and an `ept@1` adapter. Hierarchy walk
  by view distance, LAZ decoding in a worker (laz-perf, WASM), and the existing
  per-vertex path in `geo-reference.js`, which already handles EPSG:3857.
- **The survey has no color**, only intensity and class. Buildings and trees
  turned out to be unclassified, so class is little use; color by height or
  intensity.
- **When to preprocess instead:** if USGS hosting proves slow, or for a solid
  surface rather than points. Then the DEM and DSM become Cloud-Optimized
  GeoTIFFs on our host, read window by window by a tiled `terrain-grid` adapter:
  the same kind as Yelamu, so 1769 and 2023 ground can be compared directly.

_Built:_ streamed by 3d-tiles-renderer as the camera moves ([Point clouds](geo-data-layers.md#point-clouds-2263)).

**Not yet checked:** speed and memory on a phone, and alignment against Google
3D Tiles.

## Order of work

1. **Catalog JSON**, built-in maps included; host Yelamu ourselves.
2. **Base map row** (option A) and a slimmer Geospatial panel.
3. **Finding sources:** the + and the Geospatial library folder.
4. **Lidar spike:** EPT at 1 m spacing around the scene, to answer the unchecked
   items above before building level-of-detail streaming.
5. **Streaming point clouds**, then the USGS index as a source of entries.

1 to 3 are independent of 4, so the lidar spike can go first if that is the
bigger unknown.

## Decisions needed

1. **Base map row:** A (a row over today's state) or B (migrate to an entity)?
   Recommended: A.
2. **Lidar:** stream points from USGS, or preprocess the city's rasters into a
   surface? Recommended: points first.
3. **Finding sources:** a folder in the Assets tab, or a separate browser for
   geospatial data? Recommended: the folder.

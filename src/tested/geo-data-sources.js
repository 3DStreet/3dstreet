/**
 * Geospatial Data Source registry (#2090).
 *
 * One descriptor per data source, the contract #2090 calls for ("layer type,
 * coverage polygon, archive URL, license and attribution, update date, schema
 * version, accuracy, vertical datum"). The client reads the registry to list
 * the sources that cover a scene's location (Geospatial panel → Data layers),
 * and a `geo-layer` entity under `#reference-layers` names a source by `id`.
 * The analog for basemaps is `basemap-providers.js`.
 *
 * A source is resolved in three steps, each swappable on its own:
 *
 *   descriptor (this file)  →  format adapter  →  layer kind renderer
 *   where and what it is       raw files → a      draws one normalized
 *                              normalized model   model (terrain-grid, ...)
 *
 * so a second terrain source in another format (a Cloud-Optimized GeoTIFF, a
 * terrain-RGB tile pyramid) only needs a new adapter, and a parcel or zoning
 * source only needs a new kind.
 *
 * **Scenes store intent, not facts.** A scene saves the source id and the
 * layer's display settings; the data is fetched from `baseUrl` at load and is
 * never serialized. Pin `baseUrl` to an immutable version (a commit, a dated
 * archive) and bump `version` when moving it, so a saved scene shows the same
 * data it was made with. A source that is about the present (`live: true`, such
 * as reports still coming in) is the exception: its URL always serves the
 * latest build and a saved scene shows today's data.
 *
 * The other USGS lidar surveys (over 2,000) are not written out here:
 * src/usgs-lidar-sources.js registers them when something needs them.
 *
 * Pure module: no AFRAME/DOM.
 */

import { LANE_CLASSES } from './street-layer-settings.js';
import { areaContains } from './usgs-lidar.js';

/** Layer kinds: how a normalized model is drawn. */
export const GEO_LAYER_KINDS = {
  // A regular height grid in a projected CRS, optionally with a per-cell
  // class raster (land cover, habitat), a shade raster, water bodies and
  // linear features. Drawn as a draped terrain surface.
  TERRAIN_GRID: 'terrain-grid',
  // Street-level photos with a camera pose, shown as frustums in the editor.
  STREET_PHOTOS: 'street-photos',
  // Report counts along streets, one count per short piece of street. Drawn
  // as flat strips coloured by count.
  STREET_HEAT: 'street-heat',
  // Bike lanes, drawn as flat strips coloured by how protected they are.
  BIKE_LANES: 'bike-lanes',
  // A lidar survey as an octree of points (Entwine Point Tiles), streamed as
  // the camera moves.
  POINT_CLOUD: 'point-cloud',
  // An agency's routes and its vehicles, moving, from GTFS and GTFS Realtime.
  TRANSIT: 'transit'
};

/**
 * How much a source's content can be trusted, shown next to the layer.
 * Matches the vocabulary Yelamu uses per layer (documented / inferred /
 * illustrative) plus `measured` for survey-grade data.
 */
export const GEO_CONFIDENCE = {
  MEASURED: 'measured',
  DOCUMENTED: 'documented',
  INFERRED: 'inferred',
  ILLUSTRATIVE: 'illustrative'
};

const YELAMU_COMMIT = '57867f1162f368a205718a870963849c55558dd9';

export const GEO_DATA_SOURCES = [
  {
    id: 'yelamu-1769',
    name: 'San Francisco c. 1769 (Yelamu)',
    provider: 'Thomas Paras',
    description:
      'Reconstructed terrain, shoreline, habitats, ponds and creeks of the San Francisco peninsula around 1769, the homeland of the Ramaytush Ohlone.',
    kind: GEO_LAYER_KINDS.TERRAIN_GRID,
    format: 'yelamu-real-city@1',
    // Pinned to a commit through jsDelivr (CORS-enabled, immutable). The
    // project's own site serves the latest build at
    // https://yelamu.thomasparas.com/assets/real-city/.
    baseUrl: `https://cdn.jsdelivr.net/gh/ThomasParas/yelamu@${YELAMU_COMMIT}/viewer/public/assets/real-city/`,
    version: YELAMU_COMMIT.slice(0, 7),
    era: 'c. 1769',
    crs: 'EPSG:32610',
    verticalDatum: 'NAVD88',
    resolutionM: 10,
    // Grid extent from meta.json, as lon/lat (west, south, east, north).
    coverage: { west: -122.53, south: 37.6989, east: -122.33, north: 37.841 },
    license: 'GPL-3.0-or-later',
    licenseUrl: 'https://www.gnu.org/licenses/gpl-3.0.html',
    credit: 'Yelamu by Thomas Paras',
    attribution:
      'Yelamu by Thomas Paras (GPL-3.0-or-later), built from SFEI Hidden Nature SF, USGS 3DEP and NOAA Shoreline Data Rescue Project data',
    homepage: 'https://yelamu.thomasparas.com/',
    dataUrl: 'https://github.com/ThomasParas/yelamu',
    icon: 'historic-terrain',
    confidence: GEO_CONFIDENCE.INFERRED,
    caveat:
      'A historical-ecology reconstruction, not a survey. Not for navigation, engineering or legal use. Shorelines, landforms and ponds are partly inferred.',
    // Feature classes a renderer must not draw unless the scene asks for
    // them. Yelamu marks its village sites as approximate and not official;
    // cultural content needs the Association of Ramaytush Ohlone's
    // permission, so 3DStreet never draws them by default.
    optInFeatures: ['villages']
  },
  {
    id: 'mapillary',
    name: 'Street photos (Mapillary)',
    provider: 'Mapillary',
    description:
      'Street-level photos taken around the scene, each shown as a camera. Hover one to see its picture; click it to look from where it was taken.',
    kind: GEO_LAYER_KINDS.STREET_PHOTOS,
    format: 'mapillary@4',
    // A live API, not a pinned dataset.
    live: true,
    baseUrl: 'https://graph.mapillary.com/',
    version: 'v4',
    // A client token: public by design, like the basemap keys.
    requiresToken: true,
    // Read when used: the bundler fills it in, and a browser test has no
    // `process`.
    get accessToken() {
      return process.env.MAPILLARY_ACCESS_TOKEN;
    },
    // Layer settings a new layer starts with.
    defaults: { radius: 100 },
    crs: 'EPSG:4326',
    verticalDatum: 'Mean sea level',
    coverage: { west: -180, south: -85, east: 180, north: 85 },
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    credit: 'Mapillary contributors',
    // Shown in the layer's panel (their terms, section 11). The file is theirs,
    // unmodified (mapillary_press, CC BY-ND 4.0).
    logo: '/ui_assets/mapillary-logo.png',
    attribution: 'Images by Mapillary contributors (CC BY-SA)',
    homepage: 'https://www.mapillary.com/',
    dataUrl: 'https://www.mapillary.com/developer/api-documentation',
    icon: 'street-photos',
    confidence: GEO_CONFIDENCE.MEASURED,
    caveat: 'Camera positions are estimated and can be off by several metres.'
  },
  {
    id: 'bike-bureau-reports',
    name: 'Blocked bike lanes (Bike Bureau)',
    provider: 'Bike Bureau by Loud Bicycle',
    description:
      'Where people have reported vehicles parked in bike lanes, counted along each stretch of street. Updated daily.',
    kind: GEO_LAYER_KINDS.STREET_HEAT,
    format: 'bike-bureau-heat-csv@1',
    // Rebuilt daily at a fixed URL (CORS-enabled, about 700 KB per file). README.txt
    // beside it documents the columns.
    baseUrl: 'https://loudbicycle.com/bb/heat-data/export/',
    version: 'daily',
    live: true,
    crs: 'EPSG:4326',
    // Reports can come from anywhere; most are in US cities.
    coverage: { west: -180, south: -90, east: 180, north: 90 },
    license: 'ODbL-1.0 (street shapes)',
    licenseUrl: 'https://www.openstreetmap.org/copyright',
    credit: 'Bike Bureau, © OpenStreetMap contributors',
    attribution:
      'Reports from Bike Bureau; street shapes © OpenStreetMap contributors',
    homepage: 'https://loudbicycle.com/bb',
    dataUrl: 'https://loudbicycle.com/bb/heat-data/export/README.txt',
    icon: 'blocked-bike-lanes',
    confidence: GEO_CONFIDENCE.DOCUMENTED,
    caveat:
      'Counts depend on where people use the app: a street with no reports is not necessarily clear.'
  },
  {
    id: 'bike-bureau-lanes',
    name: 'Bike lanes (Bike Bureau)',
    provider: 'Bike Bureau by Loud Bicycle',
    description:
      'Bike lanes in over 100 cities, by how well they are protected from traffic. Shared lanes (sharrows) are not shown.',
    kind: GEO_LAYER_KINDS.BIKE_LANES,
    format: 'bike-bureau-lanes-geojson@1',
    // index.json lists one GeoJSON file per city with its bounding box
    // (CORS-enabled). Rebuilt from OpenStreetMap from time to time.
    baseUrl: 'https://loudbicycle.com/bb/geo/lanes/',
    version: 'latest',
    live: true,
    crs: 'EPSG:4326',
    // The cities are scattered; the panel says when none is near.
    coverage: { west: -180, south: -90, east: 180, north: 90 },
    license: 'ODbL-1.0',
    licenseUrl: 'https://www.openstreetmap.org/copyright',
    credit: 'Bike Bureau, © OpenStreetMap contributors',
    attribution: '© OpenStreetMap contributors, classified by Bike Bureau',
    homepage: 'https://loudbicycle.com/bb',
    dataUrl: 'https://loudbicycle.com/bb/geo/lanes/index.json',
    icon: 'bike-lanes',
    confidence: GEO_CONFIDENCE.DOCUMENTED,
    legend: LANE_CLASSES.map(({ color, label }) => ({ color, label }))
  },
  {
    id: 'usgs-lidar-sf-2023',
    name: 'San Francisco lidar 2023',
    provider: 'USGS 3D Elevation Program',
    description:
      'Airborne laser survey of San Francisco: 13 billion measured points of ground, buildings, trees and water.',
    kind: GEO_LAYER_KINDS.POINT_CLOUD,
    format: 'ept@1',
    // The survey as Entwine Point Tiles in the USGS public bucket (#2263).
    // USGS names a dataset after its survey and does not version it.
    baseUrl:
      'https://s3-us-west-2.amazonaws.com/usgs-lidar-public/CA_SanFrancisco_1_B23/',
    version: 'CA_SanFrancisco_1_B23',
    era: '2023',
    crs: 'EPSG:3857',
    // Heights are orthometric metres; checked against known ground heights.
    verticalDatum: 'NAVD88',
    coverage: { west: -122.516, south: 37.697, east: -122.326, north: 37.837 },
    license: 'US Government Public Domain',
    licenseUrl:
      'https://www.usgs.gov/faqs/what-are-terms-uselicensing-map-services-and-data-national-map',
    credit: 'USGS 3D Elevation Program',
    attribution:
      'Data available from U.S. Geological Survey, National Geospatial Program',
    homepage: 'https://www.usgs.gov/3d-elevation-program',
    dataUrl: 'https://registry.opendata.aws/usgs-lidar/',
    icon: 'point-cloud',
    confidence: GEO_CONFIDENCE.MEASURED
  },
  // Transit: the feeds behind these are in public/functions/transit-feeds.js,
  // under the same id. pollS is how often the relay is asked for positions,
  // delayS how far behind the clock they are drawn, so that a vehicle usually
  // has a report on both sides (docs/transit-layers.md).
  {
    id: 'sf-muni',
    // The license does not allow the agency's marks, so no "Muni" here.
    name: 'San Francisco transit (live)',
    provider: 'San Francisco Municipal Transportation Agency',
    description:
      'Buses, streetcars, light rail and cable cars where they last reported to be, and the routes they run on.',
    kind: GEO_LAYER_KINDS.TRANSIT,
    format: 'gtfs-relay@1',
    live: true,
    baseUrl: '/transit/sf-muni/',
    version: 'live',
    pollS: 20,
    delayS: 120,
    defaults: { radius: 10000 },
    crs: 'EPSG:4326',
    coverage: { west: -122.54, south: 37.69, east: -122.35, north: 37.84 },
    license: 'SFMTA Transit Data License',
    licenseUrl:
      'https://www.sfmta.com/reports/gtfs-transit-data#license-agreement',
    credit: 'SFMTA, 511.org',
    attribution:
      'Reproduced with permission granted by the City and County of San Francisco. The information has been provided by means of a nonexclusive, limited, and revocable license granted by the City and County of San Francisco. The City and County of San Francisco does not guarantee the accuracy, adequacy, completeness or usefulness of any information. The City and County of San Francisco provides this information "as is," without warranty of any kind, express or implied, including but not limited to warranties of merchantability or fitness for a particular purpose, and assumes no responsibility for anyone\'s use of the information. Vehicle positions provided by 511.org.',
    homepage: 'https://www.sfmta.com/',
    dataUrl: 'https://511.org/open-data/transit',
    icon: 'transit',
    confidence: GEO_CONFIDENCE.MEASURED,
    caveat:
      'Shown about two minutes late. Movement between two reports is interpolated along the route, and vehicles in tunnels are drawn on the surface.'
  },
  {
    id: 'boston-mbta',
    name: 'Boston transit (live)',
    provider: 'Massachusetts Bay Transportation Authority',
    description:
      'Buses, subway, light rail and commuter trains where they last reported to be, and the routes they run on.',
    kind: GEO_LAYER_KINDS.TRANSIT,
    format: 'gtfs-relay@1',
    live: true,
    baseUrl: '/transit/boston-mbta/',
    version: 'live',
    pollS: 10,
    delayS: 45,
    defaults: { radius: 10000 },
    crs: 'EPSG:4326',
    coverage: { west: -71.4, south: 42.15, east: -70.8, north: 42.6 },
    license: 'MassDOT Developers License Agreement',
    licenseUrl:
      'https://www.mass.gov/files/documents/2017/10/27/develop_license_agree_0.pdf',
    credit: 'MBTA/MassDOT',
    attribution: 'Transit data provided by MBTA/MassDOT',
    homepage: 'https://www.mbta.com/',
    dataUrl: 'https://www.mbta.com/developers/gtfs-realtime',
    icon: 'transit',
    confidence: GEO_CONFIDENCE.MEASURED,
    caveat:
      'Shown about 45 seconds late. Movement between two reports is interpolated along the route, and trains in tunnels are drawn on the surface.'
  }
];

const REQUIRED_FIELDS = [
  'id',
  'name',
  'provider',
  'kind',
  'format',
  'baseUrl',
  'version',
  'crs',
  'coverage',
  'license',
  'attribution',
  // Its few words in the line of credits under the scene; layers with the same
  // credit share one.
  'credit',
  // Pages a person can read: who made it, and where the data is published.
  'homepage',
  'dataUrl',
  // Its own icon (src/editor/lib/geo/dataLayerIcons.jsx); the Geospatial icon
  // is for the Geospatial row only.
  'icon'
];

/**
 * Check a descriptor has every field the client relies on. Returns a list of
 * problems (empty when valid), so the registry test can report all of them.
 */
export function validateDataSource(source) {
  const problems = [];
  for (const field of REQUIRED_FIELDS) {
    if (source[field] === undefined || source[field] === '') {
      problems.push(`${source.id || '(no id)'}: missing ${field}`);
    }
  }
  if (source.id && !/^[a-z0-9-]+$/.test(source.id)) {
    // Ids appear in saved scenes and URLs; keep them plain.
    problems.push(`${source.id}: id must be lowercase letters, digits and -`);
  }
  if (source.kind && !Object.values(GEO_LAYER_KINDS).includes(source.kind)) {
    problems.push(`${source.id}: unknown kind ${source.kind}`);
  }
  const c = source.coverage;
  if (
    c &&
    !(
      c.west < c.east &&
      c.south < c.north &&
      [c.west, c.east].every((v) => v >= -180 && v <= 180) &&
      [c.south, c.north].every((v) => v >= -90 && v <= 90)
    )
  ) {
    problems.push(`${source.id}: coverage must be a lon/lat box`);
  }
  if (source.baseUrl && !source.baseUrl.endsWith('/')) {
    problems.push(`${source.id}: baseUrl must end with /`);
  }
  return problems;
}

// Sources added while the app runs, after the ones above.
let registered = [];

/** Add sources that are fetched rather than written here. */
export function registerDataSources(sources) {
  registered = [...registered, ...sources];
}

/** Every source known so far. */
export function allDataSources() {
  return [...GEO_DATA_SOURCES, ...registered];
}

export function getDataSource(id, registry = allDataSources()) {
  return registry.find((s) => s.id === id) || null;
}

/** True when (lon, lat) is inside the source's coverage: its box, and its
 * outline (`area`) when it has one. */
export function sourceCovers(source, longitude, latitude) {
  const c = source.coverage;
  return (
    Number.isFinite(longitude) &&
    Number.isFinite(latitude) &&
    longitude >= c.west &&
    longitude <= c.east &&
    latitude >= c.south &&
    latitude <= c.north &&
    (!source.area || areaContains(source.area, longitude, latitude))
  );
}

/** Can this build read the source: does it have the token it needs? */
export function sourceIsConfigured(source) {
  return !source.requiresToken || !!source.accessToken;
}

/** Usable sources whose coverage contains the location, in registry order. */
export function sourcesForLocation(
  longitude,
  latitude,
  registry = allDataSources()
) {
  return registry.filter(
    (s) => sourceIsConfigured(s) && sourceCovers(s, longitude, latitude)
  );
}

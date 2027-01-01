/**
 * Raster basemap provider registry (#1962 step B).
 *
 * Single source of truth mapping provider/style pairs to XYZ tile URL
 * templates, attribution strings, and key requirements for the tiled 2D
 * basemap (`tiled-basemap` component via street-geo's `tiles2d` map type,
 * and later the 2.5D ground — #1962 step D).
 *
 * Browser-visible keys must be scoped to the allowed origins and services.
 * Google satellite URLs also need a short-lived session before rendering.
 *
 * Pure module (no AFRAME/DOM/process.env): callers pass keys in, so unit
 * tests and future consumers (e.g. a Firebase key proxy) share the logic.
 */

// The OSMF donation-funded tile server: acceptable for local development
// only — its usage policy prohibits production app traffic. resolve() only
// falls back to it when the caller explicitly allows it (dev builds).
const OSM_DEV_PROVIDER = {
  name: 'OpenStreetMap (dev fallback)',
  attribution: '© OpenStreetMap contributors',
  requiresKey: false,
  styles: {
    default: {
      urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      maxLevel: 19
    }
  }
};

export const BASEMAP_PROVIDERS = {
  arcgis: {
    name: 'ArcGIS World Imagery',
    attribution:
      'Powered by Esri · Esri, Maxar, Earthstar Geographics, and the GIS User Community',
    requiresKey: true,
    styles: {
      satellite: {
        urlTemplate:
          'https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token={key}',
        maxLevel: 23
      }
    }
  },
  google: {
    name: 'Google Maps',
    attribution: 'Google Maps',
    requiresKey: true,
    styles: {
      satellite: {
        urlTemplate:
          'https://tile.googleapis.com/v1/2dtiles/{z}/{x}/{y}?session={session}&key={key}',
        maxLevel: 22
      }
    }
  },
  maptiler: {
    name: 'MapTiler',
    attribution: '© MapTiler © OpenStreetMap contributors',
    requiresKey: true,
    styles: {
      // Satellite imagery with street/label overlay — the closest match to
      // the legacy mapbox2d "satellite streets" look.
      hybrid: {
        urlTemplate:
          'https://api.maptiler.com/maps/hybrid/256/{z}/{x}/{y}.jpg?key={key}',
        maxLevel: 20
      },
      // Imagery only, no labels.
      satellite: {
        urlTemplate:
          'https://api.maptiler.com/tiles/satellite-v2/{z}/{x}/{y}.jpg?key={key}',
        maxLevel: 22,
        attribution: '© MapTiler · Satellite imagery'
      },
      light: {
        urlTemplate:
          'https://api.maptiler.com/maps/dataviz-light/256/{z}/{x}/{y}.png?key={key}',
        maxLevel: 20
      },
      dark: {
        urlTemplate:
          'https://api.maptiler.com/maps/dataviz-dark/256/{z}/{x}/{y}.png?key={key}',
        maxLevel: 20
      },
      // Vector-cartography raster: the 2.5D ground look (streets + names,
      // no imagery), replacing osm4vr's raster OSM tiles in step D.
      streets: {
        urlTemplate:
          'https://api.maptiler.com/maps/streets-v2/256/{z}/{x}/{y}.png?key={key}',
        maxLevel: 20
      }
    }
  },
  mapbox: {
    name: 'Mapbox',
    attribution: '© Mapbox © OpenStreetMap contributors',
    requiresKey: true,
    styles: {
      hybrid: {
        urlTemplate:
          'https://api.mapbox.com/styles/v1/mapbox/satellite-streets-v12/tiles/256/{z}/{x}/{y}?access_token={key}',
        maxLevel: 20
      },
      satellite: {
        urlTemplate:
          'https://api.mapbox.com/v4/mapbox.satellite/{z}/{x}/{y}.jpg90?access_token={key}',
        maxLevel: 22,
        attribution: '© Mapbox © Maxar'
      },
      streets: {
        urlTemplate:
          'https://api.mapbox.com/styles/v1/mapbox/streets-v12/tiles/256/{z}/{x}/{y}?access_token={key}',
        maxLevel: 20
      }
    }
  }
};

/**
 * Vector-tile sources carrying an OSM `building` layer with heights — the
 * 2.5D buildings layer's data source (replaces the public Overpass mirrors,
 * which shed load with 504s and rate-limit to 2 slots per IP). Both listed
 * tilesets follow the OpenMapTiles/Mapbox Streets convention: polygon
 * features in a `building` layer with `render_height`/`render_min_height`
 * (MapTiler) or `height`/`min_height` (Mapbox) in meters, plus `hide_3d`
 * on outlines whose building:parts are delivered separately.
 */
export const VECTOR_TILE_SOURCES = {
  maptiler: {
    urlTemplate: 'https://api.maptiler.com/tiles/v3/{z}/{x}/{y}.pbf?key={key}',
    // MapTiler Planet vector tiles end at z14 (~1.9 km at mid-latitudes).
    maxLevel: 14,
    buildingLayer: 'building',
    // OpenMapTiles street centerlines (#1930): LineStrings with a `class`
    // field (motorway…path) — no lane count or width, hence the class-based
    // width heuristic in osm-street-style.js.
    transportationLayer: 'transportation',
    heightKeys: ['render_height', 'height'],
    minHeightKeys: ['render_min_height', 'min_height']
  },
  mapbox: {
    urlTemplate:
      'https://api.mapbox.com/v4/mapbox.mapbox-streets-v8/{z}/{x}/{y}.mvt?access_token={key}',
    maxLevel: 16,
    buildingLayer: 'building',
    heightKeys: ['height'],
    minHeightKeys: ['min_height']
  }
};

/**
 * Resolve the building vector-tile source for a provider (same key
 * handling as resolveBasemapSource; no dev fallback exists — without a
 * key there is no buildings source and the caller disables the layer).
 *
 * @returns {{ urlTemplate, maxLevel, buildingLayer, heightKeys,
 *   minHeightKeys, attribution, providerName }|null}
 */
export function resolveVectorTileSource({
  provider = DEFAULT_BASEMAP_PROVIDER,
  keys = {}
} = {}) {
  const entry = BASEMAP_PROVIDERS[provider];
  const source = VECTOR_TILE_SOURCES[provider];
  const key = keys[provider];
  if (!entry || !source || !key) return null;
  return {
    ...source,
    urlTemplate: source.urlTemplate.replace(
      /{\s*key\s*}/g,
      encodeURIComponent(key)
    ),
    attribution: entry.attribution,
    providerName: entry.name
  };
}

// The 2D editor choice is independent of the 2.5D ground and vector source.
export const DEFAULT_IMAGERY = { provider: 'google', style: 'satellite' };
export const DEFAULT_BASEMAP_PROVIDER = 'maptiler';
export const DEFAULT_BASEMAP_STYLE = 'hybrid';
export const BASEMAP_STYLES = [
  'hybrid',
  'satellite',
  'streets',
  'light',
  'dark'
];

/**
 * The provider/style pair drawn for the saved one. Either field can be set
 * alone (AI tools, older scenes), leaving a pair no provider offers, such as
 * Google streets: the style wins, drawn by the default provider. The map and
 * the editor's picker both read the pair through here so they always agree.
 */
export function supportedBasemap({ basemapProvider, basemapStyle } = {}) {
  const provider = BASEMAP_PROVIDERS[basemapProvider]
    ? basemapProvider
    : DEFAULT_IMAGERY.provider;
  const style = BASEMAP_STYLES.includes(basemapStyle)
    ? basemapStyle
    : DEFAULT_IMAGERY.style;
  return {
    provider: BASEMAP_PROVIDERS[provider].styles[style]
      ? provider
      : DEFAULT_BASEMAP_PROVIDER,
    style
  };
}

/**
 * Resolve a provider/style pair to a ready-to-fetch tile source.
 *
 * @param {Object} options
 * @param {string} [options.provider] registry key (default maptiler)
 * @param {string} [options.style] style key (default hybrid)
 * @param {Object} [options.keys] API keys by provider, e.g.
 *   { maptiler: '...', mapbox: '...' } — callers read these from env config.
 * @param {boolean} [options.allowDevFallback] when the requested provider
 *   has no key, fall back to the OSM dev tiles instead of returning null.
 *   Pass true only in development builds (OSMF usage policy).
 * @returns {{ urlTemplate, attribution, maxLevel, providerName,
 *   isDevFallback }|null} null when the source cannot be resolved (unknown
 *   provider/style, or missing key without dev fallback).
 */
export function resolveBasemapSource({
  provider = DEFAULT_BASEMAP_PROVIDER,
  style = DEFAULT_BASEMAP_STYLE,
  keys = {},
  allowDevFallback = false
} = {}) {
  const entry = BASEMAP_PROVIDERS[provider];
  const styleEntry = entry?.styles?.[style];
  if (!entry || !styleEntry) {
    return null;
  }

  const key = keys[provider];
  if (entry.requiresKey && !key) {
    if (!allowDevFallback) {
      return null;
    }
    const fallbackStyle = OSM_DEV_PROVIDER.styles.default;
    return {
      urlTemplate: fallbackStyle.urlTemplate,
      attribution: OSM_DEV_PROVIDER.attribution,
      maxLevel: fallbackStyle.maxLevel,
      providerName: OSM_DEV_PROVIDER.name,
      isDevFallback: true
    };
  }

  return {
    urlTemplate: styleEntry.urlTemplate.replace(
      /{\s*key\s*}/g,
      encodeURIComponent(key || '')
    ),
    attribution: styleEntry.attribution || entry.attribution,
    maxLevel: styleEntry.maxLevel,
    providerName: entry.name,
    isDevFallback: false
  };
}

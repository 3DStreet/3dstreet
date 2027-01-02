/* global describe, it */

/**
 * Basemap provider registry (#1962 step B).
 *
 * The contract under test: provider/style pairs resolve to keyed URL
 * templates with attribution; a missing key either falls back to the OSM
 * dev tiles (only when the caller allows it — dev builds) or resolves to
 * nothing, so production can never silently point traffic at the OSMF
 * server against its usage policy.
 */

import assert from 'assert';
import {
  BASEMAP_PROVIDERS,
  BASEMAP_STYLES,
  supportedBasemap,
  DEFAULT_BASEMAP_PROVIDER,
  DEFAULT_BASEMAP_STYLE,
  resolveBasemapSource,
  resolveVectorTileSource
} from '../../src/tested/basemap-providers.js';

describe('resolveBasemapSource', () => {
  it('resolves the default provider/style with a key injected', () => {
    const source = resolveBasemapSource({ keys: { maptiler: 'abc123' } });
    assert.ok(source);
    assert.strictEqual(source.isDevFallback, false);
    assert.strictEqual(source.providerName, 'MapTiler');
    assert.ok(source.urlTemplate.includes('key=abc123'));
    // XYZ placeholders survive key injection for the tile loader
    assert.ok(source.urlTemplate.includes('{z}/{x}/{y}'));
    assert.ok(source.attribution.includes('OpenStreetMap'));
    assert.ok(Number.isFinite(source.maxLevel));
  });

  it('URI-encodes the injected key', () => {
    const source = resolveBasemapSource({ keys: { maptiler: 'a&b=c' } });
    assert.ok(source.urlTemplate.includes('key=a%26b%3Dc'));
    assert.ok(!source.urlTemplate.includes('a&b=c'));
  });

  it('resolves every registered provider/style pair', () => {
    for (const provider of Object.keys(BASEMAP_PROVIDERS)) {
      for (const style of Object.keys(BASEMAP_PROVIDERS[provider].styles)) {
        const source = resolveBasemapSource({
          provider,
          style,
          keys: { [provider]: 'k' }
        });
        assert.ok(source, `${provider}/${style} should resolve`);
        assert.ok(
          !source.urlTemplate.includes('{key}'),
          `${provider}/${style} should have its key placeholder filled`
        );
      }
    }
  });

  it('falls back to OSM dev tiles without a key only when allowed', () => {
    const source = resolveBasemapSource({ keys: {}, allowDevFallback: true });
    assert.ok(source);
    assert.strictEqual(source.isDevFallback, true);
    assert.ok(source.urlTemplate.includes('tile.openstreetmap.org'));
    assert.ok(!source.urlTemplate.includes('{key}'));
  });

  it('resolves to nothing without a key when fallback is not allowed', () => {
    // The production path: no key must mean no layer, never OSMF traffic.
    assert.strictEqual(resolveBasemapSource({ keys: {} }), null);
    assert.strictEqual(
      resolveBasemapSource({ keys: { mapbox: 'k' }, provider: 'maptiler' }),
      null
    );
  });

  it('resolves to nothing for unknown providers and styles', () => {
    assert.strictEqual(
      resolveBasemapSource({ provider: 'nope', keys: { nope: 'k' } }),
      null
    );
    assert.strictEqual(
      resolveBasemapSource({ style: 'nope', keys: { maptiler: 'k' } }),
      null
    );
  });

  it('keeps defaults pointing at a registered pair', () => {
    assert.ok(BASEMAP_PROVIDERS[DEFAULT_BASEMAP_PROVIDER]);
    assert.ok(
      BASEMAP_PROVIDERS[DEFAULT_BASEMAP_PROVIDER].styles[DEFAULT_BASEMAP_STYLE]
    );
    assert.ok(BASEMAP_STYLES.includes(DEFAULT_BASEMAP_STYLE));
  });
});

describe('resolveVectorTileSource', () => {
  it('resolves the MapTiler building tileset with the key substituted', () => {
    const source = resolveVectorTileSource({ keys: { maptiler: 'a&b' } });
    assert.ok(source);
    assert.ok(source.urlTemplate.includes('key=a%26b'));
    assert.ok(source.urlTemplate.includes('{z}/{x}/{y}.pbf'));
    assert.strictEqual(source.maxLevel, 14);
    assert.strictEqual(source.buildingLayer, 'building');
    assert.deepStrictEqual(source.heightKeys, ['render_height', 'height']);
    assert.strictEqual(source.providerName, 'MapTiler');
  });

  it('returns null without a key (no dev fallback for buildings)', () => {
    assert.strictEqual(resolveVectorTileSource({ keys: {} }), null);
    assert.strictEqual(
      resolveVectorTileSource({ provider: 'nope', keys: { nope: 'k' } }),
      null
    );
  });

  it('resolves the Mapbox tileset with its own height keys', () => {
    const source = resolveVectorTileSource({
      provider: 'mapbox',
      keys: { mapbox: 'tok' }
    });
    assert.ok(source.urlTemplate.includes('access_token=tok'));
    assert.deepStrictEqual(source.heightKeys, ['height']);
  });
});

describe('supportedBasemap', () => {
  const pair = (basemapProvider, basemapStyle) =>
    Object.values(supportedBasemap({ basemapProvider, basemapStyle })).join(
      '/'
    );
  it('keeps pairs a provider offers, and draws other styles with MapTiler', () => {
    assert.strictEqual(pair('google', 'satellite'), 'google/satellite');
    assert.strictEqual(pair('mapbox', 'streets'), 'mapbox/streets');
    assert.strictEqual(pair('google', 'streets'), 'maptiler/streets');
    assert.strictEqual(pair('mapbox', 'dark'), 'maptiler/dark');
    assert.strictEqual(pair(undefined, undefined), 'google/satellite');
    assert.strictEqual(pair('nope', 'nope'), 'google/satellite');
  });
});

describe('satellite comparison', () => {
  const satellite = (provider) =>
    resolveBasemapSource({
      provider,
      style: 'satellite',
      keys: { [provider]: 'k' }
    });
  it('uses raw satellite tiles and preserves the ArcGIS row/column order', () => {
    assert.match(satellite('maptiler').urlTemplate, /tiles\/satellite-v2/);
    assert.match(satellite('mapbox').urlTemplate, /v4\/mapbox\.satellite/);
    assert.ok(satellite('arcgis').urlTemplate.includes('/tile/{z}/{y}/{x}'));
    for (const provider of ['maptiler', 'mapbox', 'google']) {
      assert.strictEqual(satellite(provider).maxLevel, 22);
    }
  });
  it('applies Google attribution and local zoom limits without persisting sessions', async () => {
    const { googleSatellite } =
      await import('../../src/tested/google-satellite.js');
    const original = globalThis.fetch;
    const data = { ...satellite('google'), latitude: 37, longitude: -122 };
    const replies = [
      { session: 'a+b', expiry: '1800000000' },
      {
        copyright: 'Imagery vendor',
        maxZoomRects: [
          { west: -180, east: 180, south: -90, north: 90, maxZoom: 15 },
          { west: -123, east: -121, south: 36, north: 38, maxZoom: 20 },
          { west: 0, east: 10, south: 36, north: 38, maxZoom: 22 }
        ]
      }
    ];
    try {
      globalThis.fetch = async () => ({
        ok: true,
        json: async () => replies.shift()
      });
      const source = await googleSatellite(data);
      assert.strictEqual(source.maxLevel, 20);
      assert.ok(source.urlTemplate.includes('session=a%2Bb'));
      assert.ok(data.urlTemplate.includes('{session}'));
      assert.ok(source.attribution.includes('Imagery vendor'));
      assert.strictEqual(source.expiry, 1800000000000);
    } finally {
      globalThis.fetch = original;
    }
  });
});

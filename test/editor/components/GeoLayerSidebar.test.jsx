import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { IntlProvider } from 'react-intl';
import GeoLayerSidebar from '@/editor/components/elements/GeoLayerSidebar.jsx';
import { DATA_LAYER_ICONS } from '@/editor/lib/geo/dataLayerIcons.jsx';
import { GEO_DATA_SOURCES } from '@/tested/geo-data-sources.js';

// Its imports include JSX in a .js file, which the test transform refuses.
vi.mock('@/editor/components/elements/PanelFooter', () => ({
  default: () => null
}));

// The properties panel of a selected geospatial data layer.

const schema = {
  radius: { type: 'int', default: 20000 },
  water: { type: 'boolean', default: true },
  creeks: { type: 'boolean', default: true },
  period: { type: 'string', default: 'all', oneOf: ['all', 'year'] },
  pieceLength: { type: 'string', default: '100', oneOf: ['25', '100'] },
  height: { type: 'number', default: 10, min: 4 },
  detail: { type: 'string', default: 'medium', oneOf: ['low', 'medium'] },
  colorBy: { type: 'string', default: 'height', oneOf: ['height', 'class'] },
  pointSize: { type: 'number', default: 1 },
  routes: { type: 'boolean', default: true },
  vehicleSize: { type: 'number', default: 1 }
};

function show(source, geo, info = null) {
  const parent = document.createElement('a-entity');
  parent.getAttribute = () => geo;
  const layer = document.createElement('a-entity');
  layer.components = {
    'geo-layer': {
      schema,
      info,
      data: {
        source,
        opacity: 70,
        radius: 20000,
        water: true,
        creeks: true,
        period: 'all',
        pieceLength: '100',
        height: 10,
        detail: 'medium',
        colorBy: 'height',
        pointSize: 1,
        routes: true,
        vehicleSize: 1
      }
    }
  };
  parent.append(layer);
  render(
    <IntlProvider locale="en">
      <GeoLayerSidebar entity={layer} />
    </IntlProvider>
  );
}

beforeEach(() => vi.stubGlobal('AFRAME', { INSPECTOR: { execute: vi.fn() } }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('data layer panel', () => {
  it('shows the settings of its kind and where the data is from', () => {
    show('yelamu-1769', { longitude: -122.3937, latitude: 37.7955 });
    expect(screen.getByLabelText('Opacity (%)').value).toBe('70');
    expect(screen.getByText('Creeks')).toBeTruthy();
    expect(screen.getByText('Thomas Paras')).toBeTruthy();
    expect(screen.getByText('GPL-3.0-or-later')).toBeTruthy();
    expect(screen.queryByText(/outside this layer/)).toBeNull();
  });

  it('shows the settings of a street heat layer', () => {
    show('bike-bureau-reports', { longitude: -71.06, latitude: 42.36 });
    expect(screen.getByText('Period')).toBeTruthy();
    expect(screen.getByText('Length (m)')).toBeTruthy();
    expect(screen.getByText('Height (m)')).toBeTruthy();
    expect(screen.getByText('Radius (m)')).toBeTruthy();
    expect(screen.queryByText('Creeks')).toBeNull();
    expect(screen.queryByText(/no data near/)).toBeNull();
  });

  it('explains the colours of a bike lane layer', () => {
    show('bike-bureau-lanes', { longitude: -71.06, latitude: 42.36 });
    expect(screen.getByText('Painted')).toBeTruthy();
    expect(screen.getByText('Separated path')).toBeTruthy();
    expect(screen.getByText('Radius (m)')).toBeTruthy();
    expect(screen.queryByText('Period')).toBeNull();
  });

  it('says when there is no data near the scene', () => {
    show(
      'bike-bureau-reports',
      { longitude: 13.4, latitude: 52.5 },
      { status: 'empty' }
    );
    expect(screen.getByText(/no data near/)).toBeTruthy();
  });

  it('says what the feed of a transit layer is doing', () => {
    const place = { longitude: -122.4079, latitude: 37.7843 };
    const showFeed = (feed) => {
      cleanup();
      show('sf-muni', place, { status: 'ok', vehicles: 0, ...feed });
    };
    showFeed({ feed: 'live', vehicles: 412, reported: 1.7e9 });
    expect(screen.getByText(/412 vehicles shown/)).toBeTruthy();
    expect(screen.getByText('Routes')).toBeTruthy();
    expect(screen.getByText('Vehicle Size')).toBeTruthy();
    // The agency's license asks for this notice.
    expect(screen.getByText(/Reproduced with permission/)).toBeTruthy();
    showFeed({ feed: 'live' });
    expect(screen.getByText(/No vehicles are reporting/)).toBeTruthy();
    showFeed({ feed: 'not-configured' });
    expect(screen.getByText(/not available yet/)).toBeTruthy();
    showFeed({ feed: 'down' });
    expect(screen.getByText(/Trying again/)).toBeTruthy();
  });

  it('shows point cloud settings for a lidar survey', () => {
    show('usgs-lidar-sf-2023', { longitude: -122.3937, latitude: 37.7955 });
    expect(screen.getByText('Color By')).toBeTruthy();
    expect(screen.getByText('Detail')).toBeTruthy();
    expect(screen.queryByText('Creeks')).toBeNull();
    expect(screen.queryByText('Radius (m)')).toBeNull();
  });

  it.each(GEO_DATA_SOURCES)('links to pages about $id and its data', (s) => {
    show(s.id, { longitude: -122.3937, latitude: 37.7955 });
    const href = (name) => screen.getByRole('link', { name }).href;
    expect(href(/More info/)).toBe(s.homepage);
    expect(href(/Source data/)).toBe(s.dataUrl);
  });

  it('has an icon of its own for every source, and one for transit', () => {
    // Every city's transit is the same thing, so a new city needs no icon.
    const transit = GEO_DATA_SOURCES.filter((s) => s.kind === 'transit');
    expect(new Set(transit.map((s) => s.icon))).toEqual(new Set(['transit']));
    const icons = GEO_DATA_SOURCES.filter(
      (s) => !transit.slice(1).includes(s)
    ).map((s) => s.icon);
    expect(icons.filter((icon) => !DATA_LAYER_ICONS[icon])).toEqual([]);
    expect(new Set(icons).size).toBe(icons.length);
  });

  it('says when the scene is outside its coverage', () => {
    show('yelamu-1769', { longitude: 13.4, latitude: 52.5 });
    expect(screen.getByText(/outside this layer/)).toBeTruthy();
  });

  it('says when its source is gone, and keeps opacity', () => {
    show('retired', { longitude: -122.3937, latitude: 37.7955 });
    expect(screen.getByText(/no longer available/)).toBeTruthy();
    expect(screen.getByLabelText('Opacity (%)')).toBeTruthy();
    expect(screen.queryByText('Creeks')).toBeNull();
  });
});

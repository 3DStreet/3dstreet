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
  detail: { type: 'string', default: 'medium', oneOf: ['low', 'medium'] },
  colorBy: { type: 'string', default: 'height', oneOf: ['height', 'class'] },
  pointSize: { type: 'number', default: 1 }
};

function show(source, geo) {
  const parent = document.createElement('a-entity');
  parent.getAttribute = () => geo;
  const layer = document.createElement('a-entity');
  layer.components = {
    'geo-layer': {
      schema,
      data: {
        source,
        opacity: 70,
        radius: 20000,
        water: true,
        creeks: true,
        detail: 'medium',
        colorBy: 'height',
        pointSize: 1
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

  it('has an icon of its own for every source', () => {
    const icons = GEO_DATA_SOURCES.map((s) => s.icon);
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

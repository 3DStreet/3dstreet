import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { IntlProvider } from 'react-intl';
import GeoDataLayersSection from '@/editor/components/elements/GeoDataLayersSection.jsx';
import { LIVING_CITIES } from '@/living/cities.js';
import {
  livingCitySource,
  registerDataSources
} from '@/tested/geo-data-sources.js';

vi.mock('@/editor/lib/geo/useLidarSurveys.js', () => ({
  useLidarSurveys: () => 'ready'
}));

// A city as a build with an address for it would list it.
registerDataSources([
  {
    ...livingCitySource(LIVING_CITIES[0], 'https://cities.example/'),
    id: 'living-test',
    name: 'Living Test'
  }
]);

let execute, geo;
const hideMap = (value) => [
  'entityupdate',
  {
    entity: geo,
    component: 'street-geo',
    property: 'mapVisible',
    value,
    noSelectEntity: true
  }
];

function show(mapVisible, layer) {
  geo = document.createElement('a-entity');
  geo.getAttribute = () => ({ maps: 'google3d', mapVisible });
  if (layer) geo.append(layer);
  render(
    <IntlProvider locale="en">
      <GeoDataLayersSection
        entity={geo}
        latitude={42.3554}
        longitude={-71.0605}
      />
    </IntlProvider>
  );
  fireEvent.click(document.getElementById('geo-data-layer-living-test'));
  return execute.mock.calls[0];
}

beforeEach(() => {
  execute = vi.fn();
  vi.stubGlobal('AFRAME', { INSPECTOR: { execute, selectEntity: vi.fn() } });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('a Living Cities data layer', () => {
  it('is offered as beta and hides the base map in one undo step', () => {
    const [command, steps] = show(true);
    expect(screen.getByText('Living Test')).toBeTruthy();
    expect(screen.getAllByText('Beta').length).toBeGreaterThan(0);
    expect(command).toBe('multi');
    expect(steps[0]).toEqual(hideMap(false));
    expect(steps[1]).toMatchObject([
      'entitycreate',
      { components: { 'geo-layer': { source: 'living-test' } } }
    ]);
  });

  it('leaves a base map that is already hidden alone', () => {
    expect(show(false)[1].map(([name]) => name)).toEqual(['entitycreate']);
  });

  it('shows the base map again when it is removed', () => {
    const layer = document.createElement('a-entity');
    layer.setAttribute('geo-layer', '');
    layer.getAttribute = () => ({ source: 'living-test' });
    expect(show(false, layer)[1]).toEqual([
      hideMap(true),
      ['entityremove', layer]
    ]);
  });
});

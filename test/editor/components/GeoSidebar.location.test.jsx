/**
 * The Geospatial panel once a location is set: the location card, which marks
 * a location the picker has just set, and the base map choice.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen
} from '@testing-library/react';
import { IntlProvider } from 'react-intl';
import GeoSidebar, {
  LivingLocation,
  LocationCard
} from '@/editor/components/elements/GeoSidebar.jsx';
import useStore from '@/store.js';

vi.mock('@/editor/contexts/index.js', () => ({
  useAuthContext: () => ({ currentUser: null, tokenProfile: null })
}));

const geoData = {
  latitude: 37.7793,
  longitude: -122.4193,
  ellipsoidalHeight: -16,
  orthometricHeight: 0,
  locationString: 'San Francisco, CA',
  intersectionString: 'Market St & Van Ness Ave',
  maps: 'google3d',
  opacity: 100,
  enableFlattening: true
};

const wrap = (ui) =>
  render(
    <IntlProvider locale="en" messages={{}}>
      {ui}
    </IntlProvider>
  );

const showCard = (props) =>
  wrap(
    <LocationCard
      geoData={geoData}
      onChangeLocation={vi.fn()}
      onUpgrade={vi.fn()}
      {...props}
    />
  );

const card = () =>
  screen.getByText('San Francisco, CA').closest('.card, div[class*=card]');

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  useStore.setState({ geoLocationSetAt: null, baseMapSelected: false });
});

describe('the location card', () => {
  it('shows the place, its intersection, a sea-level elevation and the coordinates', () => {
    showCard();
    expect(screen.getByText('San Francisco, CA')).toBeTruthy();
    expect(screen.getByText('Near Market St & Van Ness Ave')).toBeTruthy();
    expect(screen.getByText('Elevation 0 m')).toBeTruthy();
    expect(screen.getByText('37.77930, -122.41930')).toBeTruthy();
  });

  it('flies back to the scene, even without geo tokens', () => {
    const flyToDefaultView = vi.fn();
    vi.stubGlobal('AFRAME', { INSPECTOR: { controls: { flyToDefaultView } } });
    showCard({ geoToken: 0 });
    fireEvent.click(screen.getByText('Go to Location'));
    expect(flyToDefaultView).toHaveBeenCalledOnce();
  });

  it('marks a location only when the picker has just set it, and once', () => {
    showCard();
    const plain = card().className;
    act(() => useStore.getState().geoLocationApplied());
    expect(card().className).not.toBe(plain);
    act(() => vi.advanceTimersByTime(2000));
    expect(card().className).toBe(plain);
    expect(useStore.getState().geoLocationSetAt).toBe(null);
  });

  it('counts free tokens, and offers Pro instead of the picker only when there are none', () => {
    const { unmount } = showCard({ geoToken: 2 });
    expect(screen.getByText('2 free left')).toBeTruthy();
    expect(screen.queryByText(/Upgrade to Pro/)).toBeNull();
    unmount();
    const onUpgrade = vi.fn();
    showCard({ geoToken: 0, onUpgrade });
    expect(screen.getByText(/out of free geo tokens/)).toBeTruthy();
    expect(screen.queryByText('Change Location')).toBeNull();
    expect(screen.queryByText(/free left/)).toBeNull();
    fireEvent.click(screen.getByText(/Upgrade to Pro/));
    expect(onUpgrade).toHaveBeenCalledTimes(1);
    cleanup();
    showCard({ geoToken: 2, isPro: true });
    expect(screen.queryByText(/free left/)).toBeNull();
  });
});

describe('setting a location', () => {
  const source = {
    coverage: { west: -71.34, east: -70.74, south: 42.15, north: 42.58 }
  };
  it('offers the current scene pin and accepts a new Greater Boston location', () => {
    const onApply = vi.fn();
    wrap(
      <LivingLocation
        source={source}
        geo={{ latitude: 42.3736, longitude: -71.119 }}
        onApply={onApply}
      />
    );
    expect(
      screen.getByText('Living Cities · Greater Boston').textContent
    ).toContain('Beta');
    const field = screen.getByLabelText('Latitude, longitude');
    expect(field.value).toBe('42.3736, -71.119');
    fireEvent.change(field, { target: { value: '42.2512, -71.0038' } });
    fireEvent.click(screen.getByText('Set Location'));
    expect(onApply).toHaveBeenCalledWith({
      latitude: 42.2512,
      longitude: -71.0038
    });
  });
  it('rejects malformed coordinates and leaves the map unchanged when outside coverage', () => {
    const onApply = vi.fn();
    const onCancel = vi.fn();
    wrap(
      <LivingLocation source={source} onApply={onApply} onCancel={onCancel} />
    );
    const field = screen.getByLabelText('Latitude, longitude');
    expect(field.value).toBe('42.3554, -71.0605');
    for (const value of [
      '42.35,',
      '42.35, -71.05abc',
      '42.35, -71.05, 2',
      '0, 0'
    ]) {
      fireEvent.change(field, { target: { value } });
      expect(screen.getByText('Set Location').closest('button').disabled).toBe(
        true
      );
      fireEvent.submit(field.form);
    }
    expect(screen.getByRole('status').textContent).toMatch(/outside/);
    fireEvent.click(screen.getByText('Cancel'));
    expect(onApply).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalledOnce();
  });
  it('closes the picker onto the Properties tab, not back to another modal', () => {
    useStore.setState({
      modal: 'geo',
      previousModal: 'new',
      rightPanelVisible: false,
      rightPanelTab: 'console'
    });
    useStore.getState().geoLocationApplied();
    const state = useStore.getState();
    expect(state.modal).toBe(null);
    expect(state.previousModal).toBe(null);
    expect(state.rightPanelVisible).toBe(true);
    expect(state.rightPanelTab).toBe('properties');
  });
});

describe('the base map', () => {
  const showPanel = (maps, more) => {
    const execute = vi.fn();
    vi.stubGlobal('AFRAME', { INSPECTOR: { execute }, scenes: [] });
    const entity = document.createElement('div');
    entity.components = {
      'street-geo': {
        data: { ...geoData, maps, ...more },
        hasSuggestedLocation: () => true,
        isGeospatialActivated: () => true
      }
    };
    wrap(<GeoSidebar entity={entity} />);
    return { execute, entity };
  };
  const pressed = () =>
    screen
      .getAllByRole('button', { pressed: true })
      .map((button) => button.textContent);

  it('recommends Google and groups the available 2D styles', async () => {
    vi.useRealTimers();
    const { execute } = showPanel('tiles2d');
    const trigger = screen.getByRole('button', { name: '2D source' });
    expect(trigger.textContent).toContain('Google Satellite');
    fireEvent.keyDown(trigger, { key: 'Enter' });
    expect(await screen.findByText('Recommended')).toBeTruthy();
    expect(screen.getByText('Satellite imagery')).toBeTruthy();
    expect(screen.getByText('Illustrated maps')).toBeTruthy();
    expect(screen.queryByText('Mapbox Hybrid')).toBeNull();
    expect(screen.getByText('Light')).toBeTruthy();
    expect(screen.getByText('Dark')).toBeTruthy();
    const items = screen.getAllByRole('menuitem');
    expect(items).toHaveLength(8);
    for (const item of items.slice(0, 4)) {
      expect(item.querySelector('img')?.getAttribute('src')).toMatch(
        /^\/ui_assets\/cards\/icons\//
      );
    }
    fireEvent.click(screen.getByText('Satellite with labels'));
    expect(execute).toHaveBeenCalledWith('multi', [
      [
        'entityupdate',
        expect.objectContaining({ property: 'basemapStyle', value: 'hybrid' })
      ],
      [
        'entityupdate',
        expect.objectContaining({
          property: 'basemapProvider',
          value: 'maptiler'
        })
      ]
    ]);
  });

  it('shows a saved source instead of overriding it with the recommendation', () => {
    showPanel('tiles2d', {
      basemapProvider: 'maptiler',
      basemapStyle: 'streets'
    });
    expect(
      screen.getByRole('button', { name: '2D source' }).textContent
    ).toContain('Streets');
  });

  it('sets the chosen map without selecting', () => {
    const { execute, entity } = showPanel('google3d');
    expect(pressed()).toEqual(['Google 3D']);
    fireEvent.click(screen.getByText('2.5D Buildings'));
    expect(execute).toHaveBeenCalledWith('entityupdate', {
      entity,
      component: 'street-geo',
      property: 'maps',
      value: 'osm3d',
      noSelectEntity: true
    });
  });

  it('keeps the assumed Boston preview in place while another map needs activation', () => {
    const { execute, entity } = showPanel('living', {
      latitude: 42.3554,
      longitude: -71.0605,
      ellipsoidalHeight: null
    });
    const component = entity.components['street-geo'];
    component.isGeospatialActivated = () => false;
    component.livingPreview = { latitude: 42.3554, longitude: -71.0605 };
    component.offerGeospatialActivation = vi.fn();
    for (const map of ['2.5D Buildings', '2D Satellite', 'Google 3D']) {
      fireEvent.click(screen.getByText(map));
    }
    expect(component.offerGeospatialActivation).toHaveBeenCalledTimes(3);
    expect(execute).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('No Map'));
    expect(execute).toHaveBeenCalledWith('entityupdate', {
      entity,
      component: 'street-geo',
      property: 'maps',
      value: 'none',
      noSelectEntity: true
    });
  });

  it('shows a hidden map again, by asking or by choosing one', () => {
    const { execute, entity } = showPanel('google3d', { mapVisible: false });
    const update = {
      entity,
      component: 'street-geo',
      noSelectEntity: true
    };
    fireEvent.click(screen.getByText('Show'));
    expect(execute).toHaveBeenLastCalledWith('entityupdate', {
      ...update,
      property: 'mapVisible',
      value: true
    });
    fireEvent.click(screen.getByText('2D Satellite'));
    expect(execute).toHaveBeenLastCalledWith('multi', [
      ['entityupdate', { ...update, property: 'maps', value: 'tiles2d' }],
      ['entityupdate', { ...update, property: 'mapVisible', value: true }]
    ]);
  });

  it('is all the panel shows while the Base map row is selected', () => {
    useStore.setState({ baseMapSelected: true });
    showPanel('google3d');
    expect(pressed()).toEqual(['Google 3D']);
    expect(screen.getByText('Opacity (%)')).toBeTruthy();
    expect(screen.queryByText('San Francisco, CA')).toBeNull();
    expect(screen.queryByText('Terrain Flattening')).toBeNull();
  });

  it('offers flattening for Google 3D only, and no opacity without a map', () => {
    showPanel('google3d');
    expect(screen.getByText('Terrain Flattening')).toBeTruthy();
    cleanup();
    showPanel('mapbox2d');
    expect(pressed()).toEqual(['2D Satellite']);
    expect(screen.queryByText('Terrain Flattening')).toBeNull();
    expect(screen.getByText('Opacity (%)')).toBeTruthy();
    cleanup();
    showPanel('none');
    expect(screen.queryByText('Opacity (%)')).toBeNull();
  });
});

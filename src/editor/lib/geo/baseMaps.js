import { defineMessages } from 'react-intl';
import {
  livingSource,
  sourceCovers
} from '../../../tested/geo-data-sources.js';
import { baseMapType } from '../../../tested/base-map.js';

/** The base maps as the editor names and shows them. */

const messages = defineMessages({
  google3d: { id: 'geoSidebar.mapGoogle3dAlt', defaultMessage: 'Google 3D' },
  google3dHint: {
    id: 'geoSidebar.mapGoogle3d',
    defaultMessage: 'Google 3D Map Tiles'
  },
  tiles2d: { id: 'geoSidebar.mapTiles2dAlt', defaultMessage: '2D Satellite' },
  tiles2dHint: {
    id: 'geoSidebar.mapTiles2d',
    defaultMessage: '2D Satellite Map Tiles'
  },
  osm3d: {
    id: 'geoSidebar.mapOsm3dName',
    defaultMessage: '2.5D Buildings'
  },
  osm3dHint: {
    id: 'geoSidebar.mapOsm3d',
    defaultMessage: 'Open Street Map 2.5D Buildings'
  },
  living: { id: 'geoSidebar.living', defaultMessage: 'Living Cities' },
  livingHint: {
    id: 'geoSidebar.livingHint',
    defaultMessage: 'Boston · terrain elevation'
  },
  none: { id: 'geoSidebar.mapNone', defaultMessage: 'No Map' }
});

export const NO_BASE_MAP = 'none';

export const BASE_MAPS = [
  {
    value: 'google3d',
    thumb: '/ui_assets/map-icon1.jpg',
    name: messages.google3d,
    hint: messages.google3dHint
  },
  {
    value: 'tiles2d',
    thumb: '/ui_assets/map-icon2.jpg',
    name: messages.tiles2d,
    hint: messages.tiles2dHint
  },
  {
    value: 'osm3d',
    thumb: '/ui_assets/map-icon3.jpg',
    name: messages.osm3d,
    hint: messages.osm3dHint
  },
  ...(livingSource
    ? [
        {
          value: livingSource.id,
          thumb: '/ui_assets/living.svg',
          name: messages.living,
          hint: messages.livingHint
        }
      ]
    : []),
  {
    value: NO_BASE_MAP,
    thumb: null,
    name: messages.none,
    hint: messages.none
  }
];

/** The entry of the scene's base map. */
export function currentBaseMap(geo) {
  const type = baseMapType(geo);
  return (
    BASE_MAPS.find(({ value }) => value === type) ??
    BASE_MAPS.find(({ value }) => value === NO_BASE_MAP)
  );
}

/** `street-geo` data once the location is activated (a map can show), or null. */
export function activatedGeo(geoEl) {
  const component = geoEl?.components?.['street-geo'];
  return component?.isGeospatialActivated?.() || component?.livingPreview
    ? component.data
    : null;
}

const geoUpdate = (entity, property, value) => [
  'entityupdate',
  { entity, component: 'street-geo', property, value, noSelectEntity: true }
];

export function updateGeo(entity, property, value) {
  return AFRAME.INSPECTOR.execute(...geoUpdate(entity, property, value));
}

export function chooseImagery(entity, provider, style) {
  return AFRAME.INSPECTOR.execute('multi', [
    geoUpdate(entity, 'basemapStyle', style),
    geoUpdate(entity, 'basemapProvider', provider)
  ]);
}

/** Choose a map. Choosing one also shows it, in the same undo step. */
export function chooseBaseMap(entity, geo, maps, intl) {
  const component = entity.components?.['street-geo'];
  // Stage the real layer before committing the undoable choice. A later
  // selection or location update removes the pending layer.
  if (component?.living && geo.maps !== 'living') {
    component.removeMapType('living');
  }
  if (component?.livingPreview && maps !== 'living' && maps !== NO_BASE_MAP) {
    component.offerGeospatialActivation();
    return;
  }
  if (maps === 'living' && geo.maps !== 'living') {
    if (
      !livingSource ||
      !sourceCovers(livingSource, geo.longitude, geo.latitude)
    ) {
      return;
    }
    if (geo.opacity !== 0 && geo.mapVisible !== false) {
      component.livingCreate();
      const layer = component.living;
      layer.addEventListener(
        'geo-layer-built',
        () => {
          if (layer === component.living) updateGeo(entity, 'maps', maps);
        },
        { once: true }
      );
      layer.addEventListener(
        'geo-layer-error',
        () => {
          if (layer !== component.living) return;
          component.removeMapType('living');
          STREET.notify.errorMessage(
            intl.formatMessage({
              id: 'living.loadError',
              defaultMessage: 'Living Cities could not load Boston.'
            })
          );
        },
        { once: true }
      );
      return;
    }
  }
  return geo.mapVisible === false
    ? AFRAME.INSPECTOR.execute('multi', [
        geoUpdate(entity, 'maps', maps),
        geoUpdate(entity, 'mapVisible', true)
      ])
    : updateGeo(entity, 'maps', maps);
}

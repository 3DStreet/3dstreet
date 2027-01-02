import PropTypes from 'prop-types';
import { useEffect, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import posthog from 'posthog-js';
import Collapsible from '../Collapsible';
import BooleanWidget from '../widgets/BooleanWidget';
import ExternalLink from './ExternalLink';
import { LivingBeta } from './LivingControls';
import Events from '../../lib/Events';
import { dataLayerEntities } from '../../lib/geo/dataLayers.js';
import { useLidarSurveys } from '../../lib/geo/useLidarSurveys.js';
import { dataSourceIcon } from '../../lib/geo/dataLayerIcons.jsx';
import {
  allDataSources,
  sourcesForLocation
} from '../../../tested/geo-data-sources.js';

// Data layers (#2090) in the Geospatial panel: the sources that cover the
// scene's location, each switched on or off. An added layer is a `geo-layer`
// entity listed under the Geospatial row, and its settings are in its own
// panel (GeoLayerSidebar). A layer the scene has outside its coverage (left
// behind by a location change) stays listed, so it can be removed here too.
// Doc: docs/geo-data-layers.md.

const nameStyle = { textTransform: 'none', flex: '1 1 auto', width: 'auto' };

const DataSourceRow = ({ geoEl, source, layerEl }) => {
  const intl = useIntl();
  // A layer that replaces the base map hides it, and shows it again when it is
  // removed, in the same undo step. The map chosen stays as it was.
  const baseMapCommand = (shown) => {
    const isShown = geoEl.getAttribute('street-geo')?.mapVisible !== false;
    if (!source.coversBaseMap || isShown === shown) return [];
    return [
      [
        'entityupdate',
        {
          entity: geoEl,
          component: 'street-geo',
          property: 'mapVisible',
          value: shown,
          noSelectEntity: true
        }
      ]
    ];
  };
  const toggle = () => {
    if (layerEl) {
      posthog.capture('geo_data_layer_removed', { source: source.id });
      AFRAME.INSPECTOR.execute('multi', [
        ...baseMapCommand(true),
        ['entityremove', layerEl]
      ]);
    } else {
      posthog.capture('geo_data_layer_added', { source: source.id });
      AFRAME.INSPECTOR.execute('multi', [
        ...baseMapCommand(false),
        [
          'entitycreate',
          {
            parentEl: geoEl,
            'data-layer-name': source.name,
            components: {
              'geo-layer': { source: source.id, ...source.defaults }
            },
            noSelectEntity: true
          }
        ]
      ]);
    }
  };

  return (
    // The name takes the row: propertyRow's label column would cut it short.
    <div
      className="propertyRow"
      style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
      title={source.description}
    >
      {dataSourceIcon(source.id)}
      {layerEl ? (
        <button
          type="button"
          className="text"
          style={{
            ...nameStyle,
            background: 'none',
            border: 'none',
            padding: 0,
            color: 'inherit',
            textAlign: 'left',
            textDecoration: 'underline dotted',
            cursor: 'pointer'
          }}
          onClick={() => AFRAME.INSPECTOR.selectEntity(layerEl)}
        >
          {source.name}
        </button>
      ) : (
        <label
          className="text"
          htmlFor={`geo-data-layer-${source.id}`}
          style={nameStyle}
        >
          {source.name}
        </label>
      )}
      {source.beta && <LivingBeta />}
      <ExternalLink
        href={source.homepage}
        title={intl.formatMessage(
          {
            id: 'geoDataLayers.moreInfoAbout',
            defaultMessage: 'More info about {name}'
          },
          { name: source.name }
        )}
      />
      <BooleanWidget
        id={`geo-data-layer-${source.id}`}
        name={source.id}
        value={!!layerEl}
        onChange={toggle}
      />
    </div>
  );
};

DataSourceRow.propTypes = {
  geoEl: PropTypes.object.isRequired,
  source: PropTypes.object.isRequired,
  layerEl: PropTypes.object
};

const GeoDataLayersSection = ({ entity, latitude, longitude }) => {
  const [, forceUpdate] = useState({});
  const surveys = useLidarSurveys();

  useEffect(() => {
    const onAddRemove = () => forceUpdate({});
    Events.on('entitycreated', onAddRemove);
    Events.on('entityremoved', onAddRemove);
    return () => {
      Events.off('entitycreated', onAddRemove);
      Events.off('entityremoved', onAddRemove);
    };
  }, [entity]);

  const covering = sourcesForLocation(longitude, latitude);
  const layers = dataLayerEntities(entity);
  const layerFor = (id) =>
    layers.find((el) => el.getAttribute('geo-layer')?.source === id);
  const sources = allDataSources().filter(
    (s) => covering.includes(s) || layerFor(s.id)
  );

  return (
    <Collapsible sectionKey="geo-data-layers">
      <div className="componentHeader collapsible-header">
        <span className="componentTitle">
          <span>
            <FormattedMessage
              id="geoDataLayers.title"
              defaultMessage="Data Layers"
            />
          </span>
        </span>
      </div>
      <div className="collapsible-content">
        {sources.length === 0 ? (
          <div style={{ fontSize: '12px', color: '#aaa' }}>
            <FormattedMessage
              id="geoDataLayers.none"
              defaultMessage="No data layers cover this location yet."
            />
          </div>
        ) : (
          sources.map((source) => (
            <DataSourceRow
              key={source.id}
              geoEl={entity}
              source={source}
              layerEl={layerFor(source.id)}
            />
          ))
        )}
        {surveys === 'failed' && (
          <div style={{ fontSize: '12px', color: '#e0b060' }}>
            <FormattedMessage
              id="geoDataLayers.surveysFailed"
              defaultMessage="Could not load the list of lidar surveys. Check your connection and reopen this panel."
            />
          </div>
        )}
      </div>
    </Collapsible>
  );
};

GeoDataLayersSection.propTypes = {
  entity: PropTypes.object.isRequired,
  latitude: PropTypes.number,
  longitude: PropTypes.number
};

export default GeoDataLayersSection;

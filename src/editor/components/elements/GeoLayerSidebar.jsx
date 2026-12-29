import PropTypes from 'prop-types';
import { useEffect, useState } from 'react';
import { FormattedMessage, defineMessages, useIntl } from 'react-intl';
import Collapsible from '../Collapsible';
import OpacitySliderRow from '../widgets/OpacitySliderRow';
import PropertyRow from './PropertyRow';
import PanelFooter from './PanelFooter';
import { MAX_PHOTO_RADIUS_M } from '../../../tested/street-photos.js';
import { StreetPhotoDetails, StreetPhotoSearch } from './StreetPhotos';
import ExternalLink from './ExternalLink';
import styles from './DataSourceLinks.module.scss';
import Events from '../../lib/Events';
import { useLidarSurveys } from '../../lib/geo/useLidarSurveys.js';
import { isUnloadedSurvey } from '../../../usgs-lidar-sources.js';
import {
  GEO_LAYER_KINDS,
  getDataSource,
  sourceCovers
} from '../../../tested/geo-data-sources.js';

const messages = defineMessages({
  radius: { id: 'geoLayerSidebar.radius', defaultMessage: 'Radius (m)' },
  water: { id: 'geoLayerSidebar.water', defaultMessage: 'Water' },
  creeks: { id: 'geoLayerSidebar.creeks', defaultMessage: 'Creeks' },
  period: { id: 'geoLayerSidebar.period', defaultMessage: 'Period' },
  pieceLength: {
    id: 'geoLayerSidebar.pieceLength',
    defaultMessage: 'Length (m)'
  },
  height: { id: 'geoLayerSidebar.height', defaultMessage: 'Height (m)' },
  detail: { id: 'geoLayerSidebar.detail', defaultMessage: 'Detail' },
  colorBy: { id: 'geoLayerSidebar.colorBy', defaultMessage: 'Color By' },
  pointSize: {
    id: 'geoLayerSidebar.pointSize',
    defaultMessage: 'Point Size'
  },
  routes: { id: 'geoLayerSidebar.routes', defaultMessage: 'Routes' },
  vehicleSize: {
    id: 'geoLayerSidebar.vehicleSize',
    defaultMessage: 'Vehicle Size'
  }
});

// What a live layer's feed is doing (`info.feed`, geo-layer-transit.js).
const feedMessages = defineMessages({
  loading: {
    id: 'geoLayerSidebar.feedLoading',
    defaultMessage: 'Waiting for vehicle positions…'
  },
  live: {
    id: 'geoLayerSidebar.feedLive',
    defaultMessage:
      '{count, plural, one {# vehicle} other {# vehicles}} shown. Last report: {time}.'
  },
  none: {
    id: 'geoLayerSidebar.feedNone',
    defaultMessage: 'No vehicles are reporting in this area right now.'
  },
  'not-configured': {
    id: 'geoLayerSidebar.feedNotConfigured',
    defaultMessage:
      'Live vehicle positions are not available yet. The routes are shown.'
  },
  down: {
    id: 'geoLayerSidebar.feedDown',
    defaultMessage:
      'The agency is not sending vehicle positions right now. Trying again shortly.'
  }
});

// The settings each kind of layer has besides opacity: geo-layer properties.
const KIND_SETTINGS = {
  [GEO_LAYER_KINDS.TERRAIN_GRID]: ['radius', 'water', 'creeks'],
  [GEO_LAYER_KINDS.STREET_HEAT]: ['radius', 'period', 'pieceLength', 'height'],
  [GEO_LAYER_KINDS.BIKE_LANES]: ['radius'],
  [GEO_LAYER_KINDS.POINT_CLOUD]: ['detail', 'colorBy', 'pointSize'],
  [GEO_LAYER_KINDS.STREET_PHOTOS]: ['radius'],
  [GEO_LAYER_KINDS.TRANSIT]: ['radius', 'routes', 'vehicleSize']
};

// Narrower limits than the geo-layer property's own.
const SETTING_LIMITS = {
  [GEO_LAYER_KINDS.STREET_PHOTOS]: { radius: { max: MAX_PHOTO_RADIUS_M } }
};

const AboutRow = ({ label, children }) => (
  <div className="propertyRow">
    <div className="fakePropertyRowLabel">{label}</div>
    <div
      className="fakePropertyRowValue"
      style={{ fontSize: '12px', color: '#ccc' }}
    >
      {children}
    </div>
  </div>
);

AboutRow.propTypes = {
  label: PropTypes.node.isRequired,
  children: PropTypes.node
};

const noteStyle = {
  fontSize: '12px',
  lineHeight: 1.45,
  color: '#b8b8b8',
  padding: '4px 12px'
};

const FeedStatus = ({ info }) => {
  const intl = useIntl();
  const { feed, vehicles, reported } = info;
  const isLive = feed === 'live';
  return (
    <div
      style={{
        ...noteStyle,
        ...(!isLive && feed !== 'loading' && { color: '#e0b060' })
      }}
    >
      {intl.formatMessage(
        feedMessages[isLive && !vehicles ? 'none' : feed],
        isLive && vehicles
          ? {
              count: vehicles,
              time: intl.formatTime(reported * 1000, { timeStyle: 'medium' })
            }
          : undefined
      )}
    </div>
  );
};

FeedStatus.propTypes = { info: PropTypes.object.isRequired };

/**
 * Properties of a selected data layer (a `geo-layer` entity under
 * #reference-layers): its display settings, then where its data comes from.
 * Doc: docs/geo-data-layers.md.
 */
const GeoLayerSidebar = ({ entity }) => {
  const intl = useIntl();
  const [, forceUpdate] = useState({});

  useEffect(() => {
    const onUpdate = (detail) => {
      // The layer's own settings, or the scene's location (coverage note).
      if (detail.entity === entity || detail.component === 'street-geo') {
        forceUpdate({});
      }
    };
    // Its data arrives after the entity does.
    const onBuilt = () => forceUpdate({});
    Events.on('entityupdate', onUpdate);
    entity.addEventListener('geo-layer-built', onBuilt);
    entity.addEventListener('geo-layer-info', onBuilt);
    return () => {
      Events.off('entityupdate', onUpdate);
      entity.removeEventListener('geo-layer-built', onBuilt);
      entity.removeEventListener('geo-layer-info', onBuilt);
    };
  }, [entity]);

  const component = entity.components?.['geo-layer'];
  const needsSurveys = isUnloadedSurvey(component?.data?.source);
  const surveys = useLidarSurveys(needsSurveys);
  if (!component?.data) return null;
  const { data, schema } = component;
  const source = getDataSource(data.source);
  const geo = entity.parentElement?.getAttribute('street-geo');
  const isOutside =
    !!source && !!geo && !sourceCovers(source, geo.longitude, geo.latitude);

  return (
    <div className="geo-sidebar">
      <div className="geo-controls">
        <div className="details">
          {!source && !(needsSurveys && surveys === 'loading') && (
            <div style={{ ...noteStyle, color: '#e0b060' }}>
              <FormattedMessage
                id="geoLayerSidebar.unknownSource"
                defaultMessage="This layer's data source is no longer available."
              />
            </div>
          )}
          {isOutside && (
            <div style={{ ...noteStyle, color: '#e0b060' }}>
              <FormattedMessage
                id="geoDataLayers.outsideCoverage"
                defaultMessage="This scene's location is outside this layer's coverage."
              />
            </div>
          )}
          {component.info?.status === 'empty' && (
            <div style={{ ...noteStyle, color: '#e0b060' }}>
              <FormattedMessage
                id="geoLayerSidebar.empty"
                defaultMessage="This layer has no data near this scene for these settings."
              />
            </div>
          )}
          {source?.kind === GEO_LAYER_KINDS.TRANSIT && component.info?.feed && (
            <FeedStatus info={component.info} />
          )}
          {source?.kind === GEO_LAYER_KINDS.STREET_PHOTOS &&
            component.info?.status !== 'empty' && (
              <StreetPhotoDetails
                layerPhotoCount={component.info?.shown ?? 0}
              />
            )}
          <OpacitySliderRow
            id="geo-layer-opacity"
            label={intl.formatMessage({
              id: 'geoDataLayers.opacity',
              defaultMessage: 'Opacity (%)'
            })}
            min={0}
            max={100}
            step={1}
            value={data.opacity}
            onCommit={(value) =>
              AFRAME.INSPECTOR.execute('entityupdate', {
                entity,
                component: 'geo-layer',
                property: 'opacity',
                value,
                noSelectEntity: true
              })
            }
            showNumberInput
          />
          {(KIND_SETTINGS[source?.kind] ?? []).map((name) => (
            <PropertyRow
              key={name}
              name={name}
              label={intl.formatMessage(messages[name])}
              schema={{
                ...schema[name],
                ...SETTING_LIMITS[source.kind]?.[name]
              }}
              data={data[name]}
              componentname="geo-layer"
              isSingle={false}
              entity={entity}
              noSelectEntity={true}
            />
          ))}
          {source?.kind === GEO_LAYER_KINDS.STREET_PHOTOS && (
            <>
              <div style={noteStyle}>
                <FormattedMessage
                  id="streetPhotos.radiusLimit"
                  defaultMessage="Up to {max} m, around the scene's location or where you search."
                  values={{ max: MAX_PHOTO_RADIUS_M }}
                />
              </div>
              <StreetPhotoSearch entity={entity} />
            </>
          )}
          {source?.legend?.map(({ color, label }) => (
            <div
              key={label}
              style={{
                ...noteStyle,
                display: 'flex',
                alignItems: 'center',
                gap: '8px'
              }}
            >
              <span
                style={{
                  width: '24px',
                  height: '8px',
                  borderRadius: '2px',
                  background: color
                }}
              />
              {label}
            </div>
          ))}
          {source && (
            <Collapsible sectionKey="geo-layer-about">
              <div className="componentHeader collapsible-header">
                <span className="componentTitle">
                  <span>
                    <FormattedMessage
                      id="geoDataLayers.sourceLink"
                      defaultMessage="About this source"
                    />
                  </span>
                </span>
              </div>
              <div className="collapsible-content">
                {source.logo && (
                  <a
                    href={source.homepage}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ display: 'inline-block', margin: '4px 12px' }}
                  >
                    <img
                      src={source.logo}
                      alt={source.provider}
                      style={{ display: 'block', height: '36px' }}
                    />
                  </a>
                )}
                <div style={noteStyle}>{source.description}</div>
                <div className={styles.links}>
                  <ExternalLink href={source.homepage}>
                    <FormattedMessage
                      id="geoLayerSidebar.moreInfo"
                      defaultMessage="More info"
                    />
                  </ExternalLink>
                  <ExternalLink href={source.dataUrl}>
                    <FormattedMessage
                      id="geoLayerSidebar.sourceData"
                      defaultMessage="Source data"
                    />
                  </ExternalLink>
                </div>
                <AboutRow
                  label={
                    <FormattedMessage
                      id="geoLayerSidebar.provider"
                      defaultMessage="Provider"
                    />
                  }
                >
                  {source.provider}
                </AboutRow>
                <AboutRow
                  label={
                    <FormattedMessage
                      id="geoLayerSidebar.license"
                      defaultMessage="License"
                    />
                  }
                >
                  <ExternalLink href={source.licenseUrl}>
                    {source.license}
                  </ExternalLink>
                </AboutRow>
                <div style={noteStyle}>{source.attribution}</div>
                {source.caveat && <div style={noteStyle}>{source.caveat}</div>}
              </div>
            </Collapsible>
          )}
          <PanelFooter entity={entity} />
        </div>
      </div>
    </div>
  );
};

GeoLayerSidebar.propTypes = {
  entity: PropTypes.object.isRequired
};

export default GeoLayerSidebar;

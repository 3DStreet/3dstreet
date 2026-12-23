import PropTypes from 'prop-types';
import { useEffect, useState } from 'react';
import { FormattedMessage, defineMessages, useIntl } from 'react-intl';
import Collapsible from '../Collapsible';
import OpacitySliderRow from '../widgets/OpacitySliderRow';
import PropertyRow from './PropertyRow';
import PanelFooter from './PanelFooter';
import { MAX_PHOTO_RADIUS_M } from '../../../aframe-components/geo-layer-street-photos.js';
import { StreetPhotoDetails } from './StreetPhotos';
import Events from '../../lib/Events';
import {
  GEO_LAYER_KINDS,
  getDataSource,
  sourceCovers
} from '../../../tested/geo-data-sources.js';

const messages = defineMessages({
  radius: { id: 'geoLayerSidebar.radius', defaultMessage: 'Radius (m)' },
  water: { id: 'geoLayerSidebar.water', defaultMessage: 'Water' },
  creeks: { id: 'geoLayerSidebar.creeks', defaultMessage: 'Creeks' }
});

// The settings each kind of layer has besides opacity: geo-layer properties.
const KIND_SETTINGS = {
  [GEO_LAYER_KINDS.TERRAIN_GRID]: ['radius', 'water', 'creeks'],
  [GEO_LAYER_KINDS.STREET_PHOTOS]: ['radius']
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
    const onBuilt = () => forceUpdate({});
    Events.on('entityupdate', onUpdate);
    entity.addEventListener('geo-layer-built', onBuilt);
    return () => {
      Events.off('entityupdate', onUpdate);
      entity.removeEventListener('geo-layer-built', onBuilt);
    };
  }, [entity]);

  const component = entity.components?.['geo-layer'];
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
          {!source && (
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
          {source?.kind === GEO_LAYER_KINDS.STREET_PHOTOS && (
            <StreetPhotoDetails
              layerPhotoCount={
                entity.getObject3D('mesh')?.userData.photos?.length ?? 0
              }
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
                <div style={noteStyle}>{source.description}</div>
                <AboutRow
                  label={
                    <FormattedMessage
                      id="geoLayerSidebar.provider"
                      defaultMessage="Provider"
                    />
                  }
                >
                  <a
                    href={source.homepage || source.sourceRepository}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {source.provider}
                  </a>
                </AboutRow>
                <AboutRow
                  label={
                    <FormattedMessage
                      id="geoLayerSidebar.license"
                      defaultMessage="License"
                    />
                  }
                >
                  <a
                    href={source.licenseUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {source.license}
                  </a>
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

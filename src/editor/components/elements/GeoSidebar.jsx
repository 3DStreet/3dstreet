import {
  livingSource,
  sourceCovers
} from '../../../tested/geo-data-sources.js';
import AIModelSelector from '@shared/components/AIModelSelector';
import { supportedBasemap } from '../../../tested/basemap-providers.js';
import PropTypes from 'prop-types';
import classNames from 'classnames';
import { FormattedMessage, defineMessages, useIntl } from 'react-intl';
import {
  faBan,
  faMap,
  faLayerGroup,
  faSun,
  faMoon,
  faCheck,
  faLocationDot
} from '@fortawesome/free-solid-svg-icons';
import { CameraReset24Icon } from '@shared/icons';
import { Button } from '../elements';
import { AwesomeIcon } from './AwesomeIcon';
import { useAuthContext } from '@/editor/contexts/index.js';
import { LivingBeta, LivingDisplay } from './LivingControls';
import { rememberLivingPin } from '../../../aframe-components/geo-origin.js';
import { useStore as usePreferences } from 'zustand';
import { citySettings, isStreetFootprint } from '../../../living/settings.js';
import BooleanWidget from '../widgets/BooleanWidget';
import OpacitySliderRow from '../widgets/OpacitySliderRow';
import GeoDataLayersSection from './GeoDataLayersSection';
import Collapsible from '../Collapsible';
import { GEO_SOURCES, geoSourcePhrase } from '@shared/constants/geoSources.js';
import posthog from 'posthog-js';
import useStore from '@/store';
import {
  BASE_MAPS,
  NO_BASE_MAP,
  activatedGeo,
  chooseBaseMap,
  chooseImagery,
  currentBaseMap,
  updateGeo
} from '../../lib/geo/baseMaps.js';
import { useState, useEffect } from 'react';
import Events from '../../lib/Events';
import { commonMessages } from '@/editor/i18n/commonMessages';
import { captureNavDiscovery } from '../../lib/navAnalytics.js';
import { formatLocationString } from '../../../utils.js';
import styles from './GeoPanel/GeoPanel.module.scss';

// How long the location card marks a location that was just set; covers its
// longest animation (GeoPanel.module.scss).
const JUST_SET_MS = 1500;

const messages = defineMessages({
  geoTokenAlt: { id: 'geoSidebar.geoTokenAlt', defaultMessage: 'Geo Token' },
  outOfTokens: {
    id: 'geoSidebar.outOfTokens',
    defaultMessage: "You're out of free geo tokens."
  },
  outside: {
    id: 'living.outside',
    defaultMessage:
      'This location is outside the available Living Cities terrain.'
  }
});

const SectionHeader = ({ children }) => (
  <div className="componentHeader collapsible-header">
    <span className="componentTitle">
      <span>{children}</span>
    </span>
  </div>
);

SectionHeader.propTypes = { children: PropTypes.node.isRequired };

// Lists every entity contributing a terrain-flattening volume (any entity
// carrying geo-flatten, #1476) and creates additional flattening boxes. Any
// number of volumes can be active at once; each row's checkbox toggles that
// entity's contribution and clicking its name selects the entity.
const FlatteningContributors = ({ streetsOnly }) => {
  const [, forceUpdate] = useState({});

  useEffect(() => {
    const sceneEl = AFRAME.scenes[0];
    if (!sceneEl) return;
    const handleRegistryChange = () => forceUpdate({});
    sceneEl.addEventListener(
      'geo-flatten-registry-changed',
      handleRegistryChange
    );
    // enabled toggles re-render via the registry event; entity renames etc.
    // via the generic entityupdate stream.
    const handleEntityUpdate = () => forceUpdate({});
    Events.on('entityupdate', handleEntityUpdate);
    return () => {
      sceneEl.removeEventListener(
        'geo-flatten-registry-changed',
        handleRegistryChange
      );
      Events.off('entityupdate', handleEntityUpdate);
    };
  }, []);

  const contributors = Array.from(
    document.querySelectorAll('[geo-flatten]')
  ).filter((el) => {
    const component = el.components?.['geo-flatten'];
    return (
      el.isConnected &&
      component &&
      (!streetsOnly || isStreetFootprint(component))
    );
  });

  const displayName = (el) =>
    el.getAttribute('data-layer-name') || el.id || el.tagName.toLowerCase();

  const toggleEnabled = (el) => {
    AFRAME.INSPECTOR.execute('entityupdate', {
      entity: el,
      component: 'geo-flatten',
      property: 'enabled',
      value: !el.components['geo-flatten'].data.enabled,
      noSelectEntity: true
    });
  };

  const handleCreateShape = () => {
    // Unique id so several boxes can coexist (#1476 — the old UI refused to
    // create a second shape).
    const shapeId = 'flattening-shape-' + Date.now();
    AFRAME.INSPECTOR.execute(
      'entitycreate',
      {
        id: shapeId,
        element: 'a-box',
        'data-layer-name': 'Geo Flattening Shape',
        components: {
          scale: '20 5 40',
          material: 'transparent: true; opacity: 0.3; color: purple',
          'geo-flatten': 'mode: mesh'
        }
      },
      undefined,
      // The box spawns at the origin, which is often off-screen; fly the
      // camera to it so creation has visible feedback (selection alone
      // isn't enough — the command already selects the new entity).
      (entity) => Events.emit('objectfocus', entity.object3D)
    );
  };

  return (
    <>
      {contributors.length > 0 && (
        <>
          <div className="propertyRow">
            <div className="fakePropertyRowLabel">
              <FormattedMessage
                id="geoSidebar.flatteningObjects"
                defaultMessage="Flattening Objects"
              />
            </div>
          </div>
          {/* One full-width row per contributor: nesting them inside the
              two-column fakePropertyRowValue (a horizontal flex box) crushed
              every row into a sliver. */}
          {contributors.map((el, index) => (
            <div
              className="propertyRow"
              key={el.id || `${displayName(el)}-${index}`}
              style={{ paddingLeft: '24px', marginBottom: '2px' }}
            >
              {/* BooleanWidget, not a bare <input type=checkbox>: the editor
                  stylesheet hides raw checkboxes inside .propertyRow (they're
                  normally paired with BooleanWidget's styled label). */}
              <BooleanWidget
                id={`flatten-contributor-${el.id || index}`}
                name="enabled"
                value={!!el.components['geo-flatten'].data.enabled}
                onChange={() => toggleEnabled(el)}
              />
              <span
                style={{
                  cursor: 'pointer',
                  flex: 1,
                  minWidth: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap'
                }}
                onClick={() => AFRAME.INSPECTOR.selectEntity(el)}
                title={displayName(el)}
              >
                {displayName(el)}
              </span>
            </div>
          ))}
        </>
      )}
      {!streetsOnly && (
        <div className="propertyRow">
          <div className="fakePropertyRowLabel"></div>
          <div className="fakePropertyRowValue">
            <Button variant="toolbtn" onClick={handleCreateShape}>
              <FormattedMessage
                id="geoSidebar.createFlatteningShape"
                defaultMessage="Create Flattening Shape"
              />
            </Button>
          </div>
        </div>
      )}
    </>
  );
};
FlatteningContributors.propTypes = { streetsOnly: PropTypes.bool };

// Slider + number input for street-geo opacity (#1738). The slider gives
// coarse control; the NumberWidget keeps exact typing and click-drag fine
// tuning. Both write the same entityupdate, so consecutive drags collapse
// into one undo step and the two inputs stay in sync via the sidebar's
// entityupdate re-render.
const MapOpacityRow = ({ entity, opacity }) => {
  const intl = useIntl();
  return (
    <OpacitySliderRow
      id="street-geo-opacity"
      label={intl.formatMessage({
        id: 'geoDataLayers.opacity',
        defaultMessage: 'Opacity (%)'
      })}
      min={0}
      max={100}
      step={1}
      value={opacity}
      onCommit={(value) => updateGeo(entity, 'opacity', value)}
      showNumberInput
    />
  );
};

MapOpacityRow.propTypes = {
  entity: PropTypes.object.isRequired,
  opacity: PropTypes.number.isRequired
};

// Empty / not-activated hero (#1654 redesign). Until a scene has an activated
// geospatial location, the map-type / location / blending controls are inert,
// so we hide them (see GeoSidebar) and foreground a single honest CTA. The
// copy names the action ("Add Geo Layer"), the payoff (real-world maps), and
// the cost (one geo token) so the token economy is legible at the point of
// spend. Plan/token state only changes the CTA, not the layout. The saved
// location's provenance copy comes from geoSourcePhrase (@shared/constants).
export const GeoHero = ({
  hasLocation,
  isPro,
  isSignedIn,
  geoToken,
  source,
  onAdd,
  onUpgrade
}) => {
  const intl = useIntl();
  const outOfTokens = isSignedIn && !isPro && geoToken === 0;
  const sourcePhrase = geoSourcePhrase(source);
  const savedLocationCopy = sourcePhrase
    ? intl.formatMessage(
        {
          id: 'geoSidebar.savedLocationWithSource',
          defaultMessage:
            'This scene has a saved location {sourcePhrase}. Add the geo layer to load 3D buildings, terrain, and satellite imagery.'
        },
        { sourcePhrase }
      )
    : intl.formatMessage({
        id: 'geoSidebar.savedLocation',
        defaultMessage:
          'This scene has a saved location. Add the geo layer to load 3D buildings, terrain, and satellite imagery.'
      });
  return (
    <div className={styles.card}>
      <div className={styles.place}>
        <span className={styles.placeIcon}>
          <AwesomeIcon icon={faLocationDot} size={14} />
        </span>
        <div className={styles.placeText}>
          <div className={styles.placeName}>
            {hasLocation
              ? intl.formatMessage({
                  id: 'geoSidebar.mapNotLoaded',
                  defaultMessage: 'Map not loaded yet'
                })
              : intl.formatMessage({
                  id: 'geoSidebar.addRealWorldLocation',
                  defaultMessage: 'Add a real-world location'
                })}
          </div>
          <div className={styles.placeDetail}>
            {hasLocation
              ? savedLocationCopy
              : intl.formatMessage({
                  id: 'geoSidebar.dropSceneCopy',
                  defaultMessage:
                    'Drop your scene onto real-world maps with 3D buildings, terrain, and satellite imagery.'
                })}
          </div>
        </div>
      </div>
      <Button
        variant={outOfTokens ? 'upgrade' : 'toolbtn'}
        className={classNames(styles.fullButton, {
          [styles.primaryButton]: !outOfTokens
        })}
        onClick={outOfTokens ? onUpgrade : onAdd}
        data-tutorial="set-location"
      >
        {outOfTokens
          ? intl.formatMessage(commonMessages.upgradeToPro)
          : isSignedIn
            ? intl.formatMessage({
                id: 'geoSidebar.addGeoLayer',
                defaultMessage: 'Add Geo Layer'
              })
            : intl.formatMessage({
                id: 'geoSidebar.signInToAddLocation',
                defaultMessage: 'Sign in to add a location'
              })}
      </Button>
      {/* A signed-in user's tokens may still be loading: say nothing yet. */}
      {!isPro && (!isSignedIn || geoToken !== undefined) && (
        <div className={styles.tokens}>
          <img
            src="/ui_assets/token-geo.png"
            alt={intl.formatMessage(messages.geoTokenAlt)}
          />
          <span>
            {!isSignedIn
              ? intl.formatMessage(commonMessages.newAccountGeoTokens)
              : outOfTokens
                ? intl.formatMessage(messages.outOfTokens)
                : intl.formatMessage(
                    {
                      id: 'geoSidebar.usesFreeTokens',
                      defaultMessage:
                        'Uses 1 of {geoToken} free geo tokens to add real-world map data.'
                    },
                    { geoToken }
                  )}
          </span>
        </div>
      )}
    </div>
  );
};

GeoHero.propTypes = {
  hasLocation: PropTypes.bool,
  isPro: PropTypes.bool,
  isSignedIn: PropTypes.bool,
  geoToken: PropTypes.number,
  source: PropTypes.string,
  onAdd: PropTypes.func.isRequired,
  onUpgrade: PropTypes.func.isRequired
};

// Native Boston view: 3 km east of the target along the view ray,
// looking west at 36 degrees down with a 20 degree vertical field of view.
function frameBoston() {
  const tilt = Math.PI / 5;
  const distance = 3000;
  AFRAME.INSPECTOR.controls.focusCameraState({
    position: {
      x: 0,
      y: distance * Math.sin(tilt),
      z: distance * Math.cos(tilt)
    },
    rotation: { x: -tilt, y: 0, z: 0 },
    zoom: 20
  });
}

const goToLocation = (geo) => {
  captureNavDiscovery('reset_view', { source: 'geo_panel' });
  if (geo.maps === 'living') return frameBoston();
  AFRAME.INSPECTOR.controls.flyToDefaultView();
};

// The local preview can use the loaded terrain as its vertical reference.
// Keep the normal location picker and its elevation service for other maps.
export function LivingLocation({ source, geo, onApply, onCancel }) {
  const [value, setValue] = useState(
    geo ? geo.latitude + ', ' + geo.longitude : '42.3554, -71.0605'
  );
  const parts = value.trim().split(/\s*,\s*|\s+/);
  const [latitude, longitude] = parts.map(Number);
  const valid =
    parts.length === 2 && parts.every((p) => /^[-+]?\d+(?:\.\d+)?$/.test(p));
  const covered = valid && sourceCovers(source, longitude, latitude);
  return (
    <form
      className={styles.card}
      onSubmit={(event) => {
        event.preventDefault();
        if (covered) onApply({ latitude, longitude });
      }}
    >
      <div className={styles.placeText}>
        <strong className={styles.placeName}>
          <FormattedMessage
            id="living.localArea"
            defaultMessage="Living Cities · Greater Boston"
          />
          <LivingBeta />
        </strong>
        <span className={styles.placeDetail}>
          <FormattedMessage
            id="living.previewPin"
            defaultMessage="Local preview with ground at Y = 0 at the pin."
          />
        </span>
      </div>
      <div className={styles.cityPin}>
        <label htmlFor="living-pin">
          <FormattedMessage
            id="living.coordinates"
            defaultMessage="Latitude, longitude"
          />
        </label>
        <input
          id="living-pin"
          value={value}
          autoComplete="off"
          aria-invalid={!covered}
          aria-describedby={!covered ? 'living-pin-error' : undefined}
          onChange={(event) => setValue(event.target.value)}
        />
        {!covered && (
          <span
            className={styles.placeDetail}
            id="living-pin-error"
            role="status"
          >
            {valid ? (
              <FormattedMessage {...messages.outside} />
            ) : (
              <FormattedMessage
                id="living.coordinateExample"
                defaultMessage="Enter two decimal coordinates, e.g. 42.3736, -71.1190."
              />
            )}
          </span>
        )}
      </div>
      <div className={styles.cardActions}>
        <Button variant="toolbtn" type="submit" disabled={!covered}>
          <FormattedMessage
            id="geoModal.setLocation"
            defaultMessage="Set Location"
          />
        </Button>
        {onCancel && (
          <Button variant="toolbtn" type="button" onClick={onCancel}>
            <FormattedMessage {...commonMessages.cancel} />
          </Button>
        )}
      </div>
    </form>
  );
}

LivingLocation.propTypes = {
  source: PropTypes.object.isRequired,
  geo: PropTypes.object,
  onApply: PropTypes.func.isRequired,
  onCancel: PropTypes.func
};

// Where the scene is, first in the panel. When the location picker has just set
// it (`geoLocationSetAt`), the card marks that once, instead of a message that
// would cover the map as it loads.
export const LocationCard = ({
  geoData,
  isPro,
  geoToken,
  onChangeLocation,
  onUpgrade
}) => {
  const intl = useIntl();
  const setAt = useStore((state) => state.geoLocationSetAt);
  const clearGeoLocationSet = useStore((state) => state.clearGeoLocationSet);

  useEffect(() => {
    if (!setAt) return undefined;
    const timer = setTimeout(clearGeoLocationSet, JUST_SET_MS);
    return () => clearTimeout(timer);
  }, [setAt, clearGeoLocationSet]);

  const { latitude, longitude, intersectionString, orthometricHeight } =
    geoData;
  const coordinates = [latitude, longitude]
    .map((value) => value.toFixed(5))
    .join(', ');

  // The action bar's Reset Camera View, with its icon: the way back from
  // wherever the camera has gone.
  const goButton = (
    <Button
      variant="toolbtn"
      leadingIcon={<CameraReset24Icon />}
      onClick={() => goToLocation(geoData)}
      title={intl.formatMessage(commonMessages.resetCameraView)}
    >
      <FormattedMessage
        id="geoSidebar.goToLocation"
        defaultMessage="Go to Location"
      />
    </Button>
  );

  return (
    <div className={classNames(styles.card, { [styles.justSet]: setAt })}>
      <div className={styles.place}>
        <span className={styles.placeIcon}>
          <AwesomeIcon icon={faCheck} size={14} />
        </span>
        <div className={styles.placeText}>
          <div className={styles.placeName} aria-live="polite">
            {formatLocationString(geoData.locationString) || (
              <FormattedMessage
                id="geoSidebar.locationSet"
                defaultMessage="Location Set"
              />
            )}
          </div>
          {intersectionString && (
            <div className={styles.placeDetail}>
              <FormattedMessage
                id="geoSidebar.nearIntersection"
                defaultMessage="Near {intersection}"
                values={{ intersection: intersectionString }}
              />
            </div>
          )}
          {Number.isFinite(orthometricHeight) && (
            <div className={styles.placeDetail}>
              <FormattedMessage
                id="geoSidebar.elevationMeters"
                defaultMessage="Elevation {meters} m"
                values={{ meters: Math.round(orthometricHeight) }}
              />
            </div>
          )}
          <div
            className={styles.placeDetail}
            title={intl.formatMessage(
              {
                id: 'geoSidebar.centerpointTooltip',
                defaultMessage:
                  "This scene's centerpoint is {latitude}, {longitude}"
              },
              { latitude, longitude }
            )}
          >
            {coordinates}
          </div>
        </div>
      </div>
      {/* Out of free tokens the picker is a dead end, so the way to change the
          location is Pro: said quietly, as the scene itself is fine. */}
      {!isPro && geoToken === 0 ? (
        <div className={styles.placeDetail}>
          {goButton}
          <div>
            <FormattedMessage {...messages.outOfTokens} />
          </div>
          <button type="button" className={styles.textLink} onClick={onUpgrade}>
            <FormattedMessage
              id="geoSidebar.upgradeToChangeLocation"
              defaultMessage="Upgrade to Pro to change location"
            />{' '}
            →
          </button>
        </div>
      ) : (
        <div className={styles.cardActions}>
          {goButton}
          <Button variant="toolbtn" onClick={onChangeLocation}>
            <FormattedMessage
              id="geoSidebar.changeLocation"
              defaultMessage="Change Location"
            />
          </Button>
          {!isPro && geoToken !== undefined && (
            <span
              className={styles.tokens}
              title={intl.formatMessage(commonMessages.useGeoTokensTooltip)}
            >
              <img
                src="/ui_assets/token-geo.png"
                alt={intl.formatMessage(messages.geoTokenAlt)}
              />
              <FormattedMessage
                id="geoSidebar.tokensFreeLeft"
                defaultMessage="{geoToken, plural, one {# free left} other {# free left}}"
                values={{ geoToken }}
              />
            </span>
          )}
        </div>
      )}
    </div>
  );
};

LocationCard.propTypes = {
  geoData: PropTypes.object.isRequired,
  isPro: PropTypes.bool,
  geoToken: PropTypes.number,
  onChangeLocation: PropTypes.func.isRequired,
  onUpgrade: PropTypes.func.isRequired
};

const imageryLogos = {
  google: '/ui_assets/cards/icons/google24.png',
  arcgis: '/ui_assets/cards/icons/arcgis.ico',
  mapbox: '/ui_assets/cards/icons/mapbox24.png',
  maptiler: '/ui_assets/cards/icons/maptiler.svg'
};

function imageryGroups(intl) {
  const missingKey = !process.env.ARCGIS_API_KEY;
  return [
    {
      label: intl.formatMessage({
        id: 'geoSidebar.satelliteGroup',
        defaultMessage: 'Satellite imagery'
      }),
      models: [
        {
          id: 'google/satellite',
          name: 'Google Satellite',
          logo: imageryLogos.google,
          badge: intl.formatMessage({
            id: 'geoSidebar.recommended',
            defaultMessage: 'Recommended'
          })
        },
        {
          id: 'arcgis/satellite',
          logo: imageryLogos.arcgis,
          name: 'ArcGIS World Imagery',
          disabled: missingKey,
          badge:
            missingKey &&
            intl.formatMessage({
              id: 'geoSidebar.keyRequired',
              defaultMessage: 'Key required'
            })
        },
        {
          id: 'maptiler/satellite',
          logo: imageryLogos.maptiler,
          name: 'MapTiler Satellite'
        },
        {
          id: 'mapbox/satellite',
          logo: imageryLogos.mapbox,
          name: 'Mapbox Satellite'
        }
      ]
    },
    {
      label: intl.formatMessage({
        id: 'geoSidebar.illustratedMaps',
        defaultMessage: 'Illustrated maps'
      }),
      models: [
        {
          id: 'maptiler/streets',
          icon: faMap,
          name: intl.formatMessage({
            id: 'geoSidebar.streets',
            defaultMessage: 'Streets'
          })
        },
        {
          id: 'maptiler/hybrid',
          icon: faLayerGroup,
          name: intl.formatMessage({
            id: 'geoSidebar.hybrid',
            defaultMessage: 'Satellite with labels'
          })
        },
        {
          id: 'maptiler/light',
          icon: faSun,
          name: intl.formatMessage({
            id: 'geoSidebar.light',
            defaultMessage: 'Light'
          })
        },
        {
          id: 'maptiler/dark',
          icon: faMoon,
          name: intl.formatMessage({
            id: 'geoSidebar.dark',
            defaultMessage: 'Dark'
          })
        }
      ]
    }
  ];
}

const BaseMapControls = ({ entity, geoData }) => {
  const intl = useIntl();
  const current = currentBaseMap(geoData).value;
  const [loadingLiving, setLoadingLiving] = useState(false);
  useEffect(() => {
    if (!livingSource) return;
    const finish = () => setLoadingLiving(false);
    entity.addEventListener('living-load-end', finish);
    return () => entity.removeEventListener('living-load-end', finish);
  }, [entity]);
  const outside =
    livingSource &&
    !sourceCovers(livingSource, geoData.longitude, geoData.latitude);
  const drawn = supportedBasemap(geoData);
  const { style } = drawn;
  // Legacy Mapbox hybrid/streets scenes keep their original tiles until
  // a new choice is made. Both providers share the same menu labels.
  const provider = style === 'satellite' ? drawn.provider : 'maptiler';
  const imageryId = provider + '/' + style;
  return (
    <>
      <div className={styles.mapTypes} data-tutorial="base-maps">
        {BASE_MAPS.map(({ value, thumb, name, hint }) => (
          <button
            key={value}
            type="button"
            className={classNames(styles.mapType, {
              [styles.selected]: current === value
            })}
            disabled={value === 'living' && outside}
            aria-pressed={current === value}
            title={intl.formatMessage(hint)}
            onClick={() => {
              chooseBaseMap(entity, geoData, value, intl);
              setLoadingLiving(
                value === 'living' &&
                  !!entity.components?.['street-geo']?.living &&
                  geoData.maps !== 'living'
              );
            }}
          >
            <span className={styles.mapThumb}>
              {thumb ? (
                <img src={thumb} alt="" />
              ) : (
                <AwesomeIcon icon={faBan} size={20} />
              )}
            </span>
            <span className={styles.mapName}>{intl.formatMessage(name)}</span>
            {value === 'living' && <LivingBeta />}
          </button>
        ))}
      </div>
      {loadingLiving && current !== 'living' && (
        <p role="status">
          <FormattedMessage
            id="living.loading"
            defaultMessage="Loading Living Cities…"
          />
        </p>
      )}
      {outside && (
        <p>
          <FormattedMessage {...messages.outside} />
        </p>
      )}
      {current === 'tiles2d' && (
        <div className={styles.imagery}>
          <AIModelSelector
            ariaLabel={intl.formatMessage({
              id: 'geoSidebar.imagery',
              defaultMessage: '2D source'
            })}
            value={imageryId}
            optionGroups={imageryGroups(intl)}
            onChange={(id) => {
              if (id !== imageryId) chooseImagery(entity, ...id.split('/'));
            }}
          />
        </div>
      )}
      {current !== NO_BASE_MAP && geoData.mapVisible === false && (
        <div className={styles.hiddenMap}>
          <FormattedMessage
            id="geoSidebar.baseMapHidden"
            defaultMessage="The base map is hidden."
          />
          <button
            type="button"
            className={styles.textLink}
            onClick={() => updateGeo(entity, 'mapVisible', true)}
          >
            <FormattedMessage
              id="geoSidebar.showBaseMap"
              defaultMessage="Show"
            />
          </button>
        </div>
      )}
      {current !== NO_BASE_MAP && (
        <MapOpacityRow entity={entity} opacity={geoData.opacity} />
      )}
      {current === 'living' && <LivingDisplay />}
    </>
  );
};

BaseMapControls.propTypes = {
  entity: PropTypes.object.isRequired,
  geoData: PropTypes.object.isRequired
};

const BaseMapSection = ({ entity, geoData }) => (
  <Collapsible sectionKey="geo-base-map">
    <SectionHeader>
      <FormattedMessage id="geoSidebar.baseMap" defaultMessage="Base Map" />
    </SectionHeader>
    <div className="collapsible-content">
      <BaseMapControls entity={entity} geoData={geoData} />
    </div>
  </Collapsible>
);

BaseMapSection.propTypes = {
  entity: PropTypes.object.isRequired,
  geoData: PropTypes.object.isRequired
};

// Collapsed until asked for: most scenes never need it.
const TerrainFlatteningSection = ({ entity, enabled, streetsOnly }) => (
  <Collapsible sectionKey="geo-terrain-flattening" collapsed>
    <SectionHeader>
      <FormattedMessage
        id="geoSidebar.terrainFlattening"
        defaultMessage="Terrain Flattening"
      />
    </SectionHeader>
    <div className="collapsible-content">
      {/* The name takes the row: propertyRow's label column would cut it. */}
      <div
        className="propertyRow"
        style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}
      >
        <label
          className="text"
          htmlFor="geo-enable-flattening"
          style={{ textTransform: 'none', flex: '1 1 auto', width: 'auto' }}
        >
          <FormattedMessage
            id="geoSidebar.flattenTerrain"
            defaultMessage="Flatten terrain"
          />
        </label>
        <BooleanWidget
          id="geo-enable-flattening"
          name="enableFlattening"
          value={enabled}
          onChange={(name, value) => updateGeo(entity, name, value)}
        />
      </div>
      {enabled && <FlatteningContributors streetsOnly={streetsOnly} />}
    </div>
  </Collapsible>
);

TerrainFlatteningSection.propTypes = {
  streetsOnly: PropTypes.bool,
  entity: PropTypes.object.isRequired,
  enabled: PropTypes.bool.isRequired
};

const GeoSidebar = ({ entity }) => {
  const [editingPin, setEditingPin] = useState(false);
  const livingActive = usePreferences(citySettings, (state) => state.active);
  const baseMapSelected = useStore((state) => state.baseMapSelected);
  const setModal = useStore((state) => state.setModal);
  const { currentUser, tokenProfile } = useAuthContext();
  const startCheckout = useStore((state) => state.startCheckout);
  const openSignInForGeo = useStore((state) => state.openSignInForGeo);

  // Force re-render when entity updates
  const [, forceUpdate] = useState({});

  useEffect(() => {
    if (!entity) return;

    const handleEntityUpdate = (detail) => {
      if (detail.entity === entity && detail.component === 'street-geo') {
        // Force a re-render when the street-geo component changes
        forceUpdate({});
      }
    };

    // Subscribe to entity update events
    Events.on('entityupdate', handleEntityUpdate);

    return () => {
      Events.off('entityupdate', handleEntityUpdate);
    };
  }, [entity]);

  const openGeoModal = () => {
    posthog.capture('openGeoModalFromSidebar');
    posthog.capture('geo_panel_clicked');
    if (!currentUser) {
      openSignInForGeo();
    } else {
      setModal('geo');
    }
  };

  // Check if entity and its components exist
  const component = entity?.components?.['street-geo'];

  // Geo activation state (#1654). The scene can carry a suggested lat/lon
  // (e.g. from the mobile app) without the elevation service ever having run,
  // in which case the activation gate in street-geo suppresses all map tiles.
  // Use the component's own predicates as the single source of truth so this
  // panel can't drift from the gate's definition of "located" / "activated".
  // Until activated, the geo-specific controls (map type, location details,
  // blending) are inert, so we hide them and show GeoHero instead — one honest
  // CTA per state.
  const geoData = component?.data;
  const hasLocation = !!component && component.hasSuggestedLocation();
  const isActivated = Boolean(activatedGeo(entity));
  const preview = !!component?.livingPreview;
  const setPreviewLocation = (pin) => {
    rememberLivingPin(entity, pin);
    const changed =
      pin.latitude !== geoData?.latitude ||
      pin.longitude !== geoData?.longitude;
    updateGeo(entity, undefined, {
      ...pin,
      maps: preview && geoData.maps === 'living' ? 'living' : 'none',
      ...(changed && {
        source: GEO_SOURCES.MANUAL,
        locationString: '',
        intersectionString: '',
        orthometricHeight: null,
        geoidHeight: null
      })
    });
    setEditingPin(false);
    frameBoston();
  };

  const activateFromCallout = () => {
    posthog.capture('geo_activation_callout_clicked');
    openGeoModal();
  };

  // The Base map row: the map alone, without the rest of Geospatial.
  if (isActivated && baseMapSelected) {
    return (
      <div className="geo-sidebar">
        <div className="geo-controls">
          <div className="details">
            <div className="collapsible-content">
              <BaseMapControls entity={entity} geoData={geoData} />
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="geo-sidebar">
      <div className="geo-controls">
        <div className="details">
          {livingSource && (!isActivated || (preview && editingPin)) && (
            <LivingLocation
              key={
                hasLocation ? geoData.latitude + ',' + geoData.longitude : 'new'
              }
              source={livingSource}
              geo={hasLocation ? geoData : null}
              onApply={setPreviewLocation}
              onCancel={preview ? () => setEditingPin(false) : undefined}
            />
          )}
          {isActivated ? (
            <>
              {!(preview && editingPin) && (
                <LocationCard
                  geoData={geoData}
                  isPro={!!currentUser?.isPro}
                  geoToken={preview ? undefined : tokenProfile?.geoToken}
                  onChangeLocation={
                    preview ? () => setEditingPin(true) : openGeoModal
                  }
                  onUpgrade={() => startCheckout('geo')}
                />
              )}
              <BaseMapSection entity={entity} geoData={geoData} />
              <GeoDataLayersSection
                entity={entity}
                latitude={geoData.latitude}
                longitude={geoData.longitude}
              />
              {(geoData.maps === 'google3d' ||
                (geoData.maps === 'living' && livingActive)) && (
                <TerrainFlatteningSection
                  streetsOnly={geoData.maps === 'living'}
                  entity={entity}
                  enabled={geoData.enableFlattening}
                />
              )}
            </>
          ) : (
            <GeoHero
              hasLocation={hasLocation}
              isPro={!!currentUser?.isPro}
              isSignedIn={!!currentUser}
              geoToken={tokenProfile?.geoToken}
              source={geoData?.source}
              onAdd={hasLocation ? activateFromCallout : openGeoModal}
              onUpgrade={() => startCheckout('geo')}
            />
          )}
        </div>
      </div>
    </div>
  );
};

GeoSidebar.propTypes = {
  entity: PropTypes.object.isRequired
};

export default GeoSidebar;

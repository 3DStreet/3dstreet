import { useState, useCallback, useEffect, useRef } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { SavingModal } from '../SavingModal';
import styles from './GeoModal.module.scss';
import { firebaseConfig } from '@shared/services/firebase';
import Modal from '@shared/components/Modal/Modal.jsx';
import { Button, Input } from '../../elements/index.js';
import {
  GoogleMap,
  useJsApiLoader,
  OverlayViewF,
  OVERLAY_LAYER
} from '@react-google-maps/api';
import { PlaceSearch } from './PlaceSearch.jsx';
import GeoImg from '../../../../../ui_assets/geo.png';
import { roundCoord, formatLocationString } from '../../../../../src/utils.js';
import { setSceneLocation } from '../../../lib/utils.js';
import useStore from '@/store.js';
import { useAuthContext } from '../../../contexts/index.js';
import { canUseGeoFeature } from '@shared/utils/tokens';
import { GEO_SOURCES } from '@shared/constants/geoSources.js';
import posthog from 'posthog-js';
import { Tooltip } from 'radix-ui';
import { commonMessages } from '@/editor/i18n/commonMessages';

const TooltipWrapper = ({ children, content, side = 'bottom', ...props }) => {
  return (
    <Tooltip.Root delayDuration={0}>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          side={side}
          sideOffset={5}
          style={{
            backgroundColor: '#1f2937',
            color: 'white',
            padding: '8px 12px',
            borderRadius: '6px',
            fontSize: '12px',
            border: '1px solid #374151',
            zIndex: 1000
          }}
          {...props}
        >
          {content}
          <Tooltip.Arrow style={{ fill: '#1f2937' }} />
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
};

// Stable across renders: the loader warns and reloads if `libraries` changes.
const GOOGLE_MAPS_LIBRARIES = ['places'];

// The only place the Google Maps JS API is loaded (#2175). It is mounted once
// the picker first opens, so editor sessions that never open it fetch no Maps
// scripts. It stays mounted after close; the script is cached for reopens.
const MapsApiLoader = ({ onStatus }) => {
  const { isLoaded, loadError } = useJsApiLoader({
    googleMapsApiKey: firebaseConfig.apiKey,
    libraries: GOOGLE_MAPS_LIBRARIES
  });
  useEffect(() => {
    onStatus({ isLoaded, loadError });
  }, [isLoaded, loadError, onStatus]);
  return null;
};

// Pin anchored at its tip. Drawn as an overlay rather than google.maps.Marker,
// which is deprecated, and AdvancedMarkerElement needs a cloud map ID.
const pinOffset = (width, height) => ({ x: -width / 2, y: -height });
const LocationPin = () => (
  <svg width="27" height="43" viewBox="0 0 27 43" aria-hidden="true">
    <path
      d="M13.5 0C6 0 0 6 0 13.5 0 23.6 13.5 43 13.5 43S27 23.6 27 13.5C27 6 21 0 13.5 0z"
      fill="#EA4335"
      stroke="#A52714"
    />
    <circle cx="13.5" cy="13.5" r="5" fill="#A52714" />
  </svg>
);

const GeoModal = () => {
  const intl = useIntl();
  const { currentUser, tokenProfile, refreshTokenProfile } = useAuthContext();

  const [markerPosition, setMarkerPosition] = useState({
    lat: 37.7637072, // lat: 37.76370724481858, lng: -122.41517686259827
    lng: -122.4151768
  });
  const [isWorking, setIsWorking] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [showSuccessOverlay, setShowSuccessOverlay] = useState(false);
  const [successData, setSuccessData] = useState(null);
  const [wasOpenedFromGeojson, setWasOpenedFromGeojson] = useState(false);
  const [currentLocationString, setCurrentLocationString] = useState('');
  // True once the user actively picks a new spot (map click, search, manual
  // coordinates) this session, as opposed to the prefill from the scene's
  // existing location. Drives provenance: a deliberate change stamps source
  // 'manual', while just activating the prefilled location keeps its origin.
  const userChangedLocationRef = useRef(false);
  // Search text typed since the last applied autocomplete/geocode result.
  // Google Places Autocomplete only yields coordinates when a suggestion is
  // explicitly selected — typing an address and clicking Set Location without
  // selecting one would otherwise commit stale marker coordinates (#1897).
  // Non-empty means the marker does NOT yet reflect the typed text.
  const pendingSearchQueryRef = useRef('');
  const geocoderRef = useRef(null);
  const returnToPreviousModal = useStore(
    (state) => state.returnToPreviousModal
  );
  const isOpen = useStore((state) => state.modal === 'geo');
  const [hasOpened, setHasOpened] = useState(false);
  const [{ isLoaded, loadError }, setMapsApi] = useState({
    isLoaded: false,
    loadError: undefined
  });
  useEffect(() => {
    if (isOpen) setHasOpened(true);
  }, [isOpen]);
  const startCheckout = useStore((state) => state.startCheckout);
  const openSignInForGeo = useStore((state) => state.openSignInForGeo);
  // Signed out isn't out of tokens: tokens come with an account. A GeoJSON
  // import needs neither (free during beta).
  const needsSignIn = !currentUser && !wasOpenedFromGeojson;
  const geojsonImportData = useStore((state) => state.geojsonImportData);
  const setGeojsonImportData = useStore((state) => state.setGeojsonImportData);
  const geoModalFromActivationGate = useStore(
    (state) => state.geoModalFromActivationGate
  );
  const setGeoModalFromActivationGate = useStore(
    (state) => state.setGeoModalFromActivationGate
  );

  const onClose = () => {
    // Dead-end recovery (#1654): the activation gate auto-opened this modal
    // and the user is dismissing without activating. The location is
    // preserved and the Geospatial panel's status badge surfaces the
    // "Location not activated" state with an Activate Map action, so no toast
    // is needed here — we just record the decline. Successful activation
    // clears the flag before closing, so this only fires on a real decline.
    if (geoModalFromActivationGate) {
      setGeoModalFromActivationGate(false);
      posthog.capture('geo_activation_prompt_dismissed', {
        latitude: markerPosition.lat,
        longitude: markerPosition.lng,
        is_pro_user: currentUser?.isPro || false,
        tokens_available: tokenProfile?.geoToken || 0,
        scene_id: STREET.utils.getCurrentSceneId()
      });
    }
    returnToPreviousModal();
  };

  useEffect(() => {
    if (isOpen) {
      // Fresh open: nothing the user touched yet, so the prefill below isn't a
      // "change". Marker interactions flip this back to true.
      userChangedLocationRef.current = false;
      pendingSearchQueryRef.current = '';
      // Check if we have GeoJSON import data first (takes priority)
      if (geojsonImportData && geojsonImportData.lat && geojsonImportData.lon) {
        const lat = roundCoord(geojsonImportData.lat);
        const lng = roundCoord(geojsonImportData.lon);

        if (!isNaN(lat) && !isNaN(lng)) {
          setMarkerPosition({ lat, lng });
        }

        // Set flag to show context-aware tips
        setWasOpenedFromGeojson(true);

        // Clear the import data after using it
        setGeojsonImportData(null);
      } else {
        // Fall back to existing scene location if no import data
        const streetGeo = document
          .getElementById('reference-layers')
          ?.getAttribute('street-geo');

        // Use a real lat/lng prefill even at the equator / prime meridian — a
        // 0 coordinate is valid, so test for presence, not truthiness.
        const hasCoords =
          streetGeo &&
          streetGeo['latitude'] != null &&
          streetGeo['longitude'] != null &&
          (streetGeo['latitude'] !== 0 || streetGeo['longitude'] !== 0);
        if (hasCoords) {
          const lat = roundCoord(parseFloat(streetGeo['latitude']));
          const lng = roundCoord(parseFloat(streetGeo['longitude']));

          if (!isNaN(lat) && !isNaN(lng)) {
            setMarkerPosition({ lat, lng });
          }

          // Set the current location string if available
          if (streetGeo.locationString) {
            setCurrentLocationString(
              formatLocationString(streetGeo.locationString)
            );
          }
        }
      }
    }
  }, [isOpen, geojsonImportData, setGeojsonImportData]);

  // Safety net for the activation-gate flag (#1654). onClose consumes it for
  // the dismissal event and clears it, and a successful save clears it too —
  // but other exits bypass onClose entirely (e.g. the 0-token Save that
  // switches to the checkout modal). Clear it on any close so the flag can't
  // leak into a later, unrelated open and mis-fire geo_activation_prompt_dismissed.
  useEffect(() => {
    if (!isOpen) {
      setGeoModalFromActivationGate(false);
    }
  }, [isOpen, setGeoModalFromActivationGate]);

  const setMarkerPositionAndElevation = useCallback((lat, lng) => {
    if (!isNaN(lat) && !isNaN(lng)) {
      // A user-driven pick (map click, search, manual coords) — provenance
      // becomes 'manual' on save. It also supersedes any typed-but-unresolved
      // search text: the last explicit location choice wins, so a map click
      // after an abandoned search commits the click, not the stale text.
      pendingSearchQueryRef.current = '';
      userChangedLocationRef.current = true;
      setMarkerPosition({
        lat: roundCoord(lat),
        lng: roundCoord(lng)
      });
    }
  }, []);

  const onMapClick = useCallback((event) => {
    setMarkerPositionAndElevation(event.latLng.lat(), event.latLng.lng());
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // The Google Maps JS API has no built-in "my location" control (that's a
  // mobile-SDK feature), so ask the browser for the position and move the
  // marker — the map recenters automatically since `center` is controlled.
  const onUseMyLocation = useCallback(() => {
    const showLocationError = () => {
      STREET.notify.errorMessage(
        intl.formatMessage({
          id: 'geoModal.currentLocationUnavailable',
          defaultMessage:
            'Could not get your current location. Please allow location access for this site, or click the map to set the location.'
        })
      );
    };
    if (!navigator.geolocation) {
      showLocationError();
      return;
    }
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setIsLocating(false);
        setMarkerPositionAndElevation(
          position.coords.latitude,
          position.coords.longitude
        );
      },
      () => {
        setIsLocating(false);
        showLocationError();
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }, [intl]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleCoordinateChange = (value) => {
    const [newLat, newLng] = value
      .split(',')
      .map((coord) => parseFloat(coord.trim()));

    setMarkerPositionAndElevation(newLat, newLng);
  };

  // Resolve a free-typed search string to coordinates. Returns
  // { status: 'ok', lat, lng }, { status: 'notFound' } when the text didn't
  // match anything, or { status: 'unavailable' } when the Geocoder itself
  // is missing or failing (API not loaded, quota, network).
  const geocodeSearchQuery = useCallback(async (query) => {
    if (!window.google?.maps?.Geocoder) {
      return { status: 'unavailable' };
    }
    if (!geocoderRef.current) {
      geocoderRef.current = new window.google.maps.Geocoder();
    }
    try {
      const { results } = await geocoderRef.current.geocode({ address: query });
      const location = results?.[0]?.geometry?.location;
      return location
        ? { status: 'ok', lat: location.lat(), lng: location.lng() }
        : { status: 'notFound' };
    } catch (error) {
      // The Geocoder rejects on any non-OK status; only ZERO_RESULTS means
      // the query itself found nothing.
      return error?.code === 'ZERO_RESULTS'
        ? { status: 'notFound' }
        : { status: 'unavailable' };
    }
  }, []);

  const onPlacePicked = useCallback((lat, lng) => {
    pendingSearchQueryRef.current = '';
    setMarkerPositionAndElevation(lat, lng);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Enter pressed without picking a suggestion: geocode the typed text so
  // typed addresses still move the marker (#1897).
  const onSearchSubmitted = useCallback(
    async (query) => {
      const geocoded = await geocodeSearchQuery(query);
      if (geocoded.status === 'ok') {
        pendingSearchQueryRef.current = '';
        setMarkerPositionAndElevation(geocoded.lat, geocoded.lng);
      }
    },
    [geocodeSearchQuery] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const onSearchTextChanged = useCallback((value) => {
    // Track typed text so Set Location can geocode it if no suggestion is
    // picked.
    pendingSearchQueryRef.current = value;
  }, []);

  const onSaveHandler = async () => {
    if (needsSignIn) {
      openSignInForGeo();
      return;
    }
    // Skip auth check if opened from GeoJSON import (free during beta)
    if (!wasOpenedFromGeojson) {
      // Check if user can use geo feature (pro OR has tokens)
      const canUse = await canUseGeoFeature(currentUser);
      if (!canUse) {
        startCheckout('geo');
        return;
      }
    }

    setIsWorking(true);
    let latitude = markerPosition.lat;
    let longitude = markerPosition.lng;

    // The user may have typed an address without selecting an autocomplete
    // suggestion, in which case the marker still holds stale coordinates.
    // Resolve the typed text now so Set Location commits what they typed
    // instead of silently using the previous location (#1897).
    const pendingQuery = pendingSearchQueryRef.current.trim();
    if (pendingQuery && !wasOpenedFromGeojson) {
      const geocoded = await geocodeSearchQuery(pendingQuery);
      if (geocoded.status === 'ok') {
        pendingSearchQueryRef.current = '';
        userChangedLocationRef.current = true;
        latitude = roundCoord(geocoded.lat);
        longitude = roundCoord(geocoded.lng);
        setMarkerPosition({ lat: latitude, lng: longitude });
      } else {
        setIsWorking(false);
        posthog.capture('geo_location_search_failed', {
          query: pendingQuery,
          reason: geocoded.status,
          is_pro_user: currentUser?.isPro || false,
          tokens_available: tokenProfile?.geoToken || 0,
          scene_id: STREET.utils.getCurrentSceneId()
        });
        STREET.notify.errorMessage(
          geocoded.status === 'unavailable'
            ? intl.formatMessage({
                id: 'geoModal.locationSearchUnavailable',
                defaultMessage:
                  'Location search is temporarily unavailable. Please click the map or enter coordinates directly to set the location.'
              })
            : intl.formatMessage(
                {
                  id: 'geoModal.locationSearchNotFound',
                  defaultMessage:
                    'Could not find "{query}". Please select a suggestion from the search dropdown or click the map to set the location.'
                },
                { query: pendingQuery }
              )
        );
        return;
      }
    }

    // Track geo location setting attempt
    posthog.capture('geo_location_set_attempt', {
      latitude: latitude,
      longitude: longitude,
      is_pro_user: currentUser?.isPro || false,
      tokens_available: tokenProfile?.geoToken || 0
    });

    // Use the shared utility function to set the scene location. A deliberate
    // change of location stamps 'manual' provenance; just activating the
    // prefilled location (or a geojson import) leaves the source resolution to
    // setSceneLocation so the original origin is preserved.
    const result = await setSceneLocation(latitude, longitude, {
      fromGeojsonImport: wasOpenedFromGeojson,
      ...(userChangedLocationRef.current && !wasOpenedFromGeojson
        ? { source: GEO_SOURCES.MANUAL }
        : {})
    });

    if (result.success && result.data) {
      const data = result.data;

      // Activation succeeded — the gate's offer was taken, so the dismissal
      // handling in onClose must not fire when the success overlay closes.
      setGeoModalFromActivationGate(false);

      // Refresh token profile to get updated count after successful save
      const previousTokenCount = tokenProfile?.geoToken || 0;
      await refreshTokenProfile();

      // Track successful geo location setting and token consumption
      posthog.capture('geo_location_set_success', {
        latitude: latitude,
        longitude: longitude,
        location_string: data.location?.locationString || '',
        intersection_string: data.nearestIntersection?.intersectionString || '',
        elevation: data.orthometricHeight || null,
        is_pro_user: currentUser?.isPro || false,
        tokens_consumed: currentUser?.isPro ? 0 : 1,
        tokens_remaining_before: previousTokenCount,
        scene_id: STREET.utils.getCurrentSceneId()
      });

      // Funnel event: geo_feature_used (standardized event for conversion funnel)
      posthog.capture('geo_feature_used', {
        token_type: 'geo',
        is_pro_user: currentUser?.isPro || false,
        scene_id: STREET.utils.getCurrentSceneId()
      });

      // Track if user just used their last geotoken
      if (!currentUser?.isPro && previousTokenCount === 1) {
        posthog.capture('geo_last_token_used', {
          latitude: latitude,
          longitude: longitude,
          location_string: data.location?.locationString || '',
          scene_id: STREET.utils.getCurrentSceneId(),
          tokens_remaining_after: 0
        });

        // Funnel event: token_limit_reached (for conversion funnel analysis)
        posthog.capture('token_limit_reached', {
          token_type: 'geo',
          scene_id: STREET.utils.getCurrentSceneId()
        });
      }

      // Show success overlay instead of immediately closing
      setSuccessData(data);
      setShowSuccessOverlay(true);
      setIsWorking(false);

      // Auto-dismiss after 4 seconds
      setTimeout(() => {
        setShowSuccessOverlay(false);
        setSuccessData(null);
        // Reset GeoJSON import state after overlay is dismissed
        setWasOpenedFromGeojson(false);
        onClose();
      }, 4000);
    } else {
      // Track failed geo location setting
      posthog.capture('geo_location_set_failed', {
        latitude: latitude,
        longitude: longitude,
        error_message: result.message || 'Unknown error',
        is_pro_user: currentUser?.isPro || false,
        tokens_available: tokenProfile?.geoToken || 0,
        scene_id: STREET.utils.getCurrentSceneId()
      });

      // Show error notification
      STREET.notify.errorMessage(
        result.message ||
          intl.formatMessage({
            id: 'geoModal.setLocationFailed',
            defaultMessage: 'Failed to set scene location. Please try again.'
          })
      );
      setIsWorking(false);
      onClose();
    }
  };

  // Strip empty ", ," segments left by missing address parts — present in
  // strings from older scenes and from the geoid function before its fix.
  const successLocationString = formatLocationString(
    successData?.location?.locationString
  );

  return (
    <Tooltip.Provider>
      {hasOpened && <MapsApiLoader onStatus={setMapsApi} />}
      <Modal
        className={styles.modalWrapper}
        isOpen={isOpen}
        onClose={onClose}
        titleElement={
          <div className="flex items-center pr-4 pt-5">
            <img
              src={GeoImg}
              alt="geo"
              style={{ width: '27px', height: '32px', marginRight: '8px' }}
            />
            <div className="font-large text-center text-2xl">
              <FormattedMessage
                id="geoModal.setSceneLocation"
                defaultMessage="Set Scene Location"
              />
            </div>
          </div>
        }
      >
        <div className={styles.wrapper}>
          {isLoaded && (
            <>
              <GoogleMap
                mapContainerStyle={{
                  width: '100%',
                  minHeight: '200px',
                  borderRadius: 4,
                  border: '1px solid #8965EF'
                }}
                center={{ lat: markerPosition.lat, lng: markerPosition.lng }}
                zoom={20}
                onClick={onMapClick}
                options={{ streetViewControl: false, mapTypeId: 'satellite' }}
                tilt={0}
              >
                <OverlayViewF
                  position={{
                    lat: markerPosition.lat,
                    lng: markerPosition.lng
                  }}
                  mapPaneName={OVERLAY_LAYER}
                  getPixelPositionOffset={pinOffset}
                >
                  <LocationPin />
                </OverlayViewF>
              </GoogleMap>
            </>
          )}
          {loadError && (
            <p className={styles.mapLoadError} role="alert">
              <FormattedMessage
                id="geoModal.mapLoadError"
                defaultMessage="The map couldn't load. Check your connection or content blocker, then reload the page. You can still enter coordinates below."
              />
            </p>
          )}
          {isOpen && isLoaded && !wasOpenedFromGeojson && (
            <PlaceSearch
              className={styles.compactInput}
              placeholder={
                currentLocationString ||
                intl.formatMessage({
                  id: 'geoModal.searchForLocation',
                  defaultMessage: 'Search for a location'
                })
              }
              onPick={onPlacePicked}
              onSubmitQuery={onSearchSubmitted}
              onQueryChange={onSearchTextChanged}
            />
          )}
          <div className={styles.sceneGeo}>
            <div>
              <p>
                <FormattedMessage
                  id="geoModal.centerpoint"
                  defaultMessage="Centerpoint"
                />
              </p>
              <Input
                className={styles.compactInput}
                leadingIcon={
                  <p className={styles.iconGeo}>
                    <FormattedMessage
                      id="geoModal.latLong"
                      defaultMessage="Lat, Long"
                    />
                  </p>
                }
                value={`${markerPosition.lat}, ${markerPosition.lng}`}
                placeholder={intl.formatMessage({
                  id: 'geoModal.none',
                  defaultMessage: 'None'
                })}
                onChange={handleCoordinateChange}
              ></Input>
              <Button
                variant="ghost"
                onClick={onUseMyLocation}
                disabled={isLocating}
                className={styles.myLocationButton}
              >
                {isLocating ? (
                  <FormattedMessage
                    id="geoModal.locating"
                    defaultMessage="Locating…"
                  />
                ) : (
                  <>
                    📍{' '}
                    <FormattedMessage
                      id="geoModal.useMyLocation"
                      defaultMessage="Use My Location"
                    />
                  </>
                )}
              </Button>
            </div>
          </div>

          <div className="propertyRow">
            {!currentUser?.isPro && tokenProfile?.geoToken === 0 ? (
              <div className="rounded bg-red-50 p-2 text-red-600">
                <div className="mb-1 font-semibold uppercase">
                  🚀{' '}
                  <FormattedMessage
                    id="geoModal.outOfGeoTokensTitle"
                    defaultMessage="Out of Geo Tokens"
                  />
                </div>
                <ul className="space-y-1">
                  <li>
                    •{' '}
                    <FormattedMessage
                      id="geoModal.outOfTokensUsedAll"
                      defaultMessage="You've used all your free geo tokens"
                    />
                  </li>
                  <li>
                    •{' '}
                    <FormattedMessage
                      id="geoModal.outOfTokensUpgrade"
                      defaultMessage="Upgrade to 3DStreet Pro for unlimited geospatial features"
                    />
                  </li>
                  <li>
                    •{' '}
                    <FormattedMessage
                      id="geoModal.outOfTokensProIncludes"
                      defaultMessage="Pro includes unlimited geo lookups, map access, and more"
                    />
                  </li>
                  <li>
                    •{' '}
                    <FormattedMessage
                      id="geoModal.outOfTokensSetChange"
                      defaultMessage="Set and change scene locations as often as you need"
                    />
                  </li>
                </ul>
              </div>
            ) : (
              <div className="rounded bg-blue-50 p-2 text-gray-600">
                <div className="mb-1 font-semibold uppercase">
                  {wasOpenedFromGeojson ? (
                    <>
                      🗂️{' '}
                      <FormattedMessage
                        id="geoModal.geojsonImportDetected"
                        defaultMessage="GeoJSON Import Detected"
                      />
                    </>
                  ) : (
                    <>
                      💡{' '}
                      <FormattedMessage
                        id="geoModal.geospatialTips"
                        defaultMessage="Geospatial Tips"
                      />
                    </>
                  )}
                </div>
                <ul className="space-y-1">
                  {wasOpenedFromGeojson ? (
                    <>
                      <li>
                        •{' '}
                        <FormattedMessage
                          id="geoModal.geojsonTipDetected"
                          defaultMessage="We've detected geographic coordinates from your imported GeoJSON data"
                        />
                      </li>
                      <li>
                        •{' '}
                        <FormattedMessage
                          id="geoModal.geojsonTipMarker"
                          defaultMessage="The red marker shows the calculated center of your imported buildings"
                        />
                      </li>
                      <li>
                        •{' '}
                        <FormattedMessage
                          id="geoModal.geojsonTipSetLocation"
                          defaultMessage="Click 'Set Location' to position your scene at this location"
                        />
                      </li>
                      <li>
                        •{' '}
                        <FormattedMessage
                          id="geoModal.geojsonTipBeta"
                          defaultMessage="This feature is in beta please join our {discordLink} to provide feedback"
                          values={{
                            discordLink: (
                              <a
                                href="https://discord.gg/zNFMhTwKSd"
                                rel="noreferrer"
                                target="_blank"
                              >
                                <FormattedMessage {...commonMessages.discord} />
                              </a>
                            )
                          }}
                        />
                      </li>
                    </>
                  ) : (
                    <>
                      <li>
                        •{' '}
                        <FormattedMessage
                          id="geoModal.tipMarkerOrigin"
                          defaultMessage="The red marker sets the geospatial location for the centerpoint origin of the scene"
                        />
                      </li>
                      <li>
                        •{' '}
                        <FormattedMessage
                          id="geoModal.tipClickMap"
                          defaultMessage="Click on the map to change the location of the red marker point"
                        />
                      </li>
                      <li>
                        •{' '}
                        <FormattedMessage
                          id="geoModal.tipChoosePoint"
                          defaultMessage="Choose a point that is easy to identify visually from aerial view such as utility pole, road marking, crosswalk ramp, or other landmark"
                        />
                      </li>
                      <li>
                        •{' '}
                        <FormattedMessage
                          id="geoModal.tipZoomIn"
                          defaultMessage="Zoom in as much as possible when placing point to ensure accurate scene alignment"
                        />
                      </li>
                    </>
                  )}
                </ul>
              </div>
            )}
          </div>

          <div className={styles.controlButtons}>
            <Button
              variant="ghost"
              onClick={onClose}
              style={{
                background: 'transparent',
                color: '#9ca3af',
                border: '1px solid #404040',
                borderRadius: '8px',
                transition: 'all 0.2s ease'
              }}
              onMouseEnter={(e) => {
                e.target.style.background = '#404040';
                e.target.style.color = 'white';
              }}
              onMouseLeave={(e) => {
                e.target.style.background = 'transparent';
                e.target.style.color = '#9ca3af';
              }}
            >
              <FormattedMessage {...commonMessages.cancel} />
            </Button>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              {wasOpenedFromGeojson && (
                <div className={styles.betaPill}>
                  <FormattedMessage
                    id="geoModal.freeDuringBeta"
                    defaultMessage="Free During Beta"
                  />
                </div>
              )}
              {needsSignIn && (
                <span className="text-gray-400">
                  {intl.formatMessage(commonMessages.newAccountGeoTokens)}
                </span>
              )}
              {!currentUser?.isPro && tokenProfile && !wasOpenedFromGeojson && (
                <TooltipWrapper
                  content={intl.formatMessage(
                    commonMessages.useGeoTokensTooltip
                  )}
                >
                  <span
                    style={{
                      background: '#374151',
                      color: '#9ca3af',
                      padding: '4px 8px',
                      borderRadius: '4px',
                      fontSize: '14px',
                      fontWeight: '500'
                    }}
                  >
                    <img
                      src="/ui_assets/token-geo.png"
                      alt="Geo Token"
                      style={{
                        width: '28px',
                        height: '28px',
                        marginRight: '4px',
                        display: 'inline-block',
                        verticalAlign: 'middle'
                      }}
                    />
                    <FormattedMessage
                      id="geoModal.freeTokens"
                      defaultMessage="{count} free tokens"
                      values={{ count: tokenProfile.geoToken }}
                    />
                  </span>
                </TooltipWrapper>
              )}
              <Button
                variant="filled"
                onClick={onSaveHandler}
                style={{
                  backgroundColor: '#22c55e',
                  borderColor: '#22c55e',
                  fontSize: '16px',
                  padding: '12px 24px',
                  height: 'auto'
                }}
              >
                {needsSignIn ? (
                  <FormattedMessage
                    id="geoModal.signInToSetLocation"
                    defaultMessage="Sign in to set location"
                  />
                ) : wasOpenedFromGeojson ||
                  currentUser?.isPro ||
                  tokenProfile?.geoToken > 0 ? (
                  <>
                    <FormattedMessage
                      id="geoModal.setLocation"
                      defaultMessage="Set Location"
                    />{' '}
                    →
                  </>
                ) : (
                  <FormattedMessage
                    id="geoModal.upgradeToChangeLocation"
                    defaultMessage="Upgrade to Pro to Change Location"
                  />
                )}
              </Button>
            </div>
          </div>
        </div>
      </Modal>
      {isWorking && (
        <SavingModal
          action={intl.formatMessage({
            id: 'geoModal.working',
            defaultMessage: 'Working'
          })}
        />
      )}

      {/* Success Overlay */}
      {showSuccessOverlay && successData && (
        <div className={styles.successOverlay}>
          <div className={styles.successContent}>
            <div className={styles.successHeader}>
              <span className={styles.successIcon}>✨</span>
              <h3>
                <FormattedMessage
                  id="geoModal.locationSetSuccess"
                  defaultMessage="Location Set Successfully!"
                />
              </h3>
            </div>

            <div className={styles.valueDemo}>
              {successLocationString && (
                <div className={styles.dataItem}>
                  <span className={styles.icon}>📍</span>
                  <div className={styles.dataContent}>
                    <span className={styles.label}>
                      <FormattedMessage
                        id="geoModal.locationLabel"
                        defaultMessage="Location:"
                      />
                    </span>
                    <span className={styles.value}>
                      {successLocationString}
                    </span>
                  </div>
                </div>
              )}

              {successData.nearestIntersection?.intersectionString && (
                <div className={styles.dataItem}>
                  <span className={styles.icon}>🛣️</span>
                  <div className={styles.dataContent}>
                    <span className={styles.label}>
                      <FormattedMessage
                        id="geoModal.nearestIntersectionLabel"
                        defaultMessage="Nearest Intersection:"
                      />
                    </span>
                    <span className={styles.value}>
                      {successData.nearestIntersection.intersectionString}
                    </span>
                  </div>
                </div>
              )}

              {successData.orthometricHeight && (
                <div className={styles.dataItem}>
                  <span className={styles.icon}>📐</span>
                  <div className={styles.dataContent}>
                    <span className={styles.label}>
                      <FormattedMessage
                        id="geoModal.elevationLabel"
                        defaultMessage="Elevation:"
                      />
                    </span>
                    <span className={styles.value}>
                      {Math.round(successData.orthometricHeight)}m
                    </span>
                  </div>
                </div>
              )}
            </div>

            {successData.tokenInfo &&
              !successData.tokenInfo.isProUser &&
              !wasOpenedFromGeojson && (
                <div className={styles.tokenStatus}>
                  <img
                    src="/ui_assets/token-geo.png"
                    alt="Geo Token"
                    className={styles.tokenIcon}
                    style={{
                      width: '32px',
                      height: '32px',
                      display: 'inline-block',
                      verticalAlign: 'middle'
                    }}
                  />
                  <span className={styles.tokenText}>
                    <FormattedMessage
                      id="geoModal.geoTokensRemaining"
                      defaultMessage="{count} geo tokens remaining"
                      values={{
                        count: successData.tokenInfo.remainingTokens
                      }}
                    />
                  </span>
                  {successData.tokenInfo.remainingTokens === 0 && (
                    <span className={styles.upgradeHint}>
                      <FormattedMessage
                        id="geoModal.upgradeUnlimitedAccess"
                        defaultMessage="Upgrade to Pro for unlimited access"
                      />
                    </span>
                  )}
                </div>
              )}
          </div>
        </div>
      )}
    </Tooltip.Provider>
  );
};

export { GeoModal };

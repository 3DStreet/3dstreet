import PropTypes from 'prop-types';
import { useEffect, useState } from 'react';
import { FormattedDate, FormattedMessage, useIntl } from 'react-intl';
import useStore from '@/store';
import Events from '../../lib/Events';
import {
  photoDetails,
  showStreetPhotos
} from '../../lib/geo/streetPhotoMarkers.js';
import { getDataSource } from '../../../tested/geo-data-sources.js';
import OpacitySliderRow from '../widgets/OpacitySliderRow';
import styles from './StreetPhotos.module.scss';

// Street photos (the `street-photos` data layer kind, docs/geo-data-layers.md):
// the card of the hovered marker, and the selected photo in the layer's panel.

const HOVER_DELAY_MS = 120;

/** A photo's pictures and author: null while loading, { error } if it failed. */
function usePhotoDetails(photo, delayMs = 0) {
  const [state, setState] = useState({});
  useEffect(() => {
    if (!photo) return undefined;
    let isCurrent = true;
    const timer = setTimeout(() => {
      photoDetails(photo)
        .catch((error) => {
          console.warn('street photo: no details', error);
          return { error };
        })
        .then((details) => isCurrent && setState({ id: photo.id, details }));
    }, delayMs);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
    // The id identifies the photo; its object changes with every rebuild.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photo?.id, delayMs]);
  return state.id === photo?.id ? state.details : null;
}

const PhotoDate = ({ photo }) =>
  photo.capturedAt ? (
    <FormattedDate
      value={photo.capturedAt}
      year="numeric"
      month="short"
      day="numeric"
    />
  ) : null;

PhotoDate.propTypes = { photo: PropTypes.object.isRequired };

/** Arrows lying on the road, to the next photo ahead and behind. */
const StepArrows = () => {
  const intl = useIntl();
  const steps = useStore((s) => s.streetPhotoSteps);
  if (!steps?.ahead && !steps?.behind) return null;
  const labels = {
    ahead: intl.formatMessage({
      id: 'streetPhotos.ahead',
      defaultMessage: 'Next photo ahead (↑)'
    }),
    behind: intl.formatMessage({
      id: 'streetPhotos.behind',
      defaultMessage: 'Next photo behind (↓)'
    })
  };
  return (
    <div className={styles.steps}>
      {['ahead', 'behind'].map((name) => (
        <button
          key={name}
          type="button"
          className={styles[name]}
          // Keeps its place, so the other arrow does not move.
          style={{ visibility: steps[name] ? 'visible' : 'hidden' }}
          title={labels[name]}
          aria-label={labels[name]}
          onClick={() => Events.emit('streetphotostep', name)}
        >
          <svg viewBox="0 0 64 40" aria-hidden="true">
            <path d="M6 34L32 10L58 34" />
          </svg>
        </button>
      ))}
    </div>
  );
};

/** The markers, and a card with the picture of the one under the pointer. */
export const StreetPhotosOverlay = () => {
  const hovered = useStore((s) => s.hoveredStreetPhoto);
  const details = usePhotoDetails(hovered?.photo, HOVER_DELAY_MS);

  useEffect(() => showStreetPhotos(), []);

  if (!hovered) return <StepArrows />;
  const { photo, x, y } = hovered;
  // Open towards the middle of the window.
  const style = {
    [x > window.innerWidth / 2 ? 'right' : 'left']:
      x > window.innerWidth / 2 ? window.innerWidth - x + 16 : x + 16,
    [y > window.innerHeight / 2 ? 'bottom' : 'top']:
      y > window.innerHeight / 2 ? window.innerHeight - y + 16 : y + 16
  };
  return (
    <div className={styles.hoverCard} style={style}>
      <div
        className={styles.hoverPicture}
        style={{ aspectRatio: photo.extent.pictureW / photo.extent.pictureH }}
      >
        {details?.small && <img src={details.small} alt="" />}
      </div>
      <div className={styles.caption}>
        <PhotoDate photo={photo} />
        {details?.author && <span>{details.author}</span>}
      </div>
    </div>
  );
};

/** The selected photo, in the panel of its layer. */
export const StreetPhotoDetails = ({ layerPhotoCount }) => {
  const intl = useIntl();
  const photo = useStore((s) => s.streetPhoto);
  const overlay = useStore((s) => s.streetPhotoOverlay);
  const details = usePhotoDetails(photo);

  if (!photo) {
    return (
      <div className={styles.note}>
        <FormattedMessage
          id="streetPhotos.hint"
          defaultMessage="{count, plural, =0 {No photos found here yet.} one {# photo. Click its marker to look from there.} other {# photos. Click a marker to look from there.}}"
          values={{ count: layerPhotoCount }}
        />
      </div>
    );
  }
  const alt = intl.formatMessage({
    id: 'streetPhotos.alt',
    defaultMessage: 'Street-level photo'
  });
  return (
    <div className={styles.details}>
      <div
        className={styles.picture}
        style={{ aspectRatio: photo.extent.pictureW / photo.extent.pictureH }}
      >
        {details?.large && <img src={details.large} alt={alt} />}
        {details?.error && (
          <FormattedMessage
            id="streetPhotos.failed"
            defaultMessage="Could not load this photo."
          />
        )}
      </div>
      <div className={styles.caption}>
        <PhotoDate photo={photo} />
        {details?.author && <span>{details.author}</span>}
        {photo.compass !== null && <span>{Math.round(photo.compass)}°</span>}
        {details?.page && (
          <a href={details.page} target="_blank" rel="noopener noreferrer">
            <FormattedMessage
              id="streetPhotos.openAt"
              defaultMessage="View on {provider}"
              values={{ provider: getDataSource(photo.sourceId)?.provider }}
            />
          </a>
        )}
      </div>
      <OpacitySliderRow
        id="street-photo-overlay"
        label={intl.formatMessage({
          id: 'streetPhotos.overlay',
          defaultMessage: 'Overlay (%)'
        })}
        min={0}
        max={100}
        step={1}
        value={overlay}
        onCommit={(value) => useStore.setState({ streetPhotoOverlay: value })}
        showNumberInput
      />
      <button
        type="button"
        className={styles.look}
        onClick={() => Events.emit('streetphotolook')}
      >
        <FormattedMessage
          id="streetPhotos.look"
          defaultMessage="Look from here"
        />
      </button>
    </div>
  );
};

StreetPhotoDetails.propTypes = {
  layerPhotoCount: PropTypes.number.isRequired
};

/** Loads photos around where the user is looking, under the layer's radius. */
export const StreetPhotoSearch = ({ entity }) => {
  const [status, setStatus] = useState('idle');

  useEffect(() => {
    const onDone = () => setStatus('idle');
    const onError = () => setStatus('failed');
    entity.addEventListener('geo-layer-built', onDone);
    entity.addEventListener('geo-layer-error', onError);
    return () => {
      entity.removeEventListener('geo-layer-built', onDone);
      entity.removeEventListener('geo-layer-error', onError);
    };
  }, [entity]);

  return (
    <div className={styles.search}>
      <button
        type="button"
        className={styles.look}
        disabled={status === 'searching'}
        onClick={() => {
          setStatus('searching');
          Events.emit('streetphotosearch', entity);
        }}
      >
        {status === 'searching' ? (
          <FormattedMessage
            id="streetPhotos.searching"
            defaultMessage="Searching…"
          />
        ) : (
          <FormattedMessage
            id="streetPhotos.searchHere"
            defaultMessage="Search this area"
          />
        )}
      </button>
      {status === 'failed' && (
        <FormattedMessage
          id="streetPhotos.searchFailed"
          defaultMessage="Could not load photos here. Try again."
        />
      )}
    </div>
  );
};

StreetPhotoSearch.propTypes = { entity: PropTypes.object.isRequired };

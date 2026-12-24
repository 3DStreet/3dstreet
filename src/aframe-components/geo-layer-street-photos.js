/* global AFRAME */
/**
 * `street-photos` layer kind for `geo-layer`: street-level photos around the
 * scene's origin, from a photo provider (street-photo-providers.js).
 *
 * It draws nothing itself. The photos and their poses go on the layer's object
 * (`userData.photos`), and the editor draws and picks their markers
 * (src/editor/lib/geo/streetPhotoMarkers.js), so they never show up in the
 * viewer, a capture or a render.
 *
 * The agent tools (src/editor/lib/mcp/streetPhotoTools.js) find and place
 * photos through the same functions.
 *
 * Doc: docs/geo-data-layers.md.
 */
import { createSceneFrame } from '../tested/geo-reference.js';
import { resolveVerticalAnchor } from '../tested/terrain-grid.js';
import {
  ASSUMED_CAMERA_HEIGHT_M,
  MAX_PHOTO_RADIUS_M,
  medianAltitude,
  photoPose,
  steadyAltitudes,
  thinPhotos
} from '../tested/street-photos.js';
import { getPhotoProvider } from './street-photo-providers.js';

const MAX_PHOTOS = 400;
// Photos this near one say what its altitude should be (steadyAltitudes).
const NEIGHBOR_RADIUS_M = 30;

export function photoRadius(radius) {
  return Math.min(radius, MAX_PHOTO_RADIUS_M);
}

/** A photo's pictures, author and page. */
export function loadPhotoDetails(source, id) {
  return getPhotoProvider(source).pictures(source, id);
}

/** Photos with their poses in the scene of the `street-geo` origin `geo`. */
function placePhotos(unplaced, geo) {
  const photos = steadyAltitudes(unplaced);
  // Without an elevation, y = 0 is the ground the cameras were above.
  const typical = medianAltitude(photos) ?? 0;
  const anchor = resolveVerticalAnchor(geo, typical - ASSUMED_CAMERA_HEIGHT_M);
  const frame = createSceneFrame({
    longitude: geo.longitude,
    latitude: geo.latitude,
    ellipsoidalHeight: anchor.frameEllipsoidalHeight
  });
  return {
    anchor: anchor.mode,
    photos: photos.map((photo) => ({
      ...photo,
      ...photoPose(photo, frame, anchor.geoidHeight, typical)
    }))
  };
}

const thinAround = (photos, around) =>
  thinPhotos(photos, { ...around, max: MAX_PHOTOS });

/**
 * Placed photos around any point, nearest first, thinned as the layer's are.
 *
 * @param {Object} around `{ longitude, latitude, radiusM }`
 * @param {Function} keep picks the photos to choose from
 */
export async function findPhotos(source, geo, around, keep = () => true) {
  const found = await getPhotoProvider(source).search(source, around);
  return placePhotos(thinAround(found.filter(keep), around), geo).photos;
}

/** One placed photo by id, or null. */
export async function findPhoto(source, geo, id) {
  const provider = getPhotoProvider(source);
  const photo = await provider.photo(source, id);
  if (!photo) return null;
  const { longitude, latitude } = photo;
  const nearby = await provider.search(source, {
    longitude,
    latitude,
    radiusM: NEIGHBOR_RADIUS_M
  });
  const others = nearby.filter((p) => p.id !== photo.id);
  return placePhotos([photo, ...others], geo).photos[0];
}

// The scene's location, or where the user searched (geo-layer searchAround).
const around = (geo, { center, radius }) => ({
  longitude: center?.longitude ?? geo.longitude,
  latitude: center?.latitude ?? geo.latitude,
  keepId: center?.keepId,
  radiusM: photoRadius(radius)
});

function loadPhotos(source, options, geo) {
  return getPhotoProvider(source).search(source, around(geo, options));
}

function buildPhotos(found, geo, options) {
  const { photos, anchor } = placePhotos(
    thinAround(found, around(geo, options)),
    geo
  );
  if (!photos.length) return { object: null, info: { status: 'empty' } };
  const object = new AFRAME.THREE.Group();
  object.name = 'geo-layer street-photos';
  object.userData.photos = photos;
  return {
    object,
    info: {
      status: 'ok',
      anchor,
      found: found.length,
      shown: photos.length,
      altitudesCorrected: photos.filter((p) => p.altitudeCorrected).length
    }
  };
}

export const streetPhotosKind = { load: loadPhotos, build: buildPhotos };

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
// Where the origin's ground is looked for, nearest first (groundAltitude).
const GROUND_RADII_M = [30, MAX_PHOTO_RADIUS_M];

export function photoRadius(radius) {
  return Math.min(radius, MAX_PHOTO_RADIUS_M);
}

/** A photo's pictures, author and page. */
export function loadPhotoDetails(source, id) {
  return getPhotoProvider(source).pictures(source, id);
}

// A search, with the neighbours that the photos at its edge are checked against.
const searchAround = (source, { longitude, latitude, radiusM }) =>
  getPhotoProvider(source).search(source, {
    longitude,
    latitude,
    radiusM: radiusM + NEIGHBOR_RADIUS_M
  });

// A photo's altitude is worked out once a session: which neighbours a search
// brings differs, and the same photo must not move between two of them.
const altitudes = new Map();

/** The photos with the altitudes they keep, given all that were `found`. */
function withAltitudes(source, photos, found) {
  const key = (photo) => `${source.id} ${photo.id}`;
  const unknown = photos.filter((photo) => !altitudes.has(key(photo)));
  for (const photo of steadyAltitudes(unknown, { among: found })) {
    altitudes.set(key(photo), {
      altitude: photo.altitude ?? medianAltitude(found),
      altitudeCorrected: !!photo.altitudeCorrected
    });
  }
  return photos.map((photo) => ({ ...photo, ...altitudes.get(key(photo)) }));
}

const grounds = new Map();

/**
 * The altitude of the ground at an origin without an elevation, where y = 0
 * is the ground its photos were taken above; null when the elevation is known.
 * It comes from the origin's own photos, whatever place is searched, so that
 * every search agrees on y. `found` is for an origin without photos.
 */
async function groundAltitude(source, geo, found) {
  if (Number.isFinite(geo.ellipsoidalHeight)) return null;
  const { longitude, latitude } = geo;
  const key = [source.id, longitude, latitude].join();
  if (!grounds.has(key)) {
    let typical = null;
    for (const radiusM of GROUND_RADII_M) {
      const around = { longitude, latitude, radiusM };
      typical ??= medianAltitude(
        await getPhotoProvider(source).search(source, around)
      );
    }
    // Another search may have set it meanwhile: the first one stays.
    if (!grounds.has(key)) {
      typical ??= medianAltitude(found);
      if (typical === null) return 0;
      grounds.set(key, typical - ASSUMED_CAMERA_HEIGHT_M);
    }
  }
  return grounds.get(key);
}

/** Photos with their poses in the scene of the `street-geo` origin `geo`. */
function placePhotos(photos, geo, ground) {
  const anchor = resolveVerticalAnchor(geo, ground);
  const frame = createSceneFrame({
    longitude: geo.longitude,
    latitude: geo.latitude,
    ellipsoidalHeight: anchor.frameEllipsoidalHeight
  });
  return {
    anchor: anchor.mode,
    photos: photos.map((photo) => ({
      ...photo,
      ...photoPose(photo, frame, anchor.geoidHeight, 0)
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
  const found = await searchAround(source, around);
  const ground = await groundAltitude(source, geo, found);
  const photos = thinAround(found.filter(keep), around);
  return placePhotos(withAltitudes(source, photos, found), geo, ground).photos;
}

/** One placed photo by id, or null. */
export async function findPhoto(source, geo, id) {
  const photo = await getPhotoProvider(source).photo(source, id);
  if (!photo) return null;
  const { longitude, latitude } = photo;
  const nearby = await searchAround(source, {
    longitude,
    latitude,
    radiusM: 0
  });
  const found = [photo, ...nearby.filter((p) => p.id !== photo.id)];
  const ground = await groundAltitude(source, geo, found);
  return placePhotos(withAltitudes(source, [photo], found), geo, ground)
    .photos[0];
}

// The scene's location, or where the user searched (geo-layer searchAround).
const around = (geo, { center, radius }) => ({
  longitude: center?.longitude ?? geo.longitude,
  latitude: center?.latitude ?? geo.latitude,
  keepId: center?.keepId,
  radiusM: photoRadius(radius)
});

async function loadPhotos(source, options, geo) {
  const found = await searchAround(source, around(geo, options));
  return { source, found, ground: await groundAltitude(source, geo, found) };
}

function buildPhotos({ source, found, ground }, geo, options) {
  const { photos, anchor } = placePhotos(
    withAltitudes(source, thinAround(found, around(geo, options)), found),
    geo,
    ground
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

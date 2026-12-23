/* global AFRAME */
/**
 * `street-photos` layer kind for `geo-layer`: street-level photos around the
 * scene's origin, from the Mapillary API v4.
 *
 * It draws nothing itself. The photos and their poses go on the layer's object
 * (`userData.photos`), and the editor draws and picks their markers
 * (src/editor/lib/geo/streetPhotoMarkers.js), so they never show up in the
 * viewer, a capture or a render.
 *
 * Doc: docs/geo-data-layers.md.
 */
import { createSceneFrame } from '../tested/geo-reference.js';
import { resolveVerticalAnchor } from '../tested/terrain-grid.js';
import {
  ASSUMED_CAMERA_HEIGHT_M,
  boxAround,
  medianAltitude,
  parsePhoto,
  photoPose,
  splitBox,
  steadyAltitudes,
  thinPhotos
} from '../tested/street-photos.js';

// A search box may be 0.01 square degrees at most; density, not that, is the
// practical limit.
export const MAX_PHOTO_RADIUS_M = 250;
const MAX_PHOTOS = 400;
// A search returns the photos nearest its box's center first and slows down
// with its limit, so several small ones are faster and cover more evenly.
const BOXES_PER_SIDE = 2;
const PHOTOS_PER_BOX = 500;

const FIELDS = [
  'id',
  'computed_geometry',
  'computed_rotation',
  'computed_compass_angle',
  'computed_altitude',
  'camera_parameters',
  'width',
  'height',
  'captured_at',
  'quality_score'
];

const searches = new Map();
const details = new Map();

// Cache a request by key; a failed one is dropped, so it can be retried.
function cached(cache, key, start) {
  if (!cache.has(key)) {
    const promise = start().catch((err) => {
      cache.delete(key);
      throw err;
    });
    cache.set(key, promise);
  }
  return cache.get(key);
}

async function request(source, path, params) {
  if (!source.accessToken) {
    throw new Error('MAPILLARY_ACCESS_TOKEN is not set (config/.env.*)');
  }
  const url = new URL(path, source.baseUrl);
  url.search = new URLSearchParams(params);
  const response = await fetch(url, {
    headers: { Authorization: `OAuth ${source.accessToken}` }
  });
  if (!response.ok) {
    throw new Error(`Mapillary ${path}: HTTP ${response.status}`);
  }
  return response.json();
}

export function photoRadius(radius) {
  return Math.min(radius, MAX_PHOTO_RADIUS_M);
}

function loadPhotos(source, { longitude, latitude }, options) {
  const radius = photoRadius(options.radius);
  const box = boxAround(longitude, latitude, radius);
  return cached(searches, box.join(), async () => {
    const results = await Promise.all(
      splitBox(box, BOXES_PER_SIDE).map((bbox) =>
        request(source, 'images', {
          fields: FIELDS.join(),
          bbox: bbox.map((v) => v.toFixed(7)).join(),
          is_pano: false,
          limit: PHOTOS_PER_BOX
        })
      )
    );
    const byId = new Map();
    for (const image of results.flatMap((r) => r.data ?? [])) {
      const photo = parsePhoto(image);
      if (photo) byId.set(photo.id, photo);
    }
    return [...byId.values()];
  });
}

/** A photo's pictures and author. Picture URLs expire, so never save them. */
export function loadPhotoDetails(source, id) {
  return cached(details, id, () =>
    request(source, id, { fields: 'thumb_256_url,thumb_1024_url,creator' })
  );
}

function buildPhotos(found, geo, options) {
  const { longitude, latitude } = geo;
  const photos = steadyAltitudes(
    thinPhotos(found, {
      longitude,
      latitude,
      radiusM: photoRadius(options.radius),
      max: MAX_PHOTOS
    })
  );
  // Without an elevation, y = 0 is the ground the cameras were above.
  const typical = medianAltitude(photos) ?? 0;
  const anchor = resolveVerticalAnchor(geo, typical - ASSUMED_CAMERA_HEIGHT_M);
  const frame = createSceneFrame({
    longitude,
    latitude,
    ellipsoidalHeight: anchor.frameEllipsoidalHeight
  });
  const object = new AFRAME.THREE.Group();
  object.name = 'geo-layer street-photos';
  object.userData.photos = photos.map((photo) => ({
    ...photo,
    ...photoPose(photo, frame, anchor.geoidHeight, typical)
  }));
  return {
    object,
    info: {
      status: 'ok',
      anchor: anchor.mode,
      found: found.length,
      shown: photos.length,
      altitudesCorrected: photos.filter((p) => p.altitudeCorrected).length
    }
  };
}

export const streetPhotosKind = { load: loadPhotos, build: buildPhotos };

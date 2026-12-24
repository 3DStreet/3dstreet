/**
 * Street-level photos (Mapillary) as cameras in the scene: the pure part of
 * the `street-photos` data layer kind. No three, no DOM.
 *
 * Mapillary processes images with OpenSfM, whose conventions this follows:
 * - `computed_rotation` is an axis-angle rotation from the world (x east,
 *   y north, z up) to the camera (x right, y down, z forward).
 * - `camera_parameters` is [focal, k1, k2]; focal and image coordinates are in
 *   units of the image's longer side, from its center.
 *
 * Doc: docs/geo-data-layers.md.
 */

const RAD2DEG = 180 / Math.PI;
const M_PER_DEG_LAT = 111320;
const YEAR_MS = 365.25 * 24 * 3600 * 1000;

// A search box may be 0.01 square degrees at most; density, not that, is the
// practical limit.
export const MAX_PHOTO_RADIUS_M = 250;

// Eye height assumed when a scene has no elevation, or a photo no altitude.
export const ASSUMED_CAMERA_HEIGHT_M = 2;

/** The lon/lat box around a circle, as [west, south, east, north]. */
export function boxAround(longitude, latitude, radiusM) {
  const dLat = radiusM / M_PER_DEG_LAT;
  const dLon = dLat / Math.cos(latitude / RAD2DEG);
  return [longitude - dLon, latitude - dLat, longitude + dLon, latitude + dLat];
}

/** The lon/lat some metres north and east of a place, within a few km. */
export function offsetLonLat({ longitude, latitude }, { north, east }) {
  const metersPerDegLon = M_PER_DEG_LAT * Math.cos(latitude / RAD2DEG);
  return {
    longitude: longitude + east / metersPerDegLon,
    latitude: latitude + north / M_PER_DEG_LAT
  };
}

/** Split a box into n x n boxes. */
export function splitBox([west, south, east, north], n) {
  const boxes = [];
  const w = (east - west) / n;
  const h = (north - south) / n;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      boxes.push([
        west + i * w,
        south + j * h,
        west + (i + 1) * w,
        south + (j + 1) * h
      ]);
    }
  }
  return boxes;
}

/** An API image as a photo we can place, or null. */
export function parsePhoto(image) {
  const [longitude, latitude] = image?.computed_geometry?.coordinates ?? [];
  const rotation = image?.computed_rotation;
  const [focal, k1 = 0, k2 = 0] = image?.camera_parameters ?? [];
  if (
    !Number.isFinite(longitude) ||
    !Number.isFinite(latitude) ||
    !(rotation?.length === 3 && rotation.every(Number.isFinite)) ||
    !(focal > 0 && image.width > 0 && image.height > 0)
  ) {
    return null;
  }
  return {
    id: String(image.id),
    // The drive (or walk) it was taken on.
    sequence: image.sequence ?? null,
    longitude,
    latitude,
    // Above sea level. The raw `altitude` is often 0 or worse: not used.
    altitude: Number.isFinite(image.computed_altitude)
      ? image.computed_altitude
      : null,
    axisAngle: rotation,
    focal,
    k1,
    k2,
    width: image.width,
    height: image.height,
    compass: image.computed_compass_angle ?? null,
    capturedAt: image.captured_at ?? null,
    quality: image.quality_score ?? null
  };
}

export function distanceM(photo, longitude, latitude) {
  const north = (photo.latitude - latitude) * M_PER_DEG_LAT;
  const east =
    (photo.longitude - longitude) *
    M_PER_DEG_LAT *
    Math.cos(latitude / RAD2DEG);
  return Math.hypot(north, east);
}

/**
 * Thin photos out: a drive-by leaves one every metre or two. Keeps the best
 * photo (sharp, recent) per 4 m cell and 45° of heading, inside the radius,
 * then the nearest `max`. The photo `keepId` always wins its cell.
 */
export function thinPhotos(
  photos,
  { longitude, latitude, radiusM, max, keepId, now = Date.now() }
) {
  const CELL_M = 4;
  const score = (p) =>
    p.id === keepId
      ? Infinity
      : (p.quality ?? 0.5) - (0.05 * (now - (p.capturedAt ?? 0))) / YEAR_MS;
  const best = new Map();
  for (const photo of photos) {
    if (distanceM(photo, longitude, latitude) > radiusM) continue;
    const north = (photo.latitude - latitude) * M_PER_DEG_LAT;
    const east =
      (photo.longitude - longitude) *
      M_PER_DEG_LAT *
      Math.cos(latitude / RAD2DEG);
    const key = [
      Math.floor(north / CELL_M),
      Math.floor(east / CELL_M),
      Math.round((photo.compass ?? 0) / 45) % 8
    ].join();
    const other = best.get(key);
    if (!other || score(photo) > score(other)) best.set(key, photo);
  }
  return [...best.values()]
    .sort(
      (a, b) =>
        distanceM(a, longitude, latitude) - distanceM(b, longitude, latitude)
    )
    .slice(0, max);
}

/** The middle altitude of the photos, or null without any. */
export function medianAltitude(photos) {
  const altitudes = photos
    .map((p) => p.altitude)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  return altitudes.length ? altitudes[altitudes.length >> 1] : null;
}

/**
 * Replace altitudes that disagree with the photos nearby: a few sequences are
 * metres off, which puts their cameras under the street or above the trees.
 * Local, so a street may climb. `among` holds the photos to compare with.
 */
export function steadyAltitudes(
  photos,
  { among = photos, nearM = 30, maxOffM = 2.5 } = {}
) {
  return photos.map((photo) => {
    const nearby = among.filter(
      (p) => distanceM(p, photo.longitude, photo.latitude) <= nearM
    );
    const typical = medianAltitude(nearby);
    if (typical === null) return photo;
    const isOff =
      photo.altitude === null || Math.abs(photo.altitude - typical) > maxOffM;
    return isOff
      ? { ...photo, altitude: typical, altitudeCorrected: true }
      : photo;
  });
}

/* ---------------- orientation ---------------- */

// Rotate v by the axis-angle vector r, times `sign`.
function rotate(r, v, sign) {
  const angle = Math.hypot(...r);
  if (angle < 1e-12) return v;
  const [kx, ky, kz] = r.map((c) => c / angle);
  const c = Math.cos(angle);
  const s = Math.sin(angle) * sign;
  const d = (kx * v[0] + ky * v[1] + kz * v[2]) * (1 - c);
  return [
    v[0] * c + (ky * v[2] - kz * v[1]) * s + kx * d,
    v[1] * c + (kz * v[0] - kx * v[2]) * s + ky * d,
    v[2] * c + (kx * v[1] - ky * v[0]) * s + kz * d
  ];
}

// East, north, up → the scene frame (+X north, +Y up, +Z east).
const enuToScene = ([e, n, u]) => [n, u, e];

/**
 * The photo's camera axes in the scene, and the quarter turns taken out of it.
 *
 * A camera mounted upside down or sideways has that in its rotation, while
 * Mapillary serves the picture upright (by its Exif orientation). So the axes
 * are turned back to the nearest upright quarter: they match the picture.
 */
export function photoAxes(photo) {
  // The world → camera rotation, inverted.
  const axis = (v) => enuToScene(rotate(photo.axisAngle, v, -1));
  let right = axis([1, 0, 0]);
  let up = axis([0, -1, 0]);
  const back = axis([0, 0, -1]);
  const roll = Math.atan2(right[1], up[1]);
  const quarterTurns = Math.round(roll / (Math.PI / 2));
  const neg = (v) => v.map((c) => -c);
  if (Math.abs(quarterTurns) === 2) {
    [right, up] = [neg(right), neg(up)];
  } else if (quarterTurns === 1) {
    [right, up] = [neg(up), right];
  } else if (quarterTurns === -1) {
    [right, up] = [up, neg(right)];
  }
  return { right, up, back, quarterTurns };
}

/** Euler angles (radians, XYZ, as THREE.Euler) of a camera's axes. */
export function eulerOfAxes({ right, up, back }) {
  const y = Math.asin(Math.max(-1, Math.min(1, back[0])));
  if (Math.abs(back[0]) < 0.9999999) {
    return {
      x: Math.atan2(-back[1], back[2]),
      y,
      z: Math.atan2(-up[0], right[0])
    };
  }
  return { x: Math.atan2(up[2], up[1]), y, z: 0 };
}

/* ---------------- lens ---------------- */

/**
 * The direction [x, y] (at distance 1) a point of the picture shows, with the
 * lens distortion taken out. `px`, `py` are in units of the longer side, from
 * the center.
 */
export function undistort({ focal, k1, k2 }, px, py) {
  const xd = px / focal;
  const yd = py / focal;
  const rd = Math.hypot(xd, yd);
  if (rd === 0) return [0, 0];
  // Newton on r (1 + k1 r² + k2 r⁴) = rd. A strong barrel lens stops being
  // invertible far out; stop at its fold rather than run away.
  let r = rd;
  for (let i = 0; i < 20; i++) {
    const r2 = r * r;
    const slope = 1 + 3 * k1 * r2 + 5 * k2 * r2 * r2;
    if (slope < 0.1) break;
    const step = (r * (1 + k1 * r2 + k2 * r2 * r2) - rd) / slope;
    r = Math.min(Math.max(r - step, 0), rd * 3);
    if (Math.abs(step) < 1e-9) break;
  }
  return [(xd * r) / rd, (yd * r) / rd];
}

/** Half width and height of the picture's view, at distance 1. */
export function photoExtent(photo) {
  const longer = Math.max(photo.width, photo.height);
  const sideways = Math.abs(photoAxes(photo).quarterTurns) === 1;
  const w = (sideways ? photo.height : photo.width) / longer / 2;
  const h = (sideways ? photo.width : photo.height) / longer / 2;
  return {
    w: undistort(photo, w, 0)[0],
    h: undistort(photo, 0, h)[1],
    // The picture itself, in units of the longer side.
    pictureW: w,
    pictureH: h
  };
}

/** The vertical field of view (degrees) that fits the picture in a view. */
export function fovToFit({ w, h }, viewAspect) {
  return 2 * Math.atan(Math.max(h, w / viewAspect)) * RAD2DEG;
}

/**
 * Where a photo was taken and how it was looking, in the scene.
 *
 * @param {Object} frame `createSceneFrame` of the scene's origin
 * @param {number} geoidHeight geoid undulation at the origin
 * @param {number} fallbackAltitude for a photo without an altitude
 */
export function photoPose(photo, frame, geoidHeight, fallbackAltitude) {
  const [x, y, z] = frame.toScene(
    photo.longitude,
    photo.latitude,
    (photo.altitude ?? fallbackAltitude) + geoidHeight
  );
  return {
    position: { x, y, z },
    rotation: eulerOfAxes(photoAxes(photo)),
    extent: photoExtent(photo)
  };
}

/* ---------------- stepping ---------------- */

const STEP_MIN_M = 3;
export const STEP_MAX_M = 25;
const STEP_CONE = Math.cos(30 / RAD2DEG);
const STEP_MAX_TURN = Math.cos(45 / RAD2DEG);
// Another drive's photo must be this much nearer: its light and date differ.
const OTHER_SEQUENCE_M = 10;

// The way a photo looks along the ground, as [x, z] in the scene.
function facing(photo) {
  const { back } = photoAxes(photo);
  const length = Math.hypot(back[0], back[2]) || 1;
  return [-back[0] / length, -back[2] / length];
}

/**
 * The photo one step ahead of a placed one (or behind it, `direction` -1),
 * looking about the same way; null at a dead end.
 */
export function photoAhead(photos, from, direction = 1) {
  const [fx, fz] = facing(from);
  let best = null;
  let bestCost = Infinity;
  for (const photo of photos) {
    const dx = photo.position.x - from.position.x;
    const dz = photo.position.z - from.position.z;
    const distance = Math.hypot(dx, dz);
    if (distance < STEP_MIN_M || distance > STEP_MAX_M) continue;
    if ((dx * fx + dz * fz) * direction < STEP_CONE * distance) continue;
    const [x, z] = facing(photo);
    if (x * fx + z * fz < STEP_MAX_TURN) continue;
    const isSameDrive =
      photo.sequence !== null && photo.sequence === from.sequence;
    const cost = distance + (isSameDrive ? 0 : OTHER_SEQUENCE_M);
    if (cost < bestCost) {
      best = photo;
      bestCost = cost;
    }
  }
  return best;
}

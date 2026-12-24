/**
 * Placing a plan image (a PDF page, a Figma export) on the map (#2278).
 *
 * Two points matched between the image and the scene fix a similarity
 * transform: move, turn and scale, never stretch or mirror. Image points are
 * pixels from the top left corner, x right and y down. A plane lying face up
 * (`rotation: -90 yaw 0`) at yaw 0 has the image's right along scene +X and
 * its down along scene +Z, so both sides have the same handedness and the
 * fit is a complex division: scene = a * pixel + b, with x + iz.
 *
 * The scene frame is geo-reference.js's: +X north, +Y up, +Z east.
 *
 * Pure module: no three, no DOM.
 */
import { createSceneFrame } from './geo-reference.js';

const RAD2DEG = 180 / Math.PI;
const DEG2RAD = Math.PI / 180;
const M_PER_DEG = 111320;

/** Points closer than this can't fix a heading or a scale. */
export const MIN_SCENE_DISTANCE_M = 1;
export const MIN_IMAGE_FRACTION = 0.02;

const wrap360 = (deg) => ((deg % 360) + 360) % 360;

/** Compass bearing of the image's up edge ↔ the plane's yaw, in degrees. */
export const headingFromYaw = (yaw) => wrap360(270 - yaw);
export const yawFromHeading = (heading) => {
  const yaw = wrap360(270 - heading);
  return yaw > 180 ? yaw - 360 : yaw;
};

/**
 * Why two pairs can't be fitted: 'image' or 'scene' for points too close
 * together there, or null when they can.
 */
export function alignmentProblem(pairs, size) {
  const [a, b] = pairs;
  const imageDistance = Math.hypot(
    b.image.x - a.image.x,
    b.image.y - a.image.y
  );
  if (
    !(imageDistance >= MIN_IMAGE_FRACTION * Math.hypot(size.width, size.height))
  ) {
    return 'image';
  }
  const sceneDistance = Math.hypot(
    b.scene.x - a.scene.x,
    b.scene.z - a.scene.z
  );
  return sceneDistance >= MIN_SCENE_DISTANCE_M ? null : 'scene';
}

/**
 * The plane that puts both image points on their scene points.
 *
 * @param {Array<{image: {x, y}, scene: {x, y, z}}>} pairs - two pairs
 * @param {{width: number, height: number}} size - the image, in pixels
 * @returns {{x, y, z, yaw, width, height}} center and size in scene metres,
 *   yaw in degrees; y is the mean height of the two scene points
 */
export function alignPlan(pairs, size) {
  const [p, q] = pairs;
  const dx = q.image.x - p.image.x;
  const dy = q.image.y - p.image.y;
  const du = q.scene.x - p.scene.x;
  const dv = q.scene.z - p.scene.z;
  const d2 = dx * dx + dy * dy;
  const re = (du * dx + dv * dy) / d2;
  const im = (dv * dx - du * dy) / d2;
  const scale = Math.hypot(re, im); // metres per pixel
  const cx = size.width / 2 - p.image.x;
  const cy = size.height / 2 - p.image.y;
  return {
    x: p.scene.x + re * cx - im * cy,
    y: (p.scene.y + q.scene.y) / 2,
    z: p.scene.z + re * cy + im * cx,
    yaw: -Math.atan2(im, re) * RAD2DEG,
    width: size.width * scale,
    height: size.height * scale
  };
}

/** Scene x, z on the origin's ground plane → [longitude, latitude]. */
export function sceneToLonLat(frame, x, z) {
  let lat = frame.latitude;
  let lon = frame.longitude;
  // toScene is near-linear, so this converges to nanometres in a few steps.
  for (let i = 0; i < 6; i++) {
    const [px, , pz] = frame.toScene(lon, lat);
    lat += (x - px) / M_PER_DEG;
    lon += (z - pz) / (M_PER_DEG * Math.cos(lat * DEG2RAD));
  }
  return [lon, lat];
}

/**
 * The geographic placement a plan layer saves, from a pose in the scene of
 * `origin` (street-geo's location fields).
 */
export function geoPlacement(pose, origin) {
  const [longitude, latitude] = sceneToLonLat(
    createSceneFrame(origin),
    pose.x,
    pose.z
  );
  return {
    latitude,
    longitude,
    heading: headingFromYaw(pose.yaw),
    elevation: pose.y,
    originHeight: Number.isFinite(origin.ellipsoidalHeight)
      ? origin.ellipsoidalHeight
      : null
  };
}

/**
 * Where a saved placement is in the scene of `origin`. `elevation` is above
 * the ground of the origin it was aligned at (`originHeight`), so it is
 * corrected when the scene's origin has moved to higher or lower ground.
 */
export function scenePlacement(placement, origin) {
  const frame = createSceneFrame(origin);
  const [x, , z] = frame.toScene(placement.longitude, placement.latitude);
  const moved =
    Number.isFinite(placement.originHeight) &&
    Number.isFinite(origin.ellipsoidalHeight)
      ? placement.originHeight - origin.ellipsoidalHeight
      : 0;
  return {
    x,
    y: placement.elevation + moved,
    z,
    yaw: yawFromHeading(placement.heading)
  };
}

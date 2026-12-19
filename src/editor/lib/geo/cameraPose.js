/**
 * Deterministic camera poses for AI tools (#2226).
 *
 * A pose is an explicit description of a view that resolves to the same
 * camera every time, so an agent can compare an engineering exhibit with the
 * scene, or the same view with and without the map:
 *
 *   target      the point the camera looks at, in scene metres (or resolved
 *               from an entity or a lat/lon, then frozen as a point)
 *   bearingDeg  compass bearing of the view direction, clockwise from north
 *               (0 = looking north, 90 = east). For a top-down view
 *               (pitch 90) it is the bearing at the top of the image, so
 *               0 = north-up.
 *   pitchDeg    degrees below the horizon: 90 = straight down, 0 = level,
 *               negative = looking up (min -89).
 *   distance    metres from the camera to the target along the view ray.
 *   projection  'perspective' (fovDeg = VERTICAL field of view in degrees) or
 *               'orthographic' (orthoWidthMeters = ground metres across the
 *               full output width; the height follows the output aspect).
 *
 * Roll is always zero: the image's horizontal axis is level.
 *
 * Scene axes: +Y up; north is +X and east is +Z (the compass widget's
 * convention, and the geospatial frame by construction). In a geospatial
 * scene the north and east directions are measured from the live WGS84 frame
 * at the target ('true-north'); elsewhere they are the scene convention
 * ('scene').
 *
 * Pure math (no DOM, no scene globals) takes a `compass`
 * `{ north: Vector3, east: Vector3, reference }` so it is unit-testable; the
 * resolvers at the bottom read the live scene.
 */
import * as THREE from 'three';
import {
  GeoFrameError,
  bearingOfWorldDirection,
  getGeoFrame,
  isGeospatialActive,
  latLonToWorld,
  worldToLatLon
} from './geoFrame.js';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

export const POSE_LIMITS = Object.freeze({
  pitchMinDeg: -89,
  pitchMaxDeg: 90,
  distanceMin: 0.1,
  distanceMax: 20000,
  fovMinDeg: 5,
  fovMaxDeg: 120,
  orthoWidthMin: 1,
  orthoWidthMax: 20000
});

export const DEFAULT_POSE_FOV_DEGREES = 50;
// An orthographic camera sits this far from its target along the view ray
// unless a distance is given: high enough to clear buildings and terrain, and
// its depth range is linear, so it costs no precision that matters.
export const DEFAULT_ORTHO_DISTANCE = 1000;

/** The scene-convention compass: north +X, east +Z. */
export function sceneCompass() {
  return {
    north: new THREE.Vector3(1, 0, 0),
    east: new THREE.Vector3(0, 0, 1),
    reference: 'scene'
  };
}

/**
 * A compass from the compass bearings of the scene +X and +Z axes at a point
 * (from the geo frame). Handles either handedness of the map frame.
 */
export function compassFromAxisBearings(bearingX, bearingZ) {
  const delta = (((bearingZ - bearingX) % 360) + 360) % 360;
  // +Z is 90° clockwise of +X (the frame google-maps-aerial builds) or 90°
  // counter-clockwise of it.
  const s = delta < 180 ? 1 : -1;
  const dirAt = (bearing) => {
    const theta = s * (bearing - bearingX) * DEG2RAD;
    return new THREE.Vector3(Math.cos(theta), 0, Math.sin(theta));
  };
  return { north: dirAt(0), east: dirAt(90), reference: 'true-north' };
}

function normalizeBearing(deg) {
  return ((deg % 360) + 360) % 360;
}

/** Horizontal unit direction (scene) of a compass bearing. */
export function directionForBearing(bearingDeg, compass) {
  const b = bearingDeg * DEG2RAD;
  return compass.north
    .clone()
    .multiplyScalar(Math.cos(b))
    .addScaledVector(compass.east, Math.sin(b))
    .normalize();
}

/** Compass bearing (0..360) of a scene direction's horizontal part. */
export function bearingOfDirection(dir, compass) {
  const n = dir.dot(compass.north);
  const e = dir.dot(compass.east);
  return normalizeBearing(Math.atan2(e, n) * RAD2DEG);
}

function finite(value, name) {
  const n = Number(value);
  if (!Number.isFinite(n)) {
    throw new Error(`${name} must be a finite number (got ${value}).`);
  }
  return n;
}

function inRange(value, min, max, name, unit) {
  if (value < min || value > max) {
    throw new Error(`${name} must be between ${min} and ${max}${unit}.`);
  }
  return value;
}

/**
 * Validate and normalize the view parameters of a pose. Returns
 * `{ bearingDeg, pitchDeg, distance, projection, fovDeg | orthoWidthMeters }`.
 */
export function normalizePoseParams(params = {}) {
  const projection = params.projection || 'perspective';
  if (projection !== 'perspective' && projection !== 'orthographic') {
    throw new Error(
      `projection must be "perspective" or "orthographic" (got ${projection}).`
    );
  }
  const bearingDeg = normalizeBearing(
    finite(params.bearingDeg ?? 0, 'bearingDeg')
  );
  const pitchDeg = inRange(
    finite(params.pitchDeg ?? 90, 'pitchDeg'),
    POSE_LIMITS.pitchMinDeg,
    POSE_LIMITS.pitchMaxDeg,
    'pitchDeg',
    '°'
  );
  const out = { bearingDeg, pitchDeg, projection };
  if (projection === 'orthographic') {
    if (params.orthoWidthMeters === undefined) {
      throw new Error(
        'An orthographic pose needs orthoWidthMeters: the ground metres across the full output width.'
      );
    }
    out.orthoWidthMeters = inRange(
      finite(params.orthoWidthMeters, 'orthoWidthMeters'),
      POSE_LIMITS.orthoWidthMin,
      POSE_LIMITS.orthoWidthMax,
      'orthoWidthMeters',
      ' m'
    );
    out.distance = inRange(
      finite(params.distance ?? DEFAULT_ORTHO_DISTANCE, 'distance'),
      POSE_LIMITS.distanceMin,
      POSE_LIMITS.distanceMax,
      'distance',
      ' m'
    );
  } else {
    if (params.distance === undefined) {
      throw new Error(
        'A perspective pose needs distance: metres from the camera to the target.'
      );
    }
    out.distance = inRange(
      finite(params.distance, 'distance'),
      POSE_LIMITS.distanceMin,
      POSE_LIMITS.distanceMax,
      'distance',
      ' m'
    );
    out.fovDeg = inRange(
      finite(params.fovDeg ?? DEFAULT_POSE_FOV_DEGREES, 'fovDeg'),
      POSE_LIMITS.fovMinDeg,
      POSE_LIMITS.fovMaxDeg,
      'fovDeg',
      '°'
    );
  }
  return out;
}

/**
 * Orientation of a zero-roll camera looking along `bearingDeg` / `pitchDeg`:
 * `{ forward, up, right, quaternion }` in scene space.
 */
export function poseOrientation(bearingDeg, pitchDeg, compass) {
  const h = directionForBearing(bearingDeg, compass);
  const p = pitchDeg * DEG2RAD;
  const worldUp = new THREE.Vector3(0, 1, 0);
  const forward = h
    .clone()
    .multiplyScalar(Math.cos(p))
    .addScaledVector(worldUp, -Math.sin(p))
    .normalize();
  // Perpendicular to forward, in the vertical plane through it: at pitch 90
  // it is the bearing direction, so the bearing is at the top of the image.
  const up = h
    .clone()
    .multiplyScalar(Math.sin(p))
    .addScaledVector(worldUp, Math.cos(p))
    .normalize();
  const right = new THREE.Vector3().crossVectors(forward, up).normalize();
  const basis = new THREE.Matrix4().makeBasis(
    right,
    up,
    forward.clone().negate()
  );
  const quaternion = new THREE.Quaternion().setFromRotationMatrix(basis);
  return { forward, up, right, quaternion };
}

/**
 * Build a THREE camera for a pose and an output size. `target` is a
 * Vector3-like in scene metres. The camera is not added to any scene.
 */
export function buildPoseCamera(pose, target, compass, { width, height }) {
  const params = normalizePoseParams(pose);
  const aspect = width / height;
  const { forward, quaternion } = poseOrientation(
    params.bearingDeg,
    params.pitchDeg,
    compass
  );
  const targetV = new THREE.Vector3(target.x, target.y, target.z);
  let camera;
  if (params.projection === 'orthographic') {
    const halfW = params.orthoWidthMeters / 2;
    const halfH = halfW / aspect;
    camera = new THREE.OrthographicCamera(
      -halfW,
      halfW,
      halfH,
      -halfH,
      0.5,
      params.distance + 20000
    );
  } else {
    camera = new THREE.PerspectiveCamera(
      params.fovDeg,
      aspect,
      0.1,
      Math.max(20000, params.distance * 4)
    );
  }
  camera.position.copy(targetV).addScaledVector(forward, -params.distance);
  camera.quaternion.copy(quaternion);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  return { camera, params };
}

/**
 * Pixel position of a scene point in an output image (origin top-left,
 * x right, y down). `inFrame` is false when the point is outside the image
 * or behind the camera.
 */
export function projectToImage(camera, point, width, height) {
  camera.updateMatrixWorld(true);
  const v = new THREE.Vector3(point.x, point.y, point.z);
  const viewSpace = v.clone().applyMatrix4(camera.matrixWorldInverse);
  const ndc = v.project(camera);
  const inFront = viewSpace.z < 0;
  const x = ((ndc.x + 1) / 2) * width;
  const y = ((1 - ndc.y) / 2) * height;
  return {
    x: Math.round(x * 1000) / 1000,
    y: Math.round(y * 1000) / 1000,
    inFrame:
      inFront &&
      Math.abs(ndc.x) <= 1 &&
      Math.abs(ndc.y) <= 1 &&
      ndc.z >= -1 &&
      ndc.z <= 1,
    depthMeters: Math.round(-viewSpace.z * 1000) / 1000
  };
}

function round(v, places) {
  const f = 10 ** places;
  return Math.round(v * f) / f;
}

/**
 * Describe an existing camera as a pose. The target is where the view ray
 * meets the horizontal plane y = `targetPlaneY` (within the distance
 * limit), else the point `fallbackDistance` along the ray, so
 * `target - forward * distance` is always the camera position.
 */
export function readCameraPose(
  camera,
  compass,
  { targetPlaneY = 0, fallbackDistance = 30 } = {}
) {
  camera.updateMatrixWorld(true);
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  camera.getWorldPosition(pos);
  camera.getWorldQuaternion(quat);
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(quat);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(quat);
  const pitchDeg =
    Math.asin(THREE.MathUtils.clamp(-forward.y, -1, 1)) * RAD2DEG;
  // Heading from the horizontal view direction, or the screen-up direction
  // when looking (nearly) straight down.
  const horizontal = new THREE.Vector3(forward.x, 0, forward.z);
  if (horizontal.lengthSq() < 1e-10) horizontal.set(up.x, 0, up.z);
  const bearingDeg = bearingOfDirection(horizontal.normalize(), compass);

  let distance = fallbackDistance;
  if (forward.y < -1e-4) {
    const t = (pos.y - targetPlaneY) / -forward.y;
    if (t >= POSE_LIMITS.distanceMin && t <= POSE_LIMITS.distanceMax) {
      distance = t;
    }
  }
  const target = pos.clone().addScaledVector(forward, distance);

  // Roll: the camera up's angle from the zero-roll up, about forward.
  const ideal = poseOrientation(
    bearingDeg,
    THREE.MathUtils.clamp(pitchDeg, -89.999, 90),
    compass
  );
  const rollDeg =
    Math.atan2(
      new THREE.Vector3().crossVectors(ideal.up, up).dot(forward),
      ideal.up.dot(up)
    ) * RAD2DEG;

  const pose = {
    target: {
      point: {
        x: round(target.x, 4),
        y: round(target.y, 4),
        z: round(target.z, 4)
      }
    },
    bearingDeg: round(bearingDeg, 6),
    pitchDeg: round(pitchDeg, 6),
    distance: round(distance, 4)
  };
  if (camera.isOrthographicCamera) {
    pose.projection = 'orthographic';
    pose.orthoWidthMeters = round(
      (camera.right - camera.left) / (camera.zoom || 1),
      4
    );
  } else {
    pose.projection = 'perspective';
    pose.fovDeg = round(camera.fov, 6);
  }
  return {
    pose,
    rollDeg: round(rollDeg, 4),
    position: { x: round(pos.x, 4), y: round(pos.y, 4), z: round(pos.z, 4) }
  };
}

/**
 * A short hash of a camera's view and projection matrices: equal hashes mean
 * the same framing (to 1e-6), so a caller can prove no pass was re-fitted.
 */
export function cameraMatrixHash(camera) {
  camera.updateMatrixWorld(true);
  const values = [
    ...camera.matrixWorld.elements,
    ...camera.projectionMatrix.elements
  ];
  let h = 2166136261;
  for (const v of values) {
    const s = String(Math.round(v * 1e6));
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    h ^= 44; // separator
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

// ---------------------------------------------------------------------------
// Live-scene resolvers.

/**
 * The compass at a scene point. `northReference`:
 *   'auto' (default)  true north from the geo frame in a geospatial scene,
 *                     else the scene convention
 *   'true-north'      require the geo frame (throws GeoFrameError if absent)
 *   'scene'           the scene convention (+X north) even in a geo scene
 * In a geospatial scene 'auto' throws while the frame is not ready, rather
 * than silently switching conventions between two calls.
 */
export function resolveCompass(point, { northReference = 'auto' } = {}) {
  if (northReference === 'scene') return sceneCompass();
  if (northReference !== 'auto' && northReference !== 'true-north') {
    throw new Error(
      `northReference must be "auto", "true-north" or "scene" (got ${northReference}).`
    );
  }
  if (northReference === 'auto' && !isGeospatialActive()) {
    return sceneCompass();
  }
  let frame;
  try {
    frame = getGeoFrame();
  } catch (error) {
    if (error instanceof GeoFrameError) {
      error.message += ` True north is measured from the geo frame; retry once it is ready, or pass northReference: "scene" to use the scene convention (+X north).`;
    }
    throw error;
  }
  const p = new THREE.Vector3(point.x, point.y, point.z);
  return compassFromAxisBearings(
    bearingOfWorldDirection(p, new THREE.Vector3(1, 0, 0), frame),
    bearingOfWorldDirection(p, new THREE.Vector3(0, 0, 1), frame)
  );
}

function pointFrom(value, name) {
  if (!value || typeof value !== 'object') {
    throw new Error(`${name} must be an object { x, y, z } in scene metres.`);
  }
  return {
    x: finite(value.x, `${name}.x`),
    y: value.y === undefined ? 0 : finite(value.y, `${name}.y`),
    z: finite(value.z, `${name}.z`)
  };
}

/**
 * Resolve a pose target to a scene point. Accepts
 *   { point: { x, y?, z } }                      scene metres (y defaults to 0)
 *   { latitude, longitude, height? }             WGS84; height is ellipsoidal,
 *                                                default the scene ground
 *   { entityId, anchor?: 'bounds-center'|'origin' }
 * Returns `{ point, source, entityId?, anchor? }`.
 */
export function resolvePoseTarget(target, { doc = document } = {}) {
  if (!target || typeof target !== 'object') {
    throw new Error(
      'target is required: { point: { x, y, z } }, { latitude, longitude } or { entityId }.'
    );
  }
  if (target.point) {
    return { point: pointFrom(target.point, 'target.point'), source: 'point' };
  }
  if (target.latitude !== undefined || target.longitude !== undefined) {
    const lat = finite(target.latitude, 'target.latitude');
    const lon = finite(target.longitude, 'target.longitude');
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      throw new Error('target latitude/longitude out of range.');
    }
    const height =
      target.height === undefined ? null : finite(target.height, 'height');
    const v = latLonToWorld(lat, lon, height);
    return { point: { x: v.x, y: v.y, z: v.z }, source: 'wgs84' };
  }
  if (target.entityId) {
    const el = doc.getElementById(target.entityId);
    if (!el || !el.object3D) {
      throw new Error(`Entity with ID ${target.entityId} not found`);
    }
    const anchor = target.anchor || 'bounds-center';
    if (anchor !== 'bounds-center' && anchor !== 'origin') {
      throw new Error('target.anchor must be "bounds-center" or "origin".');
    }
    el.object3D.updateWorldMatrix(true, true);
    const v = new THREE.Vector3();
    if (anchor === 'bounds-center') {
      const box = new THREE.Box3().setFromObject(el.object3D);
      if (box.isEmpty()) el.object3D.getWorldPosition(v);
      else box.getCenter(v);
    } else {
      el.object3D.getWorldPosition(v);
    }
    return {
      point: { x: v.x, y: v.y, z: v.z },
      source: 'entity',
      entityId: target.entityId,
      anchor
    };
  }
  throw new Error(
    'target needs one of: point, latitude/longitude, or entityId.'
  );
}

/**
 * Resolve a pose (target + view parameters) against the live scene for an
 * output size. Returns the camera plus the reusable pose: the same object
 * passed back later yields the same camera, because the target is frozen as
 * a point.
 */
export function resolvePose(pose, { width, height, doc = document } = {}) {
  if (!pose || typeof pose !== 'object') throw new Error('pose is required.');
  const resolvedTarget = resolvePoseTarget(pose.target, { doc });
  const northReference = pose.northReference || 'auto';
  const compass = resolveCompass(resolvedTarget.point, { northReference });
  // Validates the view parameters (the camera itself is rebuilt below).
  const { params } = buildPoseCamera(pose, resolvedTarget.point, compass, {
    width,
    height
  });
  const p = resolvedTarget.point;
  const reusable = {
    target: {
      point: { x: round(p.x, 4), y: round(p.y, 4), z: round(p.z, 4) }
    },
    ...params,
    northReference: compass.reference
  };
  // Rebuild from the rounded pose so this call's camera is exactly what a
  // later call with `reusable` produces.
  const rebuilt = buildPoseCamera(reusable, reusable.target.point, compass, {
    width,
    height
  }).camera;
  const resolved = {
    targetSource: resolvedTarget.source,
    ...(resolvedTarget.entityId
      ? { entityId: resolvedTarget.entityId, anchor: resolvedTarget.anchor }
      : {}),
    northReference: compass.reference,
    cameraPosition: {
      x: round(rebuilt.position.x, 4),
      y: round(rebuilt.position.y, 4),
      z: round(rebuilt.position.z, 4)
    }
  };
  if (params.projection === 'orthographic') {
    resolved.orthoHeightMeters = round(
      (params.orthoWidthMeters * height) / width,
      4
    );
    resolved.metersPerPixel = round(params.orthoWidthMeters / width, 6);
  } else {
    resolved.horizontalFovDeg = round(
      2 *
        Math.atan(Math.tan((params.fovDeg * DEG2RAD) / 2) * (width / height)) *
        RAD2DEG,
      4
    );
  }
  if (compass.reference === 'true-north') {
    try {
      resolved.targetLatLon = worldToLatLon(new THREE.Vector3(p.x, p.y, p.z));
    } catch (error) {
      if (!(error instanceof GeoFrameError)) throw error;
    }
  }
  return { camera: rebuilt, pose: reusable, resolved, compass };
}

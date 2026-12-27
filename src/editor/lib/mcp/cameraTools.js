/**
 * Deterministic camera tools for agents (#2226): getCameraPose,
 * setCameraPose and captureView. The pose format, axes and conventions are
 * documented in `../geo/cameraPose.js` and docs/webmcp.md.
 *
 * All three are read tools (they never change the scene): getCameraPose and
 * captureView do not move the viewport either; setCameraPose moves it the
 * way orientPlanView does, through the controls' own glide.
 */
import * as THREE from 'three';
import {
  POSE_LIMITS,
  readCameraPose,
  resolveCompass,
  resolvePose,
  sceneCompass
} from '../geo/cameraPose.js';
import { captureView } from '../geo/diagnosticCapture.js';
import { describeCamera } from '../geo/cameraState.js';
import { GeoFrameError } from '../geo/geoFrame.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function editorCamera() {
  const camera = AFRAME.INSPECTOR?.camera;
  if (!camera) throw new Error('Editor camera not available');
  return camera;
}

function viewportSize() {
  const canvas = AFRAME.scenes?.[0]?.renderer?.domElement;
  if (!canvas?.width || !canvas?.height) {
    throw new Error('The editor viewport has no size yet.');
  }
  return { width: canvas.width, height: canvas.height };
}

/** The viewport camera as a reusable pose (see readCameraPose). */
export function readViewportPose(camera = editorCamera()) {
  const controls = AFRAME.INSPECTOR?.controls;
  const pos = new THREE.Vector3();
  camera.getWorldPosition(pos);
  const centerDistance = controls?.center
    ? pos.distanceTo(controls.center)
    : 30;
  const fallbackDistance = Math.min(
    POSE_LIMITS.distanceMax,
    Math.max(POSE_LIMITS.distanceMin, centerDistance || 30)
  );
  // The target does not depend on the compass; north is measured there.
  const { pose: probe } = readCameraPose(camera, sceneCompass(), {
    fallbackDistance
  });
  let compass;
  const warnings = [];
  try {
    compass = resolveCompass(probe.target.point);
  } catch (error) {
    if (!(error instanceof GeoFrameError)) throw error;
    compass = sceneCompass();
    warnings.push(
      `True north is unavailable (${error.reason}), so bearingDeg uses the scene convention (+X north) and the pose says northReference "scene".`
    );
  }
  const read = readCameraPose(camera, compass, { fallbackDistance });
  read.pose.northReference = compass.reference;
  return { ...read, warnings };
}

async function getCameraPoseHandler() {
  const camera = editorCamera();
  const { pose, rollDeg, position, warnings } = readViewportPose(camera);
  const size = viewportSize();
  return {
    pose,
    cameraPosition: position,
    rollDeg,
    viewport: {
      ...size,
      aspect: Math.round((size.width / size.height) * 1e6) / 1e6
    },
    camera: describeCamera(camera),
    note: 'Pass `pose` to captureView (same framing at an output size of the same aspect) or setCameraPose. The target is where the view ray meets the ground plane y = 0.',
    ...(warnings.length ? { warnings } : {})
  };
}

function quaternionAngle(a, b) {
  return 2 * Math.acos(Math.min(1, Math.abs(a.dot(b))));
}

async function waitForPose(camera, position, quaternion, timeoutMs) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    if (
      camera.position.distanceTo(position) < 1e-3 &&
      quaternionAngle(camera.quaternion, quaternion) < 1e-4
    ) {
      await sleep(50);
      return true;
    }
    await sleep(50);
  }
  return false;
}

async function setCameraPoseHandler(args) {
  const camera = editorCamera();
  if (!camera.isPerspectiveCamera) {
    throw new Error(
      'The editor viewport is orthographic; switch it to perspective first. For an orthographic view use captureView with projection "orthographic" (it renders without moving the viewport).'
    );
  }
  if (args?.pose?.projection === 'orthographic') {
    throw new Error(
      'setCameraPose moves the perspective editor viewport. For a true orthographic view use captureView { pose: { projection: "orthographic", orthoWidthMeters, ... } }, which renders it without moving the viewport.'
    );
  }
  const size = viewportSize();
  const { camera: target, pose, resolved } = resolvePose(args?.pose, size);
  const controls = AFRAME.INSPECTOR?.controls;
  if (typeof controls?.focusCameraState === 'function') {
    const euler = new THREE.Euler().setFromQuaternion(target.quaternion, 'XYZ');
    controls.focusCameraState({
      position: {
        x: target.position.x,
        y: target.position.y,
        z: target.position.z
      },
      rotation: { x: euler.x, y: euler.y, z: euler.z },
      zoom: target.fov
    });
    const reached = await waitForPose(
      camera,
      target.position,
      target.quaternion,
      4000
    );
    if (!reached) {
      throw new Error(
        'The viewport did not reach the pose (the editor controls may be disabled, e.g. in Play mode, or the user moved the camera). captureView renders a pose without moving the viewport.'
      );
    }
  } else {
    camera.position.copy(target.position);
    camera.quaternion.copy(target.quaternion);
    camera.fov = target.fov;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
  }
  return {
    pose,
    resolved,
    viewport: size,
    camera: describeCamera(camera),
    note: 'The viewport now shows this pose. Reuse `pose` with captureView for identical framing at the viewport aspect.'
  };
}

async function captureViewHandler(args) {
  let pose = args?.pose;
  let poseSource = 'argument';
  if (!pose) {
    if (args?.useCurrentView === false) {
      throw new Error('pose is required when useCurrentView is false.');
    }
    pose = readViewportPose().pose;
    poseSource = 'current-view';
  }
  const result = await captureView({ ...args, pose });
  const caption =
    args?.caption ||
    `captureView: ${result.passes.map((p) => p.layers).join(', ')} at ${result.output.width}x${result.output.height}`;
  return { ...result, caption, poseSource };
}

export const poseSchema = {
  type: 'object',
  description:
    'A camera pose. Scene axes: +Y up, north = +X, east = +Z (in a geospatial scene north/east are measured from the live WGS84 frame at the target). Units: metres and degrees. Reuse the `pose` a result returns to get the identical view again.',
  properties: {
    target: {
      type: 'object',
      description:
        'What the camera looks at, one of: { point: { x, y, z } } scene metres (y defaults to 0); { latitude, longitude, height? } WGS84 (height ellipsoidal, default the scene ground); { entityId, anchor?: "bounds-center" (default) | "origin" }. Results return it frozen as a point.',
      properties: {
        point: {
          type: 'object',
          properties: {
            x: { type: 'number' },
            y: { type: 'number' },
            z: { type: 'number' }
          }
        },
        latitude: { type: 'number' },
        longitude: { type: 'number' },
        height: { type: 'number' },
        entityId: { type: 'string' },
        anchor: { type: 'string', enum: ['bounds-center', 'origin'] }
      }
    },
    bearingDeg: {
      type: 'number',
      description:
        'Compass bearing of the view direction, clockwise from north (0 = looking north, 90 = east). For pitch 90 it is the bearing at the top of the image: 0 = north-up. Default 0.'
    },
    pitchDeg: {
      type: 'number',
      description:
        'Degrees below the horizon: 90 = straight down (plan), 45 = oblique, 0 = level, down to -89 (looking up). Default 90. Roll is always 0.'
    },
    distance: {
      type: 'number',
      description:
        'Metres from the camera to the target along the view ray (0.1-20000). Required for perspective; orthographic default 1000 (scale comes from orthoWidthMeters, not distance).'
    },
    projection: {
      type: 'string',
      enum: ['perspective', 'orthographic'],
      description: 'Default perspective.'
    },
    fovDeg: {
      type: 'number',
      description:
        'Perspective only: VERTICAL field of view in degrees (5-120, default 50).'
    },
    orthoWidthMeters: {
      type: 'number',
      description:
        'Orthographic only (required): ground metres across the full output width. Height = width x output height / output width; metresPerPixel is reported.'
    },
    northReference: {
      type: 'string',
      enum: ['auto', 'true-north', 'scene'],
      description:
        '"auto" (default): true north from the map frame in a geospatial scene (errors while it is not ready rather than switching conventions), else the scene convention. "scene": +X is north even in a geospatial scene.'
    }
  },
  required: ['target']
};

export const mcpCameraTools = [
  {
    name: 'getCameraPose',
    description:
      'Read the editor viewport camera as an explicit, reusable pose: target point (where the view ray meets the ground, y = 0), compass bearingDeg, pitchDeg (90 = straight down), distance (m), projection and fovDeg (vertical) or orthoWidthMeters, plus roll, viewport size and lat/lon. Pass the returned `pose` to captureView or setCameraPose to get the same framing again. Does not move the camera.',
    inputSchema: { type: 'object', properties: {}, required: [] },
    handler: getCameraPoseHandler
  },
  {
    name: 'setCameraPose',
    description:
      "Move the editor viewport (perspective) to an explicit pose: target (entity, scene point or lat/lon), compass bearing, pitch and distance. Unlike focusCamera it never picks the orientation for you, so the same pose always gives the same view; the result returns the resolved, reusable pose. Orthographic views are capture-only: use captureView. Prefer captureView for evidence, since it does not disturb the user's view.",
    inputSchema: {
      type: 'object',
      properties: { pose: poseSchema },
      required: ['pose']
    },
    handler: setCameraPoseHandler
  },
  {
    name: 'captureView',
    description:
      'Render an explicit pose WITHOUT moving the editor viewport, in one or more layer modes from the same frozen camera: "composite" (design + map, as shown), "design" (map layers hidden) and "map" (design hidden). Supports true orthographic views (orthoWidthMeters = metres across the image) for comparing with engineering exhibits. Framing is never re-fitted between passes: each pass reports the same cameraMatrixHash, and `controlPoints` (scene points, lat/lon or entities) are projected to pixel coordinates (origin top-left) in every pass. In a geospatial scene it first waits, bounded, for the map tiles of THIS view (not the viewport\'s). Temporary layer hiding is never saved or added to undo, and is restored on errors and timeouts. Returns one image per pass plus metadata: the reusable `pose`, resolved camera, output size, map readiness and layer state. Omit pose to capture the current view. A preview only: nothing is saved to the gallery or to a shot; captureShot does that.',
    inputSchema: {
      type: 'object',
      properties: {
        pose: poseSchema,
        layers: {
          type: 'array',
          items: { type: 'string', enum: ['composite', 'design', 'map'] },
          description:
            'Layer modes to render, one image each, in this order. Default ["composite"].'
        },
        width: {
          type: 'number',
          description:
            'Output width in pixels (default min(1280, viewport width)); at most the viewport drawing-buffer size, which getCameraPose reports. Larger sizes are refused, never scaled, so a request always gives the same image.'
        },
        height: {
          type: 'number',
          description:
            'Output height in pixels (default from the viewport aspect).'
        },
        controlPoints: {
          type: 'array',
          description:
            'Points to locate in every image: each { id?, point: { x, y, z } } | { id?, latitude, longitude, height? } | { id?, entityId, anchor? }. Up to 50. Results give pixel x/y, inFrame and depthMeters per pass.',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', description: 'Optional caller label.' },
              ...poseSchema.properties.target.properties
            }
          }
        },
        waitForReady: {
          type: 'boolean',
          description:
            'Wait for the map tiles of this view and terrain flattening before rendering (default true in geospatial scenes when a pass shows the map).'
        },
        readyTimeoutMs: {
          type: 'number',
          description: 'Longest wait, milliseconds (default 10000, max 30000).'
        },
        requireReady: {
          type: 'boolean',
          description:
            'Fail (capturing nothing) instead of returning flagged images when the map is not ready in time.'
        },
        format: {
          type: 'string',
          enum: ['jpeg', 'png'],
          description: 'Image format (default jpeg, quality 0.9).'
        },
        caption: { type: 'string', description: 'Optional caption.' }
      },
      required: []
    },
    handler: captureViewHandler
  }
];

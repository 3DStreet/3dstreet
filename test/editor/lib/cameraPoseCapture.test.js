import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { WGS84_ELLIPSOID } from '3d-tiles-renderer';

// #2226 deterministic camera poses and diagnostic captures: pose math,
// layer passes from one frozen camera, restore on errors and timeouts, and
// the Los Ranchos regression (150 m north-up orthographic view, then an
// oblique view from the saved pose) against a real WGS84 frame.

const { mountPlacementScene, entityIn } =
  await import('./groups/_placementHarness.js');
const { registerJsonComponents, withJsonComponents } =
  await import('./mcp/_jsonComponents.js');
const { resetMapReadinessState } =
  await import('@/editor/lib/geo/mapReadiness.js');
const {
  buildPoseCamera,
  cameraMatrixHash,
  compassFromAxisBearings,
  normalizePoseParams,
  projectToImage,
  readCameraPose,
  resolvePose,
  sceneCompass
} = await import('@/editor/lib/geo/cameraPose.js');
const { captureView, resolveOutputSize } =
  await import('@/editor/lib/geo/diagnosticCapture.js');
const { listMCPTools, getWebMCPAnnotations } =
  await import('@/editor/lib/mcp/dispatch.js');

const LOS_RANCHOS = {
  maps: 'google3d',
  latitude: 35.1567,
  longitude: -106.6461,
  ellipsoidalHeight: 1480,
  enableFlattening: true,
  opacity: 100
};
const DEG2RAD = Math.PI / 180;

let scene;
let geo;
let tiles;

/**
 * The tileset group matrix google-maps-aerial builds (ReorientationPlugin at
 * the location, legacy azimuth: +X north, +Z east, +Y up) with the
 * ellipsoidal-height offset: ECEF → scene.
 */
function losRanchosGroupMatrix() {
  const enu = WGS84_ELLIPSOID.getEastNorthUpFrame(
    LOS_RANCHOS.latitude * DEG2RAD,
    LOS_RANCHOS.longitude * DEG2RAD,
    0,
    new THREE.Matrix4()
  );
  const axes = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(0, 0, 1), // east → +Z
    new THREE.Vector3(1, 0, 0), // north → +X
    new THREE.Vector3(0, 1, 0) // up → +Y
  );
  return new THREE.Matrix4()
    .makeTranslation(0, -LOS_RANCHOS.ellipsoidalHeight, 0)
    .multiply(axes)
    .multiply(enu.invert());
}

function fakeTiles() {
  const group = new THREE.Group();
  group.matrixAutoUpdate = false;
  group.matrix.copy(losRanchosGroupMatrix());
  const cameras = new Set();
  return {
    root: {},
    isLoading: false,
    loadProgress: 1,
    stats: { queued: 0, downloading: 0, parsing: 0, failed: 0, visible: 9 },
    group,
    ellipsoid: WGS84_ELLIPSOID,
    cameras,
    resolutions: new Map(),
    hasCamera: (c) => cameras.has(c),
    setCamera: (c) => cameras.add(c),
    deleteCamera: (c) => cameras.delete(c),
    setResolution(c, w, h) {
      this.resolutions.set(c, [w, h]);
    }
  };
}

function mountGeo() {
  geo = withJsonComponents(
    entityIn(scene.sceneEl, { id: 'reference-layers' }),
    ['street-geo']
  );
  geo.setAttribute('street-geo', { ...LOS_RANCHOS });
  const aerialEl = entityIn(geo, { id: 'google3d' });
  aerialEl.setAttribute('google-maps-aerial', '');
  tiles = fakeTiles();
  aerialEl.components['google-maps-aerial'] = {
    tiles,
    flattenEntries: new Map(),
    flattenRegistryDirty: false
  };
}

/** A renderer that records what each render saw. */
function fakeRenderer({ failOnRender } = {}) {
  const viewport = new THREE.Vector4(0, 0, 800, 600);
  const scissor = new THREE.Vector4(0, 0, 800, 600);
  let scissorTest = false;
  const renders = [];
  return {
    renders,
    domElement: { width: 1600, height: 1200 },
    getPixelRatio: () => 2,
    getViewport: (v) => v.copy(viewport),
    getScissor: (v) => v.copy(scissor),
    getScissorTest: () => scissorTest,
    setViewport(x, y, w, h) {
      if (x?.isVector4) viewport.copy(x);
      else viewport.set(x, y, w, h);
    },
    setScissor(x, y, w, h) {
      if (x?.isVector4) scissor.copy(x);
      else scissor.set(x, y, w, h);
    },
    setScissorTest(v) {
      scissorTest = v;
    },
    state: () => ({
      viewport: viewport.toArray(),
      scissor: scissor.toArray(),
      scissorTest
    }),
    render(sceneObj, camera) {
      const designVisible =
        document.getElementById('street-container').object3D.visible;
      const mapVisible =
        document.getElementById('reference-layers')?.object3D.visible ?? null;
      renders.push({
        camera,
        designVisible,
        mapVisible,
        viewport: viewport.toArray()
      });
      if (failOnRender && failOnRender(renders.length)) {
        throw new Error('GPU lost');
      }
    }
  };
}

const fakeCanvas = () => ({
  getContext: () => ({ drawImage: () => {} }),
  toDataURL: (mime) => `data:${mime};base64,AAAA`
});

function env(renderer, extra = {}) {
  return {
    doc: document,
    sceneEl: scene.sceneEl,
    renderer,
    inspector: { opened: false },
    createCanvas: fakeCanvas,
    ...extra
  };
}

// Control points at known offsets from the Los Ranchos origin, in metres
// (scene +X north, +Z east), plus the origin given as lat/lon.
const CONTROL_POINTS = [
  { id: 'origin-wgs84', latitude: 35.1567, longitude: -106.6461 },
  { id: 'north-50m', point: { x: 50, y: 0, z: 0 } },
  { id: 'east-30m', point: { x: 0, y: 0, z: 30 } },
  { id: 'sw-corner', point: { x: -40, y: 0, z: -60 } }
];

beforeEach(() => {
  scene = mountPlacementScene();
  registerJsonComponents(['street-geo']);
  scene.sceneEl.camera = scene.camera;
  scene.sceneEl.systems = {
    'geo-flatten': { getActiveComponents: () => [] }
  };
  resetMapReadinessState();
});

afterEach(() => {
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('pose math', () => {
  it('a top-down north-up pose puts north at the top of the image and east on the right (fails if bearing or handedness is wrong)', () => {
    const { camera } = buildPoseCamera(
      {
        bearingDeg: 0,
        pitchDeg: 90,
        projection: 'orthographic',
        orthoWidthMeters: 100
      },
      { x: 0, y: 0, z: 0 },
      sceneCompass(),
      { width: 1000, height: 500 }
    );
    expect(
      projectToImage(camera, { x: 0, y: 0, z: 0 }, 1000, 500)
    ).toMatchObject({ x: 500, y: 250, inFrame: true });
    // 10 m north: 100 px up. 20 m east: 200 px right.
    expect(
      projectToImage(camera, { x: 10, y: 0, z: 0 }, 1000, 500)
    ).toMatchObject({ x: 500, y: 150 });
    expect(
      projectToImage(camera, { x: 0, y: 0, z: 20 }, 1000, 500)
    ).toMatchObject({ x: 700, y: 250 });
    // Out of the 100 x 50 m frame.
    expect(
      projectToImage(camera, { x: 30, y: 0, z: 0 }, 1000, 500).inFrame
    ).toBe(false);
  });

  it('bearing 90 looks east: east is up in a plan view, and level views look along the bearing', () => {
    const plan = buildPoseCamera(
      {
        bearingDeg: 90,
        pitchDeg: 90,
        projection: 'orthographic',
        orthoWidthMeters: 100
      },
      { x: 0, y: 0, z: 0 },
      sceneCompass(),
      { width: 100, height: 100 }
    ).camera;
    expect(projectToImage(plan, { x: 0, y: 0, z: 10 }, 100, 100)).toMatchObject(
      { x: 50, y: 40 }
    );
    const level = buildPoseCamera(
      { bearingDeg: 90, pitchDeg: 0, distance: 10 },
      { x: 0, y: 2, z: 0 },
      sceneCompass(),
      { width: 100, height: 100 }
    ).camera;
    const fwd = new THREE.Vector3();
    level.getWorldDirection(fwd);
    expect(fwd.z).toBeCloseTo(1);
    expect(level.position.z).toBeCloseTo(-10);
    expect(level.position.y).toBeCloseTo(2);
  });

  it('reads a camera back as the pose that built it (fails if get and set disagree)', () => {
    const pose = { bearingDeg: 212.5, pitchDeg: 37, distance: 180, fovDeg: 42 };
    const { camera } = buildPoseCamera(
      pose,
      { x: 12, y: 0, z: -7 },
      sceneCompass(),
      { width: 1600, height: 900 }
    );
    const read = readCameraPose(camera, sceneCompass());
    expect(read.pose.bearingDeg).toBeCloseTo(212.5, 4);
    expect(read.pose.pitchDeg).toBeCloseTo(37, 4);
    expect(read.pose.distance).toBeCloseTo(180, 3);
    expect(read.pose.target.point.x).toBeCloseTo(12, 3);
    expect(read.pose.target.point.z).toBeCloseTo(-7, 3);
    expect(read.rollDeg).toBeCloseTo(0, 3);
    expect(read.pose.fovDeg).toBe(42);
  });

  it('builds a compass from axis bearings of either handedness', () => {
    const c = compassFromAxisBearings(10, 100);
    expect(c.north.x).toBeCloseTo(Math.cos(-10 * DEG2RAD));
    expect(c.north.z).toBeCloseTo(Math.sin(-10 * DEG2RAD));
    const mirrored = compassFromAxisBearings(0, 270);
    expect(mirrored.east.z).toBeCloseTo(-1);
  });

  it('refuses incomplete or out-of-range poses with what is needed', () => {
    expect(() => normalizePoseParams({ pitchDeg: 45 })).toThrow(
      /needs distance/
    );
    expect(() => normalizePoseParams({ projection: 'orthographic' })).toThrow(
      /orthoWidthMeters/
    );
    expect(() => normalizePoseParams({ distance: 10, pitchDeg: 95 })).toThrow(
      /pitchDeg/
    );
    expect(() =>
      normalizePoseParams({ distance: 10, projection: 'iso' })
    ).toThrow(/projection/);
  });
});

describe('captureView: Los Ranchos regression', () => {
  it('a 150 m north-up orthographic view puts fixed control points on the same pixels in design, map and composite passes, never re-fitted, restoring everything (fails if any pass re-frames)', async () => {
    mountGeo();
    const renderer = fakeRenderer();
    const editorHash = cameraMatrixHash(scene.camera);
    const result = await captureView(
      {
        pose: {
          target: { latitude: 35.1567, longitude: -106.6461 },
          bearingDeg: 0,
          pitchDeg: 90,
          projection: 'orthographic',
          orthoWidthMeters: 150
        },
        layers: ['design', 'map', 'composite'],
        width: 1200,
        height: 1200,
        controlPoints: CONTROL_POINTS
      },
      env(renderer)
    );

    expect(result.pose).toMatchObject({
      projection: 'orthographic',
      orthoWidthMeters: 150,
      bearingDeg: 0,
      pitchDeg: 90,
      northReference: 'true-north'
    });
    expect(result.pose.target.point.x).toBeCloseTo(0, 3);
    expect(result.pose.target.point.z).toBeCloseTo(0, 3);
    expect(result.resolved).toMatchObject({
      metersPerPixel: 0.125,
      orthoHeightMeters: 150
    });
    expect(result.output).toMatchObject({ width: 1200, height: 1200 });

    // Same camera in every pass.
    const hashes = result.passes.map((p) => p.cameraMatrixHash);
    expect(new Set(hashes).size).toBe(1);
    const renderCameras = renderer.renders.slice(0, 3).map((r) => r.camera);
    expect(new Set(renderCameras).size).toBe(1);

    // Expected pixels: 8 px per metre, north up, east right.
    const expected = {
      'origin-wgs84': [600, 600],
      'north-50m': [600, 200],
      'east-30m': [840, 600],
      'sw-corner': [120, 920]
    };
    for (const pass of result.passes) {
      for (const cp of pass.controlPoints) {
        expect(cp.x).toBeCloseTo(expected[cp.id][0], 1);
        expect(cp.y).toBeCloseTo(expected[cp.id][1], 1);
        expect(cp.inFrame).toBe(true);
      }
    }
    expect(result.passes[0].controlPoints).toEqual(
      result.passes[1].controlPoints
    );
    expect(result.passes[1].controlPoints).toEqual(
      result.passes[2].controlPoints
    );

    // Each pass hid only its own layer, the bottom-left 1200 px of the
    // 2x canvas; the last render is the editor view, at its own viewport.
    expect(
      renderer.renders.map((r) => [r.designVisible, r.mapVisible])
    ).toEqual([
      [true, false],
      [false, true],
      [true, true],
      [true, true]
    ]);
    expect(renderer.renders[0].viewport).toEqual([0, 0, 600, 600]);
    expect(renderer.renders[3].camera).toBe(scene.camera);
    expect(renderer.state()).toEqual({
      viewport: [0, 0, 800, 600],
      scissor: [0, 0, 800, 600],
      scissorTest: false
    });

    // The capture camera loaded tiles at the output size, then left.
    expect(tiles.cameras.size).toBe(0);
    expect([...tiles.resolutions.values()]).toEqual([[1200, 1200]]);
    expect(result.mapReadiness).toMatchObject({
      waited: true,
      ready: true,
      timedOut: false
    });

    // The editor viewport never moved.
    expect(cameraMatrixHash(scene.camera)).toBe(editorHash);
    expect(result.viewport.moved).toBe(false);
  });

  it('repeats an oblique view from the saved pose exactly (fails if a saved pose does not reproduce its framing)', async () => {
    mountGeo();
    const first = await captureView(
      {
        pose: {
          target: { point: { x: 10, y: 0, z: -5 } },
          bearingDeg: 30,
          pitchDeg: 40,
          distance: 220,
          fovDeg: 45
        },
        layers: ['composite', 'design'],
        width: 1280,
        height: 720,
        controlPoints: CONTROL_POINTS,
        waitForReady: false
      },
      env(fakeRenderer())
    );
    const saved = JSON.parse(JSON.stringify(first.pose));
    const again = await captureView(
      {
        pose: saved,
        layers: ['map'],
        width: 1280,
        height: 720,
        controlPoints: CONTROL_POINTS,
        waitForReady: false
      },
      env(fakeRenderer())
    );
    expect(again.pose).toEqual(first.pose);
    expect(again.passes[0].cameraMatrixHash).toBe(
      first.passes[0].cameraMatrixHash
    );
    expect(again.passes[0].controlPoints).toEqual(
      first.passes[0].controlPoints
    );
    // An oblique perspective view: the north point is above the origin.
    const byId = Object.fromEntries(
      first.passes[0].controlPoints.map((c) => [c.id, c])
    );
    expect(byId['north-50m'].y).toBeLessThan(byId['origin-wgs84'].y);
  });
});

describe('captureView: restore and refusal', () => {
  it('restores layer visibility, the tile cameras and the renderer when a pass throws', async () => {
    mountGeo();
    const renderer = fakeRenderer({ failOnRender: (n) => n === 2 });
    await expect(
      captureView(
        {
          pose: {
            target: { point: { x: 0, z: 0 } },
            projection: 'orthographic',
            orthoWidthMeters: 150
          },
          layers: ['design', 'map']
        },
        env(renderer)
      )
    ).rejects.toThrow('GPU lost');
    expect(document.getElementById('street-container').object3D.visible).toBe(
      true
    );
    expect(document.getElementById('reference-layers').object3D.visible).toBe(
      true
    );
    expect(tiles.cameras.size).toBe(0);
    expect(renderer.state().scissorTest).toBe(false);
    // The editor view was redrawn after the failure.
    expect(renderer.renders.at(-1).camera).toBe(scene.camera);
  });

  it('with requireReady, a map that never loads fails the call without capturing, and unregisters the camera', async () => {
    mountGeo();
    tiles.isLoading = true;
    tiles.stats.downloading = 4;
    const renderer = fakeRenderer();
    const err = await captureView(
      {
        pose: {
          target: { point: { x: 0, z: 0 } },
          projection: 'orthographic',
          orthoWidthMeters: 150
        },
        readyTimeoutMs: 200,
        requireReady: true
      },
      env(renderer)
    ).catch((e) => e);
    expect(err.message).toMatch(/did not finish loading/);
    expect(err.mapReadiness).toMatchObject({ timedOut: true, ready: false });
    expect(tiles.cameras.size).toBe(0);
    expect(renderer.renders.filter((r) => r.camera !== scene.camera)).toEqual(
      []
    );
  });

  it('without requireReady, a timed-out capture is returned flagged', async () => {
    mountGeo();
    tiles.isLoading = true;
    const result = await captureView(
      {
        pose: {
          target: { point: { x: 0, z: 0 } },
          projection: 'orthographic',
          orthoWidthMeters: 150
        },
        readyTimeoutMs: 150
      },
      env(fakeRenderer())
    );
    expect(result.mapReadiness).toMatchObject({ timedOut: true, ready: false });
    expect(result.mapReadiness.warning).toMatch(/not real/);
  });

  it('refuses an output larger than the drawing buffer instead of scaling it, and defaults to the viewport aspect', () => {
    expect(() => resolveOutputSize({ width: 2000 }, 1600, 1200)).toThrow(
      /1600/
    );
    expect(resolveOutputSize({}, 1600, 1200)).toMatchObject({
      width: 1280,
      height: 960
    });
  });

  it('in a geospatial scene whose frame is not ready, refuses rather than switching north conventions', () => {
    mountGeo();
    tiles.root = null;
    expect(() =>
      resolvePose(
        { target: { point: { x: 0, z: 0 } }, distance: 100 },
        { width: 100, height: 100 }
      )
    ).toThrow(/northReference: "scene"/);
    const scenePose = resolvePose(
      {
        target: { point: { x: 0, z: 0 } },
        distance: 100,
        northReference: 'scene'
      },
      { width: 100, height: 100 }
    );
    expect(scenePose.pose.northReference).toBe('scene');
  });
});

describe('tool registration', () => {
  it('lists the camera tools as read-only', () => {
    const names = listMCPTools().map((t) => t.name);
    for (const name of ['getCameraPose', 'setCameraPose', 'captureView']) {
      expect(names).toContain(name);
      expect(getWebMCPAnnotations(name).readOnlyHint).toBe(true);
    }
  });
});

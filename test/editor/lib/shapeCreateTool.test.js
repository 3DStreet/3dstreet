import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { WGS84_ELLIPSOID } from '3d-tiles-renderer';

// shapeCreate / shapeCreateBatch (#2212): native shapes from coordinate
// arrays. The parsing and checks are pure; creation runs through the real
// entitycreate / multi commands and History (the placement harness).

const geo = vi.hoisted(() => ({ frame: null, error: null }));
vi.mock('@/editor/lib/geo/geoFrame.js', async (importOriginal) => {
  const real = await importOriginal();
  return {
    ...real,
    isGeospatialActive: () => false,
    getGeoFrame: () => {
      if (geo.error) throw geo.error;
      return geo.frame;
    }
  };
});

const { mountPlacementScene } = await import('./groups/_placementHarness.js');
const {
  checkGeometry,
  measure,
  parseShapeInput,
  parseSharedOptions,
  parseStyle,
  shapeCreateBatchHandler,
  shapeCreateHandler,
  worldVertices
} = await import('@/editor/lib/commands/shapeCreateTool.js');
const { latLonToWorld, worldToLatLon, GeoFrameError } =
  await import('@/editor/lib/geo/geoFrame.js');

// The southeastern roundabout of the issue's regression fixture.
const ORIGIN = { lat: 35.223691, lon: -120.625273 };

/**
 * A geo frame as the Google 3D Tiles layer sets it up: the origin at the
 * scene origin, east +X, up +Y, north -Z, on the WGS84 ellipsoid.
 */
function frameAt({ lat, lon }, height = 60) {
  const enuToEcef = new THREE.Matrix4();
  WGS84_ELLIPSOID.getEastNorthUpFrame(
    THREE.MathUtils.degToRad(lat),
    THREE.MathUtils.degToRad(lon),
    height,
    enuToEcef
  );
  const enuToScene = new THREE.Matrix4().makeRotationX(-Math.PI / 2);
  const groupMatrixWorld = enuToScene.multiply(enuToEcef.clone().invert());
  return {
    ellipsoid: WGS84_ELLIPSOID,
    groupMatrixWorld,
    groupMatrixWorldInverse: groupMatrixWorld.clone().invert(),
    origin: { latitude: lat, longitude: lon, ellipsoidalHeight: height }
  };
}

// A circle of `n` [lon, lat] vertices `radius` metres round the origin, the
// density of the fixture's central island rings (185 tuples each).
function ring(n = 185, radius = 14) {
  const mPerDegLat = 111132;
  const mPerDegLon = 111320 * Math.cos((ORIGIN.lat * Math.PI) / 180);
  return Array.from({ length: n }, (_, i) => {
    const a = (2 * Math.PI * i) / n;
    return [
      ORIGIN.lon + (radius * Math.cos(a)) / mPerDegLon,
      ORIGIN.lat + (radius * Math.sin(a)) / mPerDegLat
    ];
  });
}

const SQUARE = [
  [0, 0, 10],
  [10, 0, 0],
  [0, 0, -10],
  [-10, 0, 0]
];
const shared = parseSharedOptions({}).options;

describe('parsing shape input', () => {
  it('takes local [x, y, z] and wgs84 [lon, lat(, alt)] vertices', () => {
    const local = parseShapeInput(
      { vertices: SQUARE, closed: true },
      shared,
      {},
      's'
    );
    expect(local.errors).toEqual([]);
    expect(local.shape).toMatchObject({
      closed: true,
      coordinateSystem: 'local',
      altitudeMode: 'absolute'
    });

    const wgs = parseSharedOptions({ coordinateSystem: 'wgs84' }).options;
    expect(wgs.altitudeMode).toBe('ground');
    const ok = parseShapeInput(
      {
        vertices: [
          [-120.6, 35.2],
          [-120.6, 35.21, 70]
        ]
      },
      wgs,
      {},
      's'
    );
    expect(ok.errors).toEqual([]);
  });

  it('says longitude comes first when lat/lon look swapped', () => {
    const wgs = parseSharedOptions({ coordinateSystem: 'wgs84' }).options;
    const { errors } = parseShapeInput(
      {
        vertices: [
          [35.2, -120.6],
          [35.3, -120.6]
        ]
      },
      wgs,
      {},
      's'
    );
    expect(errors[0]).toMatch(/longitude first/);
  });

  it('removes a repeated closing vertex and closes the ring, with a warning', () => {
    const { shape, warnings } = parseShapeInput(
      { vertices: [...SQUARE, SQUARE[0]] },
      shared,
      {},
      's'
    );
    expect(shape.closed).toBe(true);
    expect(shape.vertices).toHaveLength(4);
    expect(warnings[0]).toMatch(/repeats the first/);
    // Closed explicitly: removed, no warning.
    const explicit = parseShapeInput(
      { vertices: [...SQUARE, SQUARE[0]], closed: true },
      shared,
      {},
      's'
    );
    expect(explicit.shape.vertices).toHaveLength(4);
    expect(explicit.warnings).toEqual([]);
  });

  it('refuses too few, non-finite or malformed vertices', () => {
    const errorsOf = (input) => parseShapeInput(input, shared, {}, 's').errors;
    expect(errorsOf({ vertices: [[0, 0, 0]] })[0]).toMatch(/at least 2/);
    expect(errorsOf({ vertices: SQUARE.slice(0, 2), closed: true })[0]).toMatch(
      /at least 3/
    );
    expect(
      errorsOf({
        vertices: [
          [0, 0, 0],
          [1, NaN, 0]
        ]
      })[0]
    ).toMatch(/finite/);
    expect(
      errorsOf({
        vertices: [
          [0, 0],
          [1, 1]
        ]
      })[0]
    ).toMatch(/\[x, y, z\]/);
    expect(errorsOf({})[0]).toMatch(/vertices/);
  });

  it('takes the shape component property names and refuses anything else', () => {
    expect(
      parseStyle(
        { fillMaterial: 'grass', fillOpacity: 100, lineColor: '#fff' },
        'style'
      )
    ).toEqual({
      style: { fillMaterial: 'grass', fillOpacity: 100, lineColor: '#fff' },
      errors: []
    });
    const { errors } = parseStyle(
      {
        fillMaterial: 'lava',
        opacity: 1,
        lineColor: 'white',
        fillOpacity: 140
      },
      'style'
    );
    expect(errors).toHaveLength(4);
    expect(errors.join('\n')).toMatch(/"lava" is not one of .*grass/);
    expect(errors.join('\n')).toMatch(
      /style.opacity: not a shape style property/
    );
  });
});

describe('geometry checks and measurements', () => {
  it('drops repeated vertices and refuses an outline that crosses itself', () => {
    const pts = (list) => list.map(([x, z]) => ({ x, y: 0, z }));
    const dup = checkGeometry(
      pts([
        [0, 0],
        [0, 0.001],
        [10, 0],
        [10, 10]
      ]),
      true,
      's'
    );
    expect(dup.points).toHaveLength(3);
    expect(dup.warnings[0]).toMatch(/1 vertex/);
    const bowtie = checkGeometry(
      pts([
        [0, 0],
        [10, 10],
        [10, 0],
        [0, 10]
      ]),
      true,
      's'
    );
    expect(bowtie.errors[0]).toMatch(/crosses itself/);
  });

  it('measures length (with the closing side), area and the bounding box', () => {
    const points = SQUARE.map(([x, y, z]) => ({ x, y, z }));
    const closed = measure(points, true);
    expect(closed.areaM2).toBe(200);
    expect(closed.lengthM).toBeCloseTo(56.57, 2);
    expect(closed.bounds).toEqual({
      min: { x: -10, y: 0, z: -10 },
      max: { x: 10, y: 0, z: 10 }
    });
    expect(measure(points, false).areaM2).toBeUndefined();
  });
});

describe('wgs84 conversion', () => {
  it('round-trips a dense ring within 0.1 m horizontally, on the ground plane', () => {
    const frame = frameAt(ORIGIN);
    const vertices = ring();
    const shape = parseShapeInput(
      { vertices, closed: true },
      parseSharedOptions({ coordinateSystem: 'wgs84', verticalOffset: 0.02 })
        .options,
      {},
      's'
    ).shape;
    const world = worldVertices(shape, (lat, lon, h) =>
      latLonToWorld(lat, lon, h, frame)
    );
    let worst = 0;
    world.forEach((p, i) => {
      expect(p.y).toBeCloseTo(0.02, 6);
      const back = worldToLatLon(new THREE.Vector3(p.x, 0, p.z), frame);
      const dNorth = (back.latitude - vertices[i][1]) * 111132;
      const dEast =
        (back.longitude - vertices[i][0]) *
        111320 *
        Math.cos((ORIGIN.lat * Math.PI) / 180);
      worst = Math.max(worst, Math.hypot(dNorth, dEast));
    });
    expect(worst).toBeLessThan(0.1);
    // East is +X and north is -Z.
    expect(world[0].x).toBeGreaterThan(13);
    expect(Math.abs(world[0].z)).toBeLessThan(0.5);
  });
});

describe('creating shapes in the scene', () => {
  let scene;
  let observer;
  beforeEach(() => {
    scene = mountPlacementScene();
    // As A-Frame does, a created entity sends \`loaded\` once it is ready,
    // after the call that created it (a batch's next shape waits for it).
    observer = new MutationObserver((records) =>
      records.forEach((r) =>
        r.addedNodes.forEach((n) => {
          if (n.id?.startsWith('shape-')) {
            queueMicrotask(() => n.dispatchEvent(new Event('loaded')));
          }
        })
      )
    );
    observer.observe(scene.root, { childList: true });
    geo.frame = null;
    geo.error = null;
  });
  afterEach(() => {
    observer.disconnect();
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
  });

  const shapeEls = () =>
    Array.from(scene.root.children).filter((el) => el.id.startsWith('shape-'));
  const history = () => scene.inspector.history;
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
  // The fake entity element keeps an object component value as its JSON.
  const styleOf = (el) => {
    const v = el.getAttribute('shape');
    return typeof v === 'string' ? JSON.parse(v) : v;
  };

  it('creates one native shape, with its vertices in order, as one undo step', async () => {
    const result = await shapeCreateHandler({
      name: 'Central Island',
      closed: true,
      vertices: SQUARE,
      style: { lineColor: '#ffffff', fillMaterial: 'grass', fillOpacity: 100 }
    });
    expect(result).toMatchObject({
      name: 'Central Island',
      closed: true,
      vertexCount: 4,
      areaM2: 200,
      warnings: []
    });
    const [el] = shapeEls();
    expect(el.id).toBe(result.entityId);
    expect(el.getAttribute('data-layer-name')).toBe('Central Island');
    const shape = styleOf(el);
    expect(shape).toMatchObject({
      closed: true,
      fillMaterial: 'grass',
      fillOpacity: 100,
      lineColor: '#ffffff',
      lineWidth: 0.15
    });
    // Vertices relative to the centroid (0, 0, 0 here), in input order.
    const positions = Array.from(el.children).map((v) =>
      v.getAttribute('position')
    );
    expect(positions.map((p) => [p.x, p.y, p.z])).toEqual(SQUARE);
    expect(
      Array.from(el.children).every((v) => v.hasAttribute('shape-vertex'))
    ).toBe(true);

    expect(history().undos).toHaveLength(1);
    history().undo();
    expect(shapeEls()).toHaveLength(0);
    history().redo();
    expect(shapeEls()).toHaveLength(1);
  });

  it('places an open polyline at its centroid, the way the Shape Tool does', async () => {
    const result = await shapeCreateHandler({
      vertices: [
        [100, 0, 0],
        [110, 0, 0]
      ]
    });
    expect(result).toMatchObject({
      closed: false,
      vertexCount: 2,
      lengthM: 10,
      name: 'Shape • Polyline 1'
    });
    const el = document.getElementById(result.entityId);
    expect(el.getAttribute('position')).toMatchObject({ x: 105, y: 0, z: 0 });
  });

  it('creates a batch in one undo step, ids mapped to input indices', async () => {
    const result = await shapeCreateBatchHandler({
      style: { lineColor: '#ffffff' },
      shapes: [
        {
          name: 'Island',
          closed: true,
          vertices: SQUARE,
          style: { fillMaterial: 'grass' }
        },
        {
          name: 'Curb',
          vertices: [
            [20, 0, 0],
            [30, 0, 0]
          ]
        }
      ]
    });
    expect(result).toMatchObject({ created: 2, failed: 0, atomic: true });
    expect(result.results.map((r) => [r.index, r.ok, r.name])).toEqual([
      [0, true, 'Island'],
      [1, true, 'Curb']
    ]);
    const els = shapeEls();
    expect(els.map((el) => el.id)).toEqual(
      result.results.map((r) => r.entityId)
    );
    // The shared style reaches both, the shape's own style wins.
    expect(styleOf(els[1]).lineColor).toBe('#ffffff');
    expect(styleOf(els[0]).fillMaterial).toBe('grass');
    // One entry, and only the last shape selected.
    expect(history().undos).toHaveLength(1);
    expect(scene.inspector.selectedEntity).toBe(els[1]);
    history().undo();
    expect(shapeEls()).toHaveLength(0);
    history().redo();
    await settle();
    expect(shapeEls()).toHaveLength(2);
  });

  it('atomic: creates nothing when one shape is invalid; atomic false creates the rest', async () => {
    const shapes = [
      { vertices: SQUARE, closed: true },
      { vertices: [[0, 0, 0]], name: 'Too short' }
    ];
    const atomic = await shapeCreateBatchHandler({ shapes });
    expect(atomic).toMatchObject({ created: 0, failed: 1 });
    expect(atomic.results[1]).toMatchObject({ index: 1, ok: false });
    expect(atomic.results[1].errors[0]).toMatch(/shapes\[1\]\.vertices/);
    expect(shapeEls()).toHaveLength(0);
    expect(history().undos).toHaveLength(0);

    const partial = await shapeCreateBatchHandler({ shapes, atomic: false });
    expect(partial).toMatchObject({ created: 1, failed: 1 });
    expect(shapeEls()).toHaveLength(1);
  });

  it('dryRun validates and measures without touching the scene', async () => {
    const one = await shapeCreateHandler({
      vertices: SQUARE,
      closed: true,
      dryRun: true
    });
    expect(one).toMatchObject({ dryRun: true, areaM2: 200 });
    expect(one.entityId).toBeUndefined();
    const many = await shapeCreateBatchHandler({
      shapes: [{ vertices: SQUARE }],
      dryRun: true
    });
    expect(many.created).toBe(0);
    expect(shapeEls()).toHaveLength(0);
    expect(history().undos).toHaveLength(0);
  });

  it('rolls back when the scene refuses the creation', async () => {
    const real = scene.inspector.execute.bind(scene.inspector);
    scene.inspector.execute = (type, payload) => {
      real(type, payload);
      throw new Error('boom');
    };
    await expect(
      shapeCreateBatchHandler({
        shapes: [{ vertices: SQUARE }, { vertices: SQUARE }]
      })
    ).rejects.toThrow(/undone/);
    // Including the shape that was still queued when it failed.
    await settle();
    expect(shapeEls()).toHaveLength(0);
    expect(history().undos).toHaveLength(0);
    expect(history().redos).toHaveLength(0);
  });

  it('creates wgs84 shapes through the scene geo frame', async () => {
    geo.frame = frameAt(ORIGIN);
    const result = await shapeCreateHandler({
      coordinateSystem: 'wgs84',
      closed: true,
      vertices: ring(),
      style: { fillMaterial: 'grass', fillOpacity: 100 }
    });
    expect(result.vertexCount).toBe(185);
    // A 14 m circle: π r² ≈ 615.8 m².
    expect(result.areaM2).toBeGreaterThan(610);
    expect(result.areaM2).toBeLessThan(620);
    expect(document.getElementById(result.entityId).children).toHaveLength(185);
  });

  it('gives an actionable error when the geo context is not ready, and never sets one', async () => {
    geo.error = new GeoFrameError(
      'tiles-loading',
      'Google 3D Tiles root has not loaded yet.'
    );
    await expect(
      shapeCreateHandler({ coordinateSystem: 'wgs84', vertices: ring(4) })
    ).rejects.toThrow(/geospatial context.*Retry|retry/i);
    geo.error = new GeoFrameError(
      'no-location',
      'The scene has no geographic location.'
    );
    await expect(
      shapeCreateHandler({ coordinateSystem: 'wgs84', vertices: ring(4) })
    ).rejects.toThrow(/never sets the location/);
    expect(shapeEls()).toHaveLength(0);
  });

  it('recomputes default altitudeMode when a batch shape overrides coordinateSystem', async () => {
    geo.frame = frameAt(ORIGIN);
    const result = await shapeCreateBatchHandler({
      coordinateSystem: 'wgs84',
      shapes: [
        {
          name: 'Local elevated',
          coordinateSystem: 'local',
          vertices: [
            [0, 5, 0],
            [10, 5, 0]
          ]
        }
      ]
    });
    expect(result.created).toBe(1);
    expect(result.results[0].bounds.min.y).toBeCloseTo(5, 3);
    expect(result.results[0].bounds.max.y).toBeCloseTo(5, 3);
  });
});

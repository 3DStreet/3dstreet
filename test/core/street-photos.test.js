/* global describe, it */

import assert from 'assert';
import * as THREE from 'three';
import { createSceneFrame } from '../../src/tested/geo-reference.js';
import {
  getDataSource,
  sourcesForLocation
} from '../../src/tested/geo-data-sources.js';
import {
  boxAround,
  distanceM,
  eulerOfAxes,
  fovToFit,
  medianAltitude,
  offsetLonLat,
  parsePhoto,
  photoAhead,
  photoAxes,
  photoExtent,
  photoPose,
  splitBox,
  steadyAltitudes,
  thinPhotos,
  undistort
} from '../../src/tested/street-photos.js';

// Real images near the Ferry Building, as the API returned them.
const image = (over) => ({
  id: '508240736982886',
  computed_geometry: {
    type: 'Point',
    coordinates: [-122.39436213801, 37.795762083106]
  },
  computed_rotation: [1.4167041140168, 0.51806316522515, -0.30337567855645],
  computed_compass_angle: 329.10393622929,
  computed_altitude: 2.9487152211368,
  camera_parameters: [0.84255220012994, 0.069108724330802, -0.071953985859002],
  width: 4032,
  height: 3024,
  captured_at: 1502645425030,
  quality_score: 0.545,
  ...over
});
const others = [
  [[1.3383332069849, 0.083235562890777, -0.24638562168712], 348.09854450099],
  [[0.33247315793262, -2.0506446306152, 2.0257521778833], 160.9924279895],
  [[1.0602857535206, 1.3507687056614, -1.4081729235077], 256.16164761642]
];

const near = (a, b, tol, label = '') =>
  assert.ok(Math.abs(a - b) <= tol, `${label} expected ${b}, got ${a}`);

// Heading of a scene direction: +X north, +Z east.
const heading = ([x, , z]) => ((Math.atan2(z, x) * 180) / Math.PI + 360) % 360;

describe('street-photos', () => {
  it("looks along Mapillary's own compass angle", () => {
    for (const [axisAngle, compass] of [
      [image().computed_rotation, image().computed_compass_angle],
      ...others
    ]) {
      const axes = photoAxes(
        parsePhoto(image({ computed_rotation: axisAngle }))
      );
      near(heading(axes.back.map((c) => -c)), compass, 0.01, 'heading');
      assert.ok(axes.up[1] > 0.7, 'upright');
    }
  });

  it('gives the Euler angles three.js reads back as the same axes', () => {
    for (const [axisAngle] of others) {
      const axes = photoAxes(
        parsePhoto(image({ computed_rotation: axisAngle }))
      );
      const { x, y, z } = eulerOfAxes(axes);
      const m = new THREE.Matrix4().makeRotationFromEuler(
        new THREE.Euler(x, y, z, 'XYZ')
      );
      const e = m.elements;
      [axes.right, axes.up, axes.back].forEach((axis, col) =>
        axis.forEach((c, row) => near(e[col * 4 + row], c, 1e-9))
      );
    }
  });

  it('turns an upside-down or sideways camera upright', () => {
    const upright = parsePhoto(image());
    const base = photoAxes(upright);
    const q = new THREE.Quaternion();
    const toQuat = (r) => {
      const v = new THREE.Vector3(...r);
      const angle = v.length();
      return new THREE.Quaternion().setFromAxisAngle(v.normalize(), angle);
    };
    for (const turn of [Math.PI / 2, Math.PI, -Math.PI / 2]) {
      // Roll the camera about its own forward axis.
      q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), turn).multiply(
        toQuat(upright.axisAngle)
      );
      const s = Math.sqrt(1 - q.w * q.w);
      const angle = 2 * Math.acos(q.w);
      const rolled = parsePhoto(
        image({
          computed_rotation: [q.x, q.y, q.z].map((c) => (c / s) * angle)
        })
      );
      const axes = photoAxes(rolled);
      assert.notStrictEqual(axes.quarterTurns, 0);
      for (const name of ['right', 'up', 'back']) {
        axes[name].forEach((c, i) => near(c, base[name][i], 1e-6, name));
      }
      const sideways = Math.abs(axes.quarterTurns) === 1;
      const { pictureW, pictureH } = photoExtent(rolled);
      assert.strictEqual(pictureW < pictureH, sideways);
    }
  });

  it('takes the lens distortion out', () => {
    // A dashcam in the data: strong barrel distortion.
    const lens = { focal: 0.36777846, k1: -0.13304661, k2: 0.01305462 };
    for (const [px, py] of [
      [0.1, 0.05],
      [0.5, 0],
      [0.5, 0.28]
    ]) {
      const [x, y] = undistort(lens, px, py);
      const r2 = x * x + y * y;
      const d = 1 + lens.k1 * r2 + lens.k2 * r2 * r2;
      near(lens.focal * x * d, px, 1e-6);
      near(lens.focal * y * d, py, 1e-6);
    }
    assert.deepStrictEqual(undistort(lens, 0, 0), [0, 0]);
  });

  it('stays finite for a lens that cannot be inverted', () => {
    const [x, y] = undistort({ focal: 0.3, k1: -0.4, k2: 0 }, 0.5, 0.28);
    assert.ok(Number.isFinite(x) && Number.isFinite(y));
  });

  it('fits the picture in a wide or a narrow view', () => {
    near(fovToFit({ w: 1, h: 0.5 }, 3), 53.13, 0.01);
    near(fovToFit({ w: 1, h: 0.5 }, 1), 90, 1e-9);
  });

  it('places a photo at its altitude, or the fallback', () => {
    const frame = createSceneFrame({
      longitude: -122.3937,
      latitude: 37.7955,
      ellipsoidalHeight: -29
    });
    const pose = photoPose(parsePhoto(image()), frame, -32, 5);
    // 2.95 m above the sea, 32 m of undulation, ground at -29.
    near(pose.position.y, -0.05, 0.01);
    near(pose.position.x, 29, 1);
    near(pose.position.z, -58, 1);
    const none = parsePhoto(image({ computed_altitude: undefined }));
    near(photoPose(none, frame, -32, 5).position.y, 2, 0.01);
  });

  it('keeps its lens readable once placed', () => {
    const photo = parsePhoto(image());
    const frame = createSceneFrame({ longitude: -122.3937, latitude: 37.7955 });
    const placed = { ...photo, ...photoPose(photo, frame, 0, 0) };
    assert.deepStrictEqual(photoExtent(placed), photoExtent(photo));
  });

  it('skips images it cannot place', () => {
    assert.strictEqual(parsePhoto(image({ computed_geometry: null })), null);
    assert.strictEqual(parsePhoto(image({ computed_rotation: null })), null);
    assert.strictEqual(parsePhoto(image({ camera_parameters: [] })), null);
  });

  it('keeps the best photo per spot and heading, inside the radius', () => {
    const at = (id, longitude, compass, quality) => ({
      id,
      longitude,
      latitude: 37.7955,
      compass,
      quality,
      capturedAt: 0
    });
    const origin = { longitude: -122.3937, latitude: 37.7955 };
    const kept = thinPhotos(
      [
        at('far', -122.39, 0, 1),
        at('blurry', -122.3937, 0, 0.2),
        at('sharp', -122.3937, 0, 0.9),
        at('other way', -122.3937, 180, 0.1),
        at('down the street', -122.3932, 0, 0.5)
      ],
      { ...origin, radiusM: 100, max: 10, now: 0 }
    );
    assert.deepStrictEqual(kept.map((p) => p.id).sort(), [
      'down the street',
      'other way',
      'sharp'
    ]);
    assert.strictEqual(
      thinPhotos(kept, { ...origin, radiusM: 100, max: 1 }).length,
      1
    );
  });

  it('always keeps the photo one is looking from', () => {
    const [best, seen] = [0.9, 0.1].map((quality, i) =>
      parsePhoto(image({ id: String(i), quality_score: quality }))
    );
    const { longitude, latitude } = best;
    const thin = (keepId) =>
      thinPhotos([best, seen], {
        longitude,
        latitude,
        radiusM: 50,
        max: 10,
        keepId
      }).map((p) => p.id);
    assert.deepStrictEqual(thin(), ['0']);
    assert.deepStrictEqual(thin('1'), ['1']);
  });

  it('searches boxes that cover the circle', () => {
    const box = boxAround(-122.3937, 37.7955, 100);
    near((box[3] - box[1]) * 111320, 200, 0.01);
    const parts = splitBox(box, 2);
    assert.strictEqual(parts.length, 4);
    near(parts[3][2], box[2], 1e-12);
    near(parts[3][3], box[3], 1e-12);
  });

  it('finds the place some metres away', () => {
    const from = { longitude: -122.4, latitude: 37.8 };
    const to = offsetLonLat(from, { north: 300, east: -400 });
    near(distanceM(to, from.longitude, from.latitude), 500, 0.1);
    assert.ok(to.latitude > from.latitude && to.longitude < from.longitude);
  });

  it('takes the middle altitude', () => {
    const at = (altitude) => ({ altitude });
    assert.strictEqual(medianAltitude([at(9), at(null), at(1), at(3)]), 3);
    assert.strictEqual(medianAltitude([at(null)]), null);
  });

  it('replaces an altitude its neighbours disagree with', () => {
    const at = (altitude, latitude = 37.7955) => ({
      altitude,
      latitude,
      longitude: -122.3937
    });
    // Three neighbours, one of them buried, one without; and a hilltop 100 m on.
    const steady = steadyAltitudes([
      at(5),
      at(5.5),
      at(-3),
      at(null),
      at(20, 37.7964)
    ]);
    assert.deepStrictEqual(
      steady.map((p) => p.altitude),
      [5, 5.5, 5, 5, 20]
    );
    assert.strictEqual(steady[2].altitudeCorrected, true);
  });

  describe('stepping', () => {
    // Compass 329°: ahead is north-northwest, +X north and +Z east.
    const angle = (image().computed_compass_angle * Math.PI) / 180;
    const at = (id, ahead, right = 0, over = {}) => ({
      ...parsePhoto(image({ id, sequence: 'a', ...over })),
      position: {
        x: ahead * Math.cos(angle) - right * Math.sin(angle),
        y: 0,
        z: ahead * Math.sin(angle) + right * Math.cos(angle)
      }
    });
    const from = at('from', 0);
    const ids = (photos) =>
      [1, -1].map((way) => photoAhead([from, ...photos], from, way)?.id);

    it('goes to the nearest photo ahead, or behind', () => {
      assert.deepStrictEqual(
        ids([at('far', 16), at('near', 8), at('back', -7), at('touching', 1)]),
        ['near', 'back']
      );
    });

    it('stops at a dead end', () => {
      assert.deepStrictEqual(ids([at('aside', 2, 8), at('too-far', 40)]), [
        undefined,
        undefined
      ]);
    });

    it('skips photos looking another way', () => {
      const other = { computed_rotation: others[1][0] };
      assert.deepStrictEqual(ids([at('oncoming', 6, 0, other), at('b', 12)]), [
        'b',
        undefined
      ]);
    });

    it('stays on the same drive unless another is much nearer', () => {
      const drive = { sequence: 'b' };
      assert.strictEqual(
        ids([at('other', 5, 0, drive), at('same', 12)])[0],
        'same'
      );
      assert.strictEqual(
        ids([at('other', 5, 0, drive), at('same', 20)])[0],
        'other'
      );
    });
  });

  it('is offered only by a build with a token', () => {
    const source = getDataSource('mapillary');
    const ids = (accessToken) =>
      sourcesForLocation(13.4, 52.5, [{ ...source, accessToken }]).length;
    assert.strictEqual(ids(undefined), 0);
    assert.strictEqual(ids('MLY|1|x'), 1);
  });
});

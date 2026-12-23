/* global describe, it */
import assert from 'assert';
import {
  alignmentProblem,
  alignPlan,
  geoPlacement,
  headingFromYaw,
  scenePlacement,
  sceneToLonLat,
  yawFromHeading
} from '../../src/tested/plan-georeference.js';
import { createSceneFrame } from '../../src/tested/geo-reference.js';

const close = (actual, expected, tolerance = 1e-6) =>
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${actual} is not within ${tolerance} of ${expected}`
  );

const size = { width: 1000, height: 500 };

// Where a pixel of a plane (rotation "-90 yaw 0") is in the scene, by the
// rotation itself rather than by the module's own math.
function pixelInScene(pose, { x, y }) {
  const lx = (x / size.width - 0.5) * pose.width;
  const lz = (y / size.height - 0.5) * pose.height;
  const t = (pose.yaw * Math.PI) / 180;
  return {
    x: pose.x + lx * Math.cos(t) + lz * Math.sin(t),
    z: pose.z - lx * Math.sin(t) + lz * Math.cos(t)
  };
}

describe('aligning a plan by two points', () => {
  it('puts both image points on their scene points and keeps the aspect ratio', () => {
    const pairs = [
      { image: { x: 120, y: 80 }, scene: { x: 14, y: 1, z: -3 } },
      { image: { x: 870, y: 410 }, scene: { x: -40, y: 3, z: 61 } }
    ];
    const pose = alignPlan(pairs, size);
    for (const { image, scene } of pairs) {
      const at = pixelInScene(pose, image);
      close(at.x, scene.x);
      close(at.z, scene.z);
    }
    close(pose.width / pose.height, 2);
    close(pose.y, 2);
  });

  it('leaves a plan that already fits where it is', () => {
    const pose = alignPlan(
      [
        { image: { x: 0, y: 0 }, scene: { x: -50, y: 0, z: -25 } },
        { image: { x: 1000, y: 500 }, scene: { x: 50, y: 0, z: 25 } }
      ],
      size
    );
    close(pose.x, 0);
    close(pose.z, 0);
    close(pose.yaw, 0);
    close(pose.width, 100);
    close(pose.height, 50);
  });

  it('refuses points too close together on the plan or in the scene', () => {
    const pair = (ix, sx) => ({
      image: { x: ix, y: 0 },
      scene: { x: sx, y: 0, z: 0 }
    });
    assert.strictEqual(
      alignmentProblem([pair(0, 0), pair(5, 50)], size),
      'image'
    );
    assert.strictEqual(
      alignmentProblem([pair(0, 0), pair(500, 0.5)], size),
      'scene'
    );
    assert.strictEqual(
      alignmentProblem([pair(0, 0), pair(500, 50)], size),
      null
    );
  });
});

describe('a plan on the map', () => {
  const origin = {
    latitude: 37.7637,
    longitude: -122.4164,
    ellipsoidalHeight: -20
  };

  it('has its top edge to the north at heading 0 (scene +X is north)', () => {
    const pose = {
      x: 0,
      z: 0,
      yaw: yawFromHeading(0),
      width: 100,
      height: 50
    };
    const top = pixelInScene(pose, { x: 500, y: 0 });
    close(top.x, 25);
    close(top.z, 0);
    const east = pixelInScene(
      { ...pose, yaw: yawFromHeading(90) },
      {
        x: 500,
        y: 0
      }
    );
    close(east.x, 0);
    close(east.z, 25);
    for (const yaw of [-170, -90, 0, 45, 179]) {
      close(yawFromHeading(headingFromYaw(yaw)), yaw);
    }
  });

  it('finds the longitude and latitude of a scene point', () => {
    const [lon, lat] = sceneToLonLat(createSceneFrame(origin), 800, -1200);
    const [x, , z] = createSceneFrame(origin).toScene(lon, lat);
    close(x, 800);
    close(z, -1200);
  });

  it('comes back to the same place in the same scene', () => {
    const pose = { x: 120, y: 0.4, z: -75, yaw: 33 };
    const back = scenePlacement(geoPlacement(pose, origin), origin);
    for (const key of Object.keys(pose)) close(back[key], pose[key]);
  });

  it('stays on the same ground when the scene origin moves', () => {
    const placement = geoPlacement({ x: 0, y: 2, z: 0, yaw: 0 }, origin);
    const moved = scenePlacement(placement, {
      ...origin,
      latitude: origin.latitude + 0.001,
      ellipsoidalHeight: -15
    });
    close(moved.x, -111, 0.5); // the origin went north, so it is south of it
    close(moved.y, -3); // and up 5 m
  });

  it('keeps its elevation when a height is unknown', () => {
    const unknown = { ...origin, ellipsoidalHeight: null };
    const placement = geoPlacement({ x: 0, y: 2, z: 0, yaw: 0 }, unknown);
    assert.strictEqual(placement.originHeight, null);
    close(scenePlacement(placement, origin).y, 2);
  });
});

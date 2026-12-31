/* global describe, it */
import assert from 'node:assert/strict';
import { Matrix4, PerspectiveCamera, Vector3, Vector4 } from 'three';
import { mirrorCamera, seesWater } from '../../src/living/reflections.js';

describe('Living Cities reflections', () => {
  it('mirrors in the city frame after a change of reference origin', () => {
    const camera = new PerspectiveCamera(20, 1.6, 0.01, 20000);
    const reflected = new PerspectiveCamera();
    camera.position.set(-20, 112, 850);
    camera.rotation.x = -0.45;
    camera.updateMatrixWorld(true);
    const toCity = new Matrix4()
      .makeRotationY(Math.PI / 2)
      .setPosition(40, -12, 5);
    const original = camera.matrixWorld.clone();
    mirrorCamera(camera, reflected, toCity, 2);
    const above = camera.position.clone().applyMatrix4(toCity);
    const below = new Vector3()
      .setFromMatrixPosition(reflected.matrixWorld)
      .applyMatrix4(toCity);
    assert(
      above
        .clone()
        .setY(4 - above.y)
        .distanceTo(below) < 1e-6
    );
    assert(camera.matrixWorld.equals(original));
    const water = new Vector3(25, 14, 191);
    const real = water.clone().project(camera);
    const mirrored = water.clone().project(reflected);
    assert(Math.abs(real.x - mirrored.x) < 1e-6);
    assert(Math.abs(real.y + mirrored.y) < 1e-6);
  });

  it('skips inland, out-of-bounds and sky views', () => {
    const camera = new PerspectiveCamera(20, 1.6, 0.01, 20000);
    const data = new Uint8Array(16);
    const u = {
      toCity: { value: new Matrix4() },
      uTide: { value: 0 },
      uShoreBox: { value: new Vector4(-6000, -6000, 12000, 12000) },
      uShore: { value: { image: { data, width: 4, height: 4 } } }
    };
    camera.position.y = 100;
    camera.rotation.x = -Math.PI / 2;
    camera.updateMatrixWorld(true);
    assert(!seesWater(camera, u));
    data.fill(1);
    assert(seesWater(camera, u));
    camera.position.x = 5200;
    camera.updateMatrixWorld(true);
    assert(seesWater(camera, u));
    camera.position.x = 6200;
    camera.updateMatrixWorld(true);
    assert(!seesWater(camera, u));
    camera.position.x = 0;
    camera.rotation.x = Math.PI / 2;
    camera.updateMatrixWorld(true);
    assert(!seesWater(camera, u));
  });
});

/* global describe, it */
import assert from 'node:assert/strict';
import { Matrix4, Object3D, Vector3 } from 'three';
import { makeUniforms } from '../../src/living/native/env.js';
import { syncEnvironment } from '../../src/living/environment.js';
import {
  CITY_DEFAULTS,
  displayOptions,
  wantsTile
} from '../../src/living/settings.js';

describe('Living Cities environment', () => {
  function setup() {
    const u = makeUniforms();
    u.toCity = { value: new Matrix4().makeRotationY(Math.PI / 2) };
    const light = new Object3D();
    light.position.set(0, 3, 4);
    const env = { data: { preset: 'day' }, light2: { object3D: light } };
    const settings = {
      display: CITY_DEFAULTS,
      season: 'winter',
      surface: 'dry'
    };
    const update = () => syncEnvironment(u, env, settings);
    update();
    return { u, light, env, settings, update };
  }
  it('follows sun dial previews in city coordinates before the preset changes', () => {
    const { u, light, update } = setup();
    assert(u.uSunDir.value.distanceTo(new Vector3(0.8, 0.6, 0)) < 1e-6);
    light.position.set(4, 3, 0);
    update();
    assert(u.uSunDir.value.distanceTo(new Vector3(0, 0.6, -0.8)) < 1e-6);
    assert.equal(u.uShadowOn.value, 1);
  });
  it('updates lamps, shadows and surfaces when presets change', () => {
    const { u, env, settings, update } = setup();
    env.data.preset = 'night';
    settings.surface = 'snow';
    update();
    assert.equal(u.uLamps.value, 1);
    assert.equal(u.uShadowOn.value, 0);
    assert.equal(u.uSnow.value, 1);
    env.data.preset = 'foggy';
    settings.surface = 'wet';
    settings.season = 'summer';
    update();
    assert.equal(u.uLamps.value, 0);
    assert.equal(u.uShadowOn.value, 0);
    assert.equal(u.uSnow.value, 0);
    assert.equal(u.uWet.value, 1);
    assert.equal(u.uLeaf.value, 1);
  });
  it('keeps separate window hours across preset changes and follows a manual sun', () => {
    const { env, settings, update, u } = setup();
    settings.solar = {
      day: { hour: 12.25, azimuth: 135, elevation: 38 },
      night: { hour: 19.5 }
    };
    Object.assign(env.data, {
      sunCustom: true,
      sunAzimuth: 135,
      sunElevation: 38
    });
    update();
    assert.equal(u.uHour.value, 12.25);
    env.data.sunAzimuth = 90;
    update();
    assert.equal(u.uHour.value, 12);
    env.data.preset = 'night';
    update();
    assert.equal(u.uHour.value, 19.5);
  });
  it('follows applied dates unless the user picks a specific season', () => {
    const { settings, update, u } = setup();
    settings.solar = { day: { foliage: [1, 0, 0, 1] } };
    settings.season = 'auto';
    update();
    assert.equal(u.uLeaf.value, 1);
    assert.equal(u.uGrass.value, 1);
    settings.season = 'winter';
    update();
    assert.equal(u.uLeaf.value, 0);
    assert.equal(u.uGrass.value, 0.15);
  });
  it('uses native twilight and night colors without overriding the shared light', () => {
    const { settings, env, update, u } = setup();
    const sun = u.uSunDir.value.clone();
    env.data.preset = 'night';
    settings.solar = {
      night: {
        altitude: -2,
        hour: 16.5,
        moon: { direction: [0, 1, 0], intensity: 0.45 }
      }
    };
    update();
    assert(u.uNight.value > 0 && u.uNight.value < 1);
    assert(u.uLamps.value > 0.5 && u.uLamps.value < 1);
    assert(u.uSunDir.value.equals(sun));
    assert.equal(u.uMoon.value, 0.45);
    assert.equal(u.uMoonDir.value.y, 1);
    settings.solar.night.altitude = -34;
    update();
    assert.equal(u.uSunCol.value.length(), 0);
    assert(Math.abs(u.uFogCol.value.y - 0.019488896) < 1e-8);
    assert.equal(u.uNight.value, 1);
    env.data.preset = 'day';
    update();
    assert.equal(u.uMoon.value, 0);
    assert.equal(u.uNight.value, 0);
  });
  it('matches the native clear winter sky at the same sun elevation', () => {
    const { u, env, light, update } = setup();
    const angle = (22.811054149 * Math.PI) / 180;
    light.position.set(0, Math.sin(angle), Math.cos(angle));
    update();
    assert(Math.abs(u.uExposure.value - 1.25015) < 0.00001);
    assert(
      u.uFogCol.value.distanceTo(new Vector3(0.6275, 0.6913, 0.753)) < 0.0001
    );
    const sky = u.uSkyCol.value.clone();
    const sun = u.uSunCol.value.clone();
    env.data.preset = 'cloudy';
    update();
    assert(u.uSkyCol.value.length() > sky.length());
    assert(u.uSunCol.value.length() < sun.length());
    env.data.preset = 'day';
    update();
    assert(u.uSkyCol.value.equals(sky));
    assert(u.uSunCol.value.equals(sun));
  });
  it('filters preferences and retains canopy tiles only when needed for lamps or trees', () => {
    const display = displayOptions({
      traffic: 'false',
      buildings: false,
      trees: false,
      unknown: true
    });
    assert.equal(display.traffic, false);
    assert(!('unknown' in display));
    for (const uri of ['b/a', 'm/a', 'l/a', 't/a']) {
      assert.equal(wantsTile(uri, { display }, false), false);
    }
    assert.equal(wantsTile('t/a', { display }, true), true);
    display.lights = false;
    assert.equal(wantsTile('t/a', { display }, true), false);
    assert.equal(wantsTile('g/a', { display }, true), true);
  });
});

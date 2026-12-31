/* global describe, it */
import assert from 'node:assert/strict';
import { Group, Vector3 } from 'three';
import { coversCell } from '../../src/living/coverage.js';
import {
  anchorCity,
  cityPin,
  sceneGroundHeight,
  terrainHeight
} from '../../src/living/elevation.js';

const origin = { longitude: -71.0605, latitude: 42.3554 };
const grid = {
  lon0: origin.longitude,
  lat0: origin.latitude,
  mLon: 82388.11671264576,
  mLat: 111080.1929562896
};

// One sloping half of a 1 km tile, in signed 1/16 m units.
const positions = new Int16Array([
  -8000, 134, 8000, 0, -8000, 166, -8000, 0, 8000, 198, 8000, 0
]);
const indices = new Uint16Array([0, 1, 2]);

describe('Living Cities elevation at the scene pin', () => {
  it('uses the same height reference as terrain and 3D Tiles', () => {
    assert.equal(
      sceneGroundHeight({ ellipsoidalHeight: -22, geoidHeight: -30 }),
      8
    );
    assert.equal(
      sceneGroundHeight({ ellipsoidalHeight: 20, geoidHeight: 12 }),
      8
    );
    assert.equal(
      sceneGroundHeight({ ellipsoidalHeight: 0, geoidHeight: -8 }),
      8
    );
    assert.equal(
      sceneGroundHeight({ ellipsoidalHeight: -20, orthometricHeight: 8 }),
      8
    );
    assert.equal(sceneGroundHeight({ orthometricHeight: 0 }), 0);
    assert.equal(sceneGroundHeight({ orthometricHeight: -5 }), -5);
  });

  it('requests a local terrain sample when the vertical reference is missing', () => {
    for (const geo of [
      {},
      { ellipsoidalHeight: -22 },
      { geoidHeight: -30 },
      {
        ellipsoidalHeight: 0,
        geoidHeight: null,
        orthometricHeight: NaN
      }
    ]) {
      assert.equal(sceneGroundHeight(geo), null);
    }
  });

  it('interpolates base terrain, including tile corners, ignoring roads and decks', () => {
    const raised = positions.map((v, i) => (i % 4 === 1 ? v + 160 : v));
    const sections = {
      bp: positions,
      bi: indices,
      op: raised,
      oi: indices,
      sp: raised,
      si: indices,
      wp: raised,
      wi: indices
    };
    assert.equal(terrainHeight(sections, -500, 500), 8.375);
    assert.equal(terrainHeight(sections, 0, 0), 11.375);
    assert.equal(terrainHeight(sections, -250, 250), 9.875);
  });

  it('allows water-only and open-ocean pins without using bridge heights', () => {
    const water = positions.map((v, i) => (i % 4 === 1 ? -24 : v));
    assert.equal(terrainHeight({ wp: water, wi: indices }, 0, 0), -1.5);
    assert.equal(terrainHeight({ sp: positions, si: indices }, 0, 0), 0);
  });

  it('uses the shared vertex at the native pin and the correct child after a move', () => {
    const centre = cityPin(grid, origin);
    assert.equal(centre.coarse, 'f/0_0.bin');
    assert.equal(centre.detail, null);
    const pin = cityPin(grid, { longitude: -71.061, latitude: 42.3454 });
    assert.equal(pin.coarse, 'f/-1_-1.bin');
    assert.equal(pin.detail, 'g/-1_-2.bin');
    assert(Math.abs(pin.east + 41.2) < 0.1);
    assert(Math.abs(pin.north + 1111) < 1);
  });

  it('uses the bake projection for a distant pin close to a tile boundary', () => {
    const pin = cityPin(grid, {
      longitude: origin.longitude - 19000.5 / grid.mLon,
      latitude: origin.latitude + 18999.5 / grid.mLat
    });
    assert.equal(pin.coarse, 'f/-5_4.bin');
    assert.equal(pin.detail, 'g/-20_18.bin');
    assert(Math.abs(pin.east + 19000.5) < 1e-7);
    assert(Math.abs(pin.north - 18999.5) < 1e-7);
  });

  it('keeps the picker and terrain sample on the same side of a grid corner', () => {
    const cells = { ...grid, tile: 1000, rows: { 1: [[-20, -19]] } };
    const at = (offset) => ({
      longitude: origin.longitude + (-20000 + offset) / grid.mLon,
      latitude: origin.latitude + (1000 + offset) / grid.mLat
    });
    for (const offset of [-0.001, 0, 0.001]) {
      const geo = at(offset);
      const pin = cityPin(grid, geo);
      const inside = offset >= 0;
      assert.equal(coversCell(cells, geo.longitude, geo.latitude), inside);
      assert.equal(pin.detail, inside ? 'g/-20_1.bin' : 'g/-21_0.bin');
      assert.equal(pin.coarse, inside ? 'f/-5_0.bin' : 'f/-6_0.bin');
    }
  });

  it('maps the reference height to scene zero while retaining real terrain differences', () => {
    const group = new Group();
    group.rotation.set(0.0005, 0.0003, -0.0001);
    const pin = { north: 3700, east: -2700 };
    const atPin = (height) =>
      new Vector3(pin.north, height, pin.east).applyMatrix4(group.matrixWorld);
    anchorCity(group, pin, 8.375);
    assert(atPin(8.375).length() < 1e-9);
    assert(Math.abs(atPin(0).y + 8.375) < 0.00001);
    anchorCity(group, pin, 11.5);
    assert(atPin(11.5).length() < 1e-9);
    assert(Math.abs(atPin(8.375).y + 3.125) < 0.00001);
  });
});

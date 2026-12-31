/* global describe, it */
import assert from 'node:assert/strict';
import { Group, Mesh, PerspectiveCamera } from 'three';
import { NativeBoston } from '../../src/living/boston.js';
import { CityLens } from '../../src/living/lens.js';

function setup() {
  const city = new NativeBoston({ group: new Group() });
  city.init({ gw: 2, gh: 2, gx0: -5, gn0: -5, cell: 10 });
  const u = city.u;
  u.uCityViewport.value.set(1440, 900);
  u.uRes.value.copy(u.uCityViewport.value);
  const camera = new PerspectiveCamera();
  const original = {};
  const group = new Group();
  group.position.set(17, 2, -10);
  const road = new Mesh(city.sea.geometry, city.sea.material);
  road.renderOrder = 4;
  group.add(road);
  const hidden = road.clone();
  hidden.visible = false;
  group.add(hidden);
  const renderer = {
    target: original,
    alpha: 0.5,
    extensions: { has: () => true },
    getRenderTarget() {
      return this.target;
    },
    setRenderTarget(target) {
      this.target = target;
    },
    getClearColor(color) {
      return color;
    },
    getClearAlpha() {
      return this.alpha;
    },
    setClearColor(color, alpha) {
      this.alpha = alpha;
    },
    clear() {},
    async compileAsync() {},
    render() {}
  };
  const lens = new CityLens(renderer);
  let draws = 0;
  const update = (changed = false) =>
    lens.update(
      renderer,
      camera,
      [group],
      city.sea,
      u,
      true,
      changed,
      () => draws++
    );
  return { city, lens, u, renderer, original, update, draws: () => draws };
}

describe('Living Cities depth of field and bloom', () => {
  it('leaves the editor sharp until ready, reuses the half-size pass and restores drawing state', async () => {
    const { city, lens, u, renderer, original, update, draws } = setup();
    assert.equal(update(), false);
    assert.equal(renderer.target, original);
    await lens.pending;
    assert.equal(draws(), 1);
    let passes = 0;
    u.uCityBlur.value = lens.target.texture;
    renderer.render = (scene) => {
      passes++;
      assert.equal(scene.children.length, 2);
      assert.equal(scene.children[0].matrix.elements[12], 17);
      assert.equal(scene.children[0].renderOrder, 4);
      assert.equal(renderer.target, lens.target);
      assert.equal(u.uCityBlur.value, null);
      assert.equal(u.uBlurPass.value, 1);
      assert.equal(u.uA2C.value, 0);
      assert.deepEqual(u.uRes.value.toArray(), [720, 450]);
    };
    assert.equal(update(), true);
    assert.equal(update(), true);
    assert.equal(passes, 1);
    u.uWet.value = 1;
    update();
    update(true);
    assert.equal(passes, 3);
    renderer.render = () => {
      throw Error('interrupted draw');
    };
    assert.throws(() => update(true), /interrupted draw/);
    assert.equal(renderer.target, original);
    assert.equal(renderer.alpha, 0.5);
    assert.equal(u.uBlurPass.value, 0);
    assert.equal(u.uCityBlur.value, lens.target.texture);
    assert.equal(u.uA2C.value, 1);
    assert.deepEqual(u.uRes.value.toArray(), [1440, 900]);
    lens.dispose();
    city.dispose();
  });

  it('can leave the map during shader compilation without drawing again', async () => {
    const { city, lens, update, draws } = setup();
    assert.equal(update(), false);
    lens.dispose();
    assert.equal(lens.scene.children.length, 0);
    await lens.pending;
    assert.equal(lens.prepared.size, 0);
    assert.equal(draws(), 0);
    city.dispose();
  });
});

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
    capabilities: { maxSamples: 4 },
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
  const display = {
    trees: true,
    depthOfField: true,
    bloom: false,
    sharpen: false
  };
  let draws = 0;
  const update = (changed = false, now = 0) =>
    lens.update(
      renderer,
      camera,
      [group],
      city.sea,
      u,
      display,
      changed,
      () => draws++,
      now
    );
  return {
    city,
    lens,
    u,
    renderer,
    camera,
    original,
    display,
    update,
    draws: () => draws
  };
}

describe('Living Cities camera effects', () => {
  it('polls submitted frames without blocking and releases every GPU fence', async () => {
    const { city, lens, renderer } = setup();
    renderer.info = { render: { frame: 1 } };
    let polls = 0;
    const deleted = [];
    renderer.getContext = () => ({
      SYNC_GPU_COMMANDS_COMPLETE: 1,
      TIMEOUT_EXPIRED: 2,
      fenceSync: () => renderer.info.render.frame,
      flush() {},
      clientWaitSync(fence, flags, timeout) {
        assert.equal(flags, 0);
        assert.equal(timeout, 0);
        if (++polls === 1) return this.TIMEOUT_EXPIRED;
        renderer.info.render.frame = 2;
        return 3;
      },
      deleteSync: (fence) => deleted.push(fence)
    });
    await lens.waitForDraws(renderer);
    assert.equal(polls, 3);
    assert.deepEqual(deleted, [1, 2]);
    const waiting = lens.waitForDraws(renderer);
    lens.dispose();
    await waiting;
    assert.deepEqual(deleted, [1, 2, 2]);
    assert.equal(polls, 3);
    city.dispose();
  });
  it('reuses a still image until traffic or environmental motion changes', async () => {
    const { city, lens, u, renderer, update } = setup();
    update();
    await lens.pending;
    let count = 0;
    renderer.render = () => count++;
    update();
    update();
    assert.equal(count, 1);
    u.uTrafficTime.value = 5;
    update();
    assert.equal(count, 2);
    u.uTime.value = 12;
    update();
    assert.equal(count, 3);
    lens.dispose();
    city.dispose();
  });
  it('omits the detail pass while the camera moves and reuses its buffer after settling', async () => {
    const { city, lens, renderer, display, camera, update } = setup();
    display.sharpen = true;
    update();
    await lens.pending;
    let count = 0;
    renderer.render = () => count++;
    update();
    const graded = lens.graded;
    assert.equal(count, 2);
    camera.position.x = 50;
    camera.updateMatrixWorld(true);
    update(false, 10);
    assert.equal(lens.sharpReady, false);
    assert.equal(count, 3);
    update(false, 140);
    assert.equal(lens.sharpReady, true);
    assert.equal(lens.graded, graded);
    assert.equal(count, 5);
    lens.dispose();
    city.dispose();
  });
  it('can sharpen independently and releases the capped color buffer when disabled', async () => {
    const { city, lens, u, renderer, display, update } = setup();
    display.depthOfField = false;
    display.sharpen = true;
    u.uCityViewport.value.set(3840, 2160);
    update();
    await lens.pending;
    const passes = [];
    renderer.render = () => {
      passes.push(renderer.target);
      assert.equal(u.uCityGrade.value, null);
      assert.equal(u.uCitySharpen.value, 0);
    };
    assert.equal(update(), true);
    assert.deepEqual(passes, [lens.graded]);
    assert(lens.graded.width * lens.graded.height <= 1500000);
    assert.equal(lens.graded.samples, 4);
    assert.deepEqual(u.uCityViewport.value.toArray(), [3840, 2160]);
    display.bloom = true;
    update();
    assert.deepEqual(passes.slice(1), [lens.target, lens.graded]);
    let disposed = false;
    lens.graded.addEventListener('dispose', () => {
      disposed = true;
    });
    display.sharpen = false;
    update();
    assert(disposed);
    assert.equal(lens.graded, null);
    lens.dispose();
    city.dispose();
  });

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

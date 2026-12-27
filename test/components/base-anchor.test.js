import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { elFactory } from './helpers.js';

// base-anchor and the real-size edits (#2205), on real A-Frame entities.
let realSize;
beforeAll(async () => {
  window.AFRAME_ASYNC = true;
  await import('aframe');
  window.STREET = window.STREET || {};
  await import('../../src/aframe-components/base-anchor.js');
  await import('../../src/aframe-components/geo-flatten.js');
  realSize = await import('../../src/editor/lib/realSize.js');
  window.AFRAME.emitReady();
});

let commands;
beforeEach(() => {
  commands = [];
  // Applies the commands realSize issues, as the editor's own would.
  window.AFRAME.INSPECTOR = {
    execute(name, batch) {
      commands.push(name);
      for (const [cmd, p] of batch) {
        if (cmd === 'componentremove') p.entity.removeAttribute(p.component);
        else p.entity.setAttribute(p.component, p.value);
      }
    }
  };
});

const worldBox = (el) => {
  el.object3D.updateWorldMatrix(true, true);
  return new window.THREE.Box3().setFromObject(el.object3D, true);
};

async function makeBox({ anchored = true } = {}) {
  const el = await elFactory();
  el.setAttribute(
    'geometry',
    'primitive: box; width: 10; height: 10; depth: 4'
  );
  el.setAttribute('position', '3 2 5');
  if (anchored) el.setAttribute('base-anchor', '');
  return el;
}

describe('base-anchor', () => {
  it('keeps the base in place through quick height edits and scaling', async () => {
    const el = await makeBox();
    // Several writes inside componentchanged's 200 ms throttle window.
    for (const height of [12, 20, 13.716]) {
      el.setAttribute('geometry', 'height', height);
      expect(worldBox(el).min.y).toBeCloseTo(2, 5);
      expect(worldBox(el).max.y).toBeCloseTo(2 + height, 5);
    }
    el.setAttribute('scale', '1 2 1');
    expect(worldBox(el).min.y).toBeCloseTo(2, 5);
  });

  it('follows a change of primitive and a re-added geometry', async () => {
    const el = await makeBox();
    el.setAttribute('geometry', 'primitive: cylinder; height: 6');
    expect(worldBox(el).min.y).toBeCloseTo(2, 5);
    el.removeAttribute('geometry');
    el.setAttribute('geometry', 'primitive: box; height: 8');
    el.setAttribute('geometry', 'height', 30);
    expect(worldBox(el).min.y).toBeCloseTo(2, 5);
  });

  it('adds no geometry to an entity that has none', async () => {
    const el = await elFactory();
    el.setAttribute('base-anchor', '');
    expect(el.components.geometry).toBeUndefined();
  });

  it('keeps the plane terrain is flattened to at the base', async () => {
    const el = await makeBox();
    el.setAttribute('geo-flatten', 'mode: mesh');
    el.setAttribute('geometry', 'height', 40);
    el.object3D.updateWorldMatrix(true, false); // the render loop's job
    const mesh = el.components['geo-flatten'].getFlattenMesh();
    const box = new window.THREE.Box3().setFromObject(mesh);
    expect(box.min.y).toBeCloseTo(2, 5);
  });

  it('switches both ways without moving a turned, scaled box', async () => {
    const el = await makeBox({ anchored: false });
    el.setAttribute('rotation', '20 30 40');
    el.setAttribute('scale', '1 3 1');
    const before = worldBox(el);
    for (const anchored of [true, false]) {
      realSize.setBaseAnchor(el, anchored);
      expect(el.hasAttribute('base-anchor')).toBe(anchored);
      const after = worldBox(el);
      expect(after.min.distanceTo(before.min)).toBeLessThan(1e-4);
      expect(after.max.distanceTo(before.max)).toBeLessThan(1e-4);
    }
    expect(commands).toEqual(['multi', 'multi']);
  });
});

describe('model size', () => {
  async function makeModel(turn = 0) {
    const { THREE } = window;
    const el = await elFactory();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 4));
    mesh.rotation.y = turn;
    const model = new THREE.Group();
    model.add(mesh);
    el.setObject3D('mesh', model);
    el.setAttribute('position', '0 1 0');
    return el;
  }

  it('scales a center-origin model to a height, on its base', async () => {
    const el = await makeModel();
    const base = worldBox(el).min.y;
    const box = realSize.measureModel(el);
    realSize.resizeModel(el, box, 'height', 13.716);
    const after = worldBox(el);
    expect(after.min.y).toBeCloseTo(base, 4);
    expect(after.max.y - after.min.y).toBeCloseTo(13.716, 4);
    expect(after.max.x - after.min.x).toBeCloseTo(13.716 / 2, 4);
    expect(commands).toEqual(['multi']);
  });

  it('measures the model, not its placement or a loose box', async () => {
    const el = await makeModel(Math.PI / 4);
    el.setAttribute('rotation', '0 33 0');
    el.setAttribute('scale', '2 2 2');
    const size = realSize.sizeOf(realSize.measureModel(el), el.object3D.scale);
    expect(size.height).toBeCloseTo(4, 4);
    expect(size.width).toBeCloseTo((2 * 5) / Math.SQRT2, 4);
  });

  it('ignores a size that is zero or unchanged', async () => {
    const el = await makeModel();
    const box = realSize.measureModel(el);
    realSize.resizeModel(el, box, 'height', 0);
    realSize.resizeModel(el, box, 'height', 2);
    expect(commands).toEqual([]);
  });
});

describe('lengthScale', () => {
  it('gives a radius a real size only under an even scale', () => {
    const { lengthScale } = realSize;
    expect(lengthScale('box', 'height', { x: 1, y: 3, z: 1 })).toBe(3);
    expect(lengthScale('cylinder', 'radius', { x: 2, y: 9, z: 2 })).toBe(2);
    expect(lengthScale('cylinder', 'radius', { x: 2, y: 1, z: 1 })).toBeNull();
    expect(lengthScale('box', 'width', { x: 0, y: 1, z: 1 })).toBeNull();
  });
});

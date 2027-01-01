import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { elFactory } from './helpers.js';

// shape.js statically imports the app store; the same two-method stub the other
// shape component tests use.
vi.mock('../../src/store.js', () => ({
  default: {
    getState: () => ({ unitsPreference: 'metric' }),
    subscribe: () => () => {}
  }
}));

beforeAll(async () => {
  window.AFRAME_ASYNC = true;
  await import('aframe');
  window.STREET = window.STREET || {};
  await import('../../src/aframe-components/shape.js');
  await import('../../src/aframe-components/shape-vertex.js');
  window.AFRAME.emitReady();
});

const nextFrame = () => new Promise(requestAnimationFrame);

const mounted = [];
afterEach(() => {
  while (mounted.length) mounted.pop().remove();
});

async function makeLine(attrs) {
  const el = await elFactory();
  mounted.push(el.sceneEl);
  el.setAttribute('shape', attrs);
  for (const x of [0, 20]) {
    const v = document.createElement('a-entity');
    v.setAttribute('shape-vertex', '');
    v.setAttribute('position', { x, y: 0, z: 0 });
    el.appendChild(v);
  }
  await nextFrame();
  await nextFrame();
  return el;
}

const hitsAt = (el, x) => {
  const THREE = window.THREE;
  el.object3D.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(
    new THREE.Vector3(x, 5, 0.1),
    new THREE.Vector3(0, -1, 0)
  );
  return ray.intersectObject(el.object3D, true);
};

describe('shape line type', () => {
  it('keeps a shape saved without one a 3D tube', async () => {
    const el = await makeLine('lineWidth: 0.15');
    expect(el.getAttribute('shape').lineType).toBe('tube');
    const { lineGroup, vertexGroup } = el.components.shape;
    expect(lineGroup.children[0].geometry.type).toBe('CylinderGeometry');
    expect(vertexGroup.children).toHaveLength(2);
  });

  it('draws paint as one flat mesh above the fill', async () => {
    const el = await makeLine('lineType: paint; lineWidth: 0.2');
    const { lineGroup, vertexGroup } = el.components.shape;
    expect(vertexGroup.children).toHaveLength(0);
    expect(lineGroup.children).toHaveLength(1);
    const box = new window.THREE.Box3().setFromObject(lineGroup);
    expect(box.max.z - box.min.z).toBeCloseTo(0.2);
    expect(box.max.y).toBeCloseTo(box.min.y);
    expect(box.min.y).toBeGreaterThan(0.015);
  });

  it('ranks paint by scene graph order, so crossing lines do not flicker', async () => {
    const first = await makeLine('lineType: paint');
    const later = document.createElement('a-entity');
    later.setAttribute('shape', 'lineType: paint');
    first.sceneEl.appendChild(later);
    const between = document.createElement('a-entity');
    between.setAttribute('shape', 'lineType: paint');
    await nextFrame();
    first.sceneEl.insertBefore(between, later);
    await nextFrame();
    first.sceneEl.systems.shape.tick();
    const rank = (el) => el.components.shape.material.userData.paintRank.value;
    expect([first, between, later].map(rank)).toEqual([0, 1, 2]);
  });

  it('redraws when the pattern changes', async () => {
    const el = await makeLine('lineType: paint');
    const count = () =>
      el.components.shape.lineGroup.children[0].geometry.index.count;
    const solid = count();
    el.setAttribute('shape', 'linePattern', 'dashed');
    await nextFrame();
    await nextFrame();
    expect(count()).toBe(solid * 4); // dashes at 0, 6, 12 and 18 m
  });

  it('takes clicks where an offset double line is painted', async () => {
    const el = await makeLine(
      'lineType: paint; linePattern: double; lineOffset: 3'
    );
    expect(hitsAt(el, 4)).toHaveLength(0);
    el.object3D.position.z = -3; // the line runs along +x, so right is +z
    expect(hitsAt(el, 4).length).toBeGreaterThan(0);
  });

  it('can be clicked in the gap between dashes', async () => {
    const el = await makeLine('lineType: paint; linePattern: dashed');
    const hits = hitsAt(el, 4);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].object.el).toBe(el);
  });

  it('shows through other objects only while the editor asks', async () => {
    const el = await makeLine('lineType: paint');
    const shape = el.components.shape;
    expect(shape.overlayMaterial.colorWrite).toBe(false);
    shape.setLineOverlayVisible(true);
    expect(shape.overlayMaterial.colorWrite).toBe(true);
    shape.setLineOverlayVisible(false);
    el.setAttribute('shape', 'lineType', 'tube');
    expect(shape.overlayMaterial.colorWrite).toBe(true);
  });
});

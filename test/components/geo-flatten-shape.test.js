import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { elFactory } from './helpers.js';

// A drawn shape carrying geo-flatten (#1476) flattens terrain onto its closed
// outline's interior, not onto its first mesh (an outline tube) nor onto a
// bounding rectangle.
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
  await import('../../src/aframe-components/geo-flatten.js');
  await import('../../src/aframe-components/shape.js');
  await import('../../src/aframe-components/shape-vertex.js');
  window.AFRAME.emitReady();
});

const nextFrame = () => new Promise(requestAnimationFrame);

const mounted = [];
afterEach(() => {
  while (mounted.length) mounted.pop().remove();
});

// A right triangle (area 50) at height 2.
async function makeShape(attrs) {
  const el = await elFactory();
  mounted.push(el.sceneEl);
  el.setAttribute('shape', attrs);
  for (const [x, z] of [
    [0, 0],
    [10, 0],
    [10, 10]
  ]) {
    const v = document.createElement('a-entity');
    v.setAttribute('shape-vertex', '');
    v.setAttribute('position', { x, y: 2, z });
    el.appendChild(v);
  }
  el.setAttribute('geo-flatten', '');
  await nextFrame();
  await nextFrame();
  return el;
}

function triangleArea(geometry) {
  const pos = geometry.attributes.position;
  const index = geometry.index;
  const count = index ? index.count : pos.count;
  const THREE = window.AFRAME.THREE;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  let area = 0;
  for (let i = 0; i < count; i += 3) {
    const at = (k) => (index ? index.getX(i + k) : i + k);
    a.fromBufferAttribute(pos, at(0));
    b.fromBufferAttribute(pos, at(1));
    c.fromBufferAttribute(pos, at(2));
    area += new THREE.Triangle(a, b, c).getArea();
  }
  return area;
}

describe('geo-flatten on a shape', () => {
  it('flattens onto the closed outline polygon at the ring height', async () => {
    const el = await makeShape('closed: true');
    const mesh = el.components['geo-flatten'].getFlattenMesh();
    expect(mesh).not.toBeNull();
    // Not one of the shape's own (outline / fill) meshes.
    let own = false;
    el.object3D.traverse((n) => {
      if (n === mesh) own = true;
    });
    expect(own).toBe(false);
    mesh.geometry.computeBoundingBox();
    const box = mesh.geometry.boundingBox;
    expect(box.min.x).toBeCloseTo(0, 5);
    expect(box.max.x).toBeCloseTo(10, 5);
    expect(box.min.z).toBeCloseTo(0, 5);
    expect(box.max.z).toBeCloseTo(10, 5);
    expect(box.min.y).toBeCloseTo(2, 5);
    expect(box.max.y).toBeCloseTo(2, 5);
    // The triangle, not its bounding square.
    expect(triangleArea(mesh.geometry)).toBeCloseTo(50, 3);
  });

  it('flattens nothing while the shape is open', async () => {
    const el = await makeShape('closed: false');
    expect(el.components['geo-flatten'].getFlattenMesh()).toBeNull();
  });

  it('follows the entity transform and keeps geometry until the ring changes', async () => {
    const el = await makeShape('closed: true');
    const comp = el.components['geo-flatten'];
    const first = comp.getFlattenMesh().geometry;
    el.setAttribute('position', { x: 5, y: 0, z: -3 });
    const mesh = comp.getFlattenMesh();
    expect(mesh.geometry).toBe(first);
    expect(mesh.matrixWorld.elements[12]).toBeCloseTo(5, 5);
    expect(mesh.matrixWorld.elements[14]).toBeCloseTo(-3, 5);

    // A style-only re-derive keeps the geometry.
    el.setAttribute('shape', 'lineWidth', 0.3);
    await nextFrame();
    await nextFrame();
    expect(comp.getFlattenMesh().geometry).toBe(first);

    // Moving a vertex rebuilds it.
    el.children[2].setAttribute('position', { x: 10, y: 2, z: 20 });
    await nextFrame();
    await nextFrame();
    const rebuilt = comp.getFlattenMesh().geometry;
    expect(rebuilt).not.toBe(first);
    expect(triangleArea(rebuilt)).toBeCloseTo(100, 3);
  });
});

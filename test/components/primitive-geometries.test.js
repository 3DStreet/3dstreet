import { beforeAll, expect, it } from 'vitest';
import { elFactory } from './helpers.js';

beforeAll(async () => {
  window.AFRAME_ASYNC = true;
  await import('aframe');
  window.STREET = window.STREET || {};
  await import('../../src/aframe-components/primitive-geometries.js');
  await import('../../src/aframe-components/base-anchor.js');
  window.AFRAME.emitReady();
});

it.each([
  [
    'a pill',
    'primitive: capsule; radius: 0.25; height: 1.75',
    [0.5, 1.75, 0.5]
  ],
  [
    'a pill wider than tall',
    'primitive: capsule; radius: 1; height: 1',
    [2, 1, 2]
  ],
  ['a pyramid', 'primitive: pyramid; width: 3; height: 4; depth: 5', [3, 4, 5]]
])('%s measures what is typed, on its base', async (_name, geometry, size) => {
  const el = await elFactory();
  el.setAttribute('geometry', geometry);
  el.setAttribute('base-anchor', '');
  el.object3D.updateWorldMatrix(true, true);
  const box = new window.THREE.Box3().setFromObject(el.object3D, true);
  const measured = box.getSize(new window.THREE.Vector3()).toArray();
  measured.forEach((value, i) => expect(value).toBeCloseTo(size[i], 4));
  expect(box.min.y).toBeCloseTo(0, 5);
});

it('gives every pyramid face an outward normal', async () => {
  const el = await elFactory();
  el.setAttribute(
    'geometry',
    'primitive: pyramid; width: 3; height: 4; depth: 5'
  );
  const { position, normal } = el.getObject3D('mesh').geometry.attributes;
  for (let i = 0; i < position.count; i += 3) {
    const at = (attr, j) =>
      new window.THREE.Vector3().fromBufferAttribute(attr, j);
    const center = at(position, i)
      .add(at(position, i + 1))
      .add(at(position, i + 2));
    expect(center.dot(at(normal, i))).toBeGreaterThan(0);
  }
});

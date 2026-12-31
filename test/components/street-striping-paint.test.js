import { beforeAll, describe, expect, it, vi } from 'vitest';
import { elFactory } from './helpers.js';

// Lane lines as flat paint (#2243): where the strips and dashes land on a
// straight street, and that a street following a path draws the same ones.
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
  window.STREET.utils = window.STREET.utils || {};
  await import('../../src/aframe-components/street-segment.js');
  await import('../../src/aframe-components/street-generated-striping.js');
  await import('../../src/aframe-components/managed-street.js');
  await import('../../src/aframe-components/street-align.js');
  await import('../../src/aframe-components/shape.js');
  await import('../../src/aframe-components/shape-vertex.js');
  await import('../../src/aframe-components/street-path.js');
  window.AFRAME.emitReady();
});

const streetHTML = (id, extra = '') =>
  `<a-entity id="${id}" managed-street="length: 12; ${extra}"
     street-align="width: center; length: middle">
     <a-entity street-segment="type: drive-lane; width: 3; length: 12"
       street-generated-striping__1="striping: solid-dashed-yellow; side: right">
     </a-entity>
   </a-entity>`;

// [min x, max x, min z, max z] of each separate rectangle, in the street's
// frame, rounded to the centimeter and sorted.
function rectangles(street) {
  street.object3D.updateMatrixWorld(true);
  const stripe = street.querySelector('[data-layer-name^="Cloned Striping"]');
  const mesh = stripe?.getObject3D('mesh');
  const position = mesh?.geometry.attributes.position;
  if (!position?.count) return null;
  const v = new window.THREE.Vector3();
  const runs = new Map();
  for (let i = 0; i < position.count; i++) {
    street.object3D.worldToLocal(
      mesh.localToWorld(v.fromBufferAttribute(position, i))
    );
    // Every rectangle has four vertices of its own.
    const key = Math.floor(i / 4);
    const r = runs.get(key) || [Infinity, -Infinity, Infinity, -Infinity];
    runs.set(key, [
      Math.min(r[0], v.x),
      Math.max(r[1], v.x),
      Math.min(r[2], v.z),
      Math.max(r[3], v.z)
    ]);
  }
  // Join the pieces a curve cuts a strip into.
  const merged = [];
  [...runs.values()]
    .sort((a, b) => a[0] - b[0] || a[2] - b[2])
    .forEach((r) => {
      const last = merged[merged.length - 1];
      if (
        last &&
        Math.abs(last[0] - r[0]) < 1e-3 &&
        Math.abs(last[3] - r[2]) < 1e-3
      ) {
        last[3] = r[3];
      } else merged.push([...r]);
    });
  return merged.map((r) => r.map((n) => Math.round(n * 100) / 100 + 0));
}

// The edge is at x = 1.5: a solid line left of it, dashes of 2 m right of it.
const EXPECTED = [
  [1.28, 1.44, -6, 6],
  [1.56, 1.72, -4, -2],
  [1.56, 1.72, 2, 4]
];

describe('street-generated-striping paint', () => {
  it('paints strips and dashes at their real size', async () => {
    const el = await elFactory();
    el.sceneEl.insertAdjacentHTML('beforeend', streetHTML('straight'));
    const street = document.getElementById('straight');
    await vi.waitFor(() => expect(rectangles(street)).toEqual(EXPECTED), {
      timeout: 5000
    });
    const segment = street.querySelector('[street-segment]');
    const paint = segment.querySelector('[data-layer-name^="Cloned Striping"]');
    expect(paint.getAttribute('material').color).toBe('#f7d117');

    segment.setAttribute('street-generated-striping__1', {
      color: '#0000ff',
      dash: 1,
      gap: 11,
      facing: 180
    });
    const changed = segment.querySelector(
      '[data-layer-name^="Cloned Striping"]'
    );
    await vi.waitFor(() =>
      expect(rectangles(street)).toEqual([
        [1.28, 1.44, -0.5, 0.5],
        [1.56, 1.72, -6, 6]
      ])
    );
    expect(changed.getAttribute('material').color).toBe('#0000ff');
  });

  it('draws the same lines on a street that follows a path', async () => {
    const el = await elFactory();
    el.sceneEl.insertAdjacentHTML(
      'beforeend',
      `<a-entity id="path" shape="curveType: linear">
         <a-entity shape-vertex position="0 0 -6"></a-entity>
         <a-entity shape-vertex position="0 0 1"></a-entity>
         <a-entity shape-vertex position="0 0 6"></a-entity>
       </a-entity>${streetHTML('curved', 'path: #path')}`
    );
    const street = document.getElementById('curved');
    await vi.waitFor(
      () => {
        expect(street.components['managed-street'].streetCurve).toBeTruthy();
        expect(rectangles(street)).toEqual(EXPECTED);
      },
      { timeout: 8000 }
    );
  });
});

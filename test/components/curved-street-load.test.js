import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { elFactory } from './helpers.js';

// A saved street that follows a path must never build its straight layout
// while the scene loads, and must build its content once (#2330).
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
  await import('../../src/aframe-components/street-generated-clones.js');
  await import('../../src/aframe-components/managed-street.js');
  await import('../../src/aframe-components/street-align.js');
  await import('../../src/aframe-components/shape.js');
  await import('../../src/aframe-components/shape-vertex.js');
  await import('../../src/aframe-components/street-path.js');
  await import('../../src/json-utils_1.1.js');
  window.AFRAME.emitReady();
});

const mounted = [];
afterEach(() => {
  while (mounted.length) mounted.pop().remove();
});

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const street = (path) => ({
  id: 'street',
  components: {
    'managed-street': `length: 40; path: ${path}`,
    position: '5 0 -3'
  },
  children: [
    {
      id: 'seg',
      components: {
        'street-segment':
          'type: drive-lane; width: 3; length: 40; direction: inbound; surface: asphalt; color: #ffffff',
        'street-generated-clones':
          'mode: fixed; modelsArray: box; spacing: 10; cycleOffset: 0.5'
      }
    }
  ]
});
const path = {
  id: 'p',
  components: { shape: 'curveType: linear', position: '-10 0 8' },
  children: ['0 0 0', '20 0 0', '20 0 20'].map((position) => ({
    components: { 'shape-vertex': '', position }
  }))
};

// Creates the entities as a scene load does, and records every clone and
// segment surface the street builds.
async function load(entities) {
  const root = await elFactory();
  mounted.push(root.sceneEl);
  const clones = [];
  const surfaces = new Set();
  const observer = new MutationObserver((mutations) => {
    for (const { addedNodes } of mutations) {
      for (const node of addedNodes) {
        if (node.classList?.contains('autocreated')) {
          if (node.hasAttribute('data-clone-index')) clones.push(node);
        }
      }
    }
    const geometry = document.getElementById('seg')?.getAttribute('geometry');
    if (geometry?.primitive) surfaces.add(geometry.primitive);
  });
  observer.observe(root.sceneEl, {
    childList: true,
    subtree: true,
    attributes: true
  });
  for (const data of entities) {
    window.STREET.utils.createEntityFromObj(structuredClone(data), root);
  }
  const streetEl = document.getElementById('street');
  await vi.waitFor(() => {
    expect(streetEl.hasLoaded).toBe(true);
    expect(streetEl.components['managed-street'].isCurveSettled()).toBe(true);
  });
  // Past the throttles of the shape's and the path's change events.
  await wait(900);
  observer.disconnect();
  return { ms: streetEl.components['managed-street'], clones, surfaces };
}

describe('loading a street that follows a path', () => {
  for (const [order, entities] of [
    ['before', [street('#p'), path]],
    ['after', [path, street('#p')]]
  ]) {
    it(`builds it curved, once, when saved ${order} its path`, async () => {
      const { ms, clones, surfaces } = await load(entities);
      expect(ms.streetCurve.rev).toBe(1);
      expect(ms.streetCurve.sampler.totalLength).toBeCloseTo(40, 3);
      // In the street's own space: the street's position was applied.
      const start = ms.streetCurve.sampler.points[0];
      expect([start.x, start.z]).toEqual([-15, 11]);
      expect([...surfaces]).toEqual(['street-ribbon']);
      expect(clones).toHaveLength(4);
      for (const clone of clones) {
        expect(clone.isConnected).toBe(true);
        expect(clone.dataset.straightZ).toBeDefined();
      }
    });
  }

  it('builds it straight when the path does not exist', async () => {
    const { ms, clones, surfaces } = await load([street('#gone')]);
    expect(ms.streetCurve).toBe(null);
    expect([...surfaces]).toEqual(['below-box']);
    expect(clones).toHaveLength(4);
  });

  it('bends again when a vertex moves', async () => {
    const { ms } = await load([street('#p'), path]);
    document
      .getElementById('p')
      .lastElementChild.setAttribute('position', '20 0 30');
    // No render loop runs here, so ask as the shape would.
    ms.requestPathRebuild();
    await vi.waitFor(() =>
      expect(ms.streetCurve.sampler.totalLength).toBeCloseTo(50, 3)
    );
    expect(ms.data.length).toBe(50);
  });
});

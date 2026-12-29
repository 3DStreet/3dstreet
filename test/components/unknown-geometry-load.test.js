import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { elFactory } from './helpers.js';

// A saved shape this build cannot draw must not stop the scene loading, and
// must be saved back as it was.
vi.mock('../../src/store.js', () => ({
  default: {
    getState: () => ({ unitsPreference: 'metric' }),
    setState: () => {},
    subscribe: () => () => {}
  }
}));

beforeAll(async () => {
  window.AFRAME_ASYNC = true;
  await import('aframe');
  window.STREET = window.STREET || {};
  window.STREET.utils = window.STREET.utils || {};
  await import('../../src/json-utils_1.1.js');
  window.AFRAME.emitReady();
});

let mounted;
afterEach(() => mounted?.remove());

async function load() {
  mounted = (await elFactory()).sceneEl;
  const geometry = 'primitive: from-a-newer-build; radius: 2';
  window.STREET.utils.createEntities(
    [
      {
        id: 'root',
        children: [
          {
            id: 'odd',
            primitive: 'from-a-newer-build',
            components: { geometry, position: '1 2 3' }
          },
          { id: 'box', components: { geometry: 'primitive: box' } }
        ]
      }
    ],
    mounted
  );
  const [odd, box] = ['odd', 'box'].map((id) => document.getElementById(id));
  await vi.waitFor(() => expect(odd.hasLoaded && box.hasLoaded).toBe(true));
  return { odd, box, geometry };
}

it('loads the rest of the scene and saves the shape back unchanged', async () => {
  const { odd, box, geometry } = await load();
  expect(box.getObject3D('mesh')).toBeTruthy();
  expect(odd.getObject3D('mesh')).toBeFalsy();
  const saved = window.STREET.utils.getElementData(odd);
  expect(saved.primitive).toBe('from-a-newer-build');
  expect(saved.components).toMatchObject({ geometry, position: '1 2 3' });
});

it('saves a geometry the shape is given afterwards', async () => {
  const { odd } = await load();
  odd.setAttribute('geometry', 'primitive: sphere');
  const saved = window.STREET.utils.getElementData(odd);
  expect(saved.primitive).toBe('sphere');
  expect(saved.components.geometry).toContain('sphere');
});

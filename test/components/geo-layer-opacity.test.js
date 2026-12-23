import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { elFactory } from './helpers.js';
import { translucentReferenceOpacity } from '../../src/tested/transparent-layering.js';

vi.mock('../../src/aframe-components/geo-layer-terrain-grid.js', () => ({
  terrainGridKind: {
    load: async () => ({}),
    build: () => ({
      object: new window.AFRAME.THREE.Group(),
      info: { status: 'ok' }
    })
  }
}));

beforeAll(async () => {
  window.AFRAME_ASYNC = true;
  await import('aframe');
  window.AFRAME.registerComponent('street-geo', {
    schema: { latitude: { default: 0 }, longitude: { default: 0 } }
  });
  await import('../../src/aframe-components/geo-layer.js');
  window.AFRAME.emitReady();
});

let sceneEl;
afterEach(() => sceneEl?.remove());

// Shape fills read this to repaint themselves over a translucent layer.
it('reports its opacity only while it is drawn', async () => {
  const geo = await elFactory();
  sceneEl = geo.sceneEl;
  geo.setAttribute('street-geo', { latitude: 37.79, longitude: -122.4 });
  const layer = document.createElement('a-entity');
  const built = new Promise((resolve) =>
    layer.addEventListener('geo-layer-built', resolve, { once: true })
  );
  layer.setAttribute('geo-layer', 'source: yelamu-1769; opacity: 50');
  geo.appendChild(layer);
  await built;
  const opacity = () => {
    layer.components['geo-layer']?.tick();
    return translucentReferenceOpacity();
  };
  expect(opacity()).toBe(0.5);

  layer.setAttribute('visible', false);
  expect(opacity()).toBe(1);
  layer.setAttribute('visible', true);
  geo.setAttribute('visible', false);
  expect(opacity()).toBe(1);
  geo.setAttribute('visible', true);
  expect(opacity()).toBe(0.5);

  layer.setAttribute('geo-layer', 'opacity', 0);
  expect(opacity()).toBe(1);
  layer.setAttribute('geo-layer', 'opacity', 50);
  expect(opacity()).toBe(0.5);

  layer.remove();
  expect(translucentReferenceOpacity()).toBe(1);
});

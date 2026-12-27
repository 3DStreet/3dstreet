/* global THREE */ // A-Frame's global, mirrored into the test env by test/setup.js.
/**
 * Grass on drawn shapes (#2321): blades grow inside a closed shape's outline,
 * regrow when it is edited, and componentAdd refuses a host grass cannot grow
 * on. The component runs against a stub entity here, so nothing renders.
 */
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest';
import { ComponentAddCommand } from '../../src/editor/lib/commands/ComponentAddCommand.js';

// A concave L, so a bounding-box scatter would put blades in the notch.
const L_RING = [
  [0, 0],
  [10, 0],
  [10, 4],
  [4, 4],
  [4, 10],
  [0, 10]
];
const toRing = (pairs, y = 2) =>
  pairs.map(([x, z]) => new THREE.Vector3(x, y, z));

const savedAFRAME = globalThis.AFRAME;
let definition;

beforeAll(async () => {
  globalThis.AFRAME = {
    registerComponent: (name, def) => {
      definition = def;
    },
    components: { 'street-generated-grass': {} }
  };
  await import('../../src/aframe-components/street-generated-grass.js');
});
afterAll(() => {
  globalThis.AFRAME = savedAFRAME;
});

// Child entities the component creates only need setObject3D.
let createElement;
beforeEach(() => {
  vi.useFakeTimers();
  createElement = document.createElement.bind(document);
  vi.spyOn(document, 'createElement').mockImplementation((tag) => {
    const el = createElement(tag);
    if (tag === 'a-entity') {
      el.setObject3D = (name, obj) => {
        el.grass = obj;
      };
    }
    return el;
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function makeShapeHost(ring) {
  const el = createElement('div');
  const shape = {
    ring,
    dragging: false,
    flattenRingVersion: ring ? 1 : 0,
    getFlattenRing: () => shape.ring,
    inEditGesture: () => shape.dragging
  };
  el.components = { shape };
  el.getObject3D = () => new THREE.Group();
  const rederive = (next) => {
    if (next !== undefined) {
      shape.ring = next;
      shape.flattenRingVersion++;
    }
    el.dispatchEvent(new Event('shape-geometry-changed'));
  };
  return { el, shape, rederive };
}

function grow(el, data) {
  const component = Object.create(definition);
  component.el = el;
  component.attrName = 'street-generated-grass';
  component.data = {
    density: 10,
    grassHeight: 1,
    grassWidth: 0.1,
    color: '#6aa84f',
    seed: 7,
    ...data
  };
  component.init();
  component.update({});
  return component;
}

function blades(component) {
  const mesh = component.instancedMesh;
  const m = new THREE.Matrix4();
  return Array.from({ length: mesh.count }, (_, i) => {
    mesh.getMatrixAt(i, m);
    return {
      position: new THREE.Vector3().setFromMatrixPosition(m),
      up: new THREE.Vector3().setFromMatrixColumn(m, 1).normalize()
    };
  });
}

describe('street-generated-grass on a closed shape', () => {
  it.each([
    ['clockwise', L_RING],
    ['counter-clockwise', [...L_RING].reverse()]
  ])('fills a %s outline with upright blades', (_, pairs) => {
    const component = grow(makeShapeHost(toRing(pairs)).el);
    const all = blades(component);
    expect(all).toHaveLength(640); // 64 m² at 10 per m²
    for (const { position: p, up } of all) {
      expect(p.x).toBeGreaterThanOrEqual(-1e-4);
      expect(p.z).toBeGreaterThanOrEqual(-1e-4);
      expect(p.x > 4.0001 && p.z > 4.0001).toBe(false); // the notch
      expect(p.y).toBeCloseTo(2);
      expect(up.y).toBeCloseTo(1);
    }
    expect(all.some(({ position: p }) => p.x > 6)).toBe(true);
    expect(all.some(({ position: p }) => p.z > 6)).toBe(true);
  });

  it('grows the same layout from the same seed', () => {
    const layout = () =>
      Array.from(
        grow(makeShapeHost(toRing(L_RING)).el).instancedMesh.instanceMatrix
          .array
      );
    expect(layout()).toEqual(layout());
  });

  it('grows as soon as the shape first derives its outline', () => {
    const { el, rederive } = makeShapeHost(null);
    const component = grow(el);
    expect(component.instancedMesh).toBeNull();
    rederive(toRing(L_RING));
    expect(component.instancedMesh.count).toBe(640);
  });

  it('regrows once, after the outline settles', () => {
    const { el, rederive } = makeShapeHost(toRing(L_RING));
    const component = grow(el);
    const generate = vi.spyOn(component, 'generateGrass');
    for (let i = 1; i <= 5; i++) {
      rederive(
        toRing([
          [0, 0],
          [i, 0],
          [i, 10],
          [0, 10]
        ])
      );
      vi.advanceTimersByTime(16);
    }
    expect(generate).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(generate).toHaveBeenCalledTimes(1);
    expect(component.instancedMesh.count).toBe(500);
    expect(el.children).toHaveLength(1);
  });

  it('leaves the field alone during a vertex drag', () => {
    const { el, shape, rederive } = makeShapeHost(toRing(L_RING));
    const component = grow(el);
    const before = component.instancedMesh;
    shape.dragging = true;
    rederive(toRing([...L_RING.slice(0, 5), [-5, 10]]));
    vi.runAllTimers();
    expect(component.instancedMesh).toBe(before);
    shape.dragging = false;
    rederive();
    vi.runAllTimers();
    expect(component.instancedMesh).not.toBe(before);
  });

  it('keeps the field when only the look of the shape changed', () => {
    const { el, rederive } = makeShapeHost(toRing(L_RING));
    const component = grow(el);
    const before = component.instancedMesh;
    rederive();
    vi.runAllTimers();
    expect(component.instancedMesh).toBe(before);
  });

  it('clears the field when the shape loses its interior', () => {
    const { el, rederive } = makeShapeHost(toRing(L_RING));
    const component = grow(el);
    rederive(null);
    vi.runAllTimers();
    expect(component.instancedMesh).toBeNull();
    expect(el.children).toHaveLength(0);
  });

  it('clears the field when the shape component is removed', () => {
    const { el, shape, rederive } = makeShapeHost(toRing(L_RING));
    const component = grow(el);
    rederive(toRing(L_RING, 3)); // a regrow is still pending

    delete el.components.shape;
    el.dispatchEvent(
      new CustomEvent('componentremoved', { detail: { name: 'shape' } })
    );
    vi.runAllTimers();
    expect(component.instancedMesh).toBeNull();
    expect(el.children).toHaveLength(0);

    el.components.shape = shape;
    rederive();
    expect(el.children).toHaveLength(1);
  });

  it('keeps the field when another component is removed', () => {
    const { el } = makeShapeHost(toRing(L_RING));
    grow(el);
    el.dispatchEvent(
      new CustomEvent('componentremoved', { detail: { name: 'material' } })
    );
    expect(el.children).toHaveLength(1);
  });

  it('stops listening once removed', () => {
    const { el, rederive } = makeShapeHost(toRing(L_RING));
    const component = grow(el);
    rederive(toRing(L_RING, 3));
    component.remove();
    vi.runAllTimers();
    rederive(toRing(L_RING, 4));
    expect(el.children).toHaveLength(0);
  });
});

describe('componentAdd of grass', () => {
  const add = (components, attributes = {}) =>
    ComponentAddCommand.transformLLMArgs(
      { entityId: 'host', component: 'street-generated-grass' },
      {
        entity: {
          components,
          hasAttribute: (name) => name in attributes,
          getAttribute: (name) => attributes[name] ?? null
        }
      }
    );
  const shape = (closed, pairs) => ({
    shape: {
      data: { closed },
      getVertexEls: () =>
        toRing(pairs).map((position) => ({ object3D: { position } }))
    }
  });

  it('accepts a primitive and a closed shape', () => {
    expect(add({}, { geometry: { primitive: 'circle' } }).component).toBe(
      'street-generated-grass'
    );
    expect(add(shape(true, L_RING)).component).toBe('street-generated-grass');
  });

  it('refuses an open shape', () => {
    expect(() => add(shape(false, L_RING))).toThrow(/open shape/);
    expect(() => add(shape(true, L_RING.slice(0, 2)))).toThrow(/open shape/);
  });

  it('refuses a self-crossing shape', () => {
    const bowTie = [
      [0, 0],
      [10, 10],
      [10, 0],
      [0, 10]
    ];
    expect(() => add(shape(true, bowTie))).toThrow(/crosses itself/);
  });

  it('refuses a closed shape that encloses no area', () => {
    const line = [
      [0, 0],
      [5, 0],
      [10, 0]
    ];
    expect(() => add(shape(true, line))).toThrow(/encloses no area/);
  });

  it('refuses an entity with nothing to grow on', () => {
    expect(() => add({ 'gltf-model': {} })).toThrow(/geometry component/);
  });
});

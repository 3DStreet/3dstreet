import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import pickPointOnGroundPlane, {
  pickGroundPointOrNull
} from '@/editor/lib/pick-point-on-ground-plane.js';
import { placementKindOfMixin } from '@/editor/lib/placementSurface.js';

// Real geometry and real rays: a camera looking down at an angle, and slabs
// owned by stand-in entities.

const CANVAS = {
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 200, height: 100 })
};
const UPLOADED = { 'data-asset-id': 'a', 'data-asset-owner-uid': 'u' };

let sceneEl;
let camera;

beforeEach(() => {
  sceneEl = {
    object3D: new THREE.Scene(),
    querySelectorAll: () => [],
    addEventListener: () => {},
    removeEventListener: () => {}
  };
  vi.stubGlobal('AFRAME', { scenes: [sceneEl] });
  vi.stubGlobal('STREET', {
    catalog: [
      { id: 'house', category: 'buildings' },
      { id: 'sedan', category: 'vehicles' }
    ]
  });
  camera = new THREE.PerspectiveCamera(60, 2, 0.1, 1000);
  camera.position.set(0, 20, 20);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
});

afterEach(() => vi.unstubAllGlobals());

function own(mesh, attributes) {
  const root = new THREE.Group();
  root.el = {
    hasAttribute: (name) => Object.hasOwn(attributes, name),
    getAttribute: (name) => attributes[name] ?? null
  };
  root.add(mesh);
  sceneEl.object3D.add(root);
  sceneEl.object3D.updateMatrixWorld(true);
  return root;
}

/** A level slab whose top is at `y`. */
function slab(attributes, y, { size = 40, depth = 0.05, tilt = 0 } = {}) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(size, depth, size),
    new THREE.MeshBasicMaterial()
  );
  mesh.position.y = y - depth / 2;
  mesh.rotation.x = tilt;
  return own(mesh, attributes);
}

function image(y, { opacity = 1, upright = false } = {}) {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 40),
    new THREE.MeshBasicMaterial({ transparent: true, opacity })
  );
  mesh.position.y = y;
  if (!upright) mesh.rotation.x = -Math.PI / 2;
  return own(mesh, { geometry: '', ...UPLOADED });
}

const street = (y, options) => slab({ 'street-segment': '' }, y, options);
const tiles = (y) => slab({ 'data-layer-name': 'Google 3D Tiles' }, y);

const pick = (kind) =>
  pickGroundPointOrNull({ x: 100, y: 50, canvas: CANVAS, camera, kind });

/** Where the middle of the view meets height `y`. */
const expectOnRayAt = (point, y) => {
  expect(point.x).toBeCloseTo(0, 5);
  expect(point.y).toBeCloseTo(y, 5);
  expect(point.z).toBeCloseTo(y, 5);
};

describe('where a new item is placed', () => {
  it.each([0.15, 0.3, 0.45, 0.75])(
    'is on a road at y = %s, under the cursor',
    (y) => {
      street(y);
      expectOnRayAt(pick(), y);
    }
  );

  it('is the same from the view centre, which has no canvas', () => {
    street(0.3);
    const point = pickPointOnGroundPlane({
      normalizedX: 0,
      normalizedY: 0,
      camera
    });
    expectOnRayAt(point, 0.3);
  });

  it('follows a sloped road', () => {
    street(0.5, { tilt: 0.1 });
    const point = pick();
    // On the slab's top face, which passes through its centre plus half depth.
    const normal = new THREE.Vector3(0, Math.cos(0.1), Math.sin(0.1));
    const onTop = new THREE.Vector3(0, 0.475, 0).addScaledVector(normal, 0.025);
    expect(point.clone().sub(onTop).dot(normal)).toBeCloseTo(0, 5);
  });

  it('is the y = 0 plane with nothing there', () => {
    expectOnRayAt(pick(), 0);
  });

  it('is an ordinary uploaded image lying level, though it is not locked', () => {
    street(0.15);
    image(0.4);
    expectOnRayAt(pick(), 0.4);
  });

  it('looks past a see-through or upright image', () => {
    street(0.15);
    image(0.4, { opacity: 0.5 });
    image(0.4, { upright: true });
    expectOnRayAt(pick(), 0.15);
  });

  it('is an imported model, on its top and not its side', () => {
    street(0.15);
    slab({ 'gltf-model': 'url(x)', ...UPLOADED }, 3, { size: 4, depth: 3 });
    // The middle of the view meets the box on its side (z = 2, y = 2).
    expect(pick().y).toBeCloseTo(0.15, 5);
    camera.position.set(0, 20, 1);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    expect(pick().y).toBeCloseTo(3, 5);
  });

  it('is the 3D Tiles, or the road they are draped over', () => {
    tiles(0.25);
    expectOnRayAt(pick(), 0.25);
    street(0.15);
    const point = pick();
    expect(point.y).toBeCloseTo(0.15, 5);
    expect(point.z).toBeCloseTo(0.25, 5);
  });

  it('looks past other objects, hidden surfaces and map layers', () => {
    street(0.15);
    slab({ mixin: 'sedan' }, 1.5);
    slab({ 'street-segment': '', 'data-ignore-raycaster': '' }, 2);
    street(3).visible = false;
    expectOnRayAt(pick(), 0.15);
  });

  it('never tests the triangles of a skinned vehicle, only of an import', () => {
    street(0.15);
    const skinned = (attributes) => {
      const mesh = new THREE.SkinnedMesh(
        new THREE.BoxGeometry(4, 1.5, 4),
        new THREE.MeshBasicMaterial()
      );
      mesh.raycast = vi.fn();
      own(mesh, attributes);
      return mesh.raycast;
    };
    const car = skinned({ mixin: 'sedan', 'gltf-model': 'url(x)' });
    const upload = skinned({ 'gltf-model': 'url(x)', ...UPLOADED });
    expectOnRayAt(pick(), 0.15);
    expect(car).not.toHaveBeenCalled();
    expect(upload).toHaveBeenCalled();
  });

  it('is a roof for a prop, and the ground for another building', () => {
    slab({ mixin: 'house' }, 6);
    expectOnRayAt(pick(placementKindOfMixin('sedan')), 6);
    expectOnRayAt(pick(placementKindOfMixin('house')), 0);
  });

  it('is always the y = 0 plane for a street', () => {
    street(0.15);
    tiles(0.25);
    expectOnRayAt(pick('street'), 0);
  });
});

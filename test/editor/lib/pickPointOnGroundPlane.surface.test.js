import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const surface = vi.hoisted(() => ({ pickSurfaceOrNull: vi.fn() }));

vi.mock('@/editor/lib/pickSurface.js', () => ({
  pickSurfaceOrNull: surface.pickSurfaceOrNull
}));

let pickGroundPointOrNull;
let THREE;

const canvas = {
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 200, height: 100 })
};

beforeAll(async () => {
  THREE = await import('three');
  globalThis.THREE = THREE;
  ({ pickGroundPointOrNull } = await import(
    '@/editor/lib/pick-point-on-ground-plane.js'
  ));
});

beforeEach(() => {
  surface.pickSurfaceOrNull.mockReset();
});

function cameraLookingDown() {
  const camera = new THREE.PerspectiveCamera(60, 2, 0.1, 1000);
  camera.position.set(0, 10, 0);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  return camera;
}

describe('pickGroundPointOrNull on a surface', () => {
  it('answers with the surface under the point, not the y=0 plane', () => {
    const onStreet = new THREE.Vector3(3, 0.3, -2);
    surface.pickSurfaceOrNull.mockReturnValue(onStreet);

    const point = pickGroundPointOrNull({
      normalizedX: 0,
      normalizedY: 0,
      canvas,
      camera: cameraLookingDown()
    });

    expect(point).toBe(onStreet);
    // The surface pick gets the same point in the client coordinates the
    // canvas is measured in: the middle of the canvas here.
    expect(surface.pickSurfaceOrNull).toHaveBeenCalledWith(100, 50);
  });

  it('falls back to the y=0 plane when no surface is under the point', () => {
    surface.pickSurfaceOrNull.mockReturnValue(null);

    const point = pickGroundPointOrNull({
      normalizedX: 0,
      normalizedY: 0,
      canvas,
      camera: cameraLookingDown()
    });

    expect(point).not.toBeNull();
    expect(point.y).toBeCloseTo(0, 6);
  });

  it('uses the plane when there is no canvas to pick through', () => {
    const point = pickGroundPointOrNull({
      normalizedX: 0,
      normalizedY: 0,
      camera: cameraLookingDown()
    });

    expect(surface.pickSurfaceOrNull).not.toHaveBeenCalled();
    expect(point.y).toBeCloseTo(0, 6);
  });
});

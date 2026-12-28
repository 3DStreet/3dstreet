import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { planMotion } from '@/editor/lib/shots/planMotion.js';

// #2328: a facade 20 m ahead of a camera at eye height.
let scene;
const view = {
  position: { x: 0, y: 2, z: 0 },
  rotation: { x: 0, y: 0, z: 0 },
  zoom: 50
};
const box = (size, position) => {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(...size),
    new THREE.MeshBasicMaterial()
  );
  mesh.position.set(...position);
  scene.add(mesh);
  mesh.updateMatrixWorld();
  return mesh;
};
const plan = (options) => {
  const camera = new THREE.PerspectiveCamera(50, 16 / 9);
  camera.position.set(0, 2, 0);
  camera.updateMatrixWorld();
  return planMotion(view, camera, options);
};

beforeEach(() => {
  scene = new THREE.Scene();
  vi.stubGlobal('AFRAME', { scenes: [{ object3D: scene }] });
  box([200, 60, 1], [0, 0, -20.5]);
});

describe('planMotion', () => {
  it('slides past a facade, and a car in front does not change that', () => {
    expect(plan().move).toMatch(/^slide/);
    expect(plan().distance).toBeCloseTo(20.14);
    box([3, 1.5, 1], [0, 1.6, -6]);
    expect(plan().move).toMatch(/^slide/);
    expect(plan().distance).toBeCloseTo(20.14);
  });

  it('halves a blocked move, then takes another one', () => {
    const { move } = plan();
    const x = move === 'slide-left' ? 1 : -1;
    const wall = box([0.1, 10, 0.4], [x * 1.8, 0, 0]);
    expect(plan()).toEqual({ move, distance: 10.07 });
    wall.position.x = x * 0.3;
    wall.updateMatrixWorld();
    expect(plan().move).not.toBe(move);
    expect(plan({ move })).toBe(null);
  });

  it('goes through every move with Try another', () => {
    const seen = new Set();
    let { move } = plan();
    for (let i = 0; i < 6; i++) {
      seen.add(move);
      ({ move } = plan({ after: move }));
    }
    expect(seen.size).toBe(6);
  });

  it('pushes in along an open street, ignoring what is hidden', () => {
    scene.clear();
    box([1, 60, 200], [-10, 0, -60]);
    box([1, 60, 200], [10, 0, -60]);
    box([200, 60, 1], [0, 0, -5]).visible = false;
    expect(plan()).toEqual({ move: 'push', distance: 30 });
  });
});

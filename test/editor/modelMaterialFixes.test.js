import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { fixModelMaterial } from '../../src/tested/model-material-fixes.js';

describe('fixModelMaterial', () => {
  it('turns a gold SketchUp trunk brown, once', () => {
    const bark = new THREE.MeshStandardMaterial({ name: '[Color C08]' });
    bark.color.setRGB(0.4, 0.2, 0);
    fixModelMaterial(bark);
    fixModelMaterial(bark);
    expect(bark.color.getHexString()).toBe('663300');
  });

  it('leaves the same colour under another name alone', () => {
    const paint = new THREE.MeshStandardMaterial({ name: 'Taxi' });
    paint.color.setRGB(0.4, 0.2, 0);
    fixModelMaterial(paint);
    expect(paint.color.r).toBeCloseTo(0.4);
  });

  it('takes the stand-in metalness out of leaf cards only', () => {
    const settings = { metalness: 0.5, roughness: 0.5 };
    const leaf = new THREE.MeshStandardMaterial({
      ...settings,
      map: new THREE.Texture(),
      alphaTest: 0.5,
      side: THREE.DoubleSide
    });
    const wall = new THREE.MeshStandardMaterial(settings);
    fixModelMaterial(leaf);
    fixModelMaterial(wall);
    expect(leaf.metalness).toBe(0);
    expect(wall.metalness).toBe(0.5);
  });
});

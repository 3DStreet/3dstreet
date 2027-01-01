import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { TRANSFORM_REFUSED } from '@/editor/lib/transformGuard.js';
import {
  autoScaleOnLoad,
  computeAutoScaleFactor,
  formatMeasuredSize,
  autoScaleMessage,
  MIN_PLAUSIBLE_METERS,
  MAX_PLAUSIBLE_METERS
} from '../../../src/editor/lib/asset-upload/autoScaleModel.js';

describe('computeAutoScaleFactor', () => {
  it('leaves plausibly-sized models alone', () => {
    // A 4.5m car, a 2m pedestrian, a 60m building, a 1m bollard.
    for (const size of [4.5, 2, 60, 1, 0.5, 200]) {
      expect(computeAutoScaleFactor(size)).toBe(1);
    }
  });

  it('does not touch either end of the plausible band', () => {
    expect(computeAutoScaleFactor(MIN_PLAUSIBLE_METERS)).toBe(1);
    expect(computeAutoScaleFactor(MAX_PLAUSIBLE_METERS)).toBe(1);
  });

  it('corrects a centimeter-authored model by 1/100', () => {
    // 4.5m car exported in cm measures 450 units.
    expect(computeAutoScaleFactor(450)).toBeCloseTo(0.01);
  });

  it('corrects a millimeter-authored model by 1/1000', () => {
    // 4.5m car exported in mm measures 4500 units.
    expect(computeAutoScaleFactor(4500)).toBeCloseTo(0.001);
    // 30m building exported in mm measures 30000 units.
    expect(computeAutoScaleFactor(30000)).toBeCloseTo(0.001);
  });

  it('only ever returns powers of ten', () => {
    for (const size of [301, 450, 999, 4500, 30000, 250000, 0.009, 0.0001]) {
      const factor = computeAutoScaleFactor(size);
      const exponent = Math.log10(factor);
      expect(Math.abs(exponent - Math.round(exponent))).toBeLessThan(1e-9);
    }
  });

  it('lands every over-large model back in a visible range', () => {
    for (const size of [301, 450, 999, 4500, 30000, 250000, 1e7]) {
      const corrected = size * computeAutoScaleFactor(size);
      expect(corrected).toBeGreaterThan(MIN_PLAUSIBLE_METERS);
      expect(corrected).toBeLessThan(MAX_PLAUSIBLE_METERS);
    }
  });

  it('always improves an under-sized model, never worsens it', () => {
    for (const size of [0.009, 0.0005, 1e-6]) {
      const corrected = size * computeAutoScaleFactor(size);
      expect(corrected).toBeGreaterThan(size);
      expect(corrected).toBeLessThan(MAX_PLAUSIBLE_METERS);
    }
  });

  it('scales sub-centimeter models up instead of down', () => {
    // A 4m object exported after a 0.001 scale-down measures 0.004.
    expect(4).toBeCloseTo(0.004 * computeAutoScaleFactor(0.004));
    expect(computeAutoScaleFactor(0.00004)).toBeGreaterThan(1);
  });

  it('leaves a small-but-real prop alone', () => {
    // A 4cm object is more plausibly a small prop than a kilometer-authored
    // building, so it stays put rather than being inflated to 40m.
    expect(computeAutoScaleFactor(0.04)).toBe(1);
  });

  it('never proposes a decimeter reading', () => {
    // 450 is a 4.5m object in centimeters, not a 45m object in decimeters —
    // decimeters are not a unit anything exports in, so 0.1 is never returned.
    for (const size of [301, 350, 450, 999, 4500, 45000, 1e6]) {
      expect(computeAutoScaleFactor(size)).not.toBeCloseTo(0.1);
    }
  });

  it('keeps a millimeter-authored building at building size', () => {
    // 45m building in mm measures 45000 — the centimeter reading (450m) is
    // implausible, so the millimeter one has to win.
    expect(45000 * computeAutoScaleFactor(45000)).toBeCloseTo(45);
    expect(30000 * computeAutoScaleFactor(30000)).toBeCloseTo(30);
  });

  it('returns 1 for degenerate measurements', () => {
    for (const size of [0, -5, NaN, Infinity, undefined, null]) {
      expect(computeAutoScaleFactor(size)).toBe(1);
    }
  });
});

describe('formatMeasuredSize', () => {
  it('picks a readable unit', () => {
    expect(formatMeasuredSize(4500)).toBe('4.5 km');
    expect(formatMeasuredSize(450)).toBe('450 m');
    expect(formatMeasuredSize(4.5)).toBe('4.50 m');
    expect(formatMeasuredSize(0.004)).toBe('4 mm');
    expect(formatMeasuredSize(0)).toBe('?');
  });
});

describe('autoScaleMessage', () => {
  it('describes a shrink as a fraction', () => {
    expect(autoScaleMessage(0.01, 450)).toContain('1/100');
    expect(autoScaleMessage(0.01, 450)).toContain('450 m');
  });

  it('describes a grow as a multiplier', () => {
    expect(autoScaleMessage(100, 0.004)).toContain('100×');
  });
});

describe('autoScaleOnLoad', () => {
  let execute;
  let infoMessage;

  // An entity as the editor sees it, holding a cube `size` units across.
  const addModel = (size, { id = 'model', scale = 1 } = {}) => {
    const el = document.createElement('a-entity');
    el.id = id;
    el.object3D = new THREE.Group();
    el.object3D.scale.setScalar(scale);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(size, size, size));
    el.object3D.add(mesh);
    el.getObject3D = () => (el.loaded ? mesh : undefined);
    document.body.append(el);
    return el;
  };
  const load = (el) => {
    el.loaded = true;
    el.dispatchEvent(new CustomEvent('model-loaded', { bubbles: true }));
  };

  beforeEach(() => {
    execute = vi.fn();
    infoMessage = vi.fn();
    vi.stubGlobal('THREE', THREE);
    vi.stubGlobal('AFRAME', { INSPECTOR: { execute } });
    window.STREET = { notify: { infoMessage } };
  });

  afterEach(() => {
    document.body.replaceChildren();
    delete window.STREET;
    vi.unstubAllGlobals();
  });

  it('scales an oversized model once, whatever loads after', () => {
    const el = addModel(450);
    autoScaleOnLoad('model');
    expect(execute).not.toHaveBeenCalled();
    load(el);
    load(el);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute.mock.calls[0][1]).toMatchObject({
      entity: el,
      component: 'scale',
      value: { x: 0.01, y: 0.01, z: 0.01 }
    });
    expect(infoMessage).toHaveBeenCalledTimes(1);
  });

  it('leaves a plausible model, and other entities, alone', () => {
    const el = addModel(4.5);
    const other = addModel(450, { id: 'other' });
    autoScaleOnLoad('model');
    load(other);
    load(el);
    expect(execute).not.toHaveBeenCalled();
  });

  it('follows the id when a layer move replaces the element', () => {
    addModel(450).remove();
    autoScaleOnLoad('model');
    const moved = addModel(450);
    load(moved);
    expect(execute.mock.calls[0][1].entity).toBe(moved);
  });

  it('measures the model itself when its parent is scaled', () => {
    const el = addModel(4.5);
    const parent = new THREE.Group();
    parent.scale.setScalar(1000);
    parent.add(el.object3D);
    autoScaleOnLoad('model');
    load(el);
    expect(execute).not.toHaveBeenCalled();
  });

  it('keeps a scale the user set while the model was loading', () => {
    const el = addModel(450, { scale: 0.5 });
    autoScaleOnLoad('model');
    load(el);
    expect(execute).not.toHaveBeenCalled();
  });

  it('says nothing when the change is refused', () => {
    execute.mockReturnValue(TRANSFORM_REFUSED);
    const el = addModel(450);
    autoScaleOnLoad('model');
    load(el);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(infoMessage).not.toHaveBeenCalled();
  });
});

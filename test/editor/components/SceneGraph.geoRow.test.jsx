import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent } from '@testing-library/react';
import * as THREE from 'three';
import { cloneEntity, removeEntity } from '@/editor/lib/entity.jsx';
import { copySelectedEntity } from '@/editor/lib/clipboard.js';
import {
  findRow,
  renderPanel,
  streetUtilsStub
} from './_sceneGraphHarness.jsx';

// The geospatial layer's fixed row above the scene's layers.

let sceneEl;
let geo;
let inspector;

beforeEach(() => {
  sceneEl = document.createElement('a-scene');
  sceneEl.object3D = new THREE.Scene();
  geo = document.createElement('a-entity');
  geo.id = 'reference-layers';
  geo.setAttribute('data-layer-name', 'Geospatial Layers');
  const root = document.createElement('a-entity');
  root.id = 'street-container';
  sceneEl.append(geo, root);
  document.body.append(sceneEl);
  inspector = { selectedEntity: null, selectEntity: vi.fn(), execute: vi.fn() };
  vi.stubGlobal('AFRAME', { INSPECTOR: inspector });
  vi.stubGlobal('STREET', { utils: streetUtilsStub() });
});

afterEach(() => {
  cleanup();
  sceneEl.remove();
  vi.unstubAllGlobals();
});

describe('geospatial row', () => {
  it('is there in an empty scene and selects the layer', async () => {
    await renderPanel(sceneEl);
    fireEvent.click(findRow(/Geospatial/));
    expect(inspector.selectEntity).toHaveBeenCalledWith(geo);
  });

  it('is highlighted while the layer is selected', async () => {
    await renderPanel(sceneEl, geo);
    expect(findRow(/Geospatial/).classList.contains('active')).toBe(true);
  });

  it('cannot be deleted, duplicated or copied', async () => {
    inspector.selectedEntity = geo;
    await removeEntity(geo, true);
    cloneEntity(geo);
    expect(await copySelectedEntity()).toBe(false);
    expect(inspector.execute).not.toHaveBeenCalled();
  });
});

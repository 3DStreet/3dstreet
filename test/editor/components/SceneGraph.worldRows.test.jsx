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

// The World section's fixed rows above the scene's layers.

let sceneEl;
let geo;
let environment;
let inspector;

beforeEach(() => {
  sceneEl = document.createElement('a-scene');
  sceneEl.object3D = new THREE.Scene();
  geo = document.createElement('a-entity');
  geo.id = 'reference-layers';
  geo.setAttribute('data-layer-name', 'Geospatial Layers');
  environment = document.createElement('a-entity');
  environment.id = 'environment';
  environment.setAttribute('data-layer-name', 'Saved name');
  const root = document.createElement('a-entity');
  root.id = 'street-container';
  sceneEl.append(geo, environment, root);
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

describe.each([
  ['Geospatial', () => geo],
  ['Environment', () => environment]
])('%s row', (name, getEntity) => {
  it('is there in an empty scene and selects its entity', async () => {
    await renderPanel(sceneEl);
    fireEvent.click(findRow(new RegExp(name)));
    expect(inspector.selectEntity).toHaveBeenCalledWith(getEntity());
  });

  it('is highlighted while its entity is selected', async () => {
    await renderPanel(sceneEl, getEntity());
    expect(findRow(new RegExp(name)).classList.contains('active')).toBe(true);
  });

  it('cannot be deleted, duplicated or copied', async () => {
    inspector.selectedEntity = getEntity();
    await removeEntity(getEntity(), true);
    cloneEntity(getEntity());
    expect(await copySelectedEntity()).toBe(false);
    expect(inspector.execute).not.toHaveBeenCalled();
  });
});

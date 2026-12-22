import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import * as THREE from 'three';
import Events from '@/editor/lib/Events';
import { cloneEntity, removeEntity } from '@/editor/lib/entity.jsx';
import { copySelectedEntity } from '@/editor/lib/clipboard.js';
import {
  findRow,
  renderPanel,
  settle,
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

describe('data layers under the Geospatial row', () => {
  let layer;

  beforeEach(() => {
    layer = document.createElement('a-entity');
    layer.object3D = new THREE.Group();
    layer.setAttribute('geo-layer', 'source: yelamu-1769');
    layer.setAttribute('data-layer-name', 'SF 1769');
    // The map street-geo builds is not a data layer.
    const map = document.createElement('a-entity');
    map.className = 'autocreated';
    map.setAttribute('data-layer-name', 'Google 3D Tiles');
    geo.append(map, layer);
  });

  const caret = () =>
    findRow(/Geospatial/).querySelector('.collapsespace[role="button"]');

  it('are listed when the row is expanded, without the generated map', async () => {
    await renderPanel(sceneEl);
    expect(screen.queryByText(/SF 1769/)).toBeNull();
    fireEvent.click(caret());
    expect(findRow(/SF 1769/)).toBeTruthy();
    expect(screen.queryByText(/Google 3D Tiles/)).toBeNull();
    // The caret does not also select Geospatial.
    expect(inspector.selectEntity).not.toHaveBeenCalled();
  });

  it('select and toggle visibility from their own row', async () => {
    await renderPanel(sceneEl);
    fireEvent.click(caret());
    fireEvent.click(findRow(/SF 1769/));
    expect(inspector.selectEntity).toHaveBeenCalledWith(layer);
    fireEvent.click(
      findRow(/SF 1769/).querySelector('.entityVisibilityToggle')
    );
    expect(inspector.execute).toHaveBeenCalledWith('entityupdate', {
      entity: layer,
      component: 'visible',
      value: false
    });
    expect(inspector.selectEntity).toHaveBeenCalledTimes(1);
  });

  it('appear when one is added', async () => {
    await renderPanel(sceneEl);
    act(() => Events.emit('entitycreated', layer));
    await settle();
    expect(findRow(/SF 1769/)).toBeTruthy();
  });

  it('cannot be duplicated or copied', async () => {
    inspector.selectedEntity = layer;
    cloneEntity(layer);
    expect(await copySelectedEntity()).toBe(false);
    expect(inspector.execute).not.toHaveBeenCalled();
  });
});

import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent } from '@testing-library/react';
import { IntlProvider } from 'react-intl';
import * as THREE from 'three';
import SceneGraph from '@/editor/components/scenegraph/SceneGraph.jsx';
import useStore from '@/store';
import {
  findRow,
  renderPanel,
  settle,
  streetUtilsStub
} from './_sceneGraphHarness.jsx';

// Clicking a selected row again, with the Console in the right panel.

let sceneEl;
let entities;

beforeEach(() => {
  sceneEl = document.createElement('a-scene');
  sceneEl.object3D = new THREE.Scene();
  const add = (parent, id, name) => {
    const el = document.createElement('a-entity');
    el.id = id;
    el.isEntity = true;
    el.object3D = new THREE.Group();
    el.setAttribute('data-layer-name', name);
    parent.append(el);
    return el;
  };
  const environment = add(sceneEl, 'environment', 'Environment');
  const root = add(sceneEl, 'street-container', 'Layers');
  entities = { Environment: environment, Bench: add(root, 'bench', 'Bench') };
  document.body.append(sceneEl);
  vi.stubGlobal('AFRAME', {
    INSPECTOR: { selectEntity: vi.fn(), execute: vi.fn() }
  });
  vi.stubGlobal('STREET', { utils: streetUtilsStub() });
  useStore.setState({ rightPanelTab: 'console', rightPanelVisible: true });
});

afterEach(() => {
  cleanup();
  sceneEl.remove();
  vi.unstubAllGlobals();
  useStore.setState({ rightPanelTab: 'properties', rightPanelVisible: true });
});

const tab = () => useStore.getState().rightPanelTab;

it.each(['Bench', 'Environment'])(
  '%s: a click or double-click selects, the next click shows properties',
  async (name) => {
    const { rerender } = await renderPanel(sceneEl);
    const row = () => findRow(new RegExp(name));
    fireEvent.click(row(), { detail: 1 });
    expect(tab()).toBe('console');
    // The editor answers with the selection before the second click.
    rerender(
      <IntlProvider locale="en">
        <SceneGraph scene={sceneEl} selectedEntity={entities[name]} />
      </IntlProvider>
    );
    await settle();
    fireEvent.click(row(), { detail: 2 });
    fireEvent.doubleClick(row());
    expect(tab()).toBe('console');
    fireEvent.click(row(), { detail: 1 });
    expect(tab()).toBe('properties');
  }
);

it('leaves a hidden right panel as it is', async () => {
  useStore.setState({ rightPanelVisible: false });
  await renderPanel(sceneEl, entities.Bench);
  fireEvent.click(findRow(/Bench/), { detail: 1 });
  expect(tab()).toBe('console');
  expect(useStore.getState().rightPanelVisible).toBe(false);
});

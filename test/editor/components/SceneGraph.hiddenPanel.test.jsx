import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, screen } from '@testing-library/react';
import useStore from '@/store';
import { renderPanel, streetUtilsStub } from './_sceneGraphHarness.jsx';

beforeEach(() => {
  vi.stubGlobal('STREET', { utils: streetUtilsStub() });
  vi.stubGlobal('AFRAME', { INSPECTOR: {} });
  useStore.setState({ leftPanelVisible: true, sceneTitle: 'My street' });
});

afterEach(() => {
  cleanup();
  useStore.setState({ leftPanelVisible: true, sceneTitle: null });
  vi.unstubAllGlobals();
});

it('keeps the header as it is when the left panel is hidden', async () => {
  await renderPanel(document.createElement('div'));
  const file = screen.getByText('File');
  expect(screen.queryByText('Layers')).not.toBeNull();

  act(() => useStore.getState().toggleLeftPanelVisible());
  expect(screen.queryByText('Layers')).toBeNull();
  // The same element, so an open menu or keyboard focus survives.
  expect(screen.getByText('File')).toBe(file);
  expect(screen.queryByText('My street')).not.toBeNull();
  for (const name of ['Edit', 'View', 'Help']) {
    expect(screen.queryByText(name)).not.toBeNull();
  }
});

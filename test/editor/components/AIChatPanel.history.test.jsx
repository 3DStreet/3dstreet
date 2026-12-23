import React from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen
} from '@testing-library/react';
import { IntlProvider } from 'react-intl';
import { Tooltip } from 'radix-ui';
import { afterEach, expect, it, vi } from 'vitest';
import AIChatPanel from '@/editor/components/scenegraph/AIChatPanel';
import Events from '@/editor/lib/Events';
import { History } from '@/editor/lib/history';

vi.mock('@/editor/contexts', () => ({
  useAuthContext: () => ({ currentUser: null })
}));
vi.mock('@/editor/lib/mcp/useMCPClient.js', () => ({
  useMCPClient: () => ({ status: 'disabled', transcript: [] })
}));
vi.mock('@/editor/lib/mcp/useWebMCP.js', () => ({
  useWebMCP: () => ({ status: 'disabled', transcript: [] })
}));
vi.mock('@/editor/services/aiChatProxy.js', () => ({
  createProxyChat: () => ({})
}));
vi.mock('@/editor/components/scenegraph/AIChatTools.jsx', () => ({
  default: {},
  entityTools: {}
}));

afterEach(() => {
  cleanup();
  Events.removeAllListeners('sceneplayingtoggle');
  vi.unstubAllGlobals();
});

function setupHistory() {
  const scene = document.createElement('a-scene');
  const inspector = {};
  const history = new History(inspector);
  Object.assign(inspector, {
    history,
    undo: () => history.undo(),
    redo: () => history.redo()
  });
  vi.stubGlobal('AFRAME', { INSPECTOR: inspector, scenes: [scene] });
  const edit = (name) => {
    const command = { name, execute: vi.fn(), undo: vi.fn() };
    act(() => history.execute(command));
    return command;
  };
  const openConsole = () =>
    render(
      <IntlProvider locale="en">
        <Tooltip.Provider>
          <AIChatPanel />
        </Tooltip.Provider>
      </IntlProvider>
    );
  return { history, edit, openConsole };
}

it('restores actionable undo and redo pills when the editor mounts the Console again', () => {
  const { history, edit, openConsole } = setupHistory();
  const editor = openConsole();
  const first = edit('Move bench');
  const second = edit('Add park light');
  act(() => history.undo());
  expect(screen.getByText('Move bench')).toBeVisible();
  expect(screen.getByText('Add park light')).toBeVisible();
  editor.unmount();

  openConsole();
  expect(screen.getByText('Move bench')).toBeVisible();
  expect(screen.getByText('Add park light')).toBeVisible();
  expect(history.undos).toEqual([first]);
  expect(history.redos).toEqual([second]);
  fireEvent.click(screen.getByRole('button', { name: 'Redo to here' }));
  expect(second.execute).toHaveBeenCalledTimes(2);
  expect(history.undos).toEqual([first, second]);
  expect(screen.getAllByText('Add park light')).toHaveLength(1);

  edit('Move tree');
  expect(screen.getByText('Move tree')).toBeVisible();
});

it('does not bring back entries after clearing scene history', () => {
  const { history, edit, openConsole } = setupHistory();
  const editor = openConsole();
  edit('Old scene edit');
  editor.unmount();
  history.clear();

  openConsole();
  expect(screen.queryByText('Old scene edit')).not.toBeInTheDocument();
  edit('New scene edit');
  expect(screen.getByText('New scene edit')).toBeVisible();
});

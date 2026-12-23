// @vitest-environment jsdom
/**
 * The Console keeps its session while the viewer has it unmounted (#2281):
 * Main.jsx unmounts the right panel on View / Play, but the undo history the
 * pills stand for survives.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { Tooltip } from 'radix-ui';
import { IntlProvider } from 'react-intl';

vi.mock('@/store', () => {
  const state = {
    setModal: () => {},
    setRightPanelTab: () => {},
    rightPanelTab: 'console'
  };
  const useStore = (selector) => (selector ? selector(state) : state);
  useStore.getState = () => state;
  useStore.setState = () => {};
  useStore.subscribe = () => () => {};
  return { default: useStore };
});
vi.mock('@/editor/contexts', () => ({
  useAuthContext: () => ({ currentUser: null })
}));
vi.mock('@/editor/services/aiChatProxy.js', () => ({
  createProxyChat: () => ({ sendMessage: vi.fn() })
}));
vi.mock('@/editor/components/scenegraph/AIChatTools.jsx', () => ({
  default: {},
  entityTools: { functionDeclarations: [] }
}));
vi.mock('@/editor/lib/mcp/dispatch.js', () => ({
  listMCPTools: () => [],
  getWebMCPAnnotations: () => ({}),
  callToolAsMCPContent: vi.fn(),
  handleFrame: vi.fn()
}));

import { History } from '@/editor/lib/history.js';
import { useConsoleSessionStore } from '@/editor/lib/consoleSession.js';
import AIChatPanel from '@/editor/components/scenegraph/AIChatPanel.jsx';

const command = (name) => ({
  type: 'test',
  name,
  execute: vi.fn(),
  undo: vi.fn()
});
const mount = () =>
  render(
    <IntlProvider locale="en">
      <Tooltip.Provider>
        <AIChatPanel />
      </Tooltip.Provider>
    </IntlProvider>
  );

let history;
beforeEach(() => {
  useConsoleSessionStore.setState(useConsoleSessionStore.getInitialState());
  history = new History({});
  vi.stubGlobal('AFRAME', {
    INSPECTOR: { history, undo: () => history.undo() },
    scenes: [document.createElement('div')]
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('keeps the pills through Play and Stop, and they still follow undo', () => {
  const { unmount } = mount();
  act(() => history.execute(command('Move bench')));
  expect(screen.getByText('Move bench')).toBeTruthy();

  unmount();
  mount();
  expect(screen.getByText('Move bench')).toBeTruthy();

  act(() => history.undo());
  const pills = useConsoleSessionStore
    .getState()
    .messages.filter((m) => m.type === 'commandPill');
  expect(pills).toHaveLength(1);
  expect(pills[0].undone).toBe(true);
});

it('keeps read-only mode for agents through Play and Stop', () => {
  const { unmount } = mount();
  act(() => useConsoleSessionStore.setState({ mcpReadOnly: true }));
  unmount();
  mount();
  expect(useConsoleSessionStore.getState().mcpReadOnly).toBe(true);
});

it('starts over when a scene loads while the panel is unmounted', () => {
  const { unmount } = mount();
  act(() => history.execute(command('Move bench')));
  unmount();
  history.clear();
  mount();
  expect(screen.queryByText('Move bench')).toBeNull();
});

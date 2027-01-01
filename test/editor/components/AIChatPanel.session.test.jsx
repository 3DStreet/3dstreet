// @vitest-environment jsdom
/**
 * The Console keeps its session while the viewer has it unmounted (#2281):
 * Main.jsx unmounts the right panel on View / Play, but the undo history the
 * pills stand for survives.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen
} from '@testing-library/react';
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

const messages = () => useConsoleSessionStore.getState().messages;
const say = (content) =>
  act(() =>
    useConsoleSessionStore.setState((s) => ({
      messages: [
        ...s.messages,
        { role: 'assistant', content, timestamp: new Date() }
      ]
    }))
  );

it('keeps the chat, with the pills in place between its messages', () => {
  const { unmount } = mount();
  act(() => history.execute(command('Move bench')));
  say('Done moving');
  act(() => history.execute(command('Add light')));
  unmount();
  mount();
  expect(
    messages()
      .filter((m) => m.type !== 'help')
      .map((m) => m.name || m.content)
  ).toEqual(['Move bench', 'Done moving', 'Add light']);
});

it('matches the pills to edits and undos made while unmounted', () => {
  const { unmount } = mount();
  act(() => history.execute(command('Move bench')));
  act(() => history.execute(command('Add light')));
  unmount();
  history.undo();
  history.execute(command('Edit during play'));
  history.undo();
  mount();
  expect(
    messages()
      .filter((m) => m.type === 'commandPill')
      .map((m) => [m.name, m.undone])
  ).toEqual([
    ['Move bench', false],
    ['Edit during play', true]
  ]);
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

it('scrolls to a picture once it has loaded and has its height', () => {
  const { container } = mount();
  act(() =>
    useConsoleSessionStore.setState({
      messages: [
        {
          type: 'snapshot',
          id: 'shot',
          caption: 'Pass 1/1: composite',
          imageData: 'data:image/png;base64,',
          timestamp: new Date()
        }
      ]
    })
  );
  const list = container.querySelector('[class*="chatMessages"]');
  Object.defineProperty(list, 'scrollHeight', { value: 900 });
  expect(list.scrollTop).toBe(0);
  fireEvent.load(screen.getByAltText('Pass 1/1: composite'));
  expect(list.scrollTop).toBe(900);
});

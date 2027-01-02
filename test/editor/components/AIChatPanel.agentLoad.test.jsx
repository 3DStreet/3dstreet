// @vitest-environment jsdom
/**
 * The agent's code loads on the first message. When that fails (a tab left
 * open across a deploy), the user is told and gets the message back.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor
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
  useAuthContext: () => ({ currentUser: { uid: 'u' } })
}));
vi.mock('@/editor/services/aiChatProxy.js', () => ({
  createProxyChat: () => ({ sendMessage: vi.fn() }),
  getAgentUsage: async () => ({ usage: null, models: [] })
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

vi.mock('@/editor/lib/agent/agentFlag.js', () => ({
  isConsoleAgentEnabled: () => true
}));
vi.mock('@/editor/lib/agent/consoleAgent.js', () => {
  throw new Error('chunk is gone');
});

import { useConsoleSessionStore } from '@/editor/lib/consoleSession.js';
import AIChatPanel from '@/editor/components/scenegraph/AIChatPanel.jsx';

const errorMessage = vi.fn();
beforeEach(() => {
  errorMessage.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  useConsoleSessionStore.setState(useConsoleSessionStore.getInitialState());
  vi.stubGlobal('STREET', { notify: { errorMessage } });
  vi.stubGlobal('AFRAME', {
    INSPECTOR: { history: { undos: [], redos: [] } },
    scenes: [document.createElement('div')]
  });
  render(
    <IntlProvider locale="en" onError={() => {}}>
      <Tooltip.Provider>
        <AIChatPanel />
      </Tooltip.Provider>
    </IntlProvider>
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const send = (text) => {
  const box = screen.getByRole('textbox');
  fireEvent.change(box, { target: { value: text } });
  fireEvent.keyDown(box, { key: 'Enter' });
  return box;
};

it('says so and gives the message back', async () => {
  const box = send('add a tree');
  await waitFor(() => expect(errorMessage).toHaveBeenCalledTimes(1));
  expect(console.error).toHaveBeenCalledWith(
    'Loading the Console agent failed:',
    expect.any(Error)
  );
  await waitFor(() => expect(box.value).toBe('add a tree'));
});

it('says so when /log cannot load', async () => {
  send('/log');
  await waitFor(() => expect(errorMessage).toHaveBeenCalledTimes(1));
});

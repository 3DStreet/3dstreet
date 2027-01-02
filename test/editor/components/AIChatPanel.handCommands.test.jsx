// @vitest-environment jsdom
/**
 * The Console by hand (docs/console-commands.md): autocomplete and commands
 * that work signed out and with the assistant off.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor
} from '@testing-library/react';
import { Tooltip } from 'radix-ui';
import { IntlProvider } from 'react-intl';

const mocks = vi.hoisted(() => ({
  currentUser: null,
  assist: vi.fn(),
  runLine: vi.fn(),
  runConsoleAgent: vi.fn()
}));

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
  useAuthContext: () => ({ currentUser: mocks.currentUser })
}));
vi.mock('@/editor/services/aiChatProxy.js', () => ({
  createProxyChat: () => ({ sendMessage: vi.fn() }),
  getAgentUsage: async () => null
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
vi.mock('@/editor/lib/agent/consoleAgent.js', () => ({
  runConsoleAgent: mocks.runConsoleAgent,
  stopConsoleAgent: vi.fn(),
  resetConsoleAgent: vi.fn()
}));
vi.mock('@/editor/lib/consoleCommands/index.js', () => ({
  assist: mocks.assist,
  runLine: mocks.runLine
}));

import { useConsoleSessionStore } from '@/editor/lib/consoleSession.js';
import { setAssistantOn } from '@/editor/lib/agent/assistantSwitch.js';
import AIChatPanel from '@/editor/components/scenegraph/AIChatPanel.jsx';

const SUGGESTIONS = [
  { text: '/add Tree ', label: 'Tree', kind: 'thing' },
  { text: '/undo', label: 'undo', kind: 'command', final: true }
];

beforeEach(() => {
  mocks.currentUser = null;
  mocks.assist.mockReset().mockReturnValue({
    suggestions: SUGGESTIONS,
    preview: { ready: true, text: 'Add Tree' }
  });
  mocks.runLine
    .mockReset()
    .mockResolvedValue({ ok: true, type: 'add', text: 'Added it' });
  mocks.runConsoleAgent.mockReset();
  setAssistantOn(true);
  useConsoleSessionStore.setState(useConsoleSessionStore.getInitialState());
  vi.stubGlobal('STREET', { notify: { errorMessage: vi.fn() } });
  vi.stubGlobal('AFRAME', {
    INSPECTOR: { history: { undos: [], redos: [] } },
    scenes: [document.createElement('div')]
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function open() {
  render(
    <IntlProvider locale="en" onError={() => {}}>
      <Tooltip.Provider>
        <AIChatPanel />
      </Tooltip.Provider>
    </IntlProvider>
  );
  const box = screen.getByRole('textbox');
  return {
    box,
    type: (value) => fireEvent.change(box, { target: { value } }),
    press: (key) => fireEvent.keyDown(box, { key })
  };
}

it('runs a line signed out, without a slash', async () => {
  const { box, type, press } = open();
  expect(box).toBeEnabled();
  type('add tree');
  expect(await screen.findByText('Add Tree')).toBeVisible();
  press('Enter');
  expect(box.value).toBe('');
  expect(await screen.findByText('Added it')).toBeVisible();
  expect(mocks.runLine).toHaveBeenCalledWith('add tree', { currentUser: null });
  press('ArrowUp');
  expect(box.value).toBe('/add tree');
});

it('completes with Tab, and runs a complete line picked with Enter', async () => {
  const { box, type, press } = open();
  type('/a');
  await screen.findAllByRole('option');
  press('Tab');
  expect(box.value).toBe('/add Tree ');
  press('ArrowDown');
  press('ArrowDown');
  expect(screen.getAllByRole('option')[1]).toHaveAttribute(
    'aria-selected',
    'true'
  );
  press('Enter');
  await waitFor(() =>
    expect(mocks.runLine).toHaveBeenCalledWith('/undo', expect.anything())
  );
  press('Escape');
  expect(screen.queryByRole('listbox')).toBeNull();
});

it('gives back a line that failed, with choices that run', async () => {
  mocks.runLine.mockResolvedValueOnce({
    ok: false,
    text: 'Which one?',
    choices: [{ label: 'Bench #2', input: '/delete Bench #2' }]
  });
  const { box, type, press } = open();
  type('/delete bench');
  press('Enter');
  fireEvent.click(await screen.findByRole('button', { name: 'Bench #2' }));
  await waitFor(() =>
    expect(mocks.runLine).toHaveBeenLastCalledWith(
      '/delete Bench #2',
      expect.anything()
    )
  );
  expect(box.value).toBe('');
});

it('leaves an unfinished line in the input', async () => {
  mocks.runLine.mockResolvedValueOnce({ ok: false, isIncomplete: true });
  const { box, type, press } = open();
  type('/add');
  press('Enter');
  await waitFor(() => expect(box.value).toBe('/add'));
  expect(useConsoleSessionStore.getState().messages).not.toContainEqual(
    expect.objectContaining({ type: 'handCommand' })
  );
});

it('sends plain text to the assistant only while it is on', async () => {
  mocks.currentUser = { uid: 'u' };
  const { type, press } = open();
  type('make it nice');
  expect(screen.queryByRole('listbox')).toBeNull();
  press('Enter');
  await waitFor(() => expect(mocks.runConsoleAgent).toHaveBeenCalledTimes(1));
  expect(mocks.runLine).not.toHaveBeenCalled();

  act(() => setAssistantOn(false));
  type('make it nice');
  press('Enter');
  await waitFor(() => expect(mocks.runLine).toHaveBeenCalledTimes(1));
  expect(mocks.runConsoleAgent).toHaveBeenCalledTimes(1);
});

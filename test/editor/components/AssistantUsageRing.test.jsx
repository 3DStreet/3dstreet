// @vitest-environment jsdom
/** The Console's ring of the day's assistant steps. */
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

const getAgentUsage = vi.hoisted(() => vi.fn());
vi.mock('@/editor/services/aiChatProxy.js', () => ({ getAgentUsage }));

import { useConsoleSessionStore } from '@/editor/lib/consoleSession.js';
import { AssistantUsageRing } from '@/editor/components/scenegraph/AssistantUsageRing.jsx';

const HOUR = 60 * 60 * 1000;
const usage = (used, limit = 50) => ({
  used,
  limit,
  resetAt: used ? Date.now() + HOUR : null
});
const ring = (props) => (
  <IntlProvider locale="en">
    <Tooltip.Provider>
      <AssistantUsageRing currentUser={{ uid: 'a' }} isVisible {...props} />
    </Tooltip.Provider>
  </IntlProvider>
);
const reply = (usage, models = []) => ({ usage, models });
const settle = () => act(() => vi.advanceTimersByTimeAsync(0));
const setUsage = (agentUsage) =>
  act(() => useConsoleSessionStore.setState({ agentUsage }));
const meter = () => screen.queryByRole('meter');

beforeEach(() => {
  vi.useFakeTimers();
  getAgentUsage.mockReset().mockResolvedValue(reply(usage(10)));
  useConsoleSessionStore.setState({ agentUsage: null });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('asks once the Console is open, and once only', async () => {
  const { rerender } = render(ring({ isVisible: false }));
  await settle();
  expect(getAgentUsage).not.toHaveBeenCalled();
  for (const isVisible of [true, false, true]) {
    rerender(ring({ isVisible }));
    await settle();
  }
  expect(getAgentUsage).toHaveBeenCalledTimes(1);
  expect(meter().getAttribute('aria-label')).toBe(
    '40 of 50 assistant steps left'
  );
});

it('changes colour as the steps run out, and empties when they are back', async () => {
  render(ring());
  await settle();
  const levels = [39, 40, 50, 57].map((used) => {
    setUsage(usage(used));
    return meter().dataset.level;
  });
  expect(levels).toEqual(['ok', 'low', 'used', 'used']);
  // Steps over the limit are not shown as less than none.
  expect(meter().getAttribute('aria-label')).toMatch(/^0 of 50/);
  await act(() => vi.advanceTimersByTimeAsync(HOUR + 200));
  expect(meter().getAttribute('aria-label')).toMatch(/^50 of 50/);
});

it('keeps a newer count from a reply over the first answer', async () => {
  let answer;
  getAgentUsage.mockReturnValue(new Promise((resolve) => (answer = resolve)));
  render(ring());
  setUsage(usage(12));
  answer(reply(usage(11)));
  await settle();
  expect(meter().getAttribute('aria-valuenow')).toBe('12');
});

it('asks again for a new plan, and never shows another account’s count', async () => {
  const { rerender } = render(ring());
  await settle();
  getAgentUsage.mockResolvedValue(reply(usage(10, 125)));
  rerender(ring({ currentUser: { uid: 'a', plan: 'PRO', isPro: true } }));
  await settle();
  expect(meter().getAttribute('aria-valuemax')).toBe('125');
  getAgentUsage.mockRejectedValue(new Error('offline'));
  rerender(ring({ currentUser: { uid: 'b' } }));
  await settle();
  expect(meter()).toBeNull();
});

it('says when the steps come back tomorrow, until midnight', async () => {
  // jsdom has none, and the open tooltip measures itself.
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  vi.setSystemTime(new Date(2026, 0, 1, 23, 24));
  const resetAt = new Date(2026, 0, 2, 23, 11).getTime();
  getAgentUsage.mockResolvedValue(reply({ used: 29, limit: 125, resetAt }));
  render(ring());
  await settle();
  fireEvent.focus(meter());
  expect(screen.getByRole('tooltip').textContent).toMatch(
    /Resets tomorrow at 11:11/
  );
  fireEvent.blur(meter());
  vi.setSystemTime(new Date(2026, 0, 2, 0, 5));
  fireEvent.focus(meter());
  expect(screen.getByRole('tooltip').textContent).toMatch(/Resets at 11:11/);
});

// @vitest-environment jsdom
/** Who is offered what when the day's assistant steps are used up. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { IntlProvider } from 'react-intl';

const startCheckout = vi.hoisted(() => vi.fn());
const openBillingPortal = vi.hoisted(() => vi.fn());
vi.mock('@/store', () => ({
  default: (selector) => selector({ startCheckout })
}));
vi.mock('@shared/utils/billing', () => ({ openBillingPortal }));
vi.mock('posthog-js', () => ({ default: { capture: vi.fn() } }));

import { AgentLimitCard } from '@/editor/components/scenegraph/AgentLimitCard.jsx';

const HOUR = 60 * 60 * 1000;
const onContinue = vi.fn();
const card = (limit, currentUser) => (
  <IntlProvider locale="en" onError={() => {}}>
    <AgentLimitCard
      limit={{
        membership: 'individual',
        resetAt: Date.now() + 9 * HOUR,
        ...limit
      }}
      currentUser={currentUser}
      canContinue
      onContinue={onContinue}
    />
  </IntlProvider>
);
const FREE = { tier: 'FREE', limit: 50, nextLimit: 125 };
const PRO = { tier: 'PRO', limit: 125, nextLimit: 500 };
const MAX = { tier: 'MAX', limit: 500, nextLimit: null };
const buttons = () => screen.queryAllByRole('button').map((b) => b.textContent);

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

it('offers Pro to a free user, and Continue once they have it', () => {
  const { rerender } = render(card(FREE, {}));
  expect(screen.getByText(/about 9 hours/)).toBeTruthy();
  expect(buttons()).toEqual(['Get Pro']);
  fireEvent.click(screen.getByText('Get Pro'));
  expect(startCheckout).toHaveBeenCalledWith('assistant');

  rerender(card(FREE, { plan: 'PRO', isPro: true }));
  expect(buttons()).toEqual(['Continue']);
  fireEvent.click(screen.getByText('Continue'));
  expect(onContinue).toHaveBeenCalled();
});

it('sends a Pro subscriber to billing for Max, then lets them continue', async () => {
  openBillingPortal.mockResolvedValue('https://example.com');
  render(card(PRO, { plan: 'PRO', isPro: true }));
  expect(buttons()).toEqual(['Get Max']);
  fireEvent.click(screen.getByText('Get Max'));
  expect(await screen.findByText('Continue')).toBeTruthy();
});

it('sells nothing to those who cannot buy it here', () => {
  render(card({ ...PRO, membership: 'team' }, { isPro: true }));
  expect(screen.getByText(/ask your team's owner/)).toBeTruthy();
  expect(buttons()).toEqual([]);
  cleanup();
  for (const [limit, user] of [
    [PRO, { isPro: true, isProPass: true }],
    [
      { ...PRO, membership: 'team' },
      { isPro: true, teamDomain: 'example.edu' }
    ],
    [MAX, { plan: 'MAX', isPro: true }]
  ]) {
    render(card(limit, user));
    expect(buttons()).toEqual([]);
    expect(screen.queryByText(/includes|owner/)).toBeNull();
    cleanup();
  }
});

it('lets anyone continue once the day is over', () => {
  render(card({ ...MAX, resetAt: Date.now() - 1 }, { plan: 'MAX' }));
  expect(buttons()).toEqual(['Continue']);
});

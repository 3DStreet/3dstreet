// @vitest-environment jsdom
/** The assistant's daily limit reaches Sentry: one issue per user and day. */
import { afterEach, expect, it, vi } from 'vitest';

const captureMessage = vi.hoisted(() => vi.fn());
vi.mock('@sentry/react', () => ({
  captureMessage,
  init: vi.fn(),
  addIntegration: vi.fn(),
  browserTracingIntegration: vi.fn(),
  replayIntegration: vi.fn(),
  captureConsoleIntegration: vi.fn()
}));
afterEach(() => vi.unstubAllEnvs());

it('reports a used-up day once per user and limit day', async () => {
  vi.stubEnv('SENTRY_DSN', 'https://key@example.com/1');
  await import('@/editor/instrument.js');
  window.dispatchEvent(
    new CustomEvent('assistantdailylimit', {
      detail: { uid: 'u', tier: 'FREE', membership: 'individual', resetAt: 123 }
    })
  );
  expect(captureMessage).toHaveBeenCalledWith(
    'Assistant daily limit reached (FREE)',
    {
      level: 'error',
      fingerprint: ['agent-daily-limit', 'u', '123'],
      user: { id: 'u' },
      tags: { plan: 'FREE', membership: 'individual' }
    }
  );
});

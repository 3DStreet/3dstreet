import { describe, it, expect, vi, beforeEach } from 'vitest';

const library = vi.hoisted(() => ({
  init: vi.fn(),
  capture: vi.fn(),
  register: vi.fn(),
  identify: vi.fn(),
  reset: vi.fn()
}));
vi.mock('posthog-js/dist/module.js', () => ({ default: library }));

describe('posthog shim', () => {
  let posthog;
  beforeEach(async () => {
    vi.resetModules();
    posthog = (await import('../../../src/shims/posthog.js')).default;
  });

  it('replays calls made before the library loaded, in order, after init', async () => {
    const before = Date.now();
    posthog.capture('early', { a: 1 });
    const ready = posthog.init('token', { api_host: 'x' });
    posthog.register({ locale: 'es' });
    expect(library.capture).not.toHaveBeenCalled();
    await ready;

    expect(library.init).toHaveBeenCalledWith('token', { api_host: 'x' });
    const [event, properties, options] = library.capture.mock.calls[0];
    expect([event, properties]).toEqual(['early', { a: 1 }]);
    expect(options.timestamp.getTime()).toBeGreaterThanOrEqual(before);
    const order = (fn) => fn.mock.invocationCallOrder[0];
    expect(order(library.init)).toBeLessThan(order(library.capture));
    expect(order(library.capture)).toBeLessThan(order(library.register));
  });

  it('passes calls straight through once loaded', async () => {
    await posthog.init('token', {});
    posthog.capture('late', { b: 2 }, { transport: 'sendBeacon' });
    expect(library.capture).toHaveBeenCalledWith(
      'late',
      { b: 2 },
      { transport: 'sendBeacon' }
    );
  });
});

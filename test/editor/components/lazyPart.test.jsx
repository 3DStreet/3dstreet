import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { IntlProvider } from 'react-intl';
import { lazyPart } from '../../../src/editor/components/lazyPart.jsx';

// eslint-disable-next-line react/prop-types
const Panel = ({ label }) => <p>{label}</p>;
const show = (Part) =>
  render(
    <IntlProvider locale="en">
      <Part label="hello" />
    </IntlProvider>
  );

describe('lazyPart', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    globalThis.STREET = { notify: { errorMessage: vi.fn() } };
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    delete globalThis.STREET;
  });

  it('shows the part once loaded, and at once on the next mount', async () => {
    const load = vi.fn(() => Promise.resolve(Panel));
    const Part = lazyPart('test panel', load);
    const first = show(Part);
    expect(screen.queryByText('hello')).toBeNull();
    await act(() => vi.runAllTimersAsync());
    expect(screen.getByText('hello')).toBeInTheDocument();
    first.unmount();
    show(Part);
    expect(screen.getByText('hello')).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('tries a failed download again', async () => {
    const load = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(Panel);
    show(lazyPart('test panel', load));
    await act(() => vi.runAllTimersAsync());
    expect(screen.getByText('hello')).toBeInTheDocument();
  });

  it('reports a download that keeps failing instead of throwing', async () => {
    const report = vi.spyOn(console, 'error').mockImplementation(() => {});
    show(lazyPart('test panel', () => Promise.reject(new Error('gone'))));
    await act(() => vi.runAllTimersAsync());
    expect(report).toHaveBeenCalled();
    expect(globalThis.STREET.notify.errorMessage).toHaveBeenCalledTimes(1);
  });

  it('reports the first error, not what the retries found', async () => {
    const report = vi.spyOn(console, 'error').mockImplementation(() => {});
    const cause = new TypeError('n[e] is not a function');
    const load = vi
      .fn()
      .mockRejectedValueOnce(cause)
      .mockRejectedValue(
        new ReferenceError("Cannot access 'x' before initialization")
      );
    show(lazyPart('test panel', load));
    await act(() => vi.runAllTimersAsync());
    expect(load).toHaveBeenCalledTimes(3);
    expect(report).toHaveBeenCalledWith(
      'Loading the test panel failed:',
      cause
    );
  });
});

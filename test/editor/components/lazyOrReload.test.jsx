import { Suspense } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { IntlProvider } from 'react-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lazyOrReload } from '../../../src/editor/components/modals/LoadOnOpen/lazyOrReload.jsx';

const show = (Lazy) =>
  act(async () =>
    render(
      <IntlProvider locale="en">
        <Suspense fallback={null}>
          <Lazy />
        </Suspense>
        <p>editor</p>
      </IntlProvider>
    )
  );

describe('lazyOrReload', () => {
  let errorMessage;
  beforeEach(() => {
    errorMessage = vi.fn();
    vi.stubGlobal('STREET', { notify: { errorMessage } });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('shows the loaded component', async () => {
    const close = vi.fn();
    await show(
      lazyOrReload(async () => ({ default: () => <p>window</p> }), close)
    );
    expect(screen.getByText('window')).toBeTruthy();
    expect(close).not.toHaveBeenCalled();
  });

  it('closes with a message, and spares the editor, when loading fails', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const close = vi.fn();
    const error = new TypeError("reading 'call'");
    const Lazy = lazyOrReload(() => Promise.reject(error), close);
    await show(Lazy);
    expect(screen.getByText('editor')).toBeTruthy();
    expect(close).toHaveBeenCalledTimes(1);
    expect(errorMessage.mock.calls[0][0]).toMatch(/reload/);
    expect(logged).toHaveBeenCalledWith(expect.any(String), error);

    // Opened again: told again.
    cleanup();
    await show(Lazy);
    expect(close).toHaveBeenCalledTimes(2);
  });
});

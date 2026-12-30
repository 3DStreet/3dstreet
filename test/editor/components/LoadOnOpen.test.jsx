import { act, cleanup, render, screen } from '@testing-library/react';
import { IntlProvider } from 'react-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/store', async () => {
  const { create } = await import('zustand');
  return {
    default: create((set) => ({
      modal: null,
      setModal: (modal) => set({ modal })
    }))
  };
});

import useStore from '@/store';
import { LoadOnOpen } from '../../../src/editor/components/modals/LoadOnOpen/LoadOnOpen.jsx';

// eslint-disable-next-line react/prop-types
const Skeleton = ({ onClose }) => <button onClick={onClose}>skeleton</button>;
const RealModal = () => <div>real modal</div>;

const renderHost = (load) =>
  render(
    <IntlProvider locale="en">
      <LoadOnOpen modal="scenes" load={load} skeleton={Skeleton} />
    </IntlProvider>
  );
const setModal = (modal) =>
  act(async () => useStore.getState().setModal(modal));

describe('LoadOnOpen', () => {
  let errorMessage;
  beforeEach(() => {
    errorMessage = vi.fn();
    vi.stubGlobal('STREET', { notify: { errorMessage } });
    useStore.setState({ modal: null });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('shows the skeleton at once, then the modal, and keeps it mounted', async () => {
    let finishLoading;
    const load = vi.fn(
      () => new Promise((resolve) => (finishLoading = resolve))
    );
    renderHost(load);
    expect(load).not.toHaveBeenCalled();

    await setModal('scenes');
    expect(screen.getByText('skeleton')).toBeTruthy();

    await act(async () => finishLoading(RealModal));
    expect(screen.queryByText('skeleton')).toBeNull();
    expect(screen.getByText('real modal')).toBeTruthy();

    await setModal(null);
    await setModal('scenes');
    expect(screen.getByText('real modal')).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('can be closed while the code is still loading', async () => {
    renderHost(() => new Promise(() => {}));
    await setModal('scenes');
    await act(async () => screen.getByText('skeleton').click());
    expect(useStore.getState().modal).toBeNull();
    expect(screen.queryByText('skeleton')).toBeNull();
  });

  it('closes with a message when the download fails, and retries on the next open', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const load = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(RealModal);
    renderHost(load);
    await setModal('scenes');
    expect(useStore.getState().modal).toBeNull();
    expect(errorMessage).toHaveBeenCalledTimes(1);

    await setModal('scenes');
    expect(screen.getByText('real modal')).toBeTruthy();
  });

  const renderModal = (props) =>
    render(
      <IntlProvider locale="en">
        <LoadOnOpen modal="scenes" {...props} />
      </IntlProvider>
    );

  it('shows a plain window when the code of a modal without a skeleton is slow', async () => {
    vi.useFakeTimers();
    try {
      renderModal({ load: () => new Promise(() => {}) });
      await setModal('scenes');
      expect(screen.queryByRole('status')).toBeNull();
      await act(async () => vi.advanceTimersByTime(200));
      expect(screen.getByRole('status')).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('starts afresh on each opening when it is not kept mounted', async () => {
    renderModal({ load: async () => RealModal, keepMounted: false });
    await setModal('scenes');
    expect(screen.getByText('real modal')).toBeTruthy();
    await setModal(null);
    expect(screen.queryByText('real modal')).toBeNull();
    await setModal('scenes');
    expect(screen.getByText('real modal')).toBeTruthy();
  });
});

import { act, cleanup, render, screen } from '@testing-library/react';
import { IntlProvider } from 'react-intl';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('@/store', async () => {
  const { create } = await import('zustand');
  return {
    default: create((set) => ({
      modal: null,
      setModal: (modal) => set({ modal })
    }))
  };
});

const chunk = vi.hoisted(() => Promise.withResolvers());
vi.mock(
  '../../../src/editor/components/modals/ExportModal/ExportModal.component.jsx',
  () => chunk.promise
);

import useStore from '@/store';
import { ExportModal } from '../../../src/editor/components/modals/ExportModal';

beforeEach(() => useStore.setState({ modal: null }));
afterEach(cleanup);

it('shows a dismissible loading shell while Export downloads, then shows the content on reopen', async () => {
  render(
    <IntlProvider locale="en">
      <ExportModal />
    </IntlProvider>
  );

  expect(screen.queryByRole('status')).toBeNull();
  await act(async () => useStore.getState().setModal('export'));
  expect(screen.getByText('Export Scene')).toBeTruthy();
  expect(screen.getByRole('status').textContent).toBe(
    'Loading export options…'
  );
  expect(screen.queryByText('Ready to export')).toBeNull();

  await act(async () => {
    document.dispatchEvent(new KeyboardEvent('keyup', { keyCode: 27 }));
  });
  expect(useStore.getState().modal).toBeNull();
  expect(screen.queryByText('Export Scene')).toBeNull();

  await act(async () =>
    chunk.resolve({ ExportModal: () => <div>Ready to export</div> })
  );
  expect(screen.queryByText('Ready to export')).toBeNull();
  await act(async () => useStore.getState().setModal('export'));
  expect(await screen.findByText('Ready to export')).toBeTruthy();
  expect(screen.queryByRole('status')).toBeNull();
});

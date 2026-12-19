// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { IntlProvider } from 'react-intl';

const state = vi.hoisted(() => ({}));
const convertToObject = vi.hoisted(() => vi.fn());
vi.mock('@/store', () => {
  const useStore = (selector) => selector(state);
  useStore.getState = () => state;
  return { default: useStore };
});
vi.mock('@/editor/lib/SceneUtils', () => ({ convertToObject }));
vi.mock('../../../src/editor/components/elements/Button', () => ({
  Button: ({ children, onClick, disabled }) => (
    <button onClick={onClick} disabled={disabled}>
      {children}
    </button>
  )
}));

import { SaveStatusBanner } from '../../../src/editor/components/elements/SaveStatusBanner/SaveStatusBanner.jsx';

const show = () =>
  render(
    <IntlProvider locale="en">
      <SaveStatusBanner />
    </IntlProvider>
  );

beforeEach(() => {
  Object.assign(state, {
    saveFailure: null,
    sceneSizeWarning: null,
    isSavingScene: false,
    sceneOrgId: null,
    modal: null,
    saveScene: vi.fn(),
    clearSaveStatus: vi.fn(),
    dismissSceneSizeWarning: vi.fn()
  });
});
afterEach(cleanup);

it('shows nothing while saves succeed', () => {
  show();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.queryByRole('status')).toBeNull();
});

it('offers a download and a retry after a failed save', () => {
  state.saveFailure = {
    saveAs: false,
    tooLarge: true,
    layers: [{ name: 'Big photo', bytes: 2e6 }]
  };
  show();
  expect(screen.getByRole('alert').textContent).toContain('Big photo');
  fireEvent.click(screen.getByText('Download JSON'));
  expect(convertToObject).toHaveBeenCalled();
  fireEvent.click(screen.getByText('Try again'));
  expect(state.saveScene).toHaveBeenCalledWith(false, false);
});

it('warns near the limit until dismissed', () => {
  state.sceneSizeWarning = {
    bytes: 786432,
    layers: [{ name: 'Plaza', bytes: 5e5 }]
  };
  show();
  expect(screen.getByRole('status').textContent).toContain('75%');
  fireEvent.click(screen.getByText('Dismiss'));
  expect(state.dismissSceneSizeWarning).toHaveBeenCalled();
});

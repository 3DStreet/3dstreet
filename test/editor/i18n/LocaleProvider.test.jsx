import { afterEach, expect, it } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { FormattedMessage } from 'react-intl';
import useStore from '@/store';
import { LocaleProvider } from '@/editor/i18n/LocaleProvider.jsx';

afterEach(() => {
  cleanup();
  useStore.setState({ locale: 'en' });
});

it('fetches a language when it is chosen, and goes back to English', async () => {
  useStore.setState({ locale: 'en' });
  render(
    <LocaleProvider>
      <FormattedMessage id="tutorial.menu" defaultMessage="Tutorials" />
    </LocaleProvider>
  );
  expect(screen.getByText('Tutorials')).toBeTruthy();
  act(() => useStore.setState({ locale: 'es' }));
  await screen.findByText('Tutoriales');
  act(() => useStore.setState({ locale: 'en' }));
  await screen.findByText('Tutorials');
});

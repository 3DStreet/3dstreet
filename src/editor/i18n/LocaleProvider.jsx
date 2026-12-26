import { useEffect, useState } from 'react';
import { IntlProvider } from 'react-intl';
import useStore from '@/store';
import { LOCALE_CHANGED_EVENT } from '@shared/i18n/sharedMessages';
import { getActiveLocale } from '@shared/utils/format';
import { MESSAGES, loadMessages } from './messages';
import { DEFAULT_LOCALE } from './config';

/**
 * Wraps the app in a react-intl IntlProvider driven by the `locale` value in
 * the Zustand store. The provider is always mounted (even when the i18n
 * experiment is off) so that `FormattedMessage`/`useIntl` work everywhere;
 * when the flag is off the store locale stays 'en' and the English catalog
 * (defaultMessages) is used.
 */
export function LocaleProvider({ children }) {
  const locale = useStore((state) => state.locale);
  // The shared profile menu switches language without the store
  // (changeLocale: localStorage + a broadcast); follow it here so the editor
  // re-renders in the new language. The choice is already persisted.
  useEffect(() => {
    const follow = () => {
      const next = getActiveLocale();
      if (next !== useStore.getState().locale) {
        useStore.setState({ locale: next });
      }
    };
    window.addEventListener(LOCALE_CHANGED_EVENT, follow);
    return () => window.removeEventListener(LOCALE_CHANGED_EVENT, follow);
  }, []);
  // Until a language's catalog arrives, the one showing stays (English at
  // start). It also stays if the catalog can't be fetched.
  const [shown, setShown] = useState(DEFAULT_LOCALE);
  useEffect(() => {
    let isCurrent = true;
    loadMessages(locale).then(
      () => isCurrent && setShown(locale),
      (error) => console.error('Loading the translations failed:', error)
    );
    return () => {
      isCurrent = false;
    };
  }, [locale]);

  return (
    <IntlProvider
      locale={shown}
      defaultLocale={DEFAULT_LOCALE}
      messages={MESSAGES[shown]}
      onError={handleIntlError}
    >
      {children}
    </IntlProvider>
  );
}

/**
 * Translated catalogs are intentionally partial during rollout (keys are added
 * to en.json as strings get wrapped, then translated in a later pass). Swallow
 * the noisy MISSING_TRANSLATION warning — react-intl already falls back to the
 * English defaultMessage — but surface real problems (bad ICU syntax, etc.).
 */
function handleIntlError(err) {
  if (err.code === 'MISSING_TRANSLATION') return;
  if (process.env.NODE_ENV !== 'production') {
    console.error(err);
  }
}

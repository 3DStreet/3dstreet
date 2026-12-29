import { useEffect, useState } from 'react';
import { IntlProvider } from 'react-intl';
import useStore from '@/store';
import { LOCALE_CHANGED_EVENT } from '@shared/i18n/sharedMessages';
import { getActiveLocale } from '@shared/utils/format';
import { MESSAGES, loadMessages } from './messages';
import { DEFAULT_LOCALE } from './config';

// Start on the user's language right away: it is usually here by the time the
// scene has initialized and the UI mounts.
loadMessages(useStore.getState().locale);

/**
 * Wraps the app in a react-intl IntlProvider driven by the `locale` value in
 * the Zustand store. A locale's catalog is a separate download: the UI keeps
 * the language it shows until the new one is here, and never waits to mount
 * (the first render is English if the catalog is late).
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
  const [shownLocale, setShownLocale] = useState(DEFAULT_LOCALE);
  useEffect(() => {
    let cancelled = false;
    loadMessages(locale).then(() => {
      if (!cancelled) setShownLocale(locale);
    });
    return () => {
      cancelled = true;
    };
  }, [locale]);
  // An already loaded catalog shows in this very render.
  const activeLocale = MESSAGES[locale] ? locale : shownLocale;
  // For screen readers, and for styles that fit longer languages (:lang()).
  useEffect(() => {
    document.documentElement.lang = activeLocale;
  }, [activeLocale]);

  return (
    <IntlProvider
      locale={activeLocale}
      defaultLocale={DEFAULT_LOCALE}
      messages={MESSAGES[activeLocale] || MESSAGES[DEFAULT_LOCALE]}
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

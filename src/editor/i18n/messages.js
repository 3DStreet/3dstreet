import en from './locales/en.json';

/**
 * Flat id → string message catalogs, keyed by locale code. Catalogs are
 * generated: `en.json` is produced by `npm run i18n:extract` (formatjs scans
 * the source for FormattedMessage/defineMessages defaultMessages), and the
 * translated catalogs by `npm run i18n:translate`.
 *
 * English ships in the main bundle. A translated catalog is about 100 KB, so
 * it is fetched by `loadMessages` the first time its language is used and
 * appears in MESSAGES from then on. Look MESSAGES up when a string is needed,
 * never at import, and fall back to English.
 */
const LOADERS = {
  es: () => import('./locales/es.json'),
  'pt-BR': () => import('./locales/pt-BR.json'),
  fr: () => import('./locales/fr.json')
};

/**
 * `en.json` is the extraction source of truth and stays in formatjs shape
 * ({ id: { defaultMessage, description } }) so `translate.mjs` can read the
 * source strings + descriptions. IntlProvider, however, wants flat
 * { id: string } — handing it the nested descriptors makes react-intl throw a
 * FORMAT_ERROR for every English key. Flatten to defaultMessage here (the
 * translated catalogs are already flat). Mirrors flattenEn() in translate.mjs.
 */
function flattenEn(catalog) {
  const out = {};
  for (const [id, descriptor] of Object.entries(catalog)) {
    out[id] =
      typeof descriptor === 'string' ? descriptor : descriptor.defaultMessage;
  }
  return out;
}

export const MESSAGES = {
  en: flattenEn(en)
};

/** Fetch a locale's catalog into MESSAGES. Resolves at once if it is there. */
export async function loadMessages(locale) {
  if (MESSAGES[locale] || !LOADERS[locale]) return;
  const catalog = await LOADERS[locale]();
  MESSAGES[locale] = catalog.default;
}

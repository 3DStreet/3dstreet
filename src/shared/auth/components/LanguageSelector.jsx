/**
 * LanguageSelector - collapsible language picker for the shared profile menu.
 *
 * Renders a single "Language" row showing the current language; clicking it
 * expands the supported locales as a radio-style list (the options aren't
 * shown at all times). Switches
 * language through the framework-free `changeLocale` helper (localStorage +
 * broadcast + profile mirror; the editor's LocaleProvider follows the
 * broadcast). Used inside ProfileHoverCard in every app; the surrounding shared
 * strings re-render live via useSharedMessages when the selection changes, and
 * the trigger value reflects the new language immediately.
 */
import { useState } from 'react';
import { useAuthContext } from '../../contexts';
import { SUPPORTED_LOCALES } from '../../i18n/locales';
import { useSharedLocale, useSharedMessages } from '../../i18n/sharedMessages';
import { changeLocale, changeLocaleReloads } from '../../i18n/changeLocale';
import { confirmLocaleReload } from '../../i18n/confirmLocaleReload';
import styles from './ProfileHoverCard.module.scss';
import { faLanguage } from '@fortawesome/free-solid-svg-icons';

// The translate glyph (文A in a speech bubble), as in Help > Language.
const LanguageIcon = () => (
  <svg
    width="16"
    height="16"
    viewBox={`0 0 ${faLanguage.icon[0]} ${faLanguage.icon[1]}`}
    fill="currentColor"
    aria-hidden="true"
    className={styles.languageIcon}
  >
    <path d={faLanguage.icon[4]} />
  </svg>
);

const CheckIcon = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <path
      d="M20 6L9 17l-5-5"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const ChevronIcon = ({ open }) => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    style={{
      transform: open ? 'rotate(90deg)' : 'none',
      transition: 'transform 0.15s'
    }}
  >
    <path
      d="M9 6l6 6-6 6"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const LanguageSelector = () => {
  const { currentUser } = useAuthContext();
  const locale = useSharedLocale();
  const t = useSharedMessages();
  const [expanded, setExpanded] = useState(false);

  // Endonyms are shown in their own language, never translated.
  const activeLabel =
    SUPPORTED_LOCALES.find(({ code }) => code === locale)?.label ?? '';

  // In apps that reload to apply a language change (the generator), confirm
  // first so the user doesn't lose an in-progress prompt or uploaded assets.
  // Apps that re-localize in place (Bollard Buddy) switch instantly.
  const handleSelect = async (code) => {
    if (code === locale) return;
    if (changeLocaleReloads()) {
      const confirmed = await confirmLocaleReload({
        fromLocale: locale,
        toLocale: code
      });
      if (!confirmed) return;
    }
    changeLocale(code, { uid: currentUser?.uid });
  };

  return (
    <div className={styles.languageSection}>
      <button
        type="button"
        className={styles.languageTrigger}
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
      >
        <span className={styles.languageTriggerLabel}>
          <LanguageIcon />
          {t('language')}
        </span>
        <span className={styles.languageTriggerValue}>
          {activeLabel}
          <ChevronIcon open={expanded} />
        </span>
      </button>

      {expanded && (
        <div
          className={styles.languageOptions}
          role="radiogroup"
          aria-label={t('language')}
        >
          {SUPPORTED_LOCALES.map(({ code, label }) => {
            const active = code === locale;
            return (
              <button
                key={code}
                type="button"
                role="radio"
                aria-checked={active}
                className={`${styles.languageOption} ${
                  active ? styles.languageOptionActive : ''
                }`}
                onClick={() => handleSelect(code)}
              >
                {/* Endonyms are shown in their own language, never translated. */}
                <span>{label}</span>
                {active && <CheckIcon />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default LanguageSelector;

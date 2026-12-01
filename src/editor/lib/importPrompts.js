/**
 * URL prompts shared by the Add Layer panel and the New Scene modal, on the
 * in-app dialog (#2192) instead of window.prompt — which throws in chat-app
 * in-app browsers and returned the string "null" into the #null import (#2168).
 * Each resolves to a validated URL string, or null when cancelled.
 */
import { dialog } from '@shared/dialog';
import { formatSharedMessage as t } from '@shared/i18n/sharedMessages';
import { isStreetmixURL } from '../../tested/streetmix-utils.js';

function hostOf(value) {
  try {
    return new URL(value).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
}

export function isHttpURL(value) {
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

export function isStreetplanURL(value) {
  const host = hostOf(value);
  return host === 'streetplan.net' || !!host?.endsWith('.streetplan.net');
}

export function promptStreetmixURL(
  defaultValue = 'https://streetmix.net/kfarr/3/3dstreet-demo-street'
) {
  return dialog.prompt({
    title: t('importStreetmixTitle'),
    label: t('importStreetmixLabel'),
    defaultValue,
    confirmLabel: t('dialogImport'),
    validate: (v) => isStreetmixURL(v) || t('importStreetmixInvalid')
  });
}

export function promptStreetplanURL(
  defaultValue = 'https://streetplan.net/3dstreet/89474'
) {
  return dialog.prompt({
    title: t('importStreetplanTitle'),
    label: t('importStreetplanLabel'),
    defaultValue,
    confirmLabel: t('dialogImport'),
    validate: (v) => isStreetplanURL(v) || t('importStreetplanInvalid')
  });
}

import { describe, it, expect, vi, beforeEach } from 'vitest';
import en from '../../../src/editor/i18n/locales/en.json';

describe('loadMessages', () => {
  let i18n;
  beforeEach(async () => {
    vi.resetModules();
    i18n = await import('../../../src/editor/i18n/messages.js');
  });

  it('has no translated catalog until it is asked for', async () => {
    expect(Object.keys(i18n.MESSAGES)).toEqual(['en']);
    const messages = await i18n.loadMessages('fr');
    expect(messages.fr['common.cancel']).toBe('Annuler');
    expect(Object.keys(i18n.MESSAGES)).toEqual(['en', 'fr']);
  });

  it('resolves for English and unknown locales without a download', async () => {
    expect((await i18n.loadMessages('en')).en).toEqual({});
    await expect(i18n.loadMessages('xx')).resolves.toBe(i18n.MESSAGES);
  });

  // English is not shipped as a catalog, so the source has to carry it.
  it('extracts an English text for every message', () => {
    const missing = Object.entries(en).filter(([, m]) => !m.defaultMessage);
    expect(missing).toEqual([]);
  });
});

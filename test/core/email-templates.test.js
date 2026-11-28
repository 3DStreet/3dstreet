/* global describe, it */

import assert from 'assert';
import TEMPLATES from '../../public/functions/email/templates.js';
import emailLocale from '../../public/functions/email/locale.js';

const { EMAIL_LOCALES, DEFAULT_EMAIL_LOCALE, normalizeEmailLocale } =
  emailLocale;

// Signature line per locale — every rendered body must carry exactly its own
// locale's chrome, which also catches a copy entry accidentally left in
// English (the whole-template fallback would show the en signature).
const TEAM_SIGNATURE = {
  en: 'The 3DStreet Team',
  es: 'El equipo de 3DStreet',
  'pt-BR': 'A equipe do 3DStreet',
  fr: "L'équipe 3DStreet"
};

// Every lifecycle template must accept (userName, data, locale). planTier
// exercises the one data-dependent template (postUpgradeWelcome).
const DATA = { planTier: 'MAX' };

// Status emails with no call to action.
const NO_CTA = ['passCodeRedeemed'];

describe('lifecycle email templates (localization)', function () {
  describe('locale matching (normalizeEmailLocale)', function () {
    it('passes through supported codes and defaults unknowns to en', function () {
      for (const code of EMAIL_LOCALES) {
        assert.strictEqual(normalizeEmailLocale(code), code);
      }
      assert.strictEqual(normalizeEmailLocale(undefined), 'en');
      assert.strictEqual(normalizeEmailLocale(null), 'en');
      assert.strictEqual(normalizeEmailLocale(''), 'en');
      assert.strictEqual(normalizeEmailLocale('de-DE'), 'en');
      assert.strictEqual(normalizeEmailLocale('ja'), 'en');
    });

    it('is region-insensitive, preferring pt-BR for any pt-*', function () {
      assert.strictEqual(normalizeEmailLocale('es-MX'), 'es');
      assert.strictEqual(normalizeEmailLocale('es-419'), 'es');
      assert.strictEqual(normalizeEmailLocale('pt'), 'pt-BR');
      assert.strictEqual(normalizeEmailLocale('pt-PT'), 'pt-BR');
      assert.strictEqual(normalizeEmailLocale('fr-CA'), 'fr');
      assert.strictEqual(normalizeEmailLocale('en-GB'), 'en');
    });
  });

  for (const [name, template] of Object.entries(TEMPLATES)) {
    // TEMPLATES also exports the defineTemplate factory (for the fallback
    // tests below); it isn't a lifecycle template, so skip it here.
    if (typeof template?.getSubject !== 'function') continue;
    describe(name, function () {
      for (const locale of EMAIL_LOCALES) {
        it(`renders complete, correctly-localized output in ${locale}`, function () {
          const subject = template.getSubject('Kieran', DATA, locale);
          const html = template.getHtmlBody('Kieran', DATA, locale);
          const text = template.getTextBody('Kieran', DATA, locale);

          assert.ok(subject && subject.length > 5, 'subject');
          assert.ok(html.includes('<!DOCTYPE html>'), 'html doc');
          assert.ok(html.includes(`lang="${locale}"`), 'html lang attribute');
          assert.ok(text && text.length > 50, 'text body');

          // Locale-correct chrome in both bodies.
          assert.ok(html.includes(TEAM_SIGNATURE[locale]), 'html signature');
          assert.ok(text.includes(TEAM_SIGNATURE[locale]), 'text signature');
          for (const [other, sig] of Object.entries(TEAM_SIGNATURE)) {
            if (other !== locale && sig !== TEAM_SIGNATURE[locale]) {
              assert.ok(!text.includes(sig), `no ${other} signature leak`);
            }
          }

          // Personalized greeting, and no interpolation accidents.
          assert.ok(html.includes('Kieran'), 'greeting name in html');
          for (const body of [subject, html, text]) {
            assert.ok(!body.includes('null'), 'no "null" leaked');
            assert.ok(!body.includes('undefined'), 'no "undefined" leaked');
            assert.ok(
              !body.includes('[object Object]'),
              'no object interpolation'
            );
          }

          // CTA links must survive translation with the right utm_content.
          if (NO_CTA.includes(name)) {
            assert.ok(!html.includes('utm_content=cta_button'), 'no CTA');
            return;
          }
          assert.ok(
            html.includes('https://3dstreet.app/?utm_source=email') &&
              html.includes('utm_content=cta_button'),
            'html CTA link'
          );
          assert.ok(
            text.includes('https://3dstreet.app/?utm_source=email') &&
              text.includes('utm_content=cta_link'),
            'text CTA link'
          );
        });
      }

      it('actually differs between en and each translation', function () {
        const en = template.getSubject('Kieran', DATA, 'en');
        for (const locale of EMAIL_LOCALES.filter((l) => l !== 'en')) {
          const localized = template.getSubject('Kieran', DATA, locale);
          assert.notStrictEqual(
            localized,
            en,
            `subject translated (${locale})`
          );
        }
      });

      it('falls back to English for unknown or missing locale', function () {
        const en = template.getSubject('Kieran', DATA, 'en');
        assert.strictEqual(template.getSubject('Kieran', DATA, 'tlh'), en);
        assert.strictEqual(template.getSubject('Kieran', DATA, undefined), en);
      });

      it('handles a missing display name with a neutral localized greeting', function () {
        for (const locale of EMAIL_LOCALES) {
          const html = template.getHtmlBody(null, DATA, locale);
          const text = template.getTextBody(null, DATA, locale);
          assert.ok(!html.includes('null'), `html no "null" (${locale})`);
          assert.ok(!text.includes('null'), `text no "null" (${locale})`);
        }
        assert.ok(
          template.getHtmlBody(null, DATA, 'en').includes('Hi there,'),
          'en neutral greeting'
        );
        assert.ok(
          template.getHtmlBody(null, DATA, 'es').includes('¡Hola!'),
          'es neutral greeting'
        );
      });
    });
  }

  describe('postUpgradeWelcome plan tiers', function () {
    for (const locale of EMAIL_LOCALES) {
      it(`names the purchased tier in ${locale}`, function () {
        const max = TEMPLATES.postUpgradeWelcome.getSubject(
          'K',
          { planTier: 'MAX' },
          locale
        );
        const pro = TEMPLATES.postUpgradeWelcome.getSubject(
          'K',
          { planTier: 'PRO' },
          locale
        );
        assert.ok(max.includes('Max'), 'Max in subject');
        assert.ok(pro.includes('Pro'), 'Pro in subject');
      });
    }
  });

  describe('defineTemplate fallback behavior', function () {
    const { defineTemplate } = TEMPLATES;

    it('fills a missing key from English rather than emitting "undefined"', function () {
      const tmpl = defineTemplate({
        en: {
          subject: 'EN subject',
          bodyHtml: '<p>EN body</p>',
          bodyText: 'EN body',
          ctaLabel: 'EN cta',
          footnote: null
        },
        // Partial es entry: subject/html translated, bodyText/ctaLabel omitted.
        es: {
          subject: 'ES subject',
          bodyHtml: '<p>ES body</p>',
          footnote: null
        }
      });

      const html = tmpl.getHtmlBody('Kieran', {}, 'es');
      const text = tmpl.getTextBody('Kieran', {}, 'es');
      for (const body of [html, text]) {
        assert.ok(!body.includes('undefined'), 'no "undefined" leaked');
      }
      assert.ok(html.includes('ES body'), 'present key stays translated');
      assert.ok(text.includes('EN body'), 'missing bodyText falls back to en');
      assert.strictEqual(
        tmpl.getSubject('Kieran', {}, 'es'),
        'ES subject',
        'present subject stays translated'
      );
    });

    it('labels a fallback render with the resolved lang, not the raw tag', function () {
      const tmpl = defineTemplate({
        en: {
          subject: 's',
          bodyHtml: '<p>b</p>',
          bodyText: 'b',
          ctaLabel: 'c',
          footnote: null
        }
      });
      const html = tmpl.getHtmlBody('Kieran', {}, 'tlh');
      assert.ok(html.includes('lang="en"'), 'unknown locale labeled lang="en"');
      assert.ok(!html.includes('lang="tlh"'), 'raw tag not used as lang');
    });
  });

  it('keeps the sweep template-selection markers in the en subjects', function () {
    // scheduledEmails.js dry-run output and the emulator tests key off these.
    assert.ok(
      TEMPLATES.geoTokenExhaustion
        .getSubject(null, {}, DEFAULT_EMAIL_LOCALE)
        .includes('geo tokens')
    );
    assert.ok(
      TEMPLATES.genTokenExhaustion
        .getSubject(null, {}, DEFAULT_EMAIL_LOCALE)
        .includes('AI tokens')
    );
  });

  describe('passActivated (Project Pass redemption)', function () {
    const DATA_PASS = {
      fromName: 'Prof. Smith <WSU>',
      days: 90,
      tokens: 300,
      proUntilMs: Date.UTC(2027, 0, 1)
    };

    it('names the giver, escaping it in HTML', function () {
      const t = TEMPLATES.passActivated;
      assert.strictEqual(
        t.getSubject('Ana', DATA_PASS, 'en'),
        'Prof. Smith <WSU> sent you a 3DStreet Project Pass'
      );
      const html = t.getHtmlBody('Ana', DATA_PASS, 'en');
      assert.ok(html.includes('<strong>Prof. Smith &lt;WSU&gt;</strong>'));
      assert.ok(!html.includes('<WSU>'));
      assert.ok(
        t
          .getTextBody('Ana', DATA_PASS, 'en')
          .includes('Prof. Smith <WSU> sent you')
      );
    });

    it('states the duration, end date, tokens and sign-in reminder', function () {
      const text = TEMPLATES.passActivated.getTextBody('Ana', DATA_PASS, 'en');
      assert.ok(
        text.includes('3 months of 3DStreet Pro, through January 1, 2027')
      );
      assert.ok(text.includes('plus 300 AI generation tokens'));
      assert.ok(
        text.includes('sign in at 3dstreet.app with this email address')
      );
      const es = TEMPLATES.passActivated.getTextBody('Ana', DATA_PASS, 'es');
      assert.ok(
        es.includes('3 meses de 3DStreet Pro, hasta el 1 de enero de 2027')
      );
    });

    it('omits the giver when there is no fromName', function () {
      const data = { ...DATA_PASS, fromName: null };
      for (const locale of EMAIL_LOCALES) {
        const subject = TEMPLATES.passActivated.getSubject('Ana', data, locale);
        const text = TEMPLATES.passActivated.getTextBody('Ana', data, locale);
        assert.ok(!subject.includes('WSU') && !text.includes('WSU'), locale);
        assert.ok(!/null|undefined/.test(subject + text), locale);
      }
    });
  });

  describe('orgRenewalWarning and orgInactive', function () {
    const RENEWAL = {
      orgName: 'Acme Transit <Planning>',
      plan: 'MAX',
      daysLeft: 30,
      paidThroughMs: Date.UTC(2027, 5, 1),
      autoRenew: false,
      invoiceReference: 'PO-42'
    };

    it('renders renewal warning with escaped org name, date, reference and renewal mode', function () {
      const t = TEMPLATES.orgRenewalWarning;
      assert.strictEqual(
        t.getSubject('Ana', RENEWAL, 'en'),
        "Acme Transit <Planning>'s 3DStreet team plan renews in 30 days"
      );
      const html = t.getHtmlBody('Ana', RENEWAL, 'en');
      assert.ok(
        html.includes('<strong>Acme Transit &lt;Planning&gt;</strong>')
      );
      assert.ok(!html.includes('<Planning>'));
      assert.ok(html.includes('June 1, 2027'));
      assert.ok(html.includes('PO-42'));
      assert.ok(html.includes('before your renewal date'));
      assert.ok(
        t
          .getTextBody('Ana', { ...RENEWAL, autoRenew: true }, 'en')
          .includes('renew automatically')
      );
    });

    it('renders inactive notice with date and read-only explanation', function () {
      const t = TEMPLATES.orgInactive;
      assert.strictEqual(
        t.getSubject('Ana', RENEWAL, 'en'),
        'Acme Transit <Planning> on 3DStreet is now inactive (read-only)'
      );
      const text = t.getTextBody('Ana', RENEWAL, 'en');
      assert.ok(text.includes('June 1, 2027'));
      assert.ok(text.includes('team@3dstreet.com'));
      assert.ok(text.includes('PO-42'));
    });
  });
});

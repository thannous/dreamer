import { getTranslator, loadTranslations } from '@/shared/i18n/i18n';
import de from '@/shared/i18n/locales/de';
import en from '@/shared/i18n/locales/en';
import es from '@/shared/i18n/locales/es';
import fr from '@/shared/i18n/locales/fr';
import italian from '@/shared/i18n/locales/it';
import pt from '@/shared/i18n/locales/pt';

const homeTodayKeys = [
  'home.today.dream_eyebrow',
  'home.today.dream_excerpt',
  'home.today.resources',
  'home.week.title',
  'home.week.night_empty',
  'home.discover.symbol_of_day',
  'inspiration.reading.recurring_label',
  'inspiration.reading.recurring_count',
  'inspiration.reading.recurring_none',
  'inspiration.reading.recurring_needs_analysis',
  'inspiration.reading.recap_cta',
  'home.today.loading.title',
  'home.today.loading.body',
  'home.today.draft_resume.title',
  'home.today.draft_resume.body',
  'home.today.draft_resume.cta',
  'home.today.empty.title',
  'home.today.empty.body',
  'home.today.empty.cta',
  'home.today.capture_due.title',
  'home.today.capture_due.body',
  'home.today.capture_due.cta',
  'home.today.continue_today.title',
  'home.today.continue_today.body',
  'home.today.continue_today.cta',
  'home.today.optional_deepen.title',
  'home.today.optional_deepen.body',
  'home.today.optional_deepen.cta',
  'home.today.rest.title',
  'home.today.rest.body',
  'home.today.rest.cta',
] as const;

describe('home today i18n', () => {
  const packs = { de, en, es, fr, it: italian, pt };

  it('has Accueil Aujourd’hui copy in every supported language', () => {
    for (const [language, translations] of Object.entries(packs)) {
      for (const key of homeTodayKeys) {
        expect({ language, key, value: translations[key] }).toMatchObject({
          language,
          key,
          value: expect.any(String),
        });
        expect(translations[key]).not.toBe(key);
        expect(translations[key].trim()).not.toBe('');
      }
    }
  });

  it('quotes the dream as written, dollar signs included', async () => {
    await loadTranslations('en');
    // String.replace would read "$&" as the matched placeholder and "$$" as one "$".
    expect(getTranslator('en')('home.today.dream_excerpt', { text: 'I paid $$ for $& a key' }))
      .toBe('“I paid $$ for $& a key”');
  });
});

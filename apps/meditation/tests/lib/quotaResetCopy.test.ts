import { formatQuotaResetDate, freeQuotaResetDay } from '@/lib/entitlements';
import { translate } from '@/lib/i18n';
import { SHIPPED_LANGUAGES, type AppLanguage } from '@/lib/types';

const JANUARY = freeQuotaResetDay('2026-12-31');

/** How each language words the free allowance in the remaining-sessions copy. */
const FREE_WORD: Record<AppLanguage, string> = {
  en: 'free',
  fr: 'gratuite',
  es: 'gratuita',
  de: 'kostenlose',
  it: 'gratuita',
  pt: 'gratuita',
};

/** "Plus" the offer; the French negation « Plus de séance » is not the brand. */
const PLUS_BRAND = /\bPlus\b(?! de\b)/;

describe('quota reset copy', () => {
  it('covers the six languages without leaking an ISO date', () => {
    for (const language of SHIPPED_LANGUAGES) {
      const date = formatQuotaResetDate(JANUARY, language);
      const copy = translate(language, 'paywall.reset', { date });
      const options = translate(language, 'paywall.options');

      expect(date).not.toMatch(/\d{4}-\d{2}-\d{2}/);
      expect(copy).not.toMatch(/\d{4}-\d{2}-\d{2}/);
      expect(copy).toContain(date);
      expect(options.length).toBeGreaterThan(0);
      expect(options.toLowerCase()).toMatch(/plus/);
    }
  });

  it('keeps remaining copy separate from the commercial action in every language', () => {
    for (const language of SHIPPED_LANGUAGES as readonly AppLanguage[]) {
      const remaining = translate(language, 'paywall.remaining.none');
      const action = translate(language, 'paywall.options');
      const free = FREE_WORD[language];

      // The remaining copy reports the free allowance and carries no Plus call to action...
      expect(remaining.toLowerCase()).toContain(free);
      expect(remaining).not.toMatch(PLUS_BRAND);
      expect(remaining.toLowerCase()).not.toContain(action.toLowerCase());
      // ...and the commercial action names Plus, not the free allowance.
      expect(action).toMatch(PLUS_BRAND);
      expect(action.toLowerCase()).not.toContain(free);
    }
  });
});

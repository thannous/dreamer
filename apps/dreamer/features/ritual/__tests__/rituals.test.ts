import { describe, expect, it } from '@jest/globals';

import { RITUALS } from '../rituals';
import { getTranslator, loadTranslations } from '@/shared/i18n/i18n';

describe('Inspiration rituals configuration', () => {
  it('defines one ritual per id the picker offers, each with uniquely identified steps', () => {
    // The picker and the detail screen look a ritual up by id and assume it exists.
    expect(RITUALS.map((ritual) => ritual.id).sort()).toEqual(['lucid', 'memory', 'starter']);

    for (const ritual of RITUALS) {
      expect(ritual.steps.length).toBeGreaterThan(0);

      const ids = new Set(ritual.steps.map((s) => s.id));
      expect(ids.size).toBe(ritual.steps.length);
    }
  });

  it('has translations for ritual labels and descriptions in supported languages', async () => {
    const languages: ('en' | 'fr' | 'es')[] = ['en', 'fr', 'es'];
    await Promise.all(languages.map((lang) => loadTranslations(lang)));

    for (const lang of languages) {
      const t = getTranslator(lang);

      for (const ritual of RITUALS) {
        const label = t(ritual.labelKey);
        const description = t(ritual.descriptionKey);

        expect(label).not.toBe(ritual.labelKey);
        expect(description).not.toBe(ritual.descriptionKey);

        for (const step of ritual.steps) {
          const title = t(step.titleKey);
          const body = t(step.bodyKey);

          expect(title).not.toBe(step.titleKey);
          expect(body).not.toBe(step.bodyKey);
        }
      }
    }
  });
});

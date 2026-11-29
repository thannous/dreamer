import { describe, expect, it } from '@jest/globals';

import { EMOTION_FAMILY_IDS } from '../emotions';
import { getDreamThemeLabel, getDreamTypeLabel, getEmotionFamilyLabel } from '../labels';
import { getTranslator, loadTranslations } from '@/shared/i18n/i18n';

const languages = ['en', 'fr', 'es', 'de', 'it', 'pt'] as const;

describe('getEmotionFamilyLabel', () => {
  it('[B] Given a family id When the label is resolved Then it goes through the stats.emotion.family namespace', () => {
    // THIS IS THE TEST THAT ENFORCES THE RECONCILIATION. The label map is module-private
    // (mirroring DREAM_THEME_LABEL_KEYS), so its coverage is proved through this loop
    // rather than through Object.keys: every canonical id must resolve, and it must resolve
    // under `stats.emotion.family.<id>`.
    // Revert: point any id at `stats.emotion.<id>` — that id fails by name, and the 12 x 6
    // translated strings would otherwise have gone dead silently.
    const t = (key: string) => `[[${key}]]`;

    for (const id of EMOTION_FAMILY_IDS) {
      expect(getEmotionFamilyLabel(id, t)).toBe(`[[stats.emotion.family.${id}]]`);
    }

    expect(EMOTION_FAMILY_IDS).toHaveLength(12);
  });

  it('[B] Given every family When the catalogue is loaded Then a real label resolves in all six languages', async () => {
    await Promise.all(languages.map((language) => loadTranslations(language)));

    for (const language of languages) {
      const t = getTranslator(language);

      for (const family of EMOTION_FAMILY_IDS) {
        const label = getEmotionFamilyLabel(family, t);

        expect(label).not.toBe(`stats.emotion.family.${family}`);
        expect(label).not.toBe(family);
        expect((label ?? '').trim()).not.toBe('');
      }
    }
  });

  it('[B] Given no family When the label is resolved Then it is undefined', () => {
    // Revert: drop the `if (!family)` guard — it returns '[[stats.emotion.family.undefined]]'.
    const t = (key: string) => `[[${key}]]`;

    expect(getEmotionFamilyLabel(null, t)).toBeUndefined();
    expect(getEmotionFamilyLabel(undefined, t)).toBeUndefined();
  });
});


it('localizes the server Unknown type in all supported catalogues', async () => {
  await Promise.all(languages.map((language) => loadTranslations(language)));
  for (const language of languages) {
    const label = getDreamTypeLabel('Unknown', getTranslator(language));
    expect(label).toBeTruthy();
    expect(label).not.toBe('Unknown');
    expect(label).not.toBe('dream.type.unknown');
  }
});

// The former statistics screen's catalogue test also covered these shared labels.
// Keep that coverage on the getters used by today's journal, detail and trends UI.
it('resolves every displayed dream type and theme in all supported catalogues', async () => {
  await Promise.all(languages.map((language) => loadTranslations(language)));
  const types = ['Lucid Dream', 'Recurring Dream', 'Nightmare', 'Symbolic Dream', 'Everyday Dream', 'Fantastical Dream', 'Unknown'] as const;
  const themes = ['surreal', 'mystical', 'calm', 'noir', 'luminous', 'nostalgic'] as const;

  for (const language of languages) {
    const t = getTranslator(language);
    const labels = [
      ...types.map((type) => getDreamTypeLabel(type, t)),
      ...themes.map((theme) => getDreamThemeLabel(theme, t)),
    ];
    for (const label of labels) {
      expect(label?.trim()).toBeTruthy();
      expect(label).not.toMatch(/^dream\.(type|theme)\./);
    }
  }
});

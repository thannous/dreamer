import { SUPPORTED_APP_LANGUAGES } from '@/shared/i18n/language';
import { getPaywallVariant, PLUS_PAYWALL_FEATURE_KEYS } from '@/apps/dreamer/features/paywall/variants';
import { getTranslator, loadTranslations } from '@/shared/i18n/i18n';

const variantKeys = [
  'subscription.paywall.variant.analysis_limit.title',
  'subscription.paywall.variant.analysis_limit.subtitle',
  'subscription.paywall.variant.analysis_limit.cta',
  'subscription.paywall.variant.analysis_cta.title',
  'subscription.paywall.variant.exploration_limit.title',
  'subscription.paywall.variant.exploration_limit.cta',
  'subscription.paywall.variant.chat_limit.chip',
  'subscription.paywall.variant.chat_limit.title',
  'subscription.paywall.variant.chat_limit.subtitle',
  'subscription.paywall.variant.chat_limit.cta',
  'subscription.paywall.variant.stats_profile.chip',
  'subscription.paywall.variant.stats_profile.title',
  'subscription.paywall.variant.stats_profile.subtitle',
  'subscription.paywall.variant.stats_profile.cta',
  'subscription.paywall.header.free',
  'subscription.paywall.button.primary.free',
  'subscription.paywall.comparison.plan_note',
  'subscription.paywall.comparison.free',
  'subscription.paywall.comparison.plus',
  'subscription.paywall.comparison.analysis',
  'subscription.paywall.comparison.free_analyses',
  'subscription.paywall.comparison.unlimited',
  'subscription.paywall.comparison.exchanges',
  'subscription.paywall.comparison.model',
  'subscription.paywall.comparison.more_powerful',
  'subscription.paywall.comparison.standard',
  'subscription.paywall.comparison.recording_note',
  'subscription.paywall.saved_dream.waiting',
  'subscription.paywall.saved_dream.reset',
  'subscription.paywall.button.continue_free',
  ...PLUS_PAYWALL_FEATURE_KEYS,
] as const;

const recurrencePatternByLanguage = {
  en: /repeat|recurr|coming back/i,
  fr: /revien|r[ée]p[èe]t|r[ée]curr/i,
  es: /repit|repet|recurr/i,
  de: /wiederkehr|wiederhol/i,
  it: /torn|ripet|ricorr/i,
  pt: /repit|recorr|volt/i,
} as const;

describe('paywallVariants', () => {
  it('returns moment-led copy keys for limit and exploration triggers', () => {
    expect(getPaywallVariant('analysis_limit')).toMatchObject({
      trigger: 'analysis_limit',
      headerTitleKey: 'subscription.paywall.variant.analysis_limit.title',
      primaryLabelKey: 'subscription.paywall.variant.analysis_limit.cta',
    });

    expect(getPaywallVariant('exploration_limit')).toMatchObject({
      trigger: 'exploration_limit',
      headerTitleKey: 'subscription.paywall.variant.exploration_limit.title',
      primaryLabelKey: 'subscription.paywall.variant.exploration_limit.cta',
    });

    // The end of a free chat sells the conversation, not a recap.
    expect(getPaywallVariant('chat_limit')).toMatchObject({
      trigger: 'chat_limit',
      headerTitleKey: 'subscription.paywall.variant.chat_limit.title',
      primaryLabelKey: 'subscription.paywall.variant.chat_limit.cta',
    });
  });

  it('keeps direct paywall browsing on the generic plan copy', () => {
    expect(getPaywallVariant('direct')).toMatchObject({
      trigger: 'direct',
      headerTitleKey: 'subscription.paywall.header.free',
      headerSubtitleKey: null,
      primaryLabelKey: 'subscription.paywall.button.primary.free',
    });
  });

  it('uses stats-specific copy for the dream profile gate', () => {
    expect(getPaywallVariant('stats_profile')).toMatchObject({
      trigger: 'stats_profile',
      chipKey: 'subscription.paywall.variant.stats_profile.chip',
      headerTitleKey: 'subscription.paywall.variant.stats_profile.title',
      primaryLabelKey: 'subscription.paywall.variant.stats_profile.cta',
    });
  });

  it('keeps the original source when settings and voluntary recaps open the short offer', () => {
    const { trigger: _direct, ...offer } = getPaywallVariant('direct');
    for (const trigger of ['settings', 'settings_quota', 'exploration_limit'] as const) {
      expect(getPaywallVariant(trigger, trigger === 'exploration_limit')).toEqual({ trigger, ...offer });
    }
    expect(getPaywallVariant('analysis_limit', true)).toEqual(getPaywallVariant('analysis_limit'));
  });

  it('has localized copy for the primary variant and benefit keys', async () => {
    await Promise.all(SUPPORTED_APP_LANGUAGES.map((language) => loadTranslations(language)));

    for (const language of SUPPORTED_APP_LANGUAGES) {
      const t = getTranslator(language);
      expect(t('subscription.paywall.header.free')).not.toMatch(/[¿?]/);
      expect(t('subscription.paywall.comparison.standard')).not.toBe(t('subscription.paywall.comparison.more_powerful'));
      for (const key of variantKeys) {
        expect(t(key)).not.toContain('360°');
        expect(t(key)).not.toBe(key);
      }
    }
  });

  it('[B] Given the stats_profile paywall When its copy is read Then no language still promises recurring symbols', async () => {
    // Every other assertion in this file checks key EXISTENCE only, so a half-applied copy
    // rewrite — en updated, de still promising "Symbole" — ships green here AND under the
    // key-parity test, which is about keys, not values. Recurring symbols are out of scope
    // for this phase (the spike found they do not concentrate below ~50 dreams), so the
    // paywall must stop selling them.
    // Negative half only: it is the false promise, not the missing one, that damages trust.
    // Revert: leave de.ts unrewritten — the German subtitle fails by language and key.
    await Promise.all(SUPPORTED_APP_LANGUAGES.map((language) => loadTranslations(language)));

    const promiseKeys = [
      'subscription.paywall.variant.stats_profile.title',
      'subscription.paywall.variant.stats_profile.subtitle',
    ];

    for (const language of SUPPORTED_APP_LANGUAGES) {
      const t = getTranslator(language);

      for (const key of promiseKeys) {
        expect({ language, key, value: t(key) }).toEqual({
          language,
          key,
          value: expect.not.stringMatching(/symbol|símbolo|simbol/i),
        });
      }
    }
  });

  it('[B] Given detected emotion families When the stats paywall renders Then no language promises recurrence', async () => {
    await Promise.all(SUPPORTED_APP_LANGUAGES.map((language) => loadTranslations(language)));

    const promiseKeys = [
      'subscription.paywall.variant.stats_profile.title',
      'subscription.paywall.variant.stats_profile.subtitle',
    ];

    for (const language of SUPPORTED_APP_LANGUAGES) {
      const t = getTranslator(language);

      for (const key of promiseKeys) {
        expect({ language, key, value: t(key) }).toEqual({
          language,
          key,
          value: expect.not.stringMatching(recurrencePatternByLanguage[language]),
        });
      }
    }
  });
});

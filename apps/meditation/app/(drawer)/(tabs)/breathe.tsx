import type { ImageProps } from 'expo-image';
import { useRouter } from 'expo-router';
import React from 'react';
import { View } from 'react-native';

import { RhythmTrace } from '@/components/breathe/RhythmTrace';
import { PaintedPage, PaintedRow } from '@/components/page';
import { BREATHING_PATTERNS, type BreathingPattern } from '@/content/breathing';
import { useTranslation } from '@/context/LanguageContext';
import { useTabBarInset } from '@/hooks/useTabBarInset';
import { TID } from '@/lib/testIDs';
import { useSubscription } from '@/context/SubscriptionContext';
import type { TranslationKey } from '@/lib/i18n';
import { useWorld } from '@/context/WorldContext';
import type { ThemeMode } from '@/constants/theme';

function PatternRow({
  pattern,
  appearance,
}: {
  pattern: BreathingPattern;
  appearance: ThemeMode;
}) {
  const router = useRouter();
  const { t, language } = useTranslation();
  const { gateForPattern, openPaywall } = useSubscription();
  const gate = gateForPattern(pattern.id);
  const title = t(`breathe.pattern.${pattern.id}.name` as TranslationKey);
  const hint = t(`breathe.pattern.${pattern.id}.hint` as TranslationKey);
  const timing = pattern.phases.map(({ type, seconds }) =>
    `${t(`breathe.phase.${type}`)} ${seconds.toLocaleString(language)} s`
  ).join(', ');

  return (
    <PaintedRow
      testID={pattern.id === 'calm' ? TID.Option.BreatheCalm : `option.breathe.${pattern.id}`}
      accessibilityLabel={`${title}. ${hint}. ${timing}${gate.allowed ? '' : ' · ' + t('common.plus')}`}
      title={title}
      meta={`${hint}${gate.allowed ? '' : ` · ${t('common.plus')}`}`}
      leading={<RhythmTrace pattern={pattern} appearance={appearance} compact />}
      onPress={() => {
        if (!gate.allowed) {
          openPaywall(gate.reason);
          return;
        }
        router.push(`/breathe/${pattern.id}`);
      }}
    />
  );
}

export default function BreatheTab() {
  const tabBarInset = useTabBarInset();
  const { t } = useTranslation();
  const { world } = useWorld();
  const signaturePatternId = world.personality.breathingPatternId;
  const patterns = [
    ...BREATHING_PATTERNS.filter((pattern) => pattern.id === signaturePatternId),
    ...BREATHING_PATTERNS.filter((pattern) => pattern.id !== signaturePatternId),
  ];
  return (
    <PaintedPage back={false} world={world} title={t('breathe.title')} testID={TID.Screen.Breathe}
      painting={world.artwork.trainer as ImageProps['source']} bottomInset={tabBarInset}>
      <View testID="breathe.pattern-list">
        {patterns.map((pattern) => (
          <PatternRow key={pattern.id} pattern={pattern} appearance={world.appearance} />
        ))}
      </View>
    </PaintedPage>
  );
}

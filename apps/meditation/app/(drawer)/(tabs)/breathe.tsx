import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated from 'react-native-reanimated';

import { RhythmTrace } from '@/components/breathe/RhythmTrace';
import { ArtworkGlassPanel, Rule, Text } from '@/components/ui';
import { WorldScene } from '@/components/worlds/WorldScene';
import { BREATHING_PATTERNS, type BreathingPattern } from '@/content/breathing';
import { useTranslation } from '@/context/LanguageContext';
import { DrawerButtonClearance, useTabBarInset } from '@/hooks/useTabBarInset';
import { TID } from '@/lib/testIDs';
import { useSubscription } from '@/context/SubscriptionContext';
import { usePressMotion } from '@/hooks/usePressMotion';
import type { TranslationKey } from '@/lib/i18n';
import { useCompactLayout } from '@/hooks/useCompactLayout';
import { useWorld } from '@/context/WorldContext';
import type { ThemeMode } from '@/constants/theme';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

function PatternCard({
  pattern,
  compact,
  appearance,
}: {
  pattern: BreathingPattern;
  compact: boolean;
  appearance: ThemeMode;
}) {
  const router = useRouter();
  const { fontScale, width } = useWindowDimensions();
  const stack = width / fontScale < 310;
  const { t, language } = useTranslation();
  const { gateForPattern, openPaywall } = useSubscription();
  const { style, handlePressIn, handlePressOut } = usePressMotion({ surface: 'card' });
  const gate = gateForPattern(pattern.id);
  const title = t(`breathe.pattern.${pattern.id}.name` as TranslationKey);
  const hint = t(`breathe.pattern.${pattern.id}.hint` as TranslationKey);
  const timing = pattern.phases.map(({ type, seconds }) =>
    `${t(`breathe.phase.${type}`)} ${seconds.toLocaleString(language)} s`
  ).join(', ');

  return (
    <AnimatedPressable
      testID={pattern.id === 'calm' ? TID.Option.BreatheCalm : `option.breathe.${pattern.id}`}
      accessibilityLabel={`${title}. ${hint}. ${timing}${gate.allowed ? '' : ' · ' + t('common.plus')}`}
      accessibilityRole="button"
      onPress={() => {
        if (!gate.allowed) {
          openPaywall(gate.reason);
          return;
        }
        router.push(`/breathe/${pattern.id}`);
      }}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={style}
      className="rounded-xl">
      <ArtworkGlassPanel
        appearance={appearance}
        contentStyle={compact ? styles.compactPatternContent : styles.patternContent}
        testID={`breathe.option-glass.${pattern.id}`}>
        <View className={stack ? 'gap-1' : 'flex-row items-center gap-3'}>
          <View className={stack ? 'gap-1' : 'flex-1 gap-1'}>
            <Text variant="chapter" style={compact && styles.smallTitle}>{title}</Text>
            <Text variant="bodySm">
              {hint}{gate.allowed ? '' : ` · ${t('common.plus')}`}
            </Text>
          </View>
          <RhythmTrace pattern={pattern} appearance={appearance} compact={compact && !stack} />
        </View>
      </ArtworkGlassPanel>
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  smallTitle: { fontSize: 19, lineHeight: 23 },
  compactPatternContent: {
    minHeight: 84,
    justifyContent: 'center',
    gap: 4,
    padding: 12,
  },
  patternContent: {
    minHeight: 96,
    justifyContent: 'center',
    gap: 4,
    padding: 20,
  },
});

export default function BreatheTab() {
  const tabBarInset = useTabBarInset();
  const { t } = useTranslation();
  const compact = useCompactLayout();
  const { world } = useWorld();
  const signaturePatternId = world.personality.breathingPatternId;
  const patterns = [
    ...BREATHING_PATTERNS.filter((pattern) => pattern.id === signaturePatternId),
    ...BREATHING_PATTERNS.filter((pattern) => pattern.id !== signaturePatternId),
  ];
  return (
    <WorldScene video="breathe"
      world={world}
      artwork="trainer"
      edges={['top']}
      scrimStrength={1.08}>
      <ScrollView
        testID={TID.Screen.Breathe}
        contentContainerClassName={compact ? 'gap-4 px-4 pt-3' : 'gap-6 px-gutter pt-4'}
        contentContainerStyle={{ paddingBottom: tabBarInset }}
        showsVerticalScrollIndicator={false}>
        <View className="gap-3" style={{ paddingRight: DrawerButtonClearance }}>
          <Text variant={compact ? 'h2' : 'h1'}>{t('breathe.title')}</Text>
          <Rule className="self-start" />
        </View>

        <View className={compact ? 'gap-3' : 'gap-4'} testID="breathe.pattern-list">
          {patterns.map((pattern) => (
            <PatternCard
              key={pattern.id}
              pattern={pattern}
              compact={compact}
              appearance={world.appearance}
            />
          ))}
        </View>
      </ScrollView>
    </WorldScene>
  );
}

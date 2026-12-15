import React from 'react';
import { Pressable, View } from 'react-native';

import { IconSymbol, Text } from '@/components/ui';
import { useTheme } from '@/context/ThemeContext';
import type { MeditationWorld } from '@/constants/worlds';
import { useTranslation } from '@/context/LanguageContext';
import type { TranslationKey } from '@/lib/i18n';
import type { SessionId, SessionProgress } from '@/lib/types';
import { journeyStateForWorld } from '@/lib/worldJourneys';

export const WORLD_PATH_PROGRESS_TEST_ID = 'world.path.progress';

type Props = {
  world: MeditationWorld;
  progress: Record<SessionId, SessionProgress>;
  className?: string;
  sessionId?: SessionId;
  onPress?: () => void;
};

/** The world's editorial path, deliberately separate from in-session progress. */
export function WorldPathProgress({ world, progress, className, sessionId, onPress }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const steps = world.personality.progression;
  const count = steps.filter((step) => progress[step.sessionId]?.completedCount > 0).length;
  if (onPress) {
    return (
      <View testID={WORLD_PATH_PROGRESS_TEST_ID} className={className}>
        <Pressable testID="btn.journey.open" accessibilityRole="button"
          accessibilityLabel={`${t('journey.open')}. ${t(world.nameKey)}. ${t('journey.practised', { count, total: steps.length })}`}
          onPress={onPress} className="min-h-12 flex-row items-center gap-3 py-2 active:opacity-70">
          <View className="flex-row items-center gap-1" importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden>
            {steps.map((step) => {
              const done = progress[step.sessionId]?.completedCount > 0;
              return (
                <View key={step.id} className="h-4 w-4 items-center justify-center rounded-full border"
                  style={{ borderColor: done ? colors.accent : colors.textSecondary,
                    backgroundColor: done ? colors.accent : 'transparent' }}>
                  {done ? <IconSymbol name="checkmark" size={12} color={colors.textOnAccent} /> : null}
                </View>
              );
            })}
          </View>
          <Text variant="label" className="min-w-0 flex-1">{t('journey.open')}</Text>
          <IconSymbol name="chevron.right" size={16} color={colors.accentText} />
        </Pressable>
      </View>
    );
  }
  const state = journeyStateForWorld(world.id, progress);
  const selectedIndex = world.personality.progression.findIndex((step) => step.sessionId === sessionId);
  const index = selectedIndex >= 0 ? selectedIndex : state.index;
  const current = index + 1;
  const completed = world.personality.progression.every(
    (step) => (progress[step.sessionId]?.completedCount ?? 0) > 0
  );
  const stageLabel = t(
    `world.${world.id}.progress.${world.personality.progression[index].id}` as TranslationKey
  );
  const progressLabel = t('journey.step', {
    current,
    total: world.personality.progression.length,
    stage: stageLabel,
  });

  return (
    <View
      testID={WORLD_PATH_PROGRESS_TEST_ID}
      className={`gap-2 ${className ?? ''}`}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`${t(world.nameKey)}. ${progressLabel}`}
      accessibilityValue={{ text: completed ? t('journey.complete') : progressLabel }}>
      {completed ? <Text variant="bodySm" tone="accent">{t('journey.complete')}</Text> : null}
      <Text variant="bodySm">{progressLabel}</Text>
    </View>
  );
}

import { useRouter } from 'expo-router';
import React from 'react';
import { ScrollView, View, useWindowDimensions } from 'react-native';

import { Screen } from '@/components/atmosphere/Screen';
import { GoalSanctuaryCard } from '@/components/onboarding/GoalSanctuaryCard';
import { StepDots } from '@/components/onboarding/StepDots';
import { BackLink, Button, Text } from '@/components/ui';
import { useTranslation } from '@/context/LanguageContext';
import { TID } from '@/lib/testIDs';
import { useOnboarding } from '@/context/OnboardingContext';
import type { TranslationKey } from '@/lib/i18n';
import type { PracticeGoal } from '@/lib/types';

const GOAL_ROWS: [PracticeGoal, PracticeGoal][] = [
  ['sleep', 'stress'],
  ['focus', 'anxiety'],
  ['gratitude', 'dream-prep'],
];

const GOAL_ARTWORK = {
  sleep: require('@/assets/onboarding/goals/sleep-v1.webp'),
  stress: require('@/assets/onboarding/goals/stress-v1.webp'),
  focus: require('@/assets/onboarding/goals/focus-v1.webp'),
  anxiety: require('@/assets/onboarding/goals/anxiety-v1.webp'),
  gratitude: require('@/assets/onboarding/goals/positive-v1.webp'),
  'dream-prep': require('@/assets/onboarding/goals/dreams-v1.webp'),
} satisfies Record<PracticeGoal, number>;

export default function GoalsStep() {
  const router = useRouter();
  const { t } = useTranslation();
  const { state, update } = useOnboarding();
  const { height, width, fontScale } = useWindowDimensions();
  const singleColumn = width / fontScale < 315;
  const cardHeight = singleColumn ? 108 : Math.max(104, Math.min((height - 284) / 3, 210));

  // Functional form: two quick taps must both land, not race each other.
  const toggle = (goal: PracticeGoal) =>
    update((current) => ({
      goals: current.goals.includes(goal)
        ? current.goals.filter((item) => item !== goal)
        : [...current.goals, goal],
    }));

  const renderGoal = (goal: PracticeGoal) => (
    <GoalSanctuaryCard
      key={goal}
      artwork={GOAL_ARTWORK[goal]}
      height={cardHeight}
      label={t(`onboarding.goals.${goal}` as TranslationKey)}
      selected={state.goals.includes(goal)}
      testID={goal === 'sleep' ? TID.Option.GoalSleep : `option.onboarding.goal.${goal}`}
      onPress={() => toggle(goal)}
    />
  );

  return (
    <Screen variant="subtle">
      <View testID={TID.Screen.OnboardingGoals} className="flex-1">
        <View className="flex-row items-center justify-between px-gutter pb-2 pt-2">
          <BackLink
            label={t('common.back')}
            fallbackHref="/breath-intro"
            testID={TID.Button.OnboardingBack}
          />
          <StepDots current={1} total={2} />
        </View>

        <ScrollView
          className="flex-1"
          contentContainerClassName={height < 680
            ? 'gap-2 px-4 pb-3 pt-1'
            : 'grow justify-center gap-5 px-gutter pb-5 pt-3'}
          showsVerticalScrollIndicator={false}>
          <View className="gap-2">
            <Text variant="h1">{t('onboarding.goals.title')}</Text>
            <Text variant="bodySm">{t('onboarding.goals.subtitle')}</Text>
          </View>

          <View className="gap-2">
            {singleColumn ? GOAL_ROWS.flat().map(renderGoal) : GOAL_ROWS.map((row) => (
              <View key={row[0]} className="flex-row gap-2">
                {row.map((goal) => (
                  <View key={goal} className="flex-1">{renderGoal(goal)}</View>
                ))}
              </View>
            ))}
          </View>
        </ScrollView>

        <View className="px-gutter pb-4 pt-2">
          <Button
            testID={TID.Button.OnboardingContinue}
            label={t('common.continue')}
            luminous
            disabled={state.goals.length === 0}
            onPress={() => router.push('/intention')}
          />
        </View>
      </View>
    </Screen>
  );
}

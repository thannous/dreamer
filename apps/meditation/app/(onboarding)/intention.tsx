import { useRouter } from 'expo-router';
import React, { useEffect } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { ScopedTheme } from 'uniwind';

import { NightStatusBar } from '@/components/atmosphere/NightStatusBar';
import { Screen } from '@/components/atmosphere/Screen';
import { OnboardingScrim } from '@/constants/theme';
import { DurationLunarDial } from '@/components/onboarding/DurationLunarDial';
import { StepDots } from '@/components/onboarding/StepDots';
import { BackLink, Button, Chip, Text } from '@/components/ui';
import { useTranslation } from '@/context/LanguageContext';
import { useOnboarding } from '@/context/OnboardingContext';
import { TID } from '@/lib/testIDs';
import { DAILY_INTENTIONS, type DailyIntention } from '@/lib/types';

const DEFAULT_INTENTION: DailyIntention = 10;

export default function IntentionStep() {
  const router = useRouter();
  const { t } = useTranslation();
  const { state, update } = useOnboarding();
  const { fontScale } = useWindowDimensions();
  const largeText = fontScale >= 1.5;
  const selected = state.dailyIntentionMin ?? DEFAULT_INTENTION;

  useEffect(() => {
    if (state.dailyIntentionMin === null) {
      void update({ dailyIntentionMin: DEFAULT_INTENTION });
    }
  }, [state.dailyIntentionMin, update]);

  const footer = (
    <View className="pb-4 pt-1" style={styles.footer}>
      <Button
        testID={TID.Button.OnboardingContinue}
        label={t('common.continue')}
        labelVariant="body"
        onPress={() => router.push('/reminder')}
      />
    </View>
  );

  return (
    <ScopedTheme theme="dark">
      <NightStatusBar />
      <Screen variant="subtle">
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.atmosphereVeil]} />
        <View testID={TID.Screen.OnboardingIntention} className="flex-1">
          <View className="flex-row items-center justify-between px-gutter pb-2 pt-2">
            <BackLink
              label={t('common.back')}
              fallbackHref="/experience"
              testID={TID.Button.OnboardingBack}
            />
            <StepDots current={3} total={4} />
          </View>

          <ScrollView
            className="flex-1"
            contentContainerClassName="pb-2 pt-5"
            showsVerticalScrollIndicator={false}>
            <View className="gap-3 px-gutter" style={styles.copyBlock}>
              <Text variant="h1">{t('onboarding.intention.title')}</Text>
            </View>

            <DurationLunarDial
              value={selected}
              valueLabel={t('onboarding.intention.minutes', { count: selected })}
            />

            <View className="flex-row flex-wrap justify-center gap-2 px-gutter py-3">
              {DAILY_INTENTIONS.map((minutes) => (
                <Chip
                  key={minutes}
                  testID={`option.onboarding.intention.${minutes}`}
                  label={t('onboarding.intention.minutes', { count: minutes })}
                  selected={selected === minutes}
                  onPress={() => void update({ dailyIntentionMin: minutes })}
                />
              ))}
            </View>

            {largeText ? footer : null}
          </ScrollView>

          {largeText ? null : footer}
        </View>
      </Screen>
    </ScopedTheme>
  );
}

const styles = StyleSheet.create({
  atmosphereVeil: {
    backgroundColor: OnboardingScrim.dial,
  },
  copyBlock: {
    maxWidth: 330,
  },
  footer: {
    paddingHorizontal: 20,
  },
});

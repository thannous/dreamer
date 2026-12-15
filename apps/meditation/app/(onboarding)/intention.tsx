import { useNavigation } from 'expo-router';
import React, { useRef, useState } from 'react';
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
  const rootNavigation = useNavigation<{
    getState(): object | undefined;
    reset(state: object): void;
  }>('/');
  const submitting = useRef(false);
  const [leaving, setLeaving] = useState(false);
  const { t } = useTranslation();
  const { state, update } = useOnboarding();
  const { fontScale, height, width } = useWindowDimensions();
  const largeText = fontScale >= 1.5;
  const selected = state.dailyIntentionMin ?? DEFAULT_INTENTION;

  const finish = async () => {
    if (submitting.current) return;
    submitting.current = true;
    setLeaving(true);
    // Keep the full Expo Router root state. Replacing only the last screen
    // would leave Welcome underneath Home on Android's system back.
    await update((current) => ({
      completed: true,
      dailyIntentionMin: current.dailyIntentionMin ?? DEFAULT_INTENTION,
    }));
    rootNavigation.reset({
      ...rootNavigation.getState(),
      index: 0,
      routes: [{ name: '(drawer)' }],
    });
  };

  const footer = (
    <View className="pb-4 pt-1" style={styles.footer}>
      <Button
        testID={TID.Button.OnboardingContinue}
        label={t('common.continue')}
        labelVariant="body"
        luminous
        loading={leaving}
        onPress={finish}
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
              fallbackHref="/goals"
              testID={TID.Button.OnboardingBack}
            />
            <StepDots current={2} total={2} />
          </View>

          <ScrollView
            className="flex-1"
            contentContainerClassName={height < 680
              ? 'pb-2 pt-1'
              : 'grow justify-center gap-8 pb-6 pt-5'}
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
                  compact={width < 380}
                  disabled={leaving}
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

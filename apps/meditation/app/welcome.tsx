import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ForegroundVideo, useBackgroundMotion } from '@/components/atmosphere/VideoBackground';
import { Beat } from '@/components/atmosphere/Beat';
import { GrainOverlay } from '@/components/atmosphere/GrainOverlay';
import { NightStatusBar } from '@/components/atmosphere/NightStatusBar';
import { Button, Text } from '@/components/ui';
import { Duration } from '@/constants/motion';
import { OnboardingScrim } from '@/constants/theme';
import { useTranslation } from '@/context/LanguageContext';
import { ThemeScope } from '@/context/ThemeContext';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { TID } from '@/lib/testIDs';
import { areAccountsEnabled } from '@/lib/env';

const WELCOME_PORTAL = require('@/assets/onboarding/welcome-portal.webp');

/**
 * First screen. Immersive atmosphere, one promise, one commitment.
 *
 * It settles in five beats over 1.2 s instead of landing as one block: seen
 * once per install, it is the rare screen where that budget belongs, and the
 * pace is roughly the one the app will later ask the user to breathe at.
 *
 * The sign-in link only exists when accounts are switched on: shipping a
 * sign-in button that leads nowhere is an App Store 2.1 rejection.
 *
 * The artwork is always a night scene, so the copy keeps the dark palette even
 * when the device is in light mode.
 */
export default function WelcomeScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const reducedMotion = useReducedMotion();
  const { enabled } = useBackgroundMotion();

  return (
    <ThemeScope mode="dark">
      <View className="flex-1 bg-ink">
        <NightStatusBar />
        {enabled ? <ForegroundVideo name="welcome" opacity={1} /> : null}
        <Image
          accessible={false}
          source={WELCOME_PORTAL}
          contentFit="cover"
          contentPosition="center"
          transition={reducedMotion ? 0 : Duration.slow}
          style={[StyleSheet.absoluteFill, { opacity: enabled ? 0.87 : 1 }]}
        />
        <LinearGradient
          pointerEvents="none"
          colors={[...OnboardingScrim.welcome]}
          locations={[0, 0.22, 0.66, 1]}
          style={StyleSheet.absoluteFill}
        />
        <GrainOverlay opacity={0.025} />

        <SafeAreaView style={{ flex: 1, zIndex: 1 }}>
          <View testID={TID.Screen.Welcome} className="flex-1 justify-between px-gutter pb-4 pt-10">
            <View className="gap-4">
              <Beat rank={0}>
                <Text variant="overline">{t('welcome.tagline')}</Text>
              </Beat>
              <Beat rank={1}>
                <Text variant="display">{t('welcome.title')}</Text>
              </Beat>
            </View>

            <View className="gap-6 pb-3">
              <Beat rank={2}>
                <Text variant="body">{t('welcome.subtitle')}</Text>
              </Beat>

              {/* Both buttons arrive together: the commitment is one beat, not two. */}
              <Beat rank={3} className="gap-3">
                <Button
                  testID={TID.Button.WelcomeStart}
                  label={t('welcome.cta')}
                  onPress={() => router.push('/breath-intro')}
                />
                {areAccountsEnabled() ? (
                  <Button
                    label={t('welcome.signin')}
                    variant="ghost"
                    onPress={() => router.push('/sign-in')}
                  />
                ) : null}
              </Beat>
            </View>
          </View>
        </SafeAreaView>
      </View>
    </ThemeScope>
  );
}

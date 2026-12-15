import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';

import { IconSymbol, Text } from '@/components/ui';
import { NightTheme, OnboardingScrim } from '@/constants/theme';
import { getSessionArtwork } from '@/constants/catalogArtwork';
import { useTranslation } from '@/context/LanguageContext';

export function StudioEntry({ origin = 'home' }: { origin?: 'home' | 'search' }) {
  const router = useRouter();
  const { t } = useTranslation();
  const { width, fontScale } = useWindowDimensions();
  const stacked = width / fontScale < 300;
  return (
    <View className={`w-full max-w-md self-center gap-3 ${stacked ? '' : 'flex-row'}`}>
      {(['studio', 'stories'] as const).map(route => {
        const timer = route === 'studio';
        const title = t(timer ? 'studio.timer' : 'studio.stories');
        return (
          <Pressable key={route} accessibilityRole="button" testID={`btn.${origin}.${route}.open`}
            accessibilityLabel={title} onPress={() => router.push(timer ? '/studio' : '/stories')}
            className={`overflow-hidden rounded-3xl border border-hairline active:opacity-80 ${stacked ? '' : 'flex-1'}`}>
            <Image accessible={false} source={getSessionArtwork(timer ? 'free-10' : 'story-forest')}
              style={StyleSheet.absoluteFill} />
            <View className="grow justify-between gap-5 p-4" style={{ backgroundColor: OnboardingScrim.experience }}>
              <IconSymbol name={timer ? 'clock' : 'moon.zzz'} color={NightTheme.accentText} size={22} />
              <Text variant="h3" tone="inherit" style={{ color: NightTheme.textPrimary }}>{title}</Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

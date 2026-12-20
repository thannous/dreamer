import React from 'react';
import { Text, View } from 'react-native';

import { PressableScale } from '@/shared/ui/motion';
import { FullMoonSeal } from '@/apps/dreamer/core/ui/FullMoonSeal';
import { IconSymbol } from '@/shared/ui/icon-symbol';

type Translate = (key: string, params?: Record<string, string | number>) => string;

/** The full moon letters, past the days Today offers them: the latest one, then the earlier ones listed under it. */
export function TrendsMoonLetters({ t, chevron, onOpen }: {
  t: Translate;
  chevron: string;
  onOpen: () => void;
}) {
  const open = t('trends.moon_letters.open');
  return (
    <View className="gap-5" testID="trends.section.moon_letters">
      <View className="gap-2">
        <Text accessibilityRole="header" className="font-display text-[23px] leading-[30px] text-ivory">
          {t('trends.section.moon_letters')}
        </Text>
        <Text className="text-body-sm leading-[22px] font-sans text-ivory-muted">{t('trends.moon_letters.body')}</Text>
      </View>
      <PressableScale onPress={onOpen} accessibilityRole="button" accessibilityLabel={open}
        testID="trends.moon_letters.open"
        className="min-h-[56px] flex-row items-center gap-3 rounded-[18px] border border-line bg-ink-card px-4 py-3">
        <FullMoonSeal size={28} />
        <Text className="min-w-0 flex-1 text-body font-sans-medium text-ivory">{open}</Text>
        <IconSymbol name="chevron.right" size={18} color={chevron} />
      </PressableScale>
    </View>
  );
}

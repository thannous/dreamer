import React from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';

import { IconSymbol, Text } from '@/components/ui';
import { Themes, type ThemeMode } from '@/constants/theme';
import { PROGRAM_COPY, PROGRAM_SESSIONS, type ProgramId } from '@/content/programs';
import { useTranslation } from '@/context/LanguageContext';
import type { TranslationKey } from '@/lib/i18n';

type Props = {
  id: ProgramId;
  appearance: ThemeMode;
  completed: number;
  selected: number;
  onSelect: (index: number) => void;
};

/** All seven days are reachable, including by touch at 320 dp. */
export function ProgramDays({ id, appearance, completed, selected, onSelect }: Props) {
  const { t, language } = useTranslation();
  const { width } = useWindowDimensions();
  const copy = PROGRAM_COPY[language];
  const colors = Themes[appearance];
  const days = PROGRAM_SESSIONS[id].map((sessionId, index) => {
    const current = index === selected;
    const earned = index < completed;
    const name = t(`session.${sessionId}.title` as TranslationKey);
    return (
      <Pressable
        key={sessionId}
        testID={`btn.programs.day.${index + 1}`}
        accessibilityRole="button"
        accessibilityLabel={[`${copy.day(index + 1)}. ${name}`, earned && copy.done].filter(Boolean).join('. ')}
        accessibilityState={{ selected: current }}
        className="h-12 w-12 items-center justify-center active:opacity-70"
        onPress={() => onSelect(index)}>
        <View className={`h-10 w-10 items-center justify-center rounded-full border ${current
          ? 'border-champagne bg-champagne' : earned
            ? 'border-champagne bg-ink-card' : 'border-hairline bg-ink-raised'}`}>
          {earned ? (
            <IconSymbol name="checkmark" size={20} color={current ? colors.textOnAccent : colors.accentText} />
          ) : (
            <Text variant="label" tone={current ? 'onAccent' : 'default'}>{index + 1}</Text>
          )}
        </View>
      </Pressable>
    );
  });

  return (
    <View>
      {(width < 380 ? [days.slice(0, 4), days.slice(4)] : [days]).map((row, i) => (
        <View key={i} className="self-center flex-row items-center">
          <View className="absolute left-6 right-6 h-px bg-hairline" />
          {row}
        </View>
      ))}
    </View>
  );
}

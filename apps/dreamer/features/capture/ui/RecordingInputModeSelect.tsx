import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { IconSymbol } from '@/shared/ui/icon-symbol';
import { journalAppearance } from '@/apps/dreamer/features/journal/ui/journalAppearance';
import { useTheme } from '@/shared/design/ThemeContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { Fonts } from '@/shared/design/theme';
import { TID } from '@/shared/platform/testIDs';
import type { RecordingInputModePreference } from '@/apps/dreamer/core/types';

interface RecordingInputModeSelectProps {
  value: RecordingInputModePreference;
  disabled?: boolean;
  onChange: (value: RecordingInputModePreference) => void | Promise<void>;
}

export function RecordingInputModeSelect({
  value,
  disabled = false,
  onChange,
}: RecordingInputModeSelectProps) {
  const { mode, ambience } = useTheme();
  const { fontScale } = useWindowDimensions();
  const controlFontScale = Math.min(1.3, Math.max(1, fontScale));
  const { t } = useTranslation();
  const ink = journalAppearance(mode, ambience);
  const options = useMemo(
    () => [
      {
        value: 'text' as const,
        label: t('recording.preference.text'),
        icon: 'pencil' as const,
        testID: TID.Button.InputModeText,
      },
      {
        value: 'voice' as const,
        label: t('recording.preference.voice'),
        icon: 'mic' as const,
        testID: TID.Button.InputModeVoice,
      },
    ],
    [t]
  );

  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={t('recording.preference.label')}
      accessibilityHint={t('recording.onboarding.preference.settings_hint')}
      style={[styles.wrap, { opacity: disabled ? 0.65 : 1 }]}
      testID={TID.Button.InputModeSelect}
    >
      {options.map((option) => {
        const isSelected = option.value === value;
        const color = isSelected ? ink.accent : ink.secondary;
        return (
          <Pressable
            key={option.value}
            onPress={() => {
              if (!isSelected) {
                void onChange(option.value);
              }
            }}
            disabled={disabled}
            style={[styles.option, { borderBottomColor: isSelected ? ink.accent : 'transparent' }]}
            accessibilityRole="tab"
            accessibilityState={{ selected: isSelected, disabled }}
            accessibilityLabel={option.label}
            testID={option.testID}
          >
            <IconSymbol name={option.icon} size={17} color={color} />
            <Text
              key={fontScale}
              allowFontScaling={false}
              style={[
                styles.optionText,
                { fontSize: 16 * controlFontScale, lineHeight: 22 * controlFontScale, color,
                  fontFamily: isSelected ? Fonts.outfit.medium : Fonts.outfit.regular },
              ]}
              testID={TID.Text.RecordingInputMode(option.value)}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
    maxWidth: 336,
    alignSelf: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 24,
    zIndex: 20,
  },
  option: {
    flexShrink: 1,
    minHeight: 44,
    borderBottomWidth: 2,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  optionText: {
    flexShrink: 1,
    textAlign: 'center',
  },
});

import React, { useMemo } from 'react';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { useTheme } from '@/shared/design/ThemeContext';
import { Fonts } from '@/shared/design/theme';
import { TypeScale } from '@/shared/design/typeScale';
import { PressableScale } from '@/shared/ui/motion';
import { useTranslation } from '@/shared/i18n/useTranslation';

type ReplyChoicesProps = {
  choices: string[];
  onChoose: (choice: string) => void;
  disabled?: boolean;
  /** The reading column's width on a wide window, so the choices line up with the reply. */
  maxWidth?: number;
};

/** A tap offers this name to the composer, ready to put into the writer's own words. */
export function ReplyChoices({ choices, onChoose, disabled = false, maxWidth }: ReplyChoicesProps) {
  const { t } = useTranslation();
  const { colors, mode } = useTheme();
  const noctalia = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);
  const column: ViewStyle | undefined = maxWidth ? { width: '100%', maxWidth, marginHorizontal: 'auto' } : undefined;
  if (choices.length === 0) return null;
  return (
    <View style={[styles.row, column]} testID="chat.replyChoices">
      {choices.map((choice) => (
        <PressableScale
          key={choice}
          onPress={() => onChoose(choice)}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={choice}
          accessibilityHint={t('dream_chat.draft.hint')}
          accessibilityState={{ disabled }}
          style={[styles.chip, {
            borderColor: noctalia.accent.base,
            backgroundColor: noctalia.surface.raised,
            opacity: disabled ? 0.5 : 1,
          }]}
        >
          <Text style={[styles.label, { color: noctalia.accent.text }]}>{choice}</Text>
        </PressableScale>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, marginBottom: 16 },
  chip: { minHeight: 44, justifyContent: 'center', borderRadius: 22, borderWidth: 1, paddingHorizontal: 16 },
  label: { fontFamily: Fonts.outfit.medium, fontSize: TypeScale.bodySm.fontSize, lineHeight: 20 },
});

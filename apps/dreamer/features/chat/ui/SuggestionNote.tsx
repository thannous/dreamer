import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { Fonts } from '@/shared/design/theme';
import { useTheme } from '@/shared/design/ThemeContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import type { ChatSuggestion } from '../suggestions';

/** A margin note above the field. A writer's own draft always has priority. */
export function SuggestionNote({ suggestion, conflict, canAppend, onAppend, onDismiss }: {
  suggestion: ChatSuggestion;
  conflict: boolean;
  canAppend: boolean;
  onAppend: () => void;
  onDismiss: () => void;
}) {
  const { t } = useTranslation();
  const { colors, mode } = useTheme();
  const tokens = getNoctaliaDesignTokens(colors, mode);
  const note = conflict
    ? canAppend ? suggestion.text.trim() : t('dream_chat.draft.full')
    : t(suggestion.reply ? 'dream_chat.draft.answer' : 'dream_chat.draft.edit');
  const spoken = suggestion.synthesis ? `${t('dream_chat.exploration360.synthesis.display')}. ${note}` : note;
  return (
    <View testID="chat.suggestion" style={[styles.note, { backgroundColor: tokens.surface.raised, borderColor: tokens.surface.border }]}>
      <IconSymbol name="pencil" size={16} color={tokens.accent.text} />
      <View style={styles.copy}>
        <Text accessibilityLiveRegion="polite" accessibilityLabel={spoken} numberOfLines={conflict && canAppend ? 2 : undefined}
          style={[styles.words, { color: tokens.text.primary }]}>{note}</Text>
        {conflict && canAppend ? (
          <Pressable testID="chat.suggestion.append" accessibilityRole="button"
            accessibilityHint={note} onPress={onAppend} style={styles.append}>
            <Text style={[styles.action, { color: tokens.accent.text }]}>{t('dream_chat.draft.append')}</Text>
          </Pressable>
        ) : null}
      </View>
      <Pressable testID="chat.suggestion.dismiss" onPress={onDismiss} accessibilityRole="button"
        accessibilityLabel={t(conflict ? 'dream_chat.draft.keep' : 'dream_chat.draft.clear')} style={styles.close}>
        <IconSymbol name="xmark" size={16} color={tokens.text.secondary} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  note: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16, gap: 10, borderWidth: 1, borderRadius: 18 },
  copy: { flex: 1, paddingVertical: 6 },
  words: { fontFamily: Fonts.lora.regularItalic, fontSize: 15, lineHeight: 21 },
  action: { fontFamily: Fonts.outfit.bold, fontSize: 15, lineHeight: 20 },
  append: { minHeight: 44, justifyContent: 'center' },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});

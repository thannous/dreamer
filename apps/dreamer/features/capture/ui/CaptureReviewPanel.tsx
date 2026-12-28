import { JournalSeparator } from '@/apps/dreamer/features/journal/ui/JournalSeparator';
import React, { useMemo } from 'react';
import { parseCaptureEditableDraft } from '@/apps/dreamer/features/capture/draft/editableDraft';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { RecordingTextInput } from './RecordingTextInput';
import { getCaptureMeasure } from './captureLayout';
import { isTabletWindow } from '@/shared/design/layout';
import { useContentWindow } from '@/shared/design/ContentWindowContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { useTheme } from '@/shared/design/ThemeContext';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';

export function CaptureReviewPanel({ text, source, disabled, onChange, onExit }: {
  text: string; source: string; disabled: boolean; onChange: (text: string) => void; onExit: () => void;
}) {
  const { t } = useTranslation();
  const { colors, mode } = useTheme();
  const theme = getNoctaliaDesignTokens(colors, mode);
  const { width, height } = useContentWindow();
  const measure = getCaptureMeasure(width, height);
  // A tablet has room for the whole account: the writing area takes what the panel leaves it.
  const roomy = isTabletWindow(width, height);
  const answers = useMemo(() => parseCaptureEditableDraft(source).sections
    .filter(section => section.question && section.text.trim()), [source]);
  return <View testID="capture-review-panel" style={[styles.column, { maxWidth: measure }, roomy && styles.filling]}>
    <View style={styles.header}>
      <Text accessibilityRole="header" style={[styles.title, { color: theme.text.primary }]}>{t('recording.conversation.ready')}</Text>
      <Pressable onPress={onExit} disabled={disabled} accessibilityRole="button"
        accessibilityLabel={t('recording.review.exit')} style={styles.close} testID="capture-review-exit">
        <IconSymbol name="xmark" size={23} color={theme.text.primary} />
      </Pressable>
    </View>
    <Text style={[styles.body, { color: theme.text.secondary }]}>{t('recording.review.hint')}</Text>
    <RecordingTextInput value={text} onChange={onChange} disabled={disabled} limitDreamLength expanded={roomy}
      voiceSupported={false} autoFocus={false} onSwitchToVoice={() => {}}
      inputTestID="capture-review-text" inputAccessibilityLabel={t('recording.review.title')} />
    {answers.length ? (
      <View style={styles.context} testID="capture-review-answer-context">
        <JournalSeparator testID="capture.separator.context" />
        <Text accessibilityRole="header" style={[styles.contextTitle, { color: theme.text.primary }]}>{t('recording.review.context_title')}</Text>
        {answers.map((section, index) => (
          <View key={index} style={styles.contextPair}>
            <Text style={[styles.contextHint, { color: theme.text.secondary }]}>{section.question}</Text>
            <Text selectable style={[styles.body, { color: theme.text.primary }]}>{section.text.trim()}</Text>
          </View>
        ))}
      </View>
    ) : null}
  </View>;
}
const styles = StyleSheet.create({
  column: { width: '100%', alignSelf: 'center' },
  filling: { flexGrow: 1 },
  context: { marginTop: 16, marginBottom: 12, gap: 12 },
  contextTitle: { fontSize: 17, lineHeight: 24, fontWeight: '600' },
  contextHint: { fontSize: 14, lineHeight: 21 },
  contextPair: { gap: 4 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
  close: { minHeight: 48, minWidth: 48, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 22, lineHeight: 30 },
  body: { fontSize: 16, lineHeight: 24, marginBottom: 12 },
});

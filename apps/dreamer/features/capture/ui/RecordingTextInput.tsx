import React, { forwardRef, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps, type TextInputInstance } from 'react-native';

import { journalAppearance } from '@/apps/dreamer/features/journal/ui/journalAppearance';
import { JournalPaintingEdge } from '@/apps/dreamer/features/journal/ui/JournalPaintingEdge';
import { captureWritingSurface } from './captureWritingSurface';
import { JournalSeparator } from '@/apps/dreamer/features/journal/ui/JournalSeparator';
import { ListeningHalo } from '@/apps/dreamer/features/capture/ui/ListeningHalo';
import { MicButton, type MicButtonStatus } from '@/apps/dreamer/features/capture/ui/MicButton';
import { getRecordingComposerLayout, LARGE_TEXT_FONT_SCALE } from '@/shared/design/layout';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { Fonts } from '@/shared/design/theme';
import { useContentWindow } from '@/shared/design/ContentWindowContext';
import { getCaptureMeasure } from './captureLayout';
import { useTheme } from '@/shared/design/ThemeContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { getDreamTextInputLimit } from '@/apps/dreamer/features/capture/dreamTextLimit';
import { TID } from '@/shared/platform/testIDs';
import { IconSymbol } from '@/shared/ui/icon-symbol';

export interface RecordingTextInputProps {
  compact?: boolean;
  chat?: boolean;
  expanded?: boolean;
  /** The expanded editor gives up height to what the screen leaves it, rather than keep 260 pt. */
  fitsRoom?: boolean;
  /** The height the screen can show the expanded editor in, with the keyboard up: its 260 pt give way to it. */
  room?: number;
  layout?: 'textFirst' | 'voiceFirst';
  value: string;
  onChange: (text: string) => void;
  selection?: TextInputProps['selection'];
  onSelectionChange?: TextInputProps['onSelectionChange'];
  disabled: boolean;
  /** The text is a whole dream: it stops at the dream's maximum length (the screen's draft count shows it). */
  limitDreamLength?: boolean;
  switchToVoiceLabel?: string;
  /** False when the device cannot capture speech at all: the mic is hidden, not just disabled. */
  voiceSupported?: boolean;
  voiceStatus?: MicButtonStatus;
  listeningLabel?: string;
  recordingDurationLabel?: React.ReactNode;
  showVoiceHint?: boolean;
  onVoiceHintDismiss?: () => void;
  placeholder?: string;
  autoFocus?: boolean;
  inputTestID?: string;
  inputAccessibilityLabel?: string;
  /** Optional controls rendered inside the editor instead of its default microphone. */
  footerActions?: React.ReactNode;
  onSwitchToVoice: () => void;
  onEditTranscript?: () => void;
  onOpenDetails?: () => void;
  onClear?: () => void;
}

export const RecordingTextInput = forwardRef<TextInputInstance, RecordingTextInputProps>(
  function RecordingTextInput(
    {
      compact = false,
      chat = false,
      expanded = false,
      fitsRoom = false,
      room,
      value,
      layout = 'textFirst',
      onChange,
      selection,
      onSelectionChange,
      disabled,
      limitDreamLength = false,
      switchToVoiceLabel,
      voiceSupported = true,
      voiceStatus = 'idle',
      listeningLabel,
      recordingDurationLabel,
      showVoiceHint = false,
      onVoiceHintDismiss,
      placeholder,
      autoFocus = true,
      inputTestID = TID.Input.DreamTranscript,
      inputAccessibilityLabel,
      footerActions,
      onSwitchToVoice,
      onEditTranscript,
      onOpenDetails,
      onClear,
    },
    ref
  ) {
    const { colors, mode, ambience } = useTheme();
    const ink = journalAppearance(mode, ambience);
    const field = captureWritingSurface(mode, ambience);
    const { t } = useTranslation();
    const { width, height, fontScale } = useContentWindow();
    const measure = getCaptureMeasure(width, height);
    const noctalia = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);
    const composerLayout = useMemo(
      () => getRecordingComposerLayout(width, height, fontScale),
      [fontScale, height, width]
    );
    const hasValue = value.trim().length > 0;
    const [isFocused, setIsFocused] = useState(false);
    const onPaper = expanded || (compact && !chat);
    const singleAction = chat && !voiceSupported;
    const compactMinHeight = chat ? Math.max(64, 24 * fontScale + 40) : Math.max(96, 23 * fontScale + 70);
    const isVoicePreparing = voiceStatus === 'preparing';
    const isVoiceFirst = layout === 'voiceFirst';
    const voiceLabel = switchToVoiceLabel || t('recording.mode.switch_to_voice') || 'Dicter mon r\u00eave';
    const voiceControlDisabled = disabled || isVoicePreparing;
    const voiceStatusTitle = isVoicePreparing
      ? t('recording.status.preparing.title')
      : voiceStatus === 'recording'
        ? t('recording.status.recording.title')
        : null;
    const showDetails = onOpenDetails && voiceStatus === 'idle';
    const showInlineActions =
      showDetails || Boolean(footerActions) || (!isVoiceFirst && voiceSupported) || Boolean(onClear && hasValue);

    const textEditor = (
      <View style={[
        styles.editor, expanded && styles.editorExpanded, chat && styles.chatEditor,
        isFocused && { borderColor: ink.accent },
      ]}>
        {!hasValue && !expanded && !chat ? (
          <View
            style={[styles.placeholderIcon, compact && styles.placeholderIconCompact]}
            accessibilityElementsHidden={true}
            importantForAccessibility="no-hide-descendants"
          >
            <IconSymbol name="pencil" size={18} color={noctalia.text.secondary} />
          </View>
        ) : null}
        {compact ? (
          <Text
            key={fontScale}
            // Let native text layout size the editor even while dictation disables
            // keyboard input. The editable field overlays this invisible copy.
            pointerEvents="none"
            accessible={false}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={[
              styles.textInput,
              styles.textInputCompact,
              hasValue && styles.textInputWithValue,
              showInlineActions && styles.textInputWithInlineActionsCompact,
              { minHeight: compactMinHeight, maxHeight: undefined },
              styles.textMeasurement,
              chat && styles.chatInput,
              singleAction && styles.singleActionInput,
            ]}
            testID={`${inputTestID}-measurement`}
          >
            {value || placeholder || t('recording.placeholder')}
          </Text>
        ) : null}
        <TextInput
          ref={ref}
          value={value}
          onChangeText={onChange}
          maxLength={limitDreamLength ? getDreamTextInputLimit(value.length) : undefined}
          selection={selection}
          onSelectionChange={onSelectionChange}
          style={[
            styles.textInput,
            composerLayout.narrow && {
              minHeight: composerLayout.inputMinHeight,
              maxHeight: composerLayout.inputMaxHeight,
            },
            isVoiceFirst && hasValue && {
              minHeight: (composerLayout.narrow ? composerLayout.inputMinHeight : 196) + 64,
              maxHeight: (composerLayout.narrow ? composerLayout.inputMaxHeight : 286) + 64,
            },
            compact && styles.textInputCompact,
            compact && styles.compactInputOverlay,
            hasValue && styles.textInputWithValue,
            expanded && [styles.textInputExpanded, { minHeight: fitsRoom ? 50 * fontScale + 90 : Math.max(Math.min(260, room ?? 260), 50 * fontScale + 90) }],
            showInlineActions && styles.textInputWithInlineActions,
            compact && showInlineActions && styles.textInputWithInlineActionsCompact,
            chat && styles.chatInput,
            singleAction && styles.singleActionInput,
            field,
            isFocused && { borderColor: ink.accent, outlineColor: ink.accent, outlineStyle: 'solid', outlineWidth: 0 },
          ]}
          multiline
          editable={!disabled}
          placeholder={placeholder || t('recording.placeholder')}
          placeholderTextColor={ink.secondary}
          selectionColor={ink.accent}
          underlineColorAndroid="transparent"
          testID={inputTestID}
          accessibilityLabel={inputAccessibilityLabel ?? t('recording.placeholder.accessibility')}
          autoFocus={autoFocus}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
        />
        {onPaper && hasValue ? (
          <View pointerEvents="none" style={[styles.textEdges, showInlineActions && { bottom: compact ? 48 : 60 }]}>
            <JournalPaintingEdge paper={field.backgroundColor} wash={false} top={14} bottom={10} />
          </View>
        ) : null}
        {showInlineActions ? (
          <View
            // The bar lies over the input's foot, the whole width: a touch beside its buttons
            // writes, as it would anywhere else in the area. The compact editor of one line (the
            // folded iPhone Duo) is 96 pt tall, and the bar covers its lower 50.
            pointerEvents="box-none"
            style={[
              styles.inlineActionFooter,
              expanded && styles.inlineActionFooterExpanded,
              compact && styles.inlineActionFooterCompact,
              chat && styles.chatActions,
              singleAction && styles.singleActionBar,
              // Long drafts scroll behind this bar. Keep text out from under the actions.
              { backgroundColor: field.backgroundColor },
            ]}
          >
            {onPaper ? (
              <View pointerEvents="none" style={styles.actionRule}>
                <JournalSeparator testID="capture.separator.actions" />
              </View>
            ) : null}
            {/* Dictating into the text: the same listening halo as Tell, in the area's foot. */}
            {!chat && voiceStatus === 'recording' ? (
              <View pointerEvents="none" style={[styles.inlineListening, compact && styles.inlineListeningCompact]}>
                <ListeningHalo size="inline" label={listeningLabel ?? t('recording.conversation.listening')} testID="recording-write-listening-status" />
              </View>
            ) : null}
            <View pointerEvents="box-none" style={[styles.inlineActions, onClear && hasValue && voiceStatus === 'idle' && styles.separateActions]}>
              {footerActions ?? (!isVoiceFirst && voiceSupported ? (
                <MicButton
                  status={voiceStatus}
                  onPress={onSwitchToVoice}
                  interaction={voiceControlDisabled ? 'disabled' : 'enabled'}
                  size="inline"
                  testID={TID.Button.RecordToggle}
                  accessibilityLabel={voiceLabel}
                />
              ) : null)}
              {showDetails ? (
                <Pressable
                  onPress={onOpenDetails}
                  disabled={disabled}
                  style={[styles.inlineUtilityButton, styles.detailsButton, {
                    borderColor: noctalia.surface.borderStrong,
                    opacity: disabled ? 0.55 : 1,
                  }]}
                  accessibilityRole="button"
                  accessibilityLabel={t('recording.remembered_profile.accordion_title')}
                  accessibilityHint={t('recording.remembered_profile.expand_hint')}
                  testID={TID.Button.RememberedDreamMetadataToggle}
                >
                  <IconSymbol name="slider.horizontal.3" size={18} color={noctalia.accent.text} />
                </Pressable>
              ) : null}
              {onClear && hasValue ? (
                <Pressable
                  onPress={onClear}
                  disabled={disabled}
                  hitSlop={4}
                  style={[
                    styles.inlineUtilityButton,
                    {
                      backgroundColor: noctalia.surface.soft,
                      borderColor: noctalia.surface.border,
                      opacity: disabled ? 0.55 : 1,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={t('recording.mode.clear_dream')}
                  testID={TID.Button.ClearDream}
                >
                  <IconSymbol name="trash" size={18} color={noctalia.text.secondary} />
                </Pressable>
              ) : null}
            </View>
          </View>
        ) : null}
      </View>
    );

    const expressiveVoiceControl = (
      <View style={styles.voiceHero}>
        <MicButton
          status={voiceStatus}
          onPress={onSwitchToVoice}
          interaction={voiceControlDisabled ? 'disabled' : 'enabled'}
          size={hasValue ? "compact" : "expressive"}
          testID={TID.Button.RecordToggle}
          accessibilityLabel={voiceLabel}
        />
        {showVoiceHint && voiceStatus === 'idle' ? (
          <View
            accessibilityLiveRegion="polite"
            style={[
              styles.voiceHint,
              fontScale >= LARGE_TEXT_FONT_SCALE && styles.voiceHintStacked,
              {
                backgroundColor: noctalia.surface.raised,
                borderColor: noctalia.surface.borderStrong,
              },
            ]}
            testID={TID.Component.RecordingVoiceHint}
          >
            <View
              pointerEvents="none"
              style={[
                styles.voiceHintArrow,
                {
                  backgroundColor: noctalia.surface.raised,
                  borderColor: noctalia.surface.borderStrong,
                },
              ]}
            />
            <Text style={[
              styles.voiceHintText,
              fontScale >= LARGE_TEXT_FONT_SCALE && styles.voiceHintTextStacked,
              { color: noctalia.text.primary },
            ]}>
              {t('recording.onboarding.voice.body')}
            </Text>
            <Pressable
              onPress={onVoiceHintDismiss}
              hitSlop={6}
              style={({ pressed }) => [
                styles.voiceHintDismiss,
                {
                  backgroundColor: noctalia.surface.soft,
                  borderColor: noctalia.surface.border,
                  opacity: pressed ? 0.72 : 1,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel={t('recording.voice_hint.understood')}
              testID={TID.Button.RecordingVoiceHintDismiss}
            >
              <Text style={[styles.voiceHintDismissText, { color: noctalia.text.primary }]}>
                {t('recording.voice_hint.understood')}
              </Text>
            </Pressable>
          </View>
        ) : null}
        {voiceStatusTitle || recordingDurationLabel ? (
          <View
            accessibilityLiveRegion="polite"
            style={styles.voiceLiveStatus}
            testID={TID.Component.RecordingVoiceStatus}
          >
            {voiceStatusTitle ? (
              <Text
                style={[styles.voiceCaptureStatus, { color: noctalia.text.secondary }]}
                testID={TID.Text.RecordingVoiceStatusTitle}
              >
                {voiceStatusTitle}
              </Text>
            ) : null}
            {recordingDurationLabel ? (
              <Text
                style={[styles.voiceCaptureDuration, { color: noctalia.accent.text }]}
                testID={TID.Text.RecordingVoiceStatusDuration}
              >
                {recordingDurationLabel}
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>
    );

    const voiceTranscript = (
      <View style={[styles.voicePreview, { backgroundColor: noctalia.surface.base, borderColor: noctalia.surface.border }]}>
        <Text style={[styles.voicePreviewTitle, { color: noctalia.text.primary }]}>
          {t('recording.tell.title')}
        </Text>
        <Text
          numberOfLines={hasValue ? 4 : undefined}
          style={[styles.voicePreviewText, { color: noctalia.text.secondary }]}
          testID="recording-voice-preview"
        >
          {hasValue ? value : t('recording.tell.empty')}
        </Text>
        {hasValue && onEditTranscript ? (
          <Pressable
            onPress={onEditTranscript}
            disabled={disabled || isVoicePreparing}
            accessibilityRole="button"
            accessibilityLabel={t('recording.tell.edit')}
            style={styles.voiceReviewButton}
            testID="recording-review-transcript"
          >
            <IconSymbol name="pencil" size={16} color={noctalia.accent.text} />
            <Text style={[styles.voiceReviewText, { color: noctalia.accent.text }]}>{t('recording.tell.edit')}</Text>
          </Pressable>
        ) : null}
      </View>
    );

    return (
      <View style={[styles.composer, expanded && styles.composerExpanded, expanded && { maxWidth: measure }]}>

        <View
          nativeID={layout}
          style={[styles.textInputSection, { maxWidth: measure }, expanded && styles.textInputSectionExpanded]}
          testID="recording-composer"
        >
          {isVoiceFirst && voiceSupported ? expressiveVoiceControl : textEditor}
          {isVoiceFirst && voiceSupported ? voiceTranscript : null}
        </View>
      </View>
    );
  }
);

const styles = StyleSheet.create({
  chatEditor: { borderRadius: 16 },
  chatInput: { fontFamily: Fonts.outfit.regular, fontStyle: 'normal', fontSize: 16, lineHeight: 24, paddingLeft: 14, paddingRight: 116, paddingTop: 20, paddingBottom: 20, maxHeight: 180, borderRadius: 16 },
  singleActionInput: { paddingRight: 64 },
  singleActionBar: { width: 44 },
  chatActions: { bottom: 8, right: 8, left: 'auto', width: 96, minHeight: 44, paddingRight: 0, paddingBottom: 0 },
  composer: { gap: 16 },
  composerExpanded: { flex: 1, gap: 12, width: '100%', alignSelf: 'center' },
  textInputSectionExpanded: { flex: 1 },
  editorExpanded: { flex: 1, borderRadius: 16 },
  textInputExpanded: {
    flex: 1,
    maxHeight: '100%',
    borderRadius: 16,
    paddingLeft: 16,
    paddingRight: 16,
    paddingTop: 18,
    fontSize: 18,
    lineHeight: 28,
  },
  textEdges: { ...StyleSheet.absoluteFill, margin: 1, overflow: 'hidden', borderTopLeftRadius: 15, borderTopRightRadius: 15 },
  actionRule: { position: 'absolute', top: -8, left: 0, right: 0 },
  inlineActionFooterExpanded: { borderBottomLeftRadius: 15, borderBottomRightRadius: 15, paddingBottom: 0 },
  textInputSection: {
    width: '100%',
    alignSelf: 'center',
    gap: 16,
  },
  editor: {
    position: 'relative',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'transparent',
    borderRadius: 24,
    borderCurve: 'continuous',
  },
  textInput: {
    minHeight: 196,
    maxHeight: 286,
    borderWidth: 1,
    borderRadius: 22,
    paddingTop: 20,
    paddingRight: 20,
    paddingBottom: 20,
    paddingLeft: 48,
    // The dream reads in the same roman Lora as its page in the journal.
    fontSize: 17,
    lineHeight: 26,
    fontFamily: Fonts.lora.regular,
    textAlignVertical: 'top',
  },
  textMeasurement: { opacity: 0 },
  compactInputOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    minHeight: 0,
    maxHeight: undefined,
  },
  textInputCompact: {
    paddingTop: 12,
  },
  textInputWithInlineActions: {
    paddingBottom: 90,
  },
  textInputWithInlineActionsCompact: {
    paddingBottom: 56,
  },
  textInputWithValue: {
    paddingLeft: 20,
  },
  inlineActionFooter: {
    position: 'absolute',
    left: 1,
    right: 1,
    bottom: 1,
    minHeight: 60,
    borderBottomLeftRadius: 21,
    borderBottomRightRadius: 21,
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingRight: 9,
    paddingBottom: 6,
  },
  inlineActionFooterCompact: {
    minHeight: 48,
    paddingBottom: 2,
  },
  inlineListening: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 2,
    justifyContent: 'center',
    paddingBottom: 6,
  },
  inlineListeningCompact: {
    paddingBottom: 2,
  },
  inlineActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  separateActions: {
    alignSelf: 'stretch',
    flexDirection: 'row-reverse',
    justifyContent: 'space-between',
    paddingLeft: 9,
  },
  detailsButton: { width: 44, height: 44 },
  inlineUtilityButton: {
    width: 40,
    height: 40,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderIcon: {
    position: 'absolute',
    top: 23,
    left: 21,
    zIndex: 2,
    pointerEvents: 'none',
  },
  placeholderIconCompact: {
    top: 15,
  },
  voiceHero: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 2,
  },
  voicePreview: {
    borderWidth: 1,
    borderRadius: 22,
    padding: 20,
    gap: 10,
  },
  voicePreviewTitle: {
    fontFamily: Fonts.outfit.medium,
    fontSize: 16,
    lineHeight: 22,
  },
  voicePreviewText: {
    fontFamily: Fonts.lora.regularItalic,
    fontSize: 16,
    lineHeight: 24,
  },
  voiceReviewButton: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  voiceReviewText: {
    flexShrink: 1,
    fontFamily: Fonts.outfit.medium,
    fontSize: 14,
    lineHeight: 20,
  },
  voiceHint: {
    width: '100%',
    maxWidth: 340,
    minHeight: 52,
    borderWidth: 1,
    borderRadius: 16,
    borderCurve: 'continuous',
    paddingVertical: 10,
    paddingLeft: 14,
    paddingRight: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    position: 'relative',
  },
  voiceHintArrow: {
    position: 'absolute',
    top: -7,
    left: '50%',
    width: 14,
    height: 14,
    marginLeft: -7,
    borderLeftWidth: 1,
    borderTopWidth: 1,
    transform: [{ rotate: '45deg' }],
  },
  voiceHintStacked: {
    flexDirection: 'column',
    alignItems: 'stretch',
    paddingHorizontal: 14,
  },
  voiceHintTextStacked: {
    flex: 0,
  },
  voiceHintText: {
    flex: 1,
    fontFamily: Fonts.outfit.medium,
    fontSize: 14,
    lineHeight: 19,
  },
  voiceHintDismiss: {
    minHeight: 36,
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  voiceHintDismissText: {
    fontFamily: Fonts.outfit.bold,
    fontSize: 13,
    lineHeight: 17,
  },
  voiceLiveStatus: {
    alignItems: 'center',
    gap: 2,
    minHeight: 20,
  },
  voiceCaptureStatus: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: Fonts.outfit.medium,
    textAlign: 'center',
  },
  voiceCaptureDuration: {
    fontSize: 13,
    fontFamily: Fonts.outfit.bold,
    fontVariant: ['tabular-nums'],
  },
});

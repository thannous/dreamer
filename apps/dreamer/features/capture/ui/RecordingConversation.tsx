import type { ScrollViewInstance } from 'react-native';
import { MarkdownText } from '@/apps/dreamer/core/ui/MarkdownText';
import React, { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { isTabletWindow } from '@/shared/design/layout';
import { useContentWindow } from '@/shared/design/ContentWindowContext';
import { useTheme } from '@/shared/design/ThemeContext';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { TID } from '@/shared/platform/testIDs';
import { JournalSeparator } from '@/apps/dreamer/features/journal/ui/JournalSeparator';
import { journalAppearance } from '@/apps/dreamer/features/journal/ui/journalAppearance';
import { getCaptureMeasure } from './captureLayout';
import { MicButton, type MicButtonStatus } from './MicButton';
import { RecordingTextInput } from './RecordingTextInput';
import { CaptureConversationCard } from './CaptureConversationCard';
import { attempt } from '@/shared/platform/attempt';
import { parseCaptureEditableDraft } from '@/apps/dreamer/features/capture/draft/editableDraft';
import { Fonts } from '@/shared/design/theme';
import { CaptureWeaving } from './CaptureWeaving';
import { ListeningHalo } from './ListeningHalo';

type Props = {
  /** A note at the top of the scrollable thread, outside the question and answer model. */
  marginNote?: React.ReactNode;
  compact?: boolean;
  roomForMic?: boolean;
  finishDisabled?: boolean;
  review?: { source: string; text: string; woven?: boolean };
  /** The answers are being woven into one account. */
  weaving?: boolean;
  onReviewChange?: (text: string) => void;
  onSave?: () => void | Promise<void>;
  saveLabel?: string;
  saveNotice?: string;
  onExitReview?: () => void;
  transcript: string;
  answer: string;
  storyTranscript: string;
  question: string | null;
  loading: boolean;
  done: boolean;
  needsDecision?: boolean;
  onContinueQuestions?: () => void | Promise<void>;
  onFinish?: () => void;
  disabled: boolean;
  voiceSupported: boolean;
  voiceStatus: MicButtonStatus;
  listeningLabel?: string;
  onVoice: () => void;
  onMute: () => Promise<void>;
  onReview: () => void;
  onRestart: () => void;
  onAnswerChange: (text: string) => void;
  onAnswerSubmit: () => void | Promise<void>;
};

export function RecordingConversation(props: Props) {
  // Called below, so taken out of `props`: a call written `props.onMute()` reads the whole
  // `props` object, and what is built from it would be built again on every render.
  const { onAnswerSubmit, onMute, onVoice: startVoice, onContinueQuestions } = props;
  const { colors, mode, ambience } = useTheme();
  const ink = journalAppearance(mode, ambience);
  const tokens = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);
  const { t } = useTranslation();
  const { width, height } = useContentWindow();
  const measure = getCaptureMeasure(width, height);
  const roomy = isTabletWindow(width, height);
  const [switching, setSwitching] = useState(false);
  const thread = useRef<ScrollViewInstance>(null);
  const nearBottom = useRef(true);
  const reduced = useReducedMotion();
  // Let even a short review occupy the viewport. The earlier messages remain above it.
  const [threadHeight, setThreadHeight] = useState(0);
  const reviewTop = useRef<number | null>(null);
  const revealReview = useRef(false);
  const reviewShown = Boolean(props.review);
  const scrollToReview = () => {
    if (reviewTop.current == null) return false;
    nearBottom.current = false;
    thread.current?.scrollTo({ y: Math.max(reviewTop.current - 12, 0), animated: !reduced });
    return true;
  };
  // Once each time the page appears, with the motion setting of that moment.
  const revealReviewNow = useEffectEvent(() => { revealReview.current = !scrollToReview(); });
  useEffect(() => {
    if (!reviewShown) {
      reviewTop.current = null;
      return;
    }
    revealReviewNow();
  }, [reviewShown]);
  const sections = useMemo(() => parseCaptureEditableDraft(props.storyTranscript).sections, [props.storyTranscript]);
  const hasStory = sections.some(section => Boolean(section.text.trim()));
  const listening = props.voiceStatus === 'recording';
  const preparing = props.voiceStatus === 'preparing';
  const locked = props.disabled || preparing || switching;
  const voiceLabel = preparing ? t('recording.status.preparing.title')
    : listening ? t('recording.conversation.mute')
    : hasStory ? t('recording.conversation.reply') : t('recording.conversation.begin');
  const submitDisabled = locked || props.loading || !props.answer.trim();
  const submit = async () => {
    setSwitching(true);
    await attempt(async () => { await onAnswerSubmit(); Keyboard.dismiss(); }, { finally: () => setSwitching(false) });
  };
  const onVoice = async () => {
    Keyboard.dismiss();
    if (listening) {
      setSwitching(true);
      await attempt(onMute, { finally: () => setSwitching(false) });
    } else { startVoice(); }
  };
  const currentQuestion = props.loading ? t('recording.conversation.thinking')
    : props.review ? null
    : props.weaving ? t('recording.chat.weaving')
    : props.done ? t('recording.conversation.ready')
    : props.needsDecision ? t('recording.conversation.edited')
    : props.question ?? (hasStory ? t('dream_recall.question.what_else') : null);
  // A single microphone. Keep it within reach in the composer once there are replies to read.
  const invite = props.roomForMic && props.voiceSupported && !props.compact && !props.marginNote
    && !props.review && !hasStory && !currentQuestion && (!props.answer || listening || preparing);
  return <View style={[styles.container, { maxWidth: measure }, props.compact && styles.compact]} testID="recording-conversation">
    <ScrollView ref={thread} style={[styles.thread, props.compact && styles.threadCompact]}
      contentContainerStyle={[styles.messages, invite && styles.invite]} scrollEnabled={!props.compact} nestedScrollEnabled
      keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} testID="capture-chat-thread"
      onScroll={({ nativeEvent }) => { nearBottom.current = nativeEvent.contentSize.height - nativeEvent.contentOffset.y - nativeEvent.layoutMeasurement.height < 48; }}
      scrollEventThrottle={32}
      onContentSizeChange={() => { if (nearBottom.current) thread.current?.scrollToEnd({ animated: false }); }}
      // When the thread gets shorter (the listening halo, the keyboard), keep the question being
      // answered in view. Not once the woven page shows: it is read from its top.
      onLayout={({ nativeEvent }) => {
        if (!props.compact) setThreadHeight(nativeEvent.layout.height);
        if (!reviewShown && nearBottom.current) thread.current?.scrollToEnd({ animated: false });
      }}>
      {invite ? <>
        <MicButton size={roomy ? 'roomy' : 'compact'} status={props.voiceStatus} onPress={() => { void onVoice(); }}
          interaction={locked ? 'disabled' : 'enabled'} accessibilityLabel={voiceLabel} testID={TID.Button.RecordToggle} />
        {!listening ? (
          <Text aria-hidden onPress={locked ? undefined : () => { void onVoice(); }}
            style={[styles.inviteLabel, roomy && styles.inviteLabelRoomy, { color: ink.title }]}>{voiceLabel}</Text>
        ) : null}
      </> : null}
      {props.marginNote}
      {sections.map((section, index) => section.text.trim() ? <React.Fragment key={index}>
        {section.question ? <MarkdownText style={[styles.question, { color: ink.title }]}>{section.question}</MarkdownText> : null}
        <Pressable onPress={props.onReview} disabled={locked || !!props.review} accessibilityRole="button" accessibilityLabel={t('recording.tell.edit')}
          style={[styles.bubble, { backgroundColor: ink.accent + '0E' }]} testID="capture-chat-user">
          <Text selectable style={[styles.message, { color: ink.prose }]} testID={index === 0 ? 'recording-voice-preview' : undefined}>{section.text.trim()}</Text>
        </Pressable>
      </React.Fragment> : null)}
      {/* No opening prompt: the empty thread and the reply field already invite the dream. */}
      {currentQuestion ? <MarkdownText accessibilityLiveRegion="polite" style={[styles.question, { color: ink.title }]} testID="recording-conversation-question">{currentQuestion}</MarkdownText> : null}
      {props.weaving && !props.review ? <CaptureWeaving /> : null}
      {props.loading ? <ActivityIndicator color={tokens.text.primary} accessibilityLabel={t('recording.conversation.thinking')} /> : null}
      {/* A general question stands on its own: the reader is not told the personalized help failed. */}
      {props.review ? <View style={!props.compact && { minHeight: Math.max(0, threadHeight - 24) }}
        onLayout={({ nativeEvent }) => {
          reviewTop.current = nativeEvent.layout.y;
          if (revealReview.current) revealReview.current = !scrollToReview();
        }}>
        <CaptureConversationCard text={props.review.text} woven={props.review.woven} disabled={props.disabled || listening || preparing}
          saveLabel={props.saveLabel} saveNotice={props.saveNotice}
          pending={Boolean(props.answer.trim())} onChange={props.onReviewChange ?? (() => {})}
          onSave={props.onSave ?? (() => {})} onExit={props.onExitReview ?? (() => {})}
        />
      </View> : null}
    </ScrollView>
    {props.needsDecision && !props.review ? <Pressable onPress={() => { void onContinueQuestions?.(); }} disabled={locked || props.loading}
      accessibilityRole="button" style={styles.secondary} testID="recording-conversation-continue-questions">
      <Text style={[styles.hint, { color: tokens.text.primary }]}>{t('recording.conversation.continue_questions')}</Text>
    </Pressable> : null}
    {/* Once there is a story, two labelled actions frame it above the reply: a quiet way to
        start over on the left, the way to close the questions on the right. */}
    {!props.review && hasStory ? <View>
      <JournalSeparator testID="capture.separator.reply" />
      <View style={styles.tools}>
        <Pressable onPress={props.onRestart} disabled={locked} accessibilityRole="button" accessibilityLabel={t('recording.conversation.restart')}
          style={[styles.tool, { opacity: locked ? 0.4 : 1 }]} hitSlop={4} testID="recording-conversation-restart">
          <IconSymbol name="trash" size={15} color={tokens.text.secondary} />
          <Text style={[styles.toolLabel, { color: tokens.text.secondary }]}>{t('recording.conversation.restart')}</Text>
        </Pressable>
        {props.onFinish ? <Pressable onPress={props.onFinish} disabled={locked || props.loading || props.finishDisabled} accessibilityRole="button"
          accessibilityLabel={t('recording.conversation.done')} accessibilityState={{ disabled: locked || props.loading || props.finishDisabled }}
          style={[styles.finish, { backgroundColor: tokens.surface.raised, borderColor: tokens.surface.border, opacity: locked || props.loading || props.finishDisabled ? 0.4 : 1 }]}
          testID="recording-conversation-finish">
          <IconSymbol name="checkmark" size={15} color={tokens.text.primary} />
          <Text style={[styles.finishLabel, { color: tokens.text.primary }]}>{t('recording.conversation.done')}</Text>
        </Pressable> : null}
      </View>
    </View> : null}
    {/* Noctalia listening: a halo that follows the voice, above the reply. */}
    {listening ? <ListeningHalo label={props.listeningLabel ?? t('recording.conversation.listening')} style={styles.listening} testID="recording-listening-status" /> : null}
    <RecordingTextInput chat compact autoFocus={false} value={props.answer} onChange={props.onAnswerChange}
      disabled={locked || props.loading || listening} voiceSupported={props.voiceSupported && !invite}
      voiceStatus={props.voiceStatus} switchToVoiceLabel={t('recording.conversation.reply_voice')} onSwitchToVoice={() => { void onVoice(); }}
      placeholder={t(props.review ? 'recording.chat.add_detail' : 'recording.conversation.answer_placeholder')}
      inputAccessibilityLabel={t('recording.conversation.answer_placeholder')} inputTestID="recording-conversation-answer"
      footerActions={<>
        {props.voiceSupported && !invite ? <Pressable onPress={() => { void onVoice(); }} disabled={locked || props.loading}
          accessibilityRole="button" accessibilityLabel={voiceLabel} accessibilityState={{ disabled: locked || props.loading, busy: preparing }}
          style={[styles.control, { borderColor: tokens.surface.border, opacity: locked || props.loading ? 0.4 : 1 }]} testID={TID.Button.RecordToggle}>
          {preparing ? <ActivityIndicator size="small" color={tokens.text.primary} />
            : <IconSymbol name={listening ? 'stop.fill' : 'mic.fill'} size={20} color={tokens.text.primary} />}
        </Pressable> : null}
        <Pressable onPress={() => { void submit(); }} disabled={submitDisabled} accessibilityRole="button"
          accessibilityLabel={t('recording.chat.send')} accessibilityState={{ disabled: submitDisabled, busy: switching }}
          style={[styles.control, { backgroundColor: tokens.action.primary, borderColor: tokens.action.primary, opacity: submitDisabled ? 0.4 : 1 }]}
          testID="recording-conversation-submit"><IconSymbol name="arrow.up" size={22} color={tokens.action.primaryText} /></Pressable>
      </>} />
  </View>;
}
const styles = StyleSheet.create({
  container: { flex: 1, minHeight: 0, width: '100%', alignSelf: 'center', gap: 10 },
  compact: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  thread: { flex: 1, minHeight: 0 },
  threadCompact: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  messages: { gap: 18, paddingTop: 6, paddingBottom: 12 },
  invite: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 6 },
  inviteLabel: { fontFamily: Fonts.fraunces.regular, fontSize: 20, lineHeight: 28, textAlign: 'center' },
  inviteLabelRoomy: { fontSize: 24, lineHeight: 32 },
  question: { fontFamily: Fonts.fraunces.regular, fontSize: 20, lineHeight: 28, paddingHorizontal: 8 },
  bubble: { maxWidth: '90%', alignSelf: 'flex-end', borderRadius: 16, padding: 16 },
  message: { fontFamily: Fonts.lora.regular, fontSize: 17, lineHeight: 26 },
  hint: { fontFamily: Fonts.outfit.regular, fontSize: 13, lineHeight: 20 },
  tools: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 4 },
  tool: { flexShrink: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingRight: 8 },
  toolLabel: { flexShrink: 1, fontFamily: Fonts.outfit.regular, fontSize: 13, lineHeight: 18 },
  finish: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 16, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth },
  finishLabel: { fontFamily: Fonts.outfit.medium, fontSize: 14, lineHeight: 20 },
  secondary: { minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  control: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  listening: { alignSelf: 'center' },
});

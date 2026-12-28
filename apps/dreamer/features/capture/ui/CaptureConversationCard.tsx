import { captureWritingSurface } from './captureWritingSurface';
import { JournalSeparator } from '@/apps/dreamer/features/journal/ui/JournalSeparator';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Keyboard, Text, TextInput, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useReducedMotion, type CSSStyle } from 'react-native-reanimated';
import { DREAM_STORY, entrance, recapLineDelay, recapSettled } from '@/apps/dreamer/features/journal/story/dreamStoryMotion';
import { isTabletWindow } from '@/shared/design/layout';
import { useContentWindow } from '@/shared/design/ContentWindowContext';
import { useTheme } from '@/shared/design/ThemeContext';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { PressableScale } from '@/shared/ui/motion';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { DreamLengthCounter } from '@/apps/dreamer/features/capture/ui/DreamLengthCounter';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { getDreamTextInputLimit } from '@/apps/dreamer/features/capture/dreamTextLimit';
import { TID } from '@/shared/platform/testIDs';

type Props = {
  text: string;
  /** The account was woven from the narrator's words by the formatter, not only gathered. */
  woven?: boolean;
  disabled: boolean;
  pending: boolean;
  onChange: (text: string) => void;
  onSave: () => void | Promise<void>;
  saveLabel?: string;
  saveNotice?: string;
  onExit: () => void;
};

const paragraphsOf = (text: string) => text.split(/\n\s*\n/).map(paragraph => paragraph.trim()).filter(Boolean);

/** A node that plays its one-time entrance while the page is being told, and is at rest after. */
function Told({ motion, className, testID, children }: {
  motion: CSSStyle | null; className?: string; testID?: string; children?: React.ReactNode;
}) {
  return <Animated.View testID={testID} className={className} style={motion as StyleProp<ViewStyle>}>{children}</Animated.View>;
}

/**
 * The threshold of the dream story: the narrator's words become one page before the dream
 * enters the journal. The page is told once when it appears — the card settles, a star
 * lights between two threads, then the account arrives paragraph by paragraph — and is at
 * rest afterwards, through edits and added details. Saving hands it to the seal. Under reduce motion
 * everything fades in together, without travel.
 */
export function CaptureConversationCard(props: Props) {
  const { colors, mode, ambience } = useTheme();
  const field = captureWritingSurface(mode, ambience);
  const tokens = getNoctaliaDesignTokens(colors, mode);
  const { t } = useTranslation();
  const reduced = useReducedMotion();
  const { width, height } = useContentWindow();
  // A tall window keeps this much for the field once the keyboard and the rest of the page have theirs.
  const roomyField = isTabletWindow(width, height) ? { maxHeight: Math.max(260, height - 680) } : undefined;
  const [editing, setEditing] = useState(false);
  const paragraphs = useMemo(() => paragraphsOf(props.text), [props.text]);
  const [tellingTime] = useState(() => recapSettled(paragraphs.length));
  const [told, setTold] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setTold(true), tellingTime);
    return () => clearTimeout(timer);
  }, [tellingTime]);

  const motion = useMemo(() => {
    const play = (style: CSSStyle) => (told ? null : style);
    return {
      card: play(entrance({ from: [{ translateY: 14 }, { scale: 0.98 }], to: [{ translateY: 0 }, { scale: 1 }] }, DREAM_STORY.recapCard, 0, reduced)),
      thread: play(entrance({ from: [{ scaleX: 0.15 }], to: [{ scaleX: 1 }] }, DREAM_STORY.recapThread, DREAM_STORY.recapStar, reduced)),
      star: play(entrance({ from: [{ scale: 0.6 }], to: [{ scale: 1 }] }, DREAM_STORY.starIgnite, DREAM_STORY.recapStar, reduced)),
      title: play(entrance({ from: [{ translateY: 6 }], to: [{ translateY: 0 }] }, DREAM_STORY.recapCard, DREAM_STORY.recapTitle, reduced)),
      line: (index: number) => play(entrance({ from: [{ translateY: 8 }], to: [{ translateY: 0 }] }, DREAM_STORY.recapLine, recapLineDelay(index), reduced)),
      actions: play(entrance(null, DREAM_STORY.recapCard, recapLineDelay(paragraphs.length), reduced)),
    };
  }, [paragraphs.length, reduced, told]);

  const saveDisabled = props.disabled || props.pending || !props.text.trim() || editing;
  const saveLabel = props.saveLabel ?? t('recording.button.save_dream');
  return <Told motion={motion.card} testID="capture-review-card" className="w-full gap-4 px-2 pb-5 pt-4">
    <View className="flex-row items-start gap-2">
      <View className="flex-1 gap-2">
        <View accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
          className="h-4 flex-row items-center gap-2">
          <Told motion={motion.thread} className="h-px w-7 bg-champagne opacity-40" />
          <Told motion={motion.star} className="h-2 w-2 rounded-full bg-champagne" />
          <Told motion={motion.thread} className="h-px w-7 bg-champagne opacity-40" />
        </View>
        <Told motion={motion.title}>
          <Text accessibilityRole="header" accessibilityLiveRegion="polite" testID="capture-review-title"
            className="font-display-medium text-[22px] leading-7 text-ivory">
            {t('recording.chat.ready')}
          </Text>
          {props.woven ? (
            <Text testID="capture-review-woven" className="mt-1 font-sans text-[13px] leading-5 text-ivory-muted">
              {t('recording.chat.woven_note')}
            </Text>
          ) : null}
        </Told>
      </View>
      <PressableScale accessibilityRole="button" accessibilityLabel={t('recording.review.exit')} onPress={props.onExit}
        disabled={props.disabled} className="-m-2.5 min-h-11 min-w-11 items-center justify-center" testID="capture-review-exit">
        <IconSymbol name="xmark" size={18} color={tokens.text.secondary} />
      </PressableScale>
    </View>

    {editing ? <TextInput
      testID="capture-review-text" accessibilityLabel={t('recording.review.title')}
      value={props.text} onChangeText={props.onChange} multiline autoFocus editable={!props.disabled}
      maxLength={getDreamTextInputLimit(props.text.length)}
      className="max-h-[260px] min-h-[120px] rounded-2xl border p-3 font-serif text-[17px] leading-7"
      style={[field, { textAlignVertical: 'top' }, roomyField]}
    /> : <View testID="capture-review-narrative" className="gap-3">
      {paragraphs.map((paragraph, index) => (
        <Told key={index} motion={motion.line(index)}>
          <Text selectable className="font-serif text-[17px] leading-7 text-ivory">{paragraph}</Text>
        </Told>
      ))}
    </View>}
    {editing ? <DreamLengthCounter length={props.text.length} /> : null}

    <Told motion={motion.actions} className="gap-3">
      <JournalSeparator testID="capture.separator.review" />
      <PressableScale onPress={() => { if (editing) Keyboard.dismiss(); setEditing(!editing); }} disabled={props.disabled}
        accessibilityRole="button" accessibilityLabel={t(editing ? 'common.done' : 'recording.chat.edit')}
        className="min-h-11 flex-row items-center gap-2.5" testID={editing ? 'capture-review-edit-done' : 'capture-review-edit'}>
        <IconSymbol name={editing ? 'checkmark' : 'pencil'} size={20} color={tokens.text.primary} />
        <Text className="font-sans-medium text-[14px] leading-5 text-ivory">{t(editing ? 'common.done' : 'recording.chat.edit')}</Text>
      </PressableScale>
      {props.pending ? <Text className="font-sans text-[13px] leading-[18px] text-ivory-muted">{t('recording.chat.pending_hint')}</Text> : null}
      <PressableScale accessibilityRole="button" accessibilityLabel={saveLabel} accessibilityHint={props.saveNotice}
        accessibilityState={{ disabled: saveDisabled, busy: props.disabled }} disabled={saveDisabled}
        onPress={() => { void props.onSave(); }} testID={TID.Button.SaveDream}
        className="min-h-[52px] flex-row items-center justify-between gap-3 rounded-[14px] bg-champagne px-4 py-3"
        // Opacity only while disabled: a constant one would override the pressed opacity.
        style={saveDisabled ? { opacity: 0.45 } : undefined}>
        <Text className="shrink font-sans-medium text-[16px] leading-[23px] text-on-champagne">{saveLabel}</Text>
        {props.disabled ? <ActivityIndicator color={tokens.action.primaryText} /> : <IconSymbol name="arrow.right" size={22} color={tokens.action.primaryText} />}
      </PressableScale>
      <Text className="text-center font-sans text-[13px] leading-5 text-ivory-muted">{props.saveNotice ?? t('recording.chat.next_hint')}</Text>
    </Told>
  </Told>;
}

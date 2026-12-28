import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { sparklePath } from '@/apps/dreamer/features/journal/story/sparkle';
import { JournalPaper } from '@/apps/dreamer/features/journal/ui/JournalPaper';
import { useCaptureMeasure } from './captureLayout';
import type { DoorAssociation } from '@/apps/dreamer/features/onboarding/doorQuestion';
import type { NoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { Fonts } from '@/shared/design/theme';
import { TypeScale } from '@/shared/design/typeScale';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { PressableScale } from '@/shared/ui/motion/PressableScale';
import { DURATION, EASE } from '@/shared/ui/motion/motion';

const reveal = {
  animationName: {
    from: { opacity: 0, transform: [{ translateY: 5 }] },
    to: { opacity: 1, transform: [{ translateY: 0 }] },
  },
  animationDuration: DURATION.fast,
  animationTimingFunction: EASE.out,
  animationFillMode: 'both' as const,
};

/** The arch from the last page of the story, with the journal's star on its threshold. */
function DoorMark({ gold }: { gold: string }) {
  return <View style={styles.ornament} accessible={false} aria-hidden pointerEvents="none">
    <Svg width={22} height={28} viewBox="0 0 22 28">
      <Path d="M3 23V10a8 8 0 0 1 16 0v13M1 25h20M6 22V10a5 5 0 0 1 5-5"
        fill="none" stroke={gold} strokeWidth={1.2} strokeLinecap="round" />
      <Path d={sparklePath(12, 15, 5)} fill={gold} />
    </Svg>
    <View style={[styles.rule, { backgroundColor: gold }]} />
  </View>;
}

/** The margin of the page, deliberately separate from both editors and their values. */
export const DoorQuestionNote = React.memo(function DoorQuestionNote({ association, tokens, folded, onToggle }: {
  association: DoorAssociation;
  tokens: NoctaliaDesignTokens;
  folded: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation();
  const reduced = useReducedMotion();
  const measure = useCaptureMeasure();
  const action = t(folded ? 'recording.door_question.show' : 'recording.door_question.hide');
  return <View style={[styles.margin, { maxWidth: measure }]}>
    {!folded ? <Animated.View style={[styles.note, { backgroundColor: tokens.surface.raised }, reduced ? {} : reveal]}
      testID="recording-door-question">
      <JournalPaper />
      <DoorMark gold={tokens.accent.text} />
      <View style={styles.copy}>
        <Text style={[styles.heading, { color: tokens.accent.text }]}>{t('recording.door_question.title')}</Text>
        <Text style={[styles.question, { color: tokens.text.primary }]}>
          {t(`onboarding.story.explore.followup_${association}`)}
        </Text>
      </View>
    </Animated.View> : null}
    <PressableScale accessibilityRole="button" accessibilityLabel={action} accessibilityState={{ expanded: !folded }}
      onPress={onToggle} style={styles.action} testID="recording-door-question-toggle">
      <Text style={[styles.actionText, { color: tokens.accent.text }]}>{action}</Text>
    </PressableScale>
  </View>;
});

const styles = StyleSheet.create({
  margin: { alignSelf: 'center', width: '100%', paddingHorizontal: 4 },
  note: { flexDirection: 'row', gap: 12, padding: 12, overflow: 'hidden', borderRadius: 4,
    borderTopStartRadius: 18, borderBottomEndRadius: 18, borderCurve: 'continuous' },
  ornament: { alignItems: 'center', gap: 5 },
  rule: { width: 1, flex: 1, opacity: 0.55 },
  copy: { flex: 1, gap: 4 },
  heading: { fontFamily: Fonts.outfit.medium, ...TypeScale.bodySm },
  question: { fontFamily: Fonts.lora.regularItalic, ...TypeScale.h3, lineHeight: 26 },
  action: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 },
  actionText: { fontFamily: Fonts.outfit.medium, ...TypeScale.bodySm, textDecorationLine: 'underline', textAlign: 'center' },
});

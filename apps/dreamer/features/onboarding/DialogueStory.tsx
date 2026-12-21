import React, { useEffect, useState, type ComponentProps } from 'react';
import { Image } from 'expo-image';
import { AccessibilityInfo, Platform, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { DURATION, EASE } from '@/shared/ui/motion/motion';

import { PressableScale } from '@/shared/ui/motion/PressableScale';
import type { NoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { Fonts } from '@/shared/design/theme';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { HEADLINE_SETTLE, StoryScene, STORY_DEMO_STEP } from './FeatureStory';
import { ChoiceMark } from './story/ChoiceMark';
import { Sheen } from './story/Sheen';
import { StorySwap } from './story/StorySwap';
import { TypingDots, WordReveal, afterTyping, wordRevealDuration } from './story/StoryText';
import { TypeScale } from '@/shared/design/typeScale';
import type { DoorAssociation } from './doorQuestion';

/** Beats of the dialogue scenes, in milliseconds from the slide's arrival. */
export const EXPLORE_BEATS = {
  /** How long Noctalia is seen typing before the question appears. */
  typing: 1300,
  /** When each scene has said its line and the subtitle can follow. */
  subtitles: [2500, 2100, 2400],
} as const;

const ASSOCIATIONS: DoorAssociation[] = ['start', 'home'];
export type QuestionChoice = {
  kept: DoorAssociation | undefined;
  onChange: (choice?: DoorAssociation) => void;
};
export type DialogueReply = { association: DoorAssociation; duration: number };
export type DialogueControls = {
  answer?: DoorAssociation;
  onAnswer: (reply: DialogueReply) => void;
  questionChoice?: QuestionChoice;
};
/** The blue door of "Cette nuit", in the 800 px painting so it stays sharp this large. */
const STAIRCASE = require('../../../../docs-src/static/img/dreams/staircase-800w.webp');
/** The example in order: the door and its question, then the two answers, one after the other. */
const EXAMPLE_BEATS = { question: HEADLINE_SETTLE, choices: HEADLINE_SETTLE + 700, choiceStagger: 160 } as const;
/** The copy room other examples hold for their two-line sentence, which this one sets itself (about 134 pt against 72). */
const EXAMPLE_COPY_RETURNED = 62;
/** Noctalia's follow-up is written word by word at this rhythm. */
const REPLY_STAGGER = 60;
/** A line follows the one it replaces closely enough that the door is never left alone. */
const BUBBLE_IN = 140;
/** The reader's answer on the second slide, written word by word. */
const ANSWER = { delay: 450, stagger: 130 } as const;

/** The example reflects the narrator's own words. Questions come after a personal choice. */
export const EXPLORE_FOLLOWUP = { step: 2, key: 'onboarding.story.explore.observation' } as const;
export const compactDialogue = (stageHeight: number, fontScale: number) => stageHeight < 300 || fontScale > 1.2;

/**
 * When each dialogue scene has written its last word, in milliseconds from the slide's
 * arrival. It depends on the language, since longer lines take longer to write.
 */
export function exploreSceneEnd(step: number, t: (key: string) => string): number {
  const typed = (key: string) => afterTyping(EXPLORE_BEATS.typing) + wordRevealDuration(t(key), REPLY_STAGGER);
  if (step === 0) return typed('onboarding.feature.explore.question');
  if (step === 1) return ANSWER.delay + wordRevealDuration(t('onboarding.feature.explore.answer'), ANSWER.stagger);
  if (step === EXPLORE_FOLLOWUP.step) return typed(EXPLORE_FOLLOWUP.key);
  return 0;
}
/** Below this height the answered door would be a sliver: it leaves instead. */
const DOOR_MIN = 48;
/** Between the door and the dialogue, and between the dialogue's parts. */
const GAP = 14;
const EXAMPLE_BOTTOM = 8;

/**
 * "À toi": the door and its question come first, then the two answers. Nothing is
 * chosen in advance; once the reader picks one, Noctalia answers it and the story
 * can go on. `onAnswer` gives how long that reply takes to be told.
 */
function DialogueExample({ tokens, stageHeight, controls }: {
  tokens: NoctaliaDesignTokens; stageHeight: number; controls: DialogueControls;
}) {
  const { t } = useTranslation();
  const reduced = useReducedMotion();
  const { answer: association, onAnswer, questionChoice } = controls;
  // Only a new choice should make the reader wait for another typed reply.
  const [resumed, setResumed] = useState(association !== undefined);
  const { fontScale } = useWindowDimensions();
  const compact = compactDialogue(stageHeight, fontScale);
  const followup = association ? t(`onboarding.story.explore.followup_${association}`) : '';
  const replyEnd = reduced || resumed ? 0 : afterTyping(EXPLORE_BEATS.typing) + wordRevealDuration(followup, REPLY_STAGGER);
  const choose = (next: DoorAssociation) => {
    if (next === association) return;
    setResumed(false);
    const text = t(`onboarding.story.explore.followup_${next}`);
    // iOS has no live regions: Noctalia's reply is announced as it starts to be written.
    // Android reads the reply's live region by itself.
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(text);
    onAnswer({ association: next, duration: afterTyping(EXPLORE_BEATS.typing) + wordRevealDuration(text, REPLY_STAGGER) + DURATION.normal });
  };
  // As large as the stage allows, the door is what the question is about; on a small
  // phone it gives way so both answers stay above the button.
  const doorHeight = compact ? 48 : Math.round(Math.max(96, Math.min(188, stageHeight * 0.45)));
  const doorWidth = Math.round(doorHeight * 0.8);
  const answered = association !== undefined;
  // The stage's height is kept before and after the answer, so the footer never moves. The
  // example's headline stands alone, without the sentence other examples set under it: its
  // room is given back here.
  const exampleHeight = stageHeight + EXAMPLE_COPY_RETURNED;
  // Once answered, the question steps back to a smaller size and the door makes room for the
  // dialogue, keeping what is left: whole on a tall phone, smaller on a 874 pt one, gone where
  // even a small door would push the closing under the button. The dialogue's height is
  // measured, so long languages and large text are counted.
  const [dialogueHeight, setDialogueHeight] = useState(0);
  const roomForDoor = exampleHeight - EXAMPLE_BOTTOM - GAP - dialogueHeight;
  const answeredDoor = roomForDoor >= DOOR_MIN ? Math.min(doorHeight, Math.floor(roomForDoor)) : 0;
  const shownDoor = compact && answered ? 0 : answered && dialogueHeight > 0 ? answeredDoor : doorHeight;
  const questionSize = answered || compact ? TypeScale.h3 : TypeScale.h1;
  const resize = { transitionDuration: DURATION.slow, transitionTimingFunction: EASE.inOut } as const;
  return <View style={[styles.example, { minHeight: exampleHeight }]}>
    <StoryScene delay={EXAMPLE_BEATS.question} style={styles.doorSlot}>
      {/* The door's room follows it, so the dialogue rises as it shrinks. */}
      <Animated.View accessible={false} testID="component.onboarding.dialogue.door" style={{
        height: shownDoor, marginBottom: shownDoor ? 0 : -GAP,
        ...(reduced ? {} : { transitionProperty: ['height', 'marginBottom'], ...resize }),
      }}>
        <Animated.View style={[styles.arch, {
          width: doorWidth, height: doorHeight, borderTopLeftRadius: doorWidth / 2, borderTopRightRadius: doorWidth / 2,
          borderColor: tokens.surface.border, transformOrigin: 'top',
          opacity: shownDoor ? 1 : 0,
          transform: [{ scale: shownDoor ? shownDoor / doorHeight : 0.4 }],
          ...(reduced ? {} : { transitionProperty: ['transform', 'opacity'], ...resize }),
        }]}>
          {/* The painting shares the arch's proportions: this crop frames the door, its landing and the stairs. */}
          <Image source={STAIRCASE} style={styles.staircase} contentFit="cover" />
        </Animated.View>
      </Animated.View>
    </StoryScene>
    <View style={[styles.dialogue, compact && styles.compactDialogue]} onLayout={(event) => setDialogueHeight(event.nativeEvent.layout.height)}>
      <StoryScene delay={EXAMPLE_BEATS.question} style={styles.prompt}>
        <Animated.Text accessibilityRole="header" maxFontSizeMultiplier={1.4} lineBreakStrategyIOS="standard" style={[styles.question, {
          color: tokens.text.primary, textShadowColor: tokens.illustration.scrim,
          fontSize: questionSize.fontSize, lineHeight: questionSize.lineHeight,
          ...(reduced ? {} : { transitionProperty: ['fontSize', 'lineHeight'], ...resize }),
        }]} testID="text.onboarding.dialogue.question">
          {t('onboarding.narrative.explore.demo.body')}
        </Animated.Text>
      </StoryScene>
      <View accessibilityRole="radiogroup" accessibilityLabel={t('onboarding.narrative.explore.demo.body')}
        style={compact ? styles.compactDialogue : styles.choices}>
        {ASSOCIATIONS.map((option, index) => {
          const selected = association === option;
          return <StoryScene key={option} delay={compact || resumed ? 0 : EXAMPLE_BEATS.choices + index * EXAMPLE_BEATS.choiceStagger}
            style={compact ? styles.compactSlot : styles.choiceSlot}>
            <PressableScale accessibilityRole="radio" accessibilityState={{ checked: selected }} aria-checked={selected}
              onPress={() => choose(option)}
              // The chosen answer lights up and the other steps back, rather than both being redrawn.
              transitionProperties={['borderColor', 'backgroundColor']}
              style={[styles.choice, compact && styles.compactChoice, {
                borderColor: selected ? tokens.accent.text : tokens.surface.border,
                backgroundColor: selected ? tokens.surface.active : tokens.surface.soft,
                opacity: answered && !selected ? 0.7 : 1,
              }]}
              testID={`btn.onboarding.dialogue.${option}`}>
              {/* The answer picked catches the moonlight once. */}
              {selected && !reduced ? <Sheen color={tokens.illustration.text} duration={800} strength={0.2} /> : null}
              <ChoiceMark selected={selected} size={22} checkSize={12}
                ring={tokens.text.tertiary} fill={tokens.accent.text} check={tokens.text.onAccent} />
              <Text style={[styles.choiceText, { color: tokens.text.primary }]}>{t(`onboarding.story.explore.choice_${option}`)}</Text>
            </PressableScale>
          </StoryScene>;
        })}
      </View>
      {/* Noctalia answers the reader's own choice, written in front of them; a new choice rewrites it. */}
      {association ? <Bubble speaker="noctalia" key={`followup-${association}`} delay={120} accessibilityLiveRegion="polite"
        style={[styles.bubble, { backgroundColor: tokens.surface.raised, borderColor: tokens.surface.border }]} testID="component.onboarding.dialogue.followup">
        <Text style={[styles.speaker, { color: tokens.accent.text }]}>Noctalia</Text>
        {!resumed ? <TypingDots color={tokens.accent.text} hideAt={EXPLORE_BEATS.typing} style={styles.typing} /> : null}
        <WordReveal text={followup} delay={resumed ? 0 : afterTyping(EXPLORE_BEATS.typing)} stagger={resumed ? 0 : REPLY_STAGGER} align="left"
          style={[styles.message, { color: tokens.text.primary }]} />
      </Bubble> : null}
      {/* Only the first visit can carry the question into a new capture. */}
      {association ? <StoryScene key={`closing-${association}`} delay={replyEnd}>
        {questionChoice ? <KeepQuestion choice={questionChoice} association={association} tokens={tokens} delay={replyEnd} />
          : <Text style={[styles.closing, { color: tokens.accent.text }]} testID="text.onboarding.dialogue.closing">{t('onboarding.story.explore.closing')}</Text>}
      </StoryScene> : null}
    </View>
  </View>;
}

function KeepQuestion({ choice, association, tokens, delay }: {
  choice: QuestionChoice; association: DoorAssociation; tokens: NoctaliaDesignTokens; delay: number;
}) {
  const { t } = useTranslation();
  // The closing line holds its space while the reply is typed. An invisible
  // checkbox must not accept a stray tap or a screen reader's focus.
  const [ready, setReady] = useState(delay === 0);
  useEffect(() => {
    if (ready) return;
    const timer = setTimeout(() => setReady(true), delay);
    return () => clearTimeout(timer);
  }, [delay, ready]);
  const checked = choice.kept === association;
  const title = t('onboarding.story.explore.keep');
  const hint = t('onboarding.story.explore.keep_hint');
  return <PressableScale accessibilityRole="checkbox" aria-checked={checked} accessibilityState={{ checked }}
    accessibilityLabel={`${title}. ${hint}`}
    disabled={!ready} aria-hidden={!ready} onPress={() => choice.onChange(checked ? undefined : association)}
    style={styles.keep} testID="text.onboarding.dialogue.closing">
    <ChoiceMark checkbox selected={checked} size={22} checkSize={12} ring={tokens.accent.text} fill={tokens.accent.text}
      check={tokens.text.onAccent} />
    <View style={styles.keepCopy}>
      <Text style={[styles.keepLabel, { color: tokens.accent.text }]}>{title}</Text>
      <Text style={[styles.keepHint, { color: tokens.text.secondary }]}>{hint}</Text>
    </View>
  </PressableScale>;
}

/**
 * A line of the dialogue arrives from the side of whoever says it, as a message does:
 * Noctalia's from the left, the reader's from the right, each growing out of its own
 * corner. Hidden from its first frame; reduced motion keeps only the fade.
 */
function Bubble({ speaker, delay, style, children, ...props }: ComponentProps<typeof Animated.View> & { speaker: 'noctalia' | 'reader'; delay: number }) {
  const reduced = useReducedMotion();
  const from = speaker === 'noctalia' ? -14 : 14;
  return <Animated.View {...props} style={[style, {
    transformOrigin: speaker === 'noctalia' ? 'left bottom' : 'right bottom',
    opacity: 0,
    animationName: {
      from: { opacity: 0, ...(!reduced ? { transform: [{ translateX: from }, { scale: 0.94 }] } : {}) },
      to: { opacity: 1, ...(!reduced ? { transform: [{ translateX: 0 }, { scale: 1 }] } : {}) },
    },
    animationDuration: DURATION.normal,
    animationDelay: reduced ? 0 : delay,
    animationTimingFunction: EASE.out,
    animationFillMode: 'both',
  }]}>{children}</Animated.View>;
}

export function DialogueStory({ step, tokens, stageHeight, controls, resumed }: {
  step: number; tokens: NoctaliaDesignTokens; stageHeight: number;
  controls: DialogueControls;
  resumed: boolean;
}) {
  const { t } = useTranslation();
  const reduced = useReducedMotion();
  if (step === STORY_DEMO_STEP) return <DialogueExample tokens={tokens} stageHeight={stageHeight} controls={controls} />;
  return <View style={[styles.root, styles.storyRoot, { height: stageHeight }]}>
    <View style={styles.doorSpot}>
      {/* The door is what each question is about: light gathers around it, once, as the
          question's last words land. Around it, not over it: the door keeps its blue. */}
      {!reduced && step !== 1 ? <Animated.View key={step} pointerEvents="none" style={[styles.doorLight, {
        backgroundImage: `radial-gradient(ellipse 50% 50% at 50% 50%, ${tokens.accent.text}B3 0%, ${tokens.accent.text}40 45%, ${tokens.accent.text}00 100%)`,
        opacity: 0,
        animationName: { '0%': { opacity: 0, transform: [{ scale: 0.8 }] }, '40%': { opacity: 1, transform: [{ scale: 1 }] }, '100%': { opacity: 0, transform: [{ scale: 1.1 }] } },
        animationDuration: 1000, animationDelay: Math.max(0, exploreSceneEnd(step, t) - 800), animationTimingFunction: EASE.inOut, animationFillMode: 'both',
      }]} /> : null}
      <Animated.View accessible={false} style={[styles.doorFrame, { borderColor: tokens.surface.border,
        transform: reduced ? [] : [{ scale: step === 0 ? 1 : 0.9 }],
        transitionProperty: reduced ? ['opacity'] : ['transform'], transitionDuration: DURATION.fast, transitionTimingFunction: EASE.inOut,
      }]}>
        <Image source={require('../../../../docs-src/static/img/starmap/door-160w.webp')} style={styles.door} contentFit="cover" />
      </Animated.View>
    </View>
    {/* One line of the dialogue per slide, written in front of the reader:
        Noctalia types, then asks; you answer; Noctalia types again. */}
    <StorySwap swapKey={step} value={step} leave={{ translateY: -6 }} render={(line) => line === 0 ? <Bubble speaker="noctalia" delay={BUBBLE_IN} style={[styles.bubble, { backgroundColor: tokens.surface.raised, borderColor: tokens.surface.border }]}>
      <Text style={[styles.speaker, { color: tokens.accent.text }]}>Noctalia</Text>
      {!resumed ? <TypingDots color={tokens.accent.text} hideAt={EXPLORE_BEATS.typing} style={styles.typing} /> : null}
      <WordReveal text={t('onboarding.feature.explore.question')} delay={resumed ? 0 : afterTyping(EXPLORE_BEATS.typing)} stagger={resumed ? 0 : REPLY_STAGGER} align="left"
        style={[styles.message, { color: tokens.text.primary }]} />
    </Bubble> : line === 1 ? <Bubble speaker="reader" delay={BUBBLE_IN} style={[styles.bubble, styles.reply, { backgroundColor: tokens.surface.active, borderColor: tokens.surface.border }]}>
      <Text style={[styles.speaker, { color: tokens.accent.text }]}>{t('onboarding.feature.explore.you')}</Text>
      <WordReveal text={t('onboarding.feature.explore.answer')}
        delay={resumed ? 0 : ANSWER.delay} stagger={resumed ? 0 : ANSWER.stagger} align="left" caret={resumed ? undefined : tokens.accent.text} style={[styles.message, { color: tokens.text.primary }]} />
    </Bubble> : <Bubble speaker="noctalia" delay={BUBBLE_IN} style={[styles.bubble, { backgroundColor: tokens.surface.raised, borderColor: tokens.surface.border }]}>
      <Text style={[styles.speaker, { color: tokens.accent.text }]}>Noctalia</Text>
      {!resumed ? <TypingDots color={tokens.accent.text} hideAt={EXPLORE_BEATS.typing} style={styles.typing} /> : null}
      <WordReveal text={t(EXPLORE_FOLLOWUP.key)} delay={resumed ? 0 : afterTyping(EXPLORE_BEATS.typing)} stagger={resumed ? 0 : REPLY_STAGGER} align="left"
        style={[styles.message, { color: tokens.text.primary }]} />
    </Bubble>} />
  </View>;
}

const styles = StyleSheet.create({
  root: { gap: 12, paddingTop: 4, paddingBottom: 8 },
  // Inside the story frame the dialogue is centred, with breathing room on both sides.
  storyRoot: { width: '100%', justifyContent: 'center', paddingHorizontal: 16 },
  typing: { left: 16, top: 34 },
  doorSpot: { alignSelf: 'center', marginBottom: 6 },
  doorLight: { position: 'absolute', top: -34, right: -44, bottom: -34, left: -44 },
  doorFrame: { width: 64, height: 80, padding: 3, borderTopLeftRadius: 28, borderTopRightRadius: 28, borderBottomLeftRadius: 12, borderBottomRightRadius: 12, borderWidth: 1, overflow: 'hidden' },
  door: { width: '100%', height: '100%', borderTopLeftRadius: 24, borderTopRightRadius: 24, borderBottomLeftRadius: 8, borderBottomRightRadius: 8 },
  example: { gap: GAP, paddingBottom: EXAMPLE_BOTTOM },
  doorSlot: { alignItems: 'center' },
  dialogue: { gap: GAP },
  compactDialogue: { gap: 8 },
  compactSlot: { width: '100%' },
  compactChoice: { flex: 0, minHeight: 48, paddingVertical: 8 },
  prompt: { alignItems: 'center' },
  arch: { borderBottomLeftRadius: 14, borderBottomRightRadius: 14, borderWidth: 1, overflow: 'hidden' },
  // The 800 × 1000 painting, enlarged so the arch (same 4:5 proportions) frames its door.
  staircase: { position: 'absolute', top: 0, left: '-131%', width: '308%', height: '308%' },
  // The instruction is the screen's question: set large, in the story's serif, until it is answered.
  question: { fontFamily: Fonts.fraunces.medium, textAlign: 'center', maxWidth: 340, textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 12 },
  bubble: { borderRadius: 20, borderCurve: 'continuous', borderWidth: 1, paddingHorizontal: 16, paddingVertical: 12, gap: 4, marginRight: 24 },
  reply: { marginLeft: 24, marginRight: 0, borderBottomRightRadius: 6 },
  speaker: { fontFamily: Fonts.outfit.medium, fontSize: TypeScale.caption.fontSize, lineHeight: 16 },
  message: { fontFamily: Fonts.outfit.regular, fontSize: TypeScale.body.fontSize, lineHeight: TypeScale.body.lineHeight },
  // Two answers side by side, each a card with its own radio: there is one to pick.
  choices: { flexDirection: 'row', gap: 10 },
  choiceSlot: { flex: 1 },
  choice: { flex: 1, overflow: 'hidden', minHeight: 64, paddingHorizontal: 12, paddingVertical: 12, borderRadius: 18, borderCurve: 'continuous', borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  choiceText: { flex: 1, fontFamily: Fonts.outfit.medium, fontSize: TypeScale.bodySm.fontSize, lineHeight: 19 },
  keep: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingHorizontal: 10 },
  keepCopy: { flexShrink: 1 },
  keepLabel: { fontFamily: Fonts.outfit.medium, ...TypeScale.body },
  keepHint: { fontFamily: Fonts.lora.regularItalic, ...TypeScale.bodySm },
  closing: { fontFamily: Fonts.fraunces.regular, fontStyle: 'italic', fontSize: TypeScale.body.fontSize, lineHeight: 22, textAlign: 'center', paddingHorizontal: 8 },
});

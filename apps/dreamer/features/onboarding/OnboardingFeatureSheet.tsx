import React, { useEffect, useEffectEvent, useMemo, useState } from 'react';
import { Platform, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DURATION, EASE } from '@/shared/ui/motion/motion';
import { PressableScale } from '@/shared/ui/motion/PressableScale';
import { BottomSheetActions } from '@/shared/ui/BottomSheetActions';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { StandardBottomSheet } from '@/shared/ui/StandardBottomSheet';
import { DarkTheme } from '@/shared/design/journalTheme';
import { isTabletWindow } from '@/shared/design/layout';
import { getNoctaliaDesignTokens, type NoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { Fonts } from '@/shared/design/theme';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { CAPTURE_BEATS, CAPTURE_SCENE_END, CaptureStory } from './CaptureStory';
import { compactDialogue, DialogueStory, EXPLORE_BEATS, EXPLORE_FOLLOWUP, exploreSceneEnd, type DialogueControls, type DialogueReply } from './DialogueStory';
import { useDreamGlobePosition, type GlobePosition } from './DreamGlobe';
import type { DoorAssociation } from './doorQuestion';
import {
  HEADLINE_SETTLE, Headline, STORY_DEMO_STEP, StoryProgress, StoryScene, useFeatureStory,
} from './FeatureStory';
import { CONNECT_SCENE_END, SymbolConstellation, type SymbolName } from './SymbolConstellation';
import { StoryButton } from './story/StoryButton';
import { StoryFrame, SUBTITLE_SPACE, SUBTITLE_STAGGER } from './story/StoryFrame';
import { StoryNight } from './story/StoryNight';
import { STORY_EXIT, StorySwap } from './story/StorySwap';
import { lingerHold, readingHold, wordRevealDuration } from './story/StoryText';
import { useScreenReaderEnabled } from './story/useScreenReaderEnabled';
import { TypeScale } from '@/shared/design/typeScale';

export type OnboardingFeature = 'capture' | 'connect' | 'explore';
const CHAPTERS: OnboardingFeature[] = ['capture', 'connect', 'explore'];
const CHAPTER_ICONS = { capture: 'quote.opening', connect: 'sparkles', explore: 'bubble.left.and.bubble.right' } as const;
/** The story is told at night in either theme, like the onboarding it opens from. */
const NIGHT = getNoctaliaDesignTokens(DarkTheme, 'dark');
/** The scenes stop growing at this height: on a tablet the sheet stops with them. */
const TABLET_SHEET_HEIGHT = 780;

function StoryChapters({ feature, positions, disabled, onSelect }: {
  feature: OnboardingFeature; positions: ReadonlyMap<OnboardingFeature, number>;
  disabled: boolean; onSelect: (chapter: OnboardingFeature) => void;
}) {
  const { t } = useTranslation();
  const { width, fontScale } = useWindowDimensions();
  const chapters = CHAPTERS.map((id) => ({ id, label: t(`onboarding.feature.${id}.title`) }));
  // Allow for both 48 pt controls and the sheet's 24 pt side padding. Shorter
  // translations leave the longer chapters room to keep their label.
  const labelWidth = chapters.reduce((total, { label }) =>
    total + Math.max(44, label.length * TypeScale.bodySm.fontSize * fontScale * 0.57 + 12), 0);
  const showLabels = fontScale <= 1.4 && labelWidth <= Math.min(width - 144, styles.chapters.maxWidth);
  return <View style={styles.chapters}>
    {chapters.map(({ id, label }) => {
      const selected = id === feature;
      const step = positions.get(id);
      const color = selected ? NIGHT.accent.text : NIGHT.text.secondary;
      return <PressableScale key={id} testID={`btn.onboarding.feature.${id}`}
        accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected }} aria-pressed={selected}
        accessibilityValue={step === undefined ? undefined : { text: t('onboarding.progress', { current: step + 1, total: STORY_DEMO_STEP + 1 }) }}
        disabled={disabled} hitSlop={0} onPress={() => { if (!selected) onSelect(id); }}
        transitionProperties={['backgroundColor']}
        style={[styles.chapter, { backgroundColor: selected ? NIGHT.surface.active : 'transparent' }]}>
        {showLabels ? <Text numberOfLines={1} style={[styles.chapterLabel, { color }]}>{label}</Text>
          : <IconSymbol name={CHAPTER_ICONS[id]} size={20} color={color} />}
        {step !== undefined ? <StoryProgress step={step} active={selected} tokens={NIGHT} /> : null}
      </PressableScale>;
    })}
  </View>;
}

/** When each scene has played its part and its subtitle may follow. */
const SUBTITLE_DELAYS: Record<OnboardingFeature, readonly number[]> = {
  capture: [CAPTURE_BEATS.dream, CAPTURE_BEATS.forget, CAPTURE_BEATS.tell],
  // Once the thread has arrived and its symbol has answered.
  connect: [1100, 1100, 1300],
  explore: EXPLORE_BEATS.subtitles,
};

/** When a story slide's scene has finished moving, in milliseconds from its arrival. */
/** A told page with no sentence under its scene: the scene's own words are all it says. */
const isSilent = (feature: OnboardingFeature, step: number) => feature === 'explore' && step === EXPLORE_FOLLOWUP.step;

function sceneEnd(feature: OnboardingFeature, step: number, t: (key: string) => string): number {
  if (feature === 'capture') return CAPTURE_SCENE_END[step] ?? 0;
  if (feature === 'explore') return exploreSceneEnd(step, t);
  return CONNECT_SCENE_END;
}

/** One act of a chapter: its three told scenes, or the example they lead to. */
type Act = { feature: OnboardingFeature; step: number; resumed: boolean };
type Interactions = {
  globe: GlobePosition;
  inspections: Partial<Record<number, SymbolName>>;
  onInspect: (step: number, symbol: SymbolName) => void;
  dialogue: DialogueControls;
};

/**
 * A chapter is told in two acts: three scenes, then an example to touch. Within an act
 * nothing is cut: the scene carries on from page to page, the headline rolls and the
 * subtitle hands over. Between acts, and between chapters, the act that was there fades
 * as a whole while the next plays its entrance over it.
 */
function FeatureNarrative({ feature, step, resumed, reduced, tokens, stageHeight, frameHeight, interactions }: Act & {
  reduced: boolean; tokens: NoctaliaDesignTokens; stageHeight: number; frameHeight: number;
  interactions: Interactions;
}) {
  const act = useMemo<Act>(() => ({ feature, step, resumed }), [feature, step, resumed]);
  // Where the page sits in the whole story, to know which way it was turned.
  const order = CHAPTERS.indexOf(feature) * (STORY_DEMO_STEP + 1) + step;
  const [turn, setTurn] = useState<{ order: number; direction: 1 | -1; visit: number }>({ order, direction: 1, visit: 0 });
  if (turn.order !== order) setTurn({ order, direction: order > turn.order ? 1 : -1, visit: turn.visit + 1 });
  const direction = turn.order === order ? turn.direction : order > turn.order ? 1 : -1;
  // Going back and forward during the 240 ms crossfade must not revive the
  // outgoing door's selected answer after its footer has already reset.
  const actKey = feature === 'explore' && step === STORY_DEMO_STEP
    ? `explore-example-${turn.visit}`
    : `${feature}-${step === STORY_DEMO_STEP ? 'example' : 'story'}`;
  return <StorySwap swapKey={actKey} value={act} style={styles.fill}
    // The room around an act is its own, so the one leaving keeps its place to the point.
    // The told dream recedes further: the camera pulls back from its door to the example.
    itemStyle={styles.narrative} leave={{ scale: feature === 'capture' && step === STORY_DEMO_STEP ? 0.9 : 0.98 }}
    render={(shown) => <NarrativeAct act={shown} direction={direction} reduced={reduced} tokens={tokens}
      interactions={interactions} stageHeight={stageHeight} frameHeight={frameHeight} />} />;
}

function NarrativeAct({ act: { feature, step, resumed }, direction, reduced, tokens, stageHeight, frameHeight, interactions }: {
  act: Act; direction: 1 | -1; reduced: boolean; tokens: NoctaliaDesignTokens; stageHeight: number; frameHeight: number;
  interactions: Interactions;
}) {
  const { t } = useTranslation();
  const demo = step === STORY_DEMO_STEP;
  const scene = demo ? 'demo' : String(step);
  const body = isSilent(feature, step) ? '' : t(`onboarding.narrative.${feature}.${scene}.body`);
  // The dialogue example sets its own question, large, beside the door it is about.
  const dialogueExample = demo && feature === 'explore';
  const inspecting = feature === 'connect' && interactions.inspections[step] !== undefined;
  const readingEntry = demo && feature === 'capture' && interactions.globe.selected !== null;
  const { fontScale } = useWindowDimensions();
  const compact = dialogueExample && compactDialogue(stageHeight, fontScale);
  const titleStyle = demo && feature === 'connect' ? styles.mapTitle : styles.title;
  const sceneHeight = demo ? stageHeight : frameHeight - SUBTITLE_SPACE;
  const visual = feature === 'capture'
    ? <CaptureStory step={step} reduced={reduced || resumed} tokens={tokens} stageHeight={sceneHeight} globe={interactions.globe} />
    : feature === 'connect'
      ? <SymbolConstellation tokens={tokens} storyStep={demo ? undefined : step} stageHeight={sceneHeight}
          inspection={interactions.inspections[step]} onInspect={(symbol) => interactions.onInspect(step, symbol)} />
      : <DialogueStory step={step} tokens={tokens} stageHeight={sceneHeight} controls={interactions.dialogue} resumed={resumed} />;
  return <>
    {!compact ? <View style={[styles.copy, (!demo || dialogueExample || readingEntry || inspecting) && styles.storyCopy]}>
      <Headline text={t(`onboarding.narrative.${feature}.${scene}.title`)} pageKey={`${feature}-${step}`} direction={direction}
        lineHeight={titleStyle.lineHeight} style={[styles.title, titleStyle, { color: tokens.text.primary }]} />
      {demo && !dialogueExample && !readingEntry && !inspecting ? <StoryScene delay={resumed ? 0 : HEADLINE_SETTLE}>
        <Text style={[styles.body, { color: tokens.text.primary, textShadowColor: tokens.illustration.scrim }]}>{body}</Text>
      </StoryScene> : null}
    </View> : null}
    <View style={inspecting && styles.fill} testID={`component.onboarding.preview.${feature}`}>
      <View style={inspecting && styles.fill} testID={`component.onboarding.story.${feature}.${step}`}>
        {/* Each slide is a scene played in the same night; its sentence is the subtitle. */}
        {demo ? visual : <StoryFrame height={frameHeight} expand={inspecting} tokens={tokens} subtitle={body}
          subtitleDelay={resumed ? 0 : SUBTITLE_DELAYS[feature][step]} sceneKey={step}>
          <View style={[styles.sceneSlot, inspecting && styles.fill]}>{visual}</View>
        </StoryFrame>}
      </View>
    </View>
  </>;
}

// The night's decor runs past the sheet's edges. In a browser that made the sheet scroll
// sideways (trackpad, or a control scrolled into view), pushing the cross off its corner: clip it.
const WEB_SHEET_STYLE = (width: number) => ({ width, overflowX: 'clip' }) as unknown as ViewStyle;

type FooterLink = { label: string; testID: string; onPress: () => void };

/** How long a fresh page's skip ignores taps, in milliseconds. */
const SKIP_GUARD = 400;
/**
 * Pages that turn by themselves: the reader only watches the story unfold there (the
 * dream told from night to morning, one night after another, a dialogue line by line), so
 * a button would only interrupt. A button stays where the story changes subject, and
 * where the reader has something to touch.
 */
const AUTO_TURN_PAGES: Record<OnboardingFeature, readonly number[]> = { capture: [0, 1, 2], connect: [0, 1, 2], explore: [0, 1, 2] };

/**
 * The page-turning footer: one button, always in the same place. It arrives once
 * the scene has finished telling its part (`readyAt`, or once the reader has
 * answered when it is null), and its label names what comes next. The header's
 * back control turns pages the other way; the close button leaves at any time.
 */
function StoryFooter({ page, label, testID, readyAt, readyKey, tokens, onNext, skip, leave, autoTurn, held = false }: {
  /** The page it serves: each page starts its own wait, and the footer itself never leaves. */
  page: string;
  label: string; testID: string; readyAt: number | null; tokens: NoctaliaDesignTokens; onNext: () => void;
  /** Leaves the stories altogether, discreetly, under the button once it has arrived. */
  leave?: FooterLink;
  /** Turns the page by itself this long after the scene is over, instead of offering the button. */
  autoTurn?: number;
  /** Nothing turns by itself while the story is held: the reader is being asked something, or leaving. */
  held?: boolean;
  /** Changes when the wait starts over, such as a new answer that takes as long as the last one. */
  readyKey?: unknown;
  /** Turns the page without waiting for the scene, in the button's place: it gives way once the button arrives. */
  skip?: FooterLink;
}) {
  const startsReady = readyAt !== null && readyAt <= 0;
  // A page's skip ignores the first moments after the turn (`armed`), so a double tap cannot skip two pages.
  const [wait, setWait] = useState({ page, readyKey, ready: startsReady, armed: false });
  if (wait.page !== page || wait.readyKey !== readyKey) {
    setWait({ page, readyKey, ready: startsReady, armed: wait.page === page && wait.armed });
  }
  const { ready, armed: skipArmed } = wait;
  useEffect(() => {
    if (ready || readyAt === null) return;
    const timer = setTimeout(() => setWait((current) => (
      current.page === page && current.readyKey === readyKey ? { ...current, ready: true } : current
    )), readyAt);
    return () => clearTimeout(timer);
  }, [page, ready, readyAt, readyKey]);
  useEffect(() => {
    const timer = setTimeout(() => setWait((current) => (current.page === page ? { ...current, armed: true } : current)), SKIP_GUARD);
    return () => clearTimeout(timer);
  }, [page]);
  // A page that turns by itself keeps its skip and never shows the button.
  const offered = ready && autoTurn === undefined;
  const turnNow = useEffectEvent((from: string) => {
    if (page === from && !held && autoTurn !== undefined) onNext();
  });
  useEffect(() => {
    if (autoTurn === undefined || !ready || held) return;
    const timer = setTimeout(() => turnNow(page), autoTurn);
    return () => clearTimeout(timer);
  }, [autoTurn, held, page, ready]);
  // The button leaves with the words it had: the next page's only show once it is offered again.
  const [shownLabel, setShownLabel] = useState(label);
  if (offered && shownLabel !== label) setShownLabel(label);
  return <BottomSheetActions>
    <View>
      <StoryArrival shown={offered}>
        <StoryButton label={offered ? label : shownLabel} onPress={onNext} disabled={!offered} testID={testID} tokens={tokens} />
      </StoryArrival>
      {/* The skip waits with the reader in the button's place and fades out as the button
          arrives there: no row of its own, so the scene keeps the room under it. */}
      {skip ? <StoryArrival shown={!offered} after={STORY_EXIT} style={StyleSheet.absoluteFill}>
        {/* Once the button is there, the faded skip lets every tap through to it. On the web a
            parent's pointerEvents reaches only its direct children, so the text says it too. */}
        <PressableScale accessibilityRole="button" onPress={skip.onPress} disabled={offered || !skipArmed}
          pointerEvents={offered ? 'none' : 'auto'} testID={skip.testID} style={styles.link}>
          <Text pointerEvents="none" style={[styles.linkText, { color: tokens.text.secondary }]}>{skip.label}</Text>
        </PressableScale>
      </StoryArrival> : null}
    </View>
    {/* It holds its room while it waits, so the button never moves when it arrives. */}
    {leave ? <StoryArrival shown={offered}>
      <PressableScale accessibilityRole="button" onPress={leave.onPress} disabled={!offered}
        hitSlop={6} testID={leave.testID} style={styles.leave}>
        <Text style={[styles.leaveText, { color: tokens.text.secondary }]}>{leave.label}</Text>
      </PressableScale>
    </StoryArrival> : null}
  </BottomSheetActions>;
}

/**
 * A footer control rises into place when it becomes available; until then it holds its room,
 * hidden. It leaves faster than it came, so it is gone before the next page has settled.
 */
function StoryArrival({ shown, after = 0, style, children }: {
  shown: boolean; style?: StyleProp<ViewStyle>; children: React.ReactNode;
  /** Arrives this long after it is called for: time for what holds its place to have gone. */
  after?: number;
}) {
  return <Animated.View
    pointerEvents={shown ? 'auto' : 'none'}
    accessibilityElementsHidden={!shown}
    importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'}
    style={[style, {
      opacity: shown ? 1 : 0,
      transform: [{ translateY: shown ? 0 : 10 }],
      transitionProperty: ['opacity', 'transform'],
      transitionDuration: shown ? DURATION.normal : STORY_EXIT,
      transitionDelay: shown ? after : 0,
      transitionTimingFunction: EASE.out,
    }]}
  >{children}</Animated.View>;
}

export function OnboardingFeatureSheet({ feature: opening, visible = true, held = false, onClose, ending }: {
  /** The chapter the stories open on. */
  feature: OnboardingFeature; onClose: () => void;
  /**
   * False while the sheet slides away. It stays mounted until it has gone: unmounted while
   * shown, the platform sheet would leave as an empty white panel.
   */
  visible?: boolean;
  /** The reader is asked whether to leave: the story waits for the answer. */
  held?: boolean;
  /** How the last page ends the stories: its button's label and where it leads. */
  ending: { label: string; canKeepQuestion?: boolean; onFinish: (question?: DoorAssociation) => void };
}) {
  const { t } = useTranslation();
  const tokens = NIGHT;
  const reduced = useReducedMotion();
  const screenReader = useScreenReaderEnabled();
  const { height, width, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // Tall enough to be the night itself; the onboarding stays visible above it.
  const roomyHeight = Math.max(160, Math.min(height * 0.86, height - insets.top - insets.bottom - 40) - 24);
  const sheetHeight = isTabletWindow(width, height) ? Math.min(TABLET_SHEET_HEIGHT, roomyHeight) : roomyHeight;
  // The sheet turns its own chapters and pages: the scene and its footer change in one
  // render, and the onboarding behind the sheet is never rendered again.
  const story = useFeatureStory(CHAPTERS, opening);
  const feature = story.chapter;
  const step = story.step;
  const nextChapter = story.nextChapter;
  const demo = step === STORY_DEMO_STEP;
  const page = `${feature}-${step}`;
  // The sheet owns each chapter's place and choices. Off-screen scenes unmount,
  // and closing the demo discards the whole session.
  const globe = useDreamGlobePosition();
  const [inspections, setInspections] = useState<Interactions['inspections']>({});
  const [reply, setReply] = useState<DialogueReply | null>(null);
  const [keptQuestion, setKeptQuestion] = useState<DoorAssociation>();
  // Backing up within Explorer starts a new choice. Visiting another tab does not.
  if (feature === 'explore' && !demo && reply) {
    setReply(null);
    setKeptQuestion(undefined);
  }
  // Pages already read keep their button ready when the reader comes back to them.
  const [readPages, setReadPages] = useState<ReadonlySet<string>>(() => new Set());
  const turn = (go: () => void) => {
    if (!readPages.has(page)) setReadPages(new Set(readPages).add(page));
    if (feature === 'explore' && demo && reply?.duration) setReply({ ...reply, duration: 0 });
    go();
  };
  const resumed = readPages.has(page);
  const inspecting = feature === 'connect' && inspections[step] !== undefined;
  const awaitsAnswer = demo && feature === 'explore';
  const silent = isSilent(feature, step);
  const subtitle = silent ? '' : t(`onboarding.narrative.${feature}.${demo ? 'demo' : step}.body`);
  // Wait for the scene to finish moving and its subtitle to land, whichever comes last; the
  // example only needs its headline, and the dialogue example waits for the reader's answer
  // and Noctalia's reply.
  const readyAt = awaitsAnswer ? (reply === null ? null : reduced ? 0 : reply.duration)
    : reduced || resumed ? 0 : demo ? HEADLINE_SETTLE + DURATION.normal
      : silent ? sceneEnd(feature, step, t)
        : Math.max(SUBTITLE_DELAYS[feature][step] + wordRevealDuration(subtitle, SUBTITLE_STAGGER), sceneEnd(feature, step, t));
  const finish = !nextChapter && demo;
  // Only on a first reading, with motion and without a screen reader: a page come back to
  // with Back, or read at the reader's own pace, keeps its button.
  // It stays long enough after its subtitle for that sentence to be read.
  // And never under the reader's finger: a page they touched waits for them, with its button.
  const autoTurn = !reduced && !screenReader && !resumed && !inspecting && AUTO_TURN_PAGES[feature].includes(step)
    ? (silent ? lingerHold(t(EXPLORE_FOLLOWUP.key)) : readingHold(subtitle)) : undefined;
  // The skip turns the page at once, without waiting for the scene; on the unanswered
  // example it goes on without an answer.
  // Under the button, a way out of the whole introduction, except where the button already ends it.
  const leave = finish ? undefined : {
    label: t('onboarding.story.leave'), testID: 'btn.onboarding.story.leave',
    onPress: () => turn(ending.onFinish),
  };
  const skip = !demo || (awaitsAnswer && !reply) ? {
    label: t(awaitsAnswer ? 'onboarding.story.skip_answer' : 'onboarding.story.skip'), testID: 'btn.onboarding.story.skip',
    onPress: () => turn(() => (demo ? ending.onFinish() : story.next())),
  } : undefined;

  // The cross and Android Back ask first. A swipe cannot end the stories.
  return <StandardBottomSheet visible={visible} onClose={onClose} dismissBehavior="confirm-back" title={t(`onboarding.feature.${feature}.title`)} focusKey={page} rememberScroll
    testID="sheet.onboarding.feature" style={{ height: sheetHeight, ...(Platform.OS === 'web' ? WEB_SHEET_STYLE(width) : {}) }}
    surfaceColor={tokens.screen.background} transparentContent
    // The whole sheet is the night: sky, stars, and a shooting star at each page.
    background={<StoryNight tokens={tokens} page={{ key: `${feature}-${step}`, index: CHAPTERS.indexOf(feature) * 4 + step }} />}
    closeIconColor={tokens.text.primary}
    dragIndicatorColor={tokens.text.secondary} showsVerticalScrollIndicator={inspecting || (awaitsAnswer && (height < 780 || fontScale > 1.2))}
    headerContent={<StoryChapters feature={feature} positions={story.positions} disabled={held || !visible}
      onSelect={(chapter) => turn(() => story.open(chapter))} />}
    backButton={story.canGoBack ? { label: t('onboarding.back'), onPress: () => turn(story.back), testID: 'btn.onboarding.story.back' } : undefined}
    footer={<StoryFooter page={page} tokens={tokens} readyAt={readyAt} readyKey={awaitsAnswer ? reply : null} autoTurn={autoTurn} held={held || !visible}
      label={finish ? ending.label
        : t(demo ? `onboarding.narrative.continue.${nextChapter}` : `onboarding.narrative.${feature}.${step}.next`)}
      skip={skip} leave={leave}
      testID={demo ? 'btn.onboarding.story.continue' : 'btn.onboarding.story.next'}
      onNext={() => turn(() => {
        if (!demo) story.next();
        else if (nextChapter) story.open(nextChapter);
        else ending.onFinish(keptQuestion);
      })}
    />}
    closeButton={{ label: t('journal.detail.share_modal.close'), testID: 'btn.onboarding.feature.close' }}>
    {/* Only the narrative resets. The sheet host and its close control stay in place. */}
    <FeatureNarrative feature={feature} step={step} reduced={reduced} resumed={resumed} tokens={tokens}
      interactions={{
        globe, inspections,
        onInspect: (night, symbol) => setInspections((current) => ({ ...current, [night]: symbol })),
        dialogue: {
          answer: reply?.association,
          questionChoice: ending.canKeepQuestion ? { kept: keptQuestion, onChange: setKeptQuestion } : undefined,
          onAnswer: (answer) => {
            setKeptQuestion(undefined);
            setReply(answer);
          },
        },
      }}
      // The example's globe takes the room the copy and the button leave it.
      stageHeight={Math.max(200, Math.min(420, sheetHeight - 350))}
      // Leaves room under the scene for the button's glow.
      frameHeight={Math.max(230, Math.min(440, sheetHeight - 290))} />
  </StandardBottomSheet>;
}

const styles = StyleSheet.create({
  chapters: { width: '100%', maxWidth: 344, flexDirection: 'row', borderRadius: 16, backgroundColor: 'rgba(3,4,13,0.52)' },
  chapter: { flexGrow: 1, flexShrink: 1, minWidth: 44, height: 44, borderRadius: 16, alignItems: 'center', justifyContent: 'center', paddingBottom: 5 },
  chapterLabel: { fontFamily: Fonts.outfit.medium, fontSize: TypeScale.bodySm.fontSize, lineHeight: TypeScale.bodySm.lineHeight },
  // Air between the scene and the footer, so captions never touch the button.
  fill: { flexGrow: 1 },
  narrative: { flexGrow: 1, paddingTop: 4, paddingBottom: 20 },
  // Room for the word and a two-line sentence, so the image never jumps between slides.
  copy: { alignItems: 'center', gap: 10, paddingHorizontal: 8, paddingTop: 6, paddingBottom: 18, minHeight: 132 },
  // Above a scene, the word stands alone; the sentence plays as the scene's subtitle.
  storyCopy: { minHeight: 0, paddingBottom: 14 },
  sceneSlot: { width: '100%', alignItems: 'center', paddingHorizontal: 12 },
  title: { fontFamily: Fonts.fraunces.semiBold, fontSize: 44, lineHeight: 52, textAlign: 'center' },
  mapTitle: TypeScale.display,
  // Shaded like the subtitles, so it stays legible over the moon.
  body: { fontFamily: Fonts.outfit.regular, fontSize: TypeScale.body.fontSize, lineHeight: TypeScale.body.lineHeight, textAlign: 'center', maxWidth: 300, textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 12 },
  // Fills the button's place: the whole slot takes the tap, the words sit where the label will.
  link: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  linkText: { fontFamily: Fonts.outfit.medium, fontSize: TypeScale.bodySm.fontSize, lineHeight: 20 },
  // Smaller and quieter than the skip: a way out, not the way on.
  leave: { alignSelf: 'center', minHeight: 32, paddingHorizontal: 12, justifyContent: 'center' },
  leaveText: { fontFamily: Fonts.outfit.regular, fontSize: TypeScale.caption.fontSize, lineHeight: 18, textDecorationLine: 'underline' },
});

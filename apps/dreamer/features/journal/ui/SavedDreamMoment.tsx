import * as Haptics from 'expo-haptics';
import { Image, type ImageSource } from 'expo-image';
import React, { useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { AccessibilityInfo, Text, View, type StyleProp, type ViewInstance, type ViewStyle } from 'react-native';
import Animated, { useReducedMotion, type CSSStyle, type SharedValue } from 'react-native-reanimated';

import { PressableScale } from '@/shared/ui/motion';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { EASE } from '@/shared/ui/motion/motion';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { useTheme } from '@/shared/design/ThemeContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { TID } from '@/shared/platform/testIDs';
import { DreamStar } from '@/apps/dreamer/core/ui/DreamStar';
import { useLiveTestID } from './DecorativeCopy';
import { DreamSealMedallion } from './DreamSealMedallion';
import { DreamSealHalo, DreamSealOrbit } from './DreamSealOrbit';

import { DREAM_STORY, entrance, paintSettle, twinkle } from '@/apps/dreamer/features/journal/story/dreamStoryMotion';
import { GlintedWords } from '@/apps/dreamer/features/journal/story/GlintedWords';
import { PaintingCanvas } from '@/apps/dreamer/features/journal/story/PaintingCanvas';
import {
  SEAL_GOLD, SEAL_MEASURES, SealChoice, SealLegend, type SealMark,
} from '@/apps/dreamer/features/journal/story/sealMarks';

const MEDALLION = SEAL_MEASURES.medallion;
const ORBIT = SEAL_MEASURES.orbit;
/** Reopened entries give the story priority over the capture animation. */
export const READING_SEAL_SCALE = 0.6;
const CENTER = ORBIT / 2;
/** Keyframe offsets are kept to a hundredth of a percent, so beats a few milliseconds apart stay apart. */
const percent = (value: number, total: number) => `${Math.round((value / total) * 10000) / 100}%`;
/** The line under the seal, which the capture seal lands the dream's name below. */
const WORDS_LINE = 18;
/** The line under the seal when it holds a step to take, drawn as a button. */
const STEP_LINE = 48;

/** The inner orbit's stars, which take turns while the dream is read and stay lit after. */
const READING_STARS = [-60, 0, 60, 120, 180, 240].map((degrees) => {
  const radians = (degrees * Math.PI) / 180;
  return { x: CENTER + 94 * Math.cos(radians), y: CENTER + 94 * Math.sin(radians) };
});
const READING_STAR = 5;
/** The astrolabe's entrance has played by then: the orbit's, the longest, ends at 1480 ms. */
const ENTRANCE_MS = 1500;
/** After the seal's contact, the strike and the date engraved after it have played. */
const STRIKE_TAIL_MS = 1100;
/** After the seal's choice, its signs have faded when it found none to strike. */
const CHOICE_TAIL_MS = 300;

/**
 * The strike: the chosen sign meets the window and is pressed into it; the sky dims a
 * little under it, so the mark reads over the night, and the rim's ink spreads once.
 * Built outside the component: React Compiler does not take keyframes named by a call.
 */
function strikeMotion(reduced: boolean) {
  const contact = reduced ? 0 : DREAM_STORY.sealContact;
  const total = contact + 720;
  const at = (value: number) => percent(value, total);
  const base = { animationDuration: total, animationFillMode: 'both' } as const;
  return {
    emblem: (reduced ? {
      animationName: { from: { opacity: 0 }, to: { opacity: 1 } }, animationDuration: 240, animationFillMode: 'both',
    } : {
      ...base,
      animationTimingFunction: EASE.out,
      animationName: {
        '0%': { opacity: 0, transform: [{ scale: 1.1 }] },
        [at(contact)]: { opacity: 0, transform: [{ scale: 1.1 }] },
        [at(contact + 12)]: { opacity: 1, transform: [{ scale: 1.1 }] },
        [at(contact + 130)]: { opacity: 1, transform: [{ scale: 0.94 }] },
        [at(contact + 380)]: { opacity: 1, transform: [{ scale: 1 }] },
        '100%': { opacity: 1, transform: [{ scale: 1 }] },
      },
    }) as CSSStyle<ViewStyle>,
    wash: {
      ...base,
      animationTimingFunction: EASE.out,
      animationName: {
        '0%': { opacity: 0 }, [at(Math.max(0, contact - 150))]: { opacity: 0 },
        [at(contact + 150)]: { opacity: 0.32 }, '100%': { opacity: 0.32 },
      },
    } as CSSStyle<ViewStyle>,
    ripple: (reduced ? { opacity: 0 } : {
      ...base,
      animationTimingFunction: EASE.out,
      animationName: {
        '0%': { opacity: 0, transform: [{ scale: 1 }] },
        [at(contact)]: { opacity: 0, transform: [{ scale: 1 }] },
        [at(contact + 12)]: { opacity: 0.6, transform: [{ scale: 1 }] },
        '100%': { opacity: 0, transform: [{ scale: 1.24 }] },
      },
    }) as CSSStyle<ViewStyle>,
  };
}

/** Where the dream is in its story: just saved, being read, or read. */
export type { SealMark };

export type SavedDreamPhase = 'saved' | 'reading' | 'read';

/**
 * What the seal offers under it: the dream's reading, or the step that opens it, and while
 * the dream is read, that it is. Pressing the seal or its words takes the step.
 */
export type SavedDreamAction = {
  label: string;
  icon?: ComponentProps<typeof IconSymbol>['name'] | null;
  /** Absent while the dream is being read: the words only say so. */
  onPress?: () => void;
  disabled?: boolean;
  /** What pressing costs or opens, for assistive technologies. */
  hint?: string | null;
  testID?: string;
  /**
   * A step to take is drawn as a button under the seal: filled when it is the page's
   * next step, outlined when the page offers its next step elsewhere. Without it the
   * words only say where the dream is.
   */
  emphasis?: 'primary' | 'secondary';
};

/** The seal and the quiet link at the end of a reopened page share one destination. */
export function DreamStarLink({ onPress, children, details }: {
  onPress: () => void;
  children?: React.ReactNode;
  details?: string;
}) {
  const { t } = useTranslation();
  const tid = useLiveTestID();
  const { colors, mode } = useTheme();
  const { accent, atmosphere } = getNoctaliaDesignTokens(colors, mode);
  const label = t('journal.detail.saved.star');
  return (
    <PressableScale testID={tid(TID.Button.SavedDreamStar)} onPress={onPress} haptic="light"
      accessibilityRole="button" accessibilityLabel={label} accessibilityHint={t('journal.detail.saved.star_hint')}
      accessibilityValue={details ? { text: details } : undefined} className="self-center items-center">
      {children}
      <View className="min-h-[48px] flex-row items-center justify-center gap-2 px-3 py-2">
        {children ? (
          <GlintedWords light={atmosphere.sheen} glow={mode === 'dark' ? `${accent.text}73` : 'transparent'}
            className="shrink text-center font-display-medium text-[22px] leading-[28px] text-champagne-on">
            {label}
          </GlintedWords>
        ) : (
          <>
            <DreamStar size={30} />
            <Text className="shrink font-serif-italic text-[17px] leading-6 text-champagne-on">{label}</Text>
          </>
        )}
        <IconSymbol name="chevron.right" size={14} color={accent.text} />
      </View>
    </PressableScale>
  );
}

/**
 * The moment a captured dream lands in the journal: a window onto the night sky held
 * in an astrolabe, which settles into alignment once. It appears only on the arrival
 * from capture, so the motion budget of a success state is spent at most once per dream.
 * While the dream is read (Act II) the inner orbit's stars take turns, and they stay lit
 * once the reading has landed. While its illustration is made (Act III) a band of light
 * crosses the window; once painted, the dream's own image settles into it and the
 * medallion opens the full view. Under reduced motion the layers only fade in and the
 * looping stars and light hold still. Arriving from the capture seal, which ends on this
 * window already open, the window stays put and only the astrolabe settles around it.
 * The struck seal says the dream is saved, so the words under it offer the next step
 * instead (`action`). The star takes its own path to the sky. The save is still announced to
 * assistive technologies (`announce`). Its rim carries the dream's details: what it is
 * along the top, its date along the foot. On a dream page opened again it is drawn at
 * rest (`still`), at the head of the reading; only its material catches the light on reopening.
 */
export function SavedDreamMoment({
  phase = 'saved', painting = false, handedOver = false, sealing = null, artwork = null, landArtwork = true,
  onOpenStar, onOpenArtwork, onArtworkError, onArtworkDisplay, action = null, date = null, still = false, announce = false, wordsLine = true,
  artworkAway = false, surfaceLight, artworkScale = 1, sealRef, sealStyle, pinnedSealTestID,
}: {
  phase?: SavedDreamPhase;
  /**
   * The seal choosing, then struck with what the dream is when its pre-analysis has said
   * it; or, `settled`, already struck by the capture seal and shown as it was left.
   */
  sealing?: { mark: SealMark | null; settled?: boolean } | null;
  /** The capture seal has just shown this window: it is taken over rather than opened again. */
  handedOver?: boolean;
  /** The illustration job is running: the window is being painted. */
  painting?: boolean;
  /** The dream's own illustration, once it has landed. */
  artwork?: ImageSource | null;
  /** The illustration has left the window for the page's plate: the night shows through again. */
  artworkAway?: boolean;
  /** The illustration has just landed: it settles once. Later mounts show it at rest. */
  landArtwork?: boolean;
  onOpenArtwork?: () => void;
  onOpenStar?: () => void;
  /** The illustration could not be shown in the window. */
  onArtworkError?: () => void;
  onArtworkDisplay?: () => void;
  action?: SavedDreamAction | null;
  /** The dream's date, engraved along the foot of the rim. */
  date?: string | null;
  /** The live page drives the themed material; the preview page leaves it at rest. */
  surfaceLight?: SharedValue<number>;
  /** On a short page, the sticky seal can shrink while its caption stays full size. */
  artworkScale?: number;
  /** The window's location drives the illustration's flight onto the page. */
  sealRef?: React.Ref<ViewInstance>;
  sealStyle?: ComponentProps<typeof Animated.View>['style'];
  pinnedSealTestID?: string;
  /** Draw the astrolabe already settled. */
  still?: boolean;
  /** Just saved: the save is announced to assistive technologies. */
  announce?: boolean;
  /** The line under the seal is kept even without words, so what follows does not move when they come. */
  wordsLine?: boolean;
}) {
  const { t } = useTranslation();
  const tid = useLiveTestID();
  const announced = useRef(false);
  useEffect(() => {
    if (!announce || announced.current) return;
    announced.current = true;
    AccessibilityInfo.announceForAccessibility?.(t('recording.save.confirmation'));
  }, [announce, t]);
  const { colors, mode } = useTheme();
  const reduced = useReducedMotion();
  const noctalia = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);
  const dark = mode === 'dark';
  const accent = noctalia.accent.text;

  // Once come in, the astrolabe stays as it is: when a view holding it is rebuilt (a step
  // offered or taken, the illustration landing), its entrance does not play again.
  const [entered, setEntered] = useState(still || handedOver);
  useEffect(() => {
    if (entered) return;
    const timer = setTimeout(() => setEntered(true), ENTRANCE_MS);
    return () => clearTimeout(timer);
  }, [entered]);
  const motion = useMemo(() => (still || entered || handedOver ? { halo: null, orbit: null, medallion: null } : {
    halo: entrance(null, 1200, 0, reduced),
    orbit: entrance({ from: [{ rotate: '-24deg' }], to: [{ rotate: '0deg' }] }, 1400, 80, reduced),
    medallion: entrance({ from: [{ scale: 0.94 }], to: [{ scale: 1 }] }, 700, 0, reduced),
  }), [entered, handedOver, reduced, still]);
  // The words under the seal still enter afresh with each step they offer.
  const labelMotion = useMemo(
    () => (still ? null : entrance({ from: [{ translateY: 8 }], to: [{ translateY: 0 }] }, 400, 320, reduced)),
    [reduced, still]
  );
  const readingStars = useMemo(
    () => READING_STARS.map((_, index) => twinkle(index, READING_STARS.length, reduced)),
    [reduced]
  );
  const strike = useMemo(() => strikeMotion(reduced), [reduced]);
  const seal = sealing?.mark ?? null;
  const struckBefore = sealing?.settled === true;
  const struck = seal != null;
  useEffect(() => {
    if (!struck || struckBefore || process.env.EXPO_OS === 'web') return;
    const timer = setTimeout(() => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid).catch(() => {});
    }, reduced ? 0 : DREAM_STORY.sealContact);
    return () => clearTimeout(timer);
  }, [reduced, struckBefore, struck]);
  // The seal's choice and its strike play once too: once over, the seal shows them as they
  // were left, struck and engraved, or plain.
  const [ceremonyLeft, setCeremonyLeft] = useState(false);
  useEffect(() => {
    if (!sealing || struckBefore || ceremonyLeft) return;
    const timer = setTimeout(() => setCeremonyLeft(true), struck
      ? (reduced ? 0 : DREAM_STORY.sealContact) + STRIKE_TAIL_MS
      : DREAM_STORY.sealChoice + CHOICE_TAIL_MS);
    return () => clearTimeout(timer);
  }, [ceremonyLeft, reduced, sealing, struckBefore, struck]);
  const settled = struckBefore || ceremonyLeft;
  const settle = useMemo(() => (landArtwork ? paintSettle(reduced) : null), [landArtwork, reduced]);
  // An image source can exist before there are pixels to show over the brush.
  const canvas = painting;

  const medallion = (
    <DreamSealMedallion testID={tid('component.savedDream.sealWindow')}
      dreamLight={phase === 'saved' && !canvas && !artwork}
      theme={seal?.theme} lightPhase={surfaceLight} rimInk={accent} showEmblem={!canvas && (!artwork || artworkAway)}
      style={motion.medallion as StyleProp<ViewStyle>} emblemTestID={tid('component.savedDream.sealEmblem')}
      emblemStyle={settled ? undefined : strike.emblem as StyleProp<ViewStyle>}
      washStyle={settled ? undefined : strike.wash as StyleProp<ViewStyle>}>
      {canvas ? <PaintingCanvas testID={tid(TID.Component.SavedDreamPainting)} travel={MEDALLION} ink={SEAL_GOLD} brush={32} /> : null}
      {artwork ? (
        // Kept in place once gone, only unseen: the window does not change what it holds.
        <View collapsable={false} className="absolute inset-0" style={{ opacity: artworkAway || canvas ? 0 : 1 }}>
          <Animated.View testID={tid(TID.Component.SavedDreamArtwork)} className="absolute inset-0"
            style={settle as StyleProp<ViewStyle>}>
            <Image source={artwork} contentFit="cover" style={{ width: '100%', height: '100%' }} onError={onArtworkError} onDisplay={onArtworkDisplay} />
          </Animated.View>
        </View>
      ) : null}
    </DreamSealMedallion>
  );

  const takeStep = action?.onPress && !action.disabled ? action.onPress : undefined;
  // What the rim says, for assistive technologies: the rim itself is drawn, not read.
  const details = [seal?.legend, date].filter(Boolean).join(', ');
  const astrolabe = (
    <View className="items-center justify-center" style={{ width: ORBIT, height: ORBIT }}>
      <View
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        pointerEvents="none"
        className="absolute inset-0 items-center justify-center"
      >
        <DreamSealHalo glow={noctalia.atmosphere.glow} star={noctalia.atmosphere.star} dark={dark}
          style={motion.halo as StyleProp<ViewStyle>} />

        <Animated.View
          className="absolute"
          style={[{ width: ORBIT, height: ORBIT }, motion.orbit] as StyleProp<ViewStyle>}
        >
          <DreamSealOrbit ink={accent} />
          {phase === 'saved' ? null : READING_STARS.map((star, index) => (
            <Animated.View
              key={index}
              className="absolute rounded-full bg-champagne"
              style={[{
                left: star.x - READING_STAR / 2,
                top: star.y - READING_STAR / 2,
                width: READING_STAR,
                height: READING_STAR,
              }, phase === 'reading' ? readingStars[index] : null] as StyleProp<ViewStyle>}
            />
          ))}
        </Animated.View>
        {seal ? (
          <>
            {settled ? null : (
              <Animated.View className="absolute rounded-full" style={[{
                width: MEDALLION, height: MEDALLION, borderWidth: 1.5, borderColor: accent,
              }, strike.ripple] as StyleProp<ViewStyle>} />
            )}
            <View testID={tid('component.savedDream.sealLegend')} className="absolute left-0 top-0" style={{ width: ORBIT, height: ORBIT }}>
              <SealLegend text={seal.legend} reduced={reduced} still={settled || still} />
            </View>
          </>
        ) : null}
        {date ? (
          <View testID={tid('component.savedDream.sealDate')} className="absolute left-0 top-0" style={{ width: ORBIT, height: ORBIT }}>
            <SealLegend text={date} side="bottom" reduced={reduced} still={settled || still || (entered && !struck)}
              from={seal && !settled ? DREAM_STORY.sealContact + 240 : 320} />
          </View>
        ) : null}
      </View>

      {artwork && onOpenArtwork && !action ? (
        // Once painted, the window opens: pressing it shows the illustration full size. Once
        // the illustration has left for the plate, the same view stays, only no longer pressed.
        <PressableScale
          testID={tid(TID.Button.SavedDreamArtworkOpen)}
          onPress={artworkAway ? undefined : onOpenArtwork}
          disabled={artworkAway}
          accessibilityRole="button"
          accessibilityLabel={t('journal.detail.image.expand_accessibility')}
          accessibilityElementsHidden={artworkAway}
          importantForAccessibility={artworkAway ? 'no-hide-descendants' : 'auto'}
          className="rounded-full"
        >
          {medallion}
        </PressableScale>
      ) : (
        <View accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
          pointerEvents="none">
          {medallion}
        </View>
      )}
      {sealing && !settled && !reduced ? (
        <View accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
          pointerEvents="none" className="absolute left-0 top-0" style={{ width: ORBIT, height: ORBIT }}>
          <SealChoice mark={seal} ink={accent} choice={DREAM_STORY.sealChoice} contact={DREAM_STORY.sealContact} />
        </View>
      ) : null}
    </View>
  );
  const scaledOrbit = ORBIT * artworkScale;
  const orbitInset = (scaledOrbit - ORBIT) / 2;
  const scaledAstrolabe = artworkScale === 1 ? astrolabe : (
    <View style={{ width: scaledOrbit, height: scaledOrbit }}>
      <View style={{ width: ORBIT, height: ORBIT, position: 'absolute', left: orbitInset, top: orbitInset, transform: [{ scale: artworkScale }] }}>
        {astrolabe}
      </View>
    </View>
  );
  const sealVisual = sealRef ? (
    <Animated.View ref={sealRef} collapsable={false} testID={tid(pinnedSealTestID)} style={sealStyle}>
      {scaledAstrolabe}
    </Animated.View>
  ) : scaledAstrolabe;
  // One line, always kept, so the page under the seal holds still as the step changes (unless
  // a long step wraps); keyed, so the words enter afresh when the step they offer appears or
  // changes.
  const primaryStep = action?.emphasis === 'primary';
  const words = (!wordsLine || onOpenStar) && !action ? null : (
    <View className={onOpenStar ? 'items-center justify-center' : 'mt-3 items-center justify-center'}
      style={{ minHeight: wordsLine || action?.emphasis ? STEP_LINE : WORDS_LINE }}>
      {onOpenStar && primaryStep && action ? (
        <Text testID={tid(TID.Text.DreamDetailActionTitle)} accessibilityLiveRegion="polite"
          className="px-3 text-center font-serif-italic text-[16px] leading-[22px] text-ivory-muted">
          {action.label}
        </Text>
      ) : primaryStep && action ? (
        // The page's next step: its words in the book's type, catching the light.
        <Animated.View key={action.label} style={labelMotion as StyleProp<ViewStyle>}
          className={`flex-row items-center justify-center gap-2 px-2 py-2.5 ${action.disabled ? 'opacity-60' : ''}`}>
          {action.icon ? <IconSymbol name={action.icon} size={18} color={accent} /> : null}
          <View className="shrink">
            <GlintedWords testID={tid(TID.Text.DreamDetailActionTitle)} accessibilityLiveRegion="polite"
              light={noctalia.atmosphere.sheen} glow={`${accent}${dark ? '73' : '00'}`}
              className="text-center font-display-medium text-[21px] leading-[28px] text-champagne-on">
              {action.label}
            </GlintedWords>
            {takeStep ? (
              <View pointerEvents="none" className="absolute inset-x-0 bottom-0 h-px" style={{ backgroundColor: accent }} />
            ) : null}
          </View>
          {takeStep ? <IconSymbol name="chevron.right" size={18} color={accent} /> : null}
        </Animated.View>
      ) : action?.emphasis ? (
        <Animated.View key={action.label} style={labelMotion as StyleProp<ViewStyle>}
          className={`min-h-[48px] flex-row items-center justify-center gap-2 rounded-full border border-champagne px-6 py-2.5 ${
            action.disabled ? 'opacity-60' : ''}`}>
          {action.icon ? <IconSymbol name={action.icon} size={18} color={accent} /> : null}
          <Text testID={tid(TID.Text.DreamDetailActionTitle)} accessibilityLiveRegion="polite"
            className="shrink text-center font-sans-bold text-[15px] leading-[20px] text-champagne-on">
            {action.label}
          </Text>
        </Animated.View>
      ) : action ? (
        <Animated.View key={action.label} style={labelMotion as StyleProp<ViewStyle>}
          className={`flex-row items-center gap-1.5 ${action.disabled ? 'opacity-60' : ''}`}>
          {action.icon ? <IconSymbol name={action.icon} size={14} color={accent} /> : null}
          <Text testID={tid(TID.Text.DreamDetailActionTitle)} accessibilityLiveRegion="polite" numberOfLines={1}
            className="shrink text-center font-sans-medium text-[12px] leading-[18px] uppercase tracking-[2px] text-champagne-on">
            {action.label}
          </Text>
          {action.onPress && !action.disabled ? <IconSymbol name="chevron.right" size={12} color={accent} /> : null}
        </Animated.View>
      ) : null}
    </View>
  );

  return (
    <View testID={tid(TID.Component.SavedDreamMoment)} className="mb-6 items-center">
      {onOpenStar ? <DreamStarLink onPress={onOpenStar} details={details || undefined}>{sealVisual}</DreamStarLink> : null}
      {action?.onPress ? (
        <PressableScale testID={tid(action.testID)} onPress={takeStep} disabled={!takeStep} haptic="light"
          accessibilityRole="button" accessibilityLabel={action.label} accessibilityHint={action.hint ?? undefined}
          accessibilityValue={!onOpenStar && details ? { text: details } : undefined}
          accessibilityState={{ disabled: !takeStep }} className="items-center">
          {onOpenStar ? null : sealVisual}
          {words}
        </PressableScale>
      ) : (
        <>
          {/* Grouped only while the window holds no button of its own to press. */}
          {onOpenStar ? null : details && !(artwork && onOpenArtwork)
            ? <View accessible accessibilityRole="text" accessibilityLabel={details}>{sealVisual}</View>
            : sealVisual}
          {words}
        </>
      )}
    </View>
  );
}

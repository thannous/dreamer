import * as Haptics from 'expo-haptics';
import React, { useEffect, useState } from 'react';
import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { linear } from 'react-native-reanimated';

import { DURATION, EASE } from '@/shared/ui/motion/motion';
import type { NoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { Fonts } from '@/shared/design/theme';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { DreamGlobe } from './DreamGlobe';
import { STORY_DEMO_STEP } from './FeatureStory';
import { Sheen } from './story/Sheen';
import { STORY_EXIT, useLinger } from './story/StorySwap';
import { WordReveal, loopsUntil, wordCount } from './story/StoryText';
import { TypeScale } from '@/shared/design/typeScale';

// The 800 px painting stays sharp when the camera reaches the door.
const ARTWORK = require('../../../../docs-src/static/img/dreams/staircase-800w.webp');
const VOICE_BARS = [10, 20, 32, 24, 38, 26, 16, 10];
/**
 * Details of the dream that slip away on waking. Each leaves its own way (where it drifts,
 * how far it rises, how it turns, how long it lasts), so they scatter: nothing here can be
 * held, and two things lost the same way would read as a list being dismissed.
 */
const FADING = [
  { key: 'door', left: '-34%', top: '14%', dx: -30, rise: -84, turn: -9, delay: 300, duration: 2400 },
  { key: 'house', left: '62%', top: '46%', dx: 26, rise: -58, turn: 6, delay: 750, duration: 3000 },
] as const;

/** Beats of the telling scene, in milliseconds from the slide's arrival. */
export const CAPTURE_BEATS = {
  /** The dream has appeared and the moon has caught it; its subtitle can follow. */
  dream: 2300,
  /** The last detail is nearly gone; the subtitle names what happened as it leaves. */
  forget: 3200,
  /** The fragment is written, the dream returns, and we are carried to its door. */
  tell: 4200,
} as const;

/** Where the blue door sits in the staircase painting, as fractions of the card. */
const DOOR = { x: 0.58, y: 0.1 } as const;
/** How close the camera gets: enough to reach the door without uncovering an edge. */
const DOOR_ZOOM = 2.4;
/** Where the door lands in the card once the camera arrives. */
const DOOR_LANDING_Y = 0.22;
/** The door's middle once landed, where its light gathers. */
const DOOR_GLOW_Y = 0.3;
/** The telling scene, in milliseconds from the slide's arrival. */
const TELL = { fade: 1900, fadeFor: 500, push: 2300, pushFor: 2800, glow: 4000 } as const;
/** The fragment as it is written: when its first word starts, and the gap between words. */
const WORDS = { delay: 300, stagger: 150 } as const;
/**
 * How much of the light the words bring back; the rest returns as they give way to the
 * dream. Nearly all of it when the words are written beside the dream. Where a short
 * stage leaves them no room but over it, little: they must stay the thing that is read.
 */
const WORDS_LIGHT = { apart: 0.85, over: 0.3 } as const;
/**
 * The room the voice needs above the dream to be set beside it. Under the dream, the
 * fragment may run a little into the subtitle's room: the subtitle only comes later.
 */
const TELLING_ROOM = 48;
/** The voice and its fragment arrive, hold, then give way: shares of their time on screen. */
const TELL_IN = 10;
const TELL_HOLD = Math.round(TELL.fade / (TELL.fade + TELL.fadeFor) * 100);
/** On waking, the dream dims. */
const WAKE = { delay: 900, duration: 2600 } as const;
/** A scene come back to, or left early, settles this fast. */
const RETURN = DURATION.normal;
/**
 * The dream's arrival on the first slide: its glow first, the dream in it, then one pass of
 * moonlight. It waits for the sheet that carries it to have risen: nothing is told while the
 * page itself is still moving.
 */
const APPEAR = { glow: 300, glowFor: 900, delay: 750, duration: 1400, sheen: 1300, sheenFor: 950 } as const;

/**
 * When each telling scene has finished moving, in milliseconds from the slide's arrival.
 * Endless breathing (halo, float, door light) is left out: it never ends.
 */
export const CAPTURE_SCENE_END: readonly number[] = [
  Math.max(APPEAR.delay + APPEAR.duration, APPEAR.sheen + APPEAR.sheenFor),
  Math.max(...FADING.map((detail) => detail.delay + detail.duration)),
  TELL.push + TELL.pushFor,
];

/**
 * The light coming back word by word: a small rise as each word of the fragment is written,
 * a rest between them, and the last of it as the words give way. One transition with a
 * stepped curve, so nothing is scheduled from JS. `words` is the fragment's word count.
 */
function lightByWords(words: number, share: number) {
  const span = TELL.fade + TELL.fadeFor - WORDS.delay;
  // Long fragments (other languages) are written faster rather than outlasting the scene.
  const stagger = Math.min(WORDS.stagger, (TELL.fade - WORDS.delay - 200) / Math.max(1, words));
  const at = (ms: number) => `${Math.min(100, (ms / span) * 100).toFixed(2)}%` as `${number}%`;
  const points: (number | [number, `${number}%`])[] = [0];
  for (let word = 0; word < words; word += 1) {
    points.push([(share * word) / words, at(word * stagger)]);
    points.push([(share * (word + 1)) / words, at(word * stagger + stagger * 0.8)]);
  }
  points.push([share, at(TELL.fade - WORDS.delay)], 1);
  return { transitionDuration: span, transitionDelay: WORDS.delay, transitionTimingFunction: linear(...points) };
}

/** A colour with its alpha, as the `#RRGGBBAA` a CSS gradient takes. */
const tint = (hex: string, alpha: number) => `${hex}${Math.round(alpha * 255).toString(16).padStart(2, '0')}`;

/**
 * Raconter, told as a night: a dream appears, slips away on waking, then comes
 * back once it is told. Each scene plays once when its slide arrives.
 */
export function CaptureStory({ step, reduced, tokens, stageHeight, onDreamChange }: {
  step: number; reduced: boolean; tokens: NoctaliaDesignTokens; stageHeight: number; onDreamChange?: (index: number) => void;
}) {
  // The camera that reached the door pulls back: the dream is one among many. Hidden from
  // its first frame, like every entrance.
  if (step === STORY_DEMO_STEP) return <Animated.View style={{
    opacity: 0,
    animationName: {
      from: { opacity: 0, ...(!reduced ? { transform: [{ scale: 1.08 }] } : {}) },
      to: { opacity: 1, ...(!reduced ? { transform: [{ scale: 1 }] } : {}) },
    },
    animationDuration: DURATION.slow, animationTimingFunction: EASE.out, animationFillMode: 'both',
  }}><DreamGlobe tokens={tokens} stageHeight={stageHeight} onSelectionChange={onDreamChange} /></Animated.View>;
  return <DreamTold step={step} reduced={reduced} tokens={tokens} stageHeight={stageHeight} />;
}

/**
 * The three told scenes share one dream: the same card appears, dims and comes back, so a
 * page turn never cuts it. Each scene is where the card is heading (a transition), not a
 * film replayed from its start: turning the page early, or back, carries on from wherever
 * the card is. Read forward, a scene takes its time; come back to, it settles at once.
 */
function DreamTold({ step, reduced, tokens, stageHeight }: {
  step: number; reduced: boolean; tokens: NoctaliaDesignTokens; stageHeight: number;
}) {
  const { t } = useTranslation();
  const fragment = t('onboarding.story.capture.fragment');
  const [visit, setVisit] = useState({ step, forward: step === 0 });
  if (visit.step !== step) setVisit({ step, forward: step > visit.step });
  const forward = visit.step === step ? visit.forward : step > visit.step;
  // Only a story opened on its first page sees the dream appear.
  const [appears] = useState(step === 0 && !reduced);
  const cardHeight = Math.max(120, Math.min(240, stageHeight - 40));
  const cardWidth = cardHeight * 0.76;
  const reach = Math.min(1.45, (stageHeight - 16) / cardHeight);
  const told = step === 2;
  // The voice above the dream and its words under it, wherever the stage has the room:
  // the dream then comes back in plain sight while it is told, with nothing written over it.
  const room = (stageHeight - cardHeight) / 2;
  const apart = room >= TELLING_ROOM;
  const settle = { transitionDuration: RETURN, transitionDelay: 0, transitionTimingFunction: EASE.out } as const;
  const paced = forward && !reduced;
  // On waking the image dims and shrinks a little; told, it comes back into the light.
  const light = {
    opacity: step === 1 ? (reduced ? 0.35 : 0.16) : 1,
    transitionProperty: 'opacity' as const,
    ...(!paced ? settle
      : step === 1 ? { transitionDuration: WAKE.duration, transitionDelay: WAKE.delay, transitionTimingFunction: EASE.inOut }
        : told ? lightByWords(wordCount(fragment), apart ? WORDS_LIGHT.apart : WORDS_LIGHT.over) : settle),
  };
  // Then the camera climbs the staircase to the blue door it was all about.
  const push = !paced ? settle : told
    ? { transitionDuration: TELL.pushFor, transitionDelay: TELL.push, transitionTimingFunction: EASE.inOut }
    : step === 1 ? { transitionDuration: WAKE.duration, transitionDelay: WAKE.delay, transitionTimingFunction: EASE.inOut } : settle;
  // As it dims it also sinks a little, while its details rise away from it.
  const size = {
    transform: [{ translateY: step === 1 && !reduced ? 6 : 0 }, { scale: reduced ? 1 : told ? reach : step === 1 ? 0.95 : 1 }],
    transitionProperty: 'transform' as const, ...push,
  };
  const camera = {
    transform: told && !reduced ? [
      { translateX: (0.5 - DOOR.x) * cardWidth },
      { translateY: (DOOR_LANDING_Y - DOOR.y) * cardHeight },
      { scale: DOOR_ZOOM },
    ] : [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }],
    transitionProperty: 'transform' as const, ...push,
  };
  // What a scene adds to the dream stays long enough to fade when the page turns early.
  const drifting = useLinger(step === 1 && paced);
  const telling = useLinger(told && (paced || reduced));
  const haloSize = cardHeight * 1.9;
  // One soft tap when the dream is back, at the moment the words have given way to it.
  useEffect(() => {
    if (!told || !paced || process.env.EXPO_OS === 'web') return;
    const timer = setTimeout(() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft).catch(() => {}); }, TELL.fade + TELL.fadeFor);
    return () => clearTimeout(timer);
  }, [paced, told]);

  return <View style={[styles.stage, { height: stageHeight }]}>
    {/* The dream's own glow, on the first scene only: it fades with the night. */}
    {!reduced ? <Animated.View accessible={false} pointerEvents="none" style={[styles.halo, {
      width: haloSize, height: haloSize, opacity: step === 0 ? 1 : 0,
      transitionProperty: 'opacity', transitionDuration: DURATION.slow, transitionTimingFunction: EASE.out,
    }]}>
      {/* The light comes first: the dream forms in it, not beside it. */}
      <Animated.View style={[StyleSheet.absoluteFill, appears && {
        opacity: 0,
        animationName: { from: { opacity: 0, transform: [{ scale: 0.7 }] }, to: { opacity: 1, transform: [{ scale: 1 }] } },
        animationDuration: APPEAR.glowFor, animationDelay: APPEAR.glow, animationTimingFunction: EASE.out, animationFillMode: 'both',
      }]}>
        <Animated.View style={[StyleSheet.absoluteFill, {
          backgroundImage: `radial-gradient(circle at 50% 50%, ${tint(tokens.accent.text, 0.5)} 0%, ${tint(tokens.accent.text, 0.2)} 38%, ${tint(tokens.accent.text, 0)} 70%)`,
          opacity: 0.5,
          animationName: { from: { opacity: 0.5, transform: [{ scale: 0.9 }] }, to: { opacity: 0.95, transform: [{ scale: 1.05 }] } },
          animationDuration: 2800, animationIterationCount: 'infinite', animationDirection: 'alternate', animationTimingFunction: EASE.inOut,
          animationPlayState: step === 0 ? 'running' : 'paused',
        }]} />
      </Animated.View>
    </Animated.View> : null}
    {/* The dream appears out of the dark… Hidden from its first frame: an entrance takes a frame to start. */}
    <Animated.View style={appears ? {
      opacity: 0,
      animationName: { from: { opacity: 0, transform: [{ scale: 0.86 }] }, to: { opacity: 1, transform: [{ scale: 1 }] } },
      animationDuration: APPEAR.duration, animationDelay: APPEAR.delay, animationTimingFunction: EASE.out, animationFillMode: 'both',
    } : null}>
      {/* …and floats, as dreams do, until the camera sets off: it then holds where it is. */}
      <Animated.View style={!reduced && {
        animationName: { from: { transform: [{ translateY: 4 }] }, to: { transform: [{ translateY: -4 }] } },
        animationDuration: 3200, animationIterationCount: 'infinite', animationDirection: 'alternate', animationTimingFunction: EASE.inOut,
        animationPlayState: told ? 'paused' : 'running',
      }}>
        <Animated.View style={light}>
          <Animated.View style={size}>
            <View accessible={false} style={[styles.card, { width: cardWidth, height: cardHeight, borderColor: tokens.surface.border }]}>
              <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: `${DOOR.x * 100}% ${DOOR.y * 100}%` }, camera]}>
                <Image source={ARTWORK} style={StyleSheet.absoluteFill} contentFit="cover" />
              </Animated.View>
              {/* Once it has formed, the moon catches it. */}
              {appears && step === 0 ? <Sheen color={tokens.illustration.text} delay={APPEAR.sheen} duration={APPEAR.sheenFor} strength={0.27} /> : null}
              {/* Light from behind the door once we reach it. It breathes on a wrapper: on iOS,
                  changing the opacity of the shadowed view itself rebuilds its shadow each frame. */}
              {told && !reduced ? <Animated.View pointerEvents="none" style={[styles.doorGlow, {
                left: cardWidth / 2 - 30, top: cardHeight * DOOR_GLOW_Y - 30,
                opacity: 0,
                animationName: {
                  '0%': { opacity: 0, transform: [{ scale: 0.7 }] },
                  '40%': { opacity: 0.28, transform: [{ scale: 1 }] },
                  '100%': { opacity: 0.14, transform: [{ scale: 1.2 }] },
                },
                // Three breaths as we arrive, then it rests lit: nothing here needs to move for ever.
                animationDuration: 2400, animationDelay: paced ? TELL.glow : RETURN, animationIterationCount: 5, animationDirection: 'alternate',
                animationTimingFunction: EASE.inOut, animationFillMode: 'both',
              }]}>
                <View style={[styles.doorGlowLight, {
                  backgroundColor: tokens.illustration.text,
                  boxShadow: [{ offsetX: 0, offsetY: 0, blurRadius: 40, spreadDistance: 8, color: tokens.illustration.text }],
                }]} />
              </Animated.View> : null}
            </View>
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </Animated.View>

    {/* On waking its details drift off, each its own way. */}
    {drifting ? <Animated.View pointerEvents="none" style={[styles.detailLayer, { width: cardWidth, height: cardHeight }, leaving(step === 1)]}>
      {FADING.map((detail) => <Animated.View key={detail.key} accessible={false} style={[styles.detail, {
        left: detail.left, top: detail.top, borderColor: tokens.accent.text, backgroundColor: tokens.illustration.scrim,
        opacity: 0,
        // It settles, then slips: slowly at first, faster as it gets away, and it is still
        // in sight for most of the way, so the eye follows it out.
        animationName: {
          '0%': { opacity: 0, transform: [{ translateX: 0 }, { translateY: 8 }, { rotate: '0deg' }] },
          '14%': { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }, { rotate: '0deg' }] },
          '45%': { opacity: 1, transform: [{ translateX: detail.dx * 0.12 }, { translateY: detail.rise * 0.1 }, { rotate: `${detail.turn * 0.15}deg` }] },
          '78%': { opacity: 0.85, transform: [{ translateX: detail.dx * 0.55 }, { translateY: detail.rise * 0.55 }, { rotate: `${detail.turn * 0.6}deg` }] },
          '100%': { opacity: 0, transform: [{ translateX: detail.dx }, { translateY: detail.rise }, { rotate: `${detail.turn}deg` }] },
        },
        animationDuration: detail.duration, animationDelay: detail.delay, animationTimingFunction: 'linear', animationFillMode: 'both',
      }]}>
        <Text style={[styles.detailText, { color: tokens.illustration.text }]}>
          {t(`onboarding.feature.constellation.symbol.${detail.key}`)}
        </Text>
      </Animated.View>)}
    </Animated.View> : null}

    {/* Told in a few words: a voice, then the fragment written, which give way to the dream. */}
    {telling ? <Animated.View pointerEvents="none" style={[apart ? styles.tellingApart : styles.telling, leaving(told)]}>
      <Animated.View style={[apart ? styles.tellingApartWords : styles.tellingWords, !reduced && {
        opacity: 0,
        animationName: { '0%': { opacity: 0 }, [`${TELL_IN}%`]: { opacity: 1 }, [`${TELL_HOLD}%`]: { opacity: 1 }, '100%': { opacity: 0 } },
        animationDuration: TELL.fade + TELL.fadeFor, animationTimingFunction: 'linear', animationFillMode: 'both',
      }]}>
        <View accessible={false} style={[styles.voice, apart && { position: 'absolute', top: (room - 40) / 2 }]}>
          {VOICE_BARS.map((height, index) => <Animated.View key={index} style={[
            styles.voiceBar, { height, backgroundColor: tokens.accent.text },
            !reduced && {
              animationName: { from: { opacity: 0.45, transform: [{ scaleY: 0.3 }] }, to: { opacity: 1, transform: [{ scaleY: 1 }] } },
              animationDuration: DURATION.slow, animationDelay: index * 90, animationTimingFunction: EASE.inOut,
              // The voice stops once the fragment has faded: a hidden loop still costs a frame each time.
              animationIterationCount: loopsUntil(TELL.fade + TELL.fadeFor, DURATION.slow), animationDirection: 'alternate', animationFillMode: 'both',
            },
          ]} />)}
        </View>
        <View style={apart && { position: 'absolute', left: 0, right: 0, top: stageHeight - room + 8 }}>
          <WordReveal text={fragment} delay={WORDS.delay} stagger={WORDS.stagger} caret={tokens.accent.text}
            caretUntil={TELL.fade + TELL.fadeFor}
            style={[styles.fragment, { color: tokens.illustration.text, textShadowColor: tokens.illustration.scrim }]} />
        </View>
      </Animated.View>
    </Animated.View> : null}
  </View>;
}

/** What a scene added fades when its page is turned before it has finished. */
const leaving = (shown: boolean) => ({
  opacity: shown ? 1 : 0,
  transitionProperty: 'opacity' as const, transitionDuration: STORY_EXIT, transitionTimingFunction: EASE.out,
});

const styles = StyleSheet.create({
  stage: { width: '100%', alignItems: 'center', justifyContent: 'center' },
  halo: { position: 'absolute' },
  tellingWords: { alignItems: 'center', gap: 14 },
  card: { borderRadius: 18, borderCurve: 'continuous', borderWidth: 1, overflow: 'hidden' },
  detailLayer: { position: 'absolute' },
  doorGlow: { position: 'absolute', width: 60, height: 60 },
  doorGlowLight: { width: 60, height: 60, borderRadius: 30 },
  detail: { position: 'absolute', borderWidth: 1, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  detailText: { fontFamily: Fonts.fraunces.medium, fontSize: TypeScale.body.fontSize, lineHeight: TypeScale.body.lineHeight },
  telling: { position: 'absolute', left: 16, right: 16 },
  tellingApart: { position: 'absolute', top: 0, bottom: 0, left: 16, right: 16 },
  tellingApartWords: { flex: 1, alignItems: 'center' },
  voice: { flexDirection: 'row', height: 40, gap: 5, alignItems: 'center' },
  voiceBar: { width: 4, borderRadius: 2 },
  // A soft shadow keeps the words legible over the brightening dream.
  fragment: { fontFamily: Fonts.fraunces.medium, fontSize: TypeScale.h2.fontSize, lineHeight: 30, textAlign: 'center', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 10 },
});

import type { ViewStyle } from 'react-native';
import { cubicBezier, type CSSStyle } from 'react-native-reanimated';

import { EASE } from '@/shared/ui/motion/motion';

/**
 * The dream story's choreography, in one place: what happens to a dream after capture,
 * told on one object (the saved moment's medallion) and the reading below it.
 *
 *   Threshold — when the capture conversation ends, the narrator's answers are woven into
 *       one account (stars take turns while the formatter works). The account then arrives
 *       as a page: the card settles, a star lights between two threads, the paragraphs
 *       follow one another.
 *   Prologue — once the dream is durably saved, written or told, night falls over the
 *       draft and the dream journal opens under a lamp, on the previous dream's page,
 *       which turns over to a fresh one. A pen draws a ring, then writes the name the
 *       pre-analysis gives the dream, waiting for it a few seconds at most. The reader dives
 *       into the page until it is the dream's own page, and the night fills the ring,
 *       which is the medallion.
 *   I.  Saved — the astrolabe settles once around a window onto the night sky.
 *       The seal is struck: the emblem of the dream's theme is pressed into the window and
 *       its type and theme are engraved around it. Then the page writes the dream's name.
 *   II. Read  — while the analysis runs, its stars light one after another (no fake
 *       progress: the loop says "working", never "73 %"). When the reading lands, the
 *       dream's real symbols ignite as a constellation, the thread draws itself, then the
 *       reading follows chapter by chapter.
 *   III. Painted — while the illustration is made, a band of light sweeps the window like
 *       a brush. When it lands, the painting settles into the medallion and into the page
 *       where the reader is, never above them: the cover is the at-rest state of a later
 *       visit, so nothing the reader is looking at moves.
 *   Epilogue — back in the journal, the dream's card glows once.
 *
 * Every authored entrance plays once, when the state change is observed on screen.
 * A return visit shows the settled state. Under reduce motion nothing travels and the
 * staggers collapse; the waiting stars hold still and the copy carries the state.
 *
 * Milliseconds.
 */
export const DREAM_STORY = {
  /** One full pass of the waiting stars; each star takes its turn within it. */
  twinkleCycle: 2400,
  /** Leaves time for the reading to scroll into view before the first star ignites. */
  revealLead: 450,
  starIgnite: 520,
  starStep: 360,
  thread: 420,
  /**
   * The pace of the capture screen's seal, from the save to the saved moment: turned,
   * ringed, named, entered, filled. Its beats are set against this length; the seal itself
   * lasts as long as the pre-analysis keeps the pen waiting, and the name takes to write.
   */
  prologue: 4800,
  /** The seal's veil outlasts the screen transition that covers it. */
  prologueVeilHold: 700,
  /**
   * The arrival names the dream: once the page has come in, the seal is struck with what
   * the dream is, then its name is written. The categorization still on its way is waited
   * for this long at most.
   */
  namingFrom: 700,
  namingHold: 1000,
  /**
   * How long after the save the pre-analysis is waited for: only past this does a dream
   * take its first words as its name.
   */
  nameDeadline: 5000,
  /**
   * The four signs turn on the astrolabe while the seal chooses; the chosen one glides
   * into the window and is pressed there, and the legend is engraved around it.
   */
  sealChoice: 1500,
  sealContact: 2150,
  sealStrike: 3050,
  /** One pass of the light band across a canvas being painted. */
  paintSweep: 2600,
  /** How long to hold the displayed painting in the seal before it can leave. */
  paintSettle: 1200,
  /** The threshold page: the card settling, then its star and threads. */
  recapCard: 480,
  recapStar: 180,
  recapThread: 520,
  recapTitle: 120,
  /** Each paragraph of the account, and the step between two paragraphs. */
  recapLine: 560,
  recapLineStep: 150,
  recapLineLead: 360,
  /** The journal card's single glow, in and out. */
  epilogueHalo: 1800,
  /** A step's words catching the light: the first pass, then one pass per cycle. */
  glintLead: 700,
  glintPass: 1500,
  glintCycle: 4500,
} as const;

/**
 * The prologue's curve: gentler than `EASE.inOut`, whose steep middle makes every keyframe
 * of a long story start late and stop short, so nothing in the dream snaps into place.
 */
export const DREAM_EASE = cubicBezier(0.4, 0, 0.2, 1);

/** Under reduce motion a stagger is still motion; it collapses to a near-simultaneous fade. */
export const reducedDelay = (delay: number): number => Math.min(delay, 120);

type Transform = NonNullable<ViewStyle['transform']>;

/** A paused loop asks for no frame and keeps its phase, so it takes up again where it was. */
const playState = (paused: boolean) => (paused ? 'paused' : 'running');

/** A one-time entrance. Reduced motion keeps the fade and drops the travel. */
export const entrance = (
  travel: { from: Transform; to: Transform } | null,
  durationMs: number,
  delayMs: number,
  reduced: boolean
): CSSStyle => {
  const moves = travel && !reduced;
  return {
    animationName: {
      from: { opacity: 0, ...(moves ? { transform: travel.from } : null) },
      to: { opacity: 1, ...(moves ? { transform: travel.to } : null) },
    },
    animationDuration: durationMs,
    animationDelay: reduced ? reducedDelay(delayMs) : delayMs,
    animationTimingFunction: EASE.out,
    animationFillMode: 'both',
  };
};

/**
 * Star `index` of `count` taking its turn in the waiting loop. A state indication that
 * runs only while the analysis does. Reduced motion holds every star at rest instead.
 */
export const twinkle = (index: number, count: number, reduced: boolean, paused = false): CSSStyle => (reduced
  ? { opacity: 0.55 }
  : {
      animationName: {
        '0%': { opacity: 0.14, transform: [{ scale: 0.8 }] },
        '16%': { opacity: 1, transform: [{ scale: 1.25 }] },
        '42%': { opacity: 0.14, transform: [{ scale: 0.8 }] },
        '100%': { opacity: 0.14, transform: [{ scale: 0.8 }] },
      },
      animationDuration: DREAM_STORY.twinkleCycle,
      animationDelay: (DREAM_STORY.twinkleCycle / count) * index,
      animationIterationCount: 'infinite',
      animationTimingFunction: EASE.inOut,
      animationFillMode: 'both',
      animationPlayState: playState(paused),
    });

/**
 * The band of light crossing a canvas while the illustration is made: a state indication
 * that runs only while the image job does. Reduced motion holds the band still.
 */
export const paintSweep = (travel: number, reduced: boolean, paused = false): CSSStyle => (reduced
  ? { opacity: 0.5 }
  : {
      animationName: {
        from: { transform: [{ translateX: -travel }, { rotate: '18deg' }] },
        to: { transform: [{ translateX: travel }, { rotate: '18deg' }] },
      },
      animationDuration: DREAM_STORY.paintSweep,
      animationIterationCount: 'infinite',
      animationTimingFunction: EASE.inOut,
      animationPlayState: playState(paused),
    });

/**
 * The brush over a canvas being painted, laying strokes back and forth with the band's
 * pass. A state indication like the band; reduced motion holds the brush still.
 */
export const brushStroke = (reduced: boolean, paused = false): CSSStyle | null => (reduced
  ? null
  : {
      animationName: {
        from: { transform: [{ translateX: -5 }, { translateY: 2 }, { rotate: '-16deg' }] },
        to: { transform: [{ translateX: 5 }, { translateY: -2 }, { rotate: '10deg' }] },
      },
      animationDuration: DREAM_STORY.paintSweep / 2,
      animationIterationCount: 'infinite',
      animationDirection: 'alternate',
      animationTimingFunction: EASE.inOut,
      animationPlayState: playState(paused),
    });

/** Fade in the decoded painting without moving its frame. */
export const paintSettle = (reduced: boolean): CSSStyle =>
  entrance(null, 280, 0, reduced);

/** When paragraph `index` of the threshold page starts; long accounts stop staggering after six. */
export const recapLineDelay = (index: number): number =>
  DREAM_STORY.recapLineLead + Math.min(index, 6) * DREAM_STORY.recapLineStep;

/** When a threshold page of `count` paragraphs has been told and may rest. */
export const recapSettled = (count: number): number => recapLineDelay(count) + DREAM_STORY.recapCard + 100;

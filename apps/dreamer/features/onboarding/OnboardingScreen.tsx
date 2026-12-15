import { QAEnvironmentPicker } from '@/apps/dreamer/core/qa/EnvironmentPicker';
import { scheduleIdleTask } from '@/shared/platform/scheduleIdleTask';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { StandardBottomSheet } from '@/shared/ui/StandardBottomSheet';
import { PressableScale } from '@/shared/ui/motion/PressableScale';
import { DURATION, EASE } from '@/shared/ui/motion/motion';
import type { OnboardingFeature } from '@/apps/dreamer/features/onboarding/OnboardingFeatureSheet';
import type { DoorAssociation } from './doorQuestion';
import { LoopConstellation, type LoopNode } from '@/apps/dreamer/features/onboarding/story/LoopConstellation';
import { NightSky } from '@/apps/dreamer/features/onboarding/story/NightSky';
import { STORY, TRAVEL, reducedDelay } from '@/apps/dreamer/features/onboarding/story/storyMotion';
import { StorySwap, useOutgoing } from '@/apps/dreamer/features/onboarding/story/StorySwap';
import { ChoiceMark } from '@/apps/dreamer/features/onboarding/story/ChoiceMark';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { DarkTheme } from '@/shared/design/journalTheme';
import { getLegalLink } from '@/shared/platform/legalLinks';
import { Fonts } from '@/shared/design/theme';
import { useContentWindow } from '@/shared/design/ContentWindowContext';
import { useOnboarding } from '@/apps/dreamer/features/onboarding/OnboardingContext';
import { SIGN_IN_ROUTE } from '@/apps/dreamer/features/settings/accountRoutes';
import { useTheme } from '@/shared/design/ThemeContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { getPaywallTrigger, trackProductEvent } from '@/shared/analytics/analytics';
import { attempt, whileHeld } from '@/shared/platform/attempt';
import { isOnboardingFeatureSheetsEnabled } from '@/shared/platform/env';
import { peekReturnToPaywallTrigger } from '@/shared/auth/navigationIntents';
import { getAuthReturnSnapshot } from '@/shared/auth/returnIntent';
import { buildPaywallHref } from '@/apps/dreamer/features/paywall/route';
import type { OnboardingPath, OnboardingStep } from '@/apps/dreamer/features/onboarding/state';
import { markPerformance } from '@/shared/platform/performanceTrace';
import {
  getProductAnalyticsPreference,
  isProductAnalyticsAvailable,
  setProductAnalyticsEnabled,
} from '@/shared/analytics/productAnalytics';
import { TID } from '@/shared/platform/testIDs';
import { Asset } from 'expo-asset';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
  findNodeHandle,
  useWindowDimensions,
  type ColorValue,
  type LayoutChangeEvent,
  type TextStyle,
  type ViewStyle,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { useReducedMotion, type CSSStyle } from 'react-native-reanimated';
import Svg, { Defs, Ellipse, RadialGradient, Stop } from 'react-native-svg';
import { TypeScale } from '@/shared/design/typeScale';

type PathDefinition = {
  id: OnboardingPath;
  icon: React.ComponentProps<typeof IconSymbol>['name'];
};

type FailedAction =
  | { type: 'start' }
  | { type: 'step'; step: OnboardingStep }
  | { type: 'select'; path: OnboardingPath }
  | { type: 'skip' }
  | { type: 'complete'; path: OnboardingPath };

const PATHS: PathDefinition[] = [
  { id: 'analyze', icon: 'moon.stars.fill' },
  { id: 'memory', icon: 'clock' },
  { id: 'dictionary', icon: 'book.closed.fill' },
];

// The intro tells the product loop — tell it, notice, connect — rather than listing
// features. Each beat keeps the id of the feature preview it opens when previews are on.
const SIGNALS = [
  { id: 'capture', copy: 'capture', icon: 'quote.opening' as const },
  { id: 'connect', copy: 'decode', icon: 'sparkles' as const },
  { id: 'explore', copy: 'profile', icon: 'arrow.triangle.2.circlepath' as const },
] satisfies { id: OnboardingFeature; copy: string; icon: React.ComponentProps<typeof IconSymbol>['name'] }[];

// Keep the disabled previews from initializing their motion/gesture modules. Enabled, they
// are fetched while the intro is read, so the sheet rises the moment it is asked for.
const loadFeatureSheet = () => import('@/apps/dreamer/features/onboarding/OnboardingFeatureSheet');
const OnboardingFeatureSheet = React.lazy(() => loadFeatureSheet().then((module) => ({ default: module.OnboardingFeatureSheet })));
// Fetched as soon as the stories open, so the door is ready the moment the reader steps through.
const loadDoorPassage = () => import('@/apps/dreamer/features/onboarding/story/DoorPassage');
const DoorPassage = React.lazy(() => loadDoorPassage().then((module) => ({ default: module.DoorPassage })));

const BACKGROUND_IMAGE = require('@/assets/images/onboarding-reverie-background.webp');
// The immersive artwork always needs its nocturnal contrast, independently of
// the user's app theme. The privacy sheet retains the app's own palette.
const ONBOARDING_TOKENS = getNoctaliaDesignTokens(DarkTheme, 'dark');
// As narrow as Split View on the open iPhone Duo (about 290 pt): the top bar can no longer
// hold the full-size wordmark, the step counter and the skip button side by side.
const NARROW_TOP_BAR_WIDTH = 360;
// The folded iPhone Duo (678 pt) or a small iPhone: the three choices tighten so they, the
// question and the painting above it all fit over the call to action.
const SHORT_WINDOW_HEIGHT = 720;
// The least of the painting kept above a step's copy when the window is short.
const MIN_ARTWORK_SPACE = 24;
// The air kept between a step's copy and the call to action below it.
const CTA_CLEARANCE = 16;

const webTitleFocusResetStyle: TextStyle | null = process.env.EXPO_OS === 'web'
  ? ({
      outlineColor: 'transparent',
      outlineStyle: 'none',
      outlineWidth: 0,
    } as unknown as TextStyle)
  : null;

/** A control fades in or out of the place it shares with another. */
const handover = (shown: boolean) => ({
  opacity: shown ? 1 : 0,
  transitionProperty: 'opacity' as const,
  transitionDuration: DURATION.fast,
  transitionTimingFunction: EASE.out,
});

export function OnboardingScreen() {
  const { colors, mode } = useTheme();
  const { t, currentLang } = useTranslation();
  const featureSheetsEnabled = isOnboardingFeatureSheetsEnabled();
  const reducedMotion = useReducedMotion();
  const insets = useSafeAreaInsets();
  const {
    state,
    scope,
    loading,
    error: contextError,
    doorQuestion,
    transition,
    continueForSession,
    reload,
  } = useOnboarding();
  const sheetTokens = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);
  const noctalia = ONBOARDING_TOKENS;
  // Replayed from Settings: the steps stay on this screen and nothing is saved,
  // so a finished onboarding is never reopened or given a new capture intent.
  const isReplay = useLocalSearchParams<{ replay?: string }>().replay === '1';
  const [replayStep, setReplayStep] = useState<OnboardingStep>('intro');
  const { height: viewportHeight, fontScale } = useWindowDimensions();
  const narrowTopBar = useContentWindow().width < NARROW_TOP_BAR_WIDTH;
  const [selectedPathOverride, setSelectedPathOverride] = useState<OnboardingPath | null>(null);
  const [isLeaving, setIsLeaving] = useState(false);
  const [isStepTransitioning, setIsStepTransitioning] = useState(false);
  const [failedAction, setFailedAction] = useState<FailedAction | null>(null);
  const [showPrivacySheet, setShowPrivacySheet] = useState(false);
  // The chapter the stories opened on, kept until their sheet has left the screen.
  const [activeFeature, setActiveFeature] = useState<OnboardingFeature | null>(null);
  const [storiesOpen, setStoriesOpen] = useState(false);
  // The cross asked whether to leave: the story waits for the answer.
  const [leaveAsked, setLeaveAsked] = useState(false);
  const storiesCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // "Commencer" tells the three stories in order once, then moves on to the path.
  const guidedTourSeenRef = useRef(false);
  // The stories end by walking through the blue door into the path step.
  const [doorPassage, setDoorPassage] = useState(false);
  // Keep the choice on this screen until Capture itself is the destination.
  // Skipping, opening the dictionary or returning to sign-in sends nothing.
  const keptQuestion = useRef<DoorAssociation | undefined>(undefined);
  useEffect(() => { keptQuestion.current = undefined; }, [doorQuestion]);
  // Behind the door's light the next step waits a little low, then rises as the light lifts.
  const [doorHold, setDoorHold] = useState(false);
  const featureTriggers = useRef<Partial<Record<OnboardingFeature, ViewInstance | null>>>({});
  const featureFocusTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [analyticsEnabled, setAnalyticsEnabled] = useState(false);
  // The usage box in the privacy sheet: saved only when the reader answers.
  const [usageChecked, setUsageChecked] = useState(false);
  const [analyticsPreferenceLoading, setAnalyticsPreferenceLoading] = useState(false);
  const [analyticsPreferenceError, setAnalyticsPreferenceError] = useState(false);
  const [scrollHeight, setScrollHeight] = useState(0);
  const [stageTop, setStageTop] = useState<number>();
  const [copyHeights, setCopyHeights] = useState<Partial<Record<OnboardingStep, number>>>({});
  const [pathPreloaded, setPathPreloaded] = useState(state.step === 'path');
  const [stepHeights, setStepHeights] = useState<Partial<Record<OnboardingStep, number>>>({});
  const introTitleRef = useRef<ViewInstance | null>(null);
  const pathTitleRef = useRef<ViewInstance | null>(null);
  const startedRef = useRef(false);
  const viewedStepsRef = useRef<Set<OnboardingStep>>(new Set());
  const focusedStepRef = useRef<OnboardingStep | null>(null);
  const isLeavingRef = useRef(false);
  const stepTransitionRef = useRef(false);
  const selectionVersionRef = useRef(0);

  useEffect(() => () => {
    if (featureFocusTimer.current) clearTimeout(featureFocusTimer.current);
    if (storiesCloseTimer.current) clearTimeout(storiesCloseTimer.current);
  }, []);

  const openStories = (feature: OnboardingFeature) => {
    // A sheet still sliding away is left to go: it would come back on the page it was closed on.
    if (activeFeature) return;
    setActiveFeature(feature);
    setStoriesOpen(true);
  };
  // The sheet slides away with the night it holds, then leaves the tree: unmounted while
  // shown, the platform sheet would leave as an empty white panel.
  const closeStories = () => {
    setStoriesOpen(false);
    if (storiesCloseTimer.current) clearTimeout(storiesCloseTimer.current);
    storiesCloseTimer.current = setTimeout(() => setActiveFeature(null), STORY.sheetLeave);
  };

  useEffect(() => {
    if (activeFeature) void loadDoorPassage();
  }, [activeFeature]);

  useEffect(() => {
    if (!featureSheetsEnabled) return;
    const task = scheduleIdleTask(() => void loadFeatureSheet());
    return () => task.cancel();
  }, [featureSheetsEnabled]);


  useFocusEffect(useCallback(() => {
    if (Platform.OS === 'web') return;
    const entry = StatusBar.pushStackEntry({ barStyle: 'light-content' });
    return () => StatusBar.popStackEntry(entry);
  }, []));

  const step: OnboardingStep = isReplay ? replayStep : state.step === 'path' ? 'path' : 'intro';
  // The first act plays once. Coming back to the intro replays a quick entrance, and a
  // resumed session that opens on the path step never sees the arrival at all.
  const [visitedPath, setVisitedPath] = useState(state.step === 'path');
  // Derived from the step during render (not in an effect) so the return visit never
  // flashes the arrival choreography for a frame.
  if (step === 'path' && !visitedPath) setVisitedPath(true);
  const arrival = step === 'intro' && !visitedPath;
  // The step just left stays for the time it takes to fade, so no step is ever cut.
  const leavingStep = useOutgoing(step, step, STORY.stepLeave)?.value ?? null;
  // Forward, the camera tilts down toward the lake: what leaves goes up and what comes rises
  // from below. Back reverses both.
  // Where a step's layer sits: in the flow when shown, laid over the next while it leaves.
  const stepPlace = (rendered: OnboardingStep) => {
    const leaving = leavingStep === rendered;
    return [
      (Platform.OS === 'android' || leaving) && styles.stepLayer,
      step !== rendered && !leaving && Platform.OS !== 'android' && styles.hiddenStep,
    ];
  };
  // What comes plays its own entrance, line by line: only what leaves fades as a whole.
  const stepFade = (rendered: OnboardingStep) => {
    const leaving = leavingStep === rendered;
    return {
      opacity: step === rendered ? 1 : 0,
      transform: [{ translateY: leaving && !reducedMotion ? (rendered === 'intro' ? -TRAVEL.step : TRAVEL.step) : 0 }],
      transitionProperty: ['opacity', 'transform'] as ('opacity' | 'transform')[],
      transitionDuration: leaving ? STORY.stepLeave : 0,
      transitionTimingFunction: EASE.out,
    };
  };
  // A step seen for the first time takes the time to arrive, line by line; come back to, it
  // replays quickly. The path counts as seen once it has been left.
  const [pathLeft, setPathLeft] = useState(false);
  if (leavingStep === 'path' && !pathLeft) setPathLeft(true);
  const enter = (active: boolean, delay: number, travel: number, firstSight: boolean): CSSStyle<Pick<ViewStyle, 'opacity' | 'transform'>> => {
    if (!active) return { animationName: 'none' };
    // A step come to from another lets it start leaving first, without leaving the screen empty.
    const scaled = arrival ? delay : (firstSight ? delay : delay * STORY.returnScale) + STORY.stepLeave / 4;
    return {
      animationName: {
        from: { opacity: 0, ...(!reducedMotion ? { transform: [{ translateY: travel }] } : {}) },
        to: { opacity: 1, ...(!reducedMotion ? { transform: [{ translateY: 0 }] } : {}) },
      },
      animationDuration: arrival ? STORY.arrive : STORY.enter,
      animationDelay: reducedMotion ? reducedDelay(scaled) : scaled,
      animationTimingFunction: EASE.out,
      animationFillMode: 'both',
    };
  };
  // Come back to from the path, the intro comes down from above.
  const introEnter = (delay: number) => enter(step === 'intro', delay, arrival ? TRAVEL.arrive : -TRAVEL.arrive, arrival);
  // One soft ring once the loop has been told: an invitation, not a nag. Never repeats.
  const ctaInvite: CSSStyle<Pick<ViewStyle, 'opacity' | 'transform'>> = {
    animationName: {
      '0%': { opacity: 0, transform: [{ scaleX: 1 }, { scaleY: 1 }] },
      '30%': { opacity: 0.6 },
      '100%': { opacity: 0, transform: [{ scaleX: 1.05 }, { scaleY: 1.22 }] },
    },
    animationDuration: 1400,
    animationDelay: STORY.ctaInvite,
    animationTimingFunction: EASE.out,
    animationFillMode: 'both',
  };
  // Committing pushes the camera in (NightSky); the copy recedes with it.
  const recede: CSSStyle<Pick<ViewStyle, 'opacity' | 'transform'>> = {
    opacity: isLeaving ? 0 : 1,
    transform: [
      { translateY: doorHold && !reducedMotion ? TRAVEL.reveal : 0 },
      { scale: isLeaving && !reducedMotion ? 0.97 : 1 },
    ],
    transitionProperty: ['opacity', 'transform'],
    // Set low at once, out of sight; it rises for as long as the light takes to lift.
    transitionDuration: doorHold ? 0 : isLeaving ? STORY.plunge / 2 : STORY.reveal,
    transitionTimingFunction: EASE.out,
  };
  // Night to day: on leaving, the next screen's ground fades in over the scene so the
  // handoff to Capture reads as one gesture rather than a hard cut. Navigation waits for
  // it; reduce motion skips the wait.
  const exitFadeStyle: CSSStyle<Pick<ViewStyle, 'opacity' | 'transform'>> = {
    opacity: isLeaving ? 1 : 0,
    transitionProperty: 'opacity',
    transitionDuration: STORY.exitFade,
    transitionDelay: isLeaving ? STORY.exitFadeDelay : 0,
    transitionTimingFunction: EASE.inOut,
  };
  const signalNodes = useMemo<LoopNode[]>(() => SIGNALS.map((signal) => ({
    id: signal.id,
    icon: signal.icon,
    title: t(`onboarding.intro.signal.${signal.copy}.title`),
    body: viewportHeight < SHORT_WINDOW_HEIGHT || fontScale > 1.2 ? '' : t(`onboarding.intro.signal.${signal.copy}.body`),
  })), [t, viewportHeight, fontScale]);
  const pathEnter = (delay: number) => enter(step === 'path', delay, TRAVEL.step, !pathLeft);
  const titleAccent = noctalia.accent.text;
  const background = noctalia.screen.background;
  const backgroundUri = Asset.fromModule(BACKGROUND_IMAGE).uri;
  const backgroundWebStyle = useMemo(
    () => ({
      backgroundImage: `url("${backgroundUri}")`,
      backgroundPosition: 'center top',
      backgroundRepeat: 'no-repeat',
      backgroundSize: 'cover',
    }) as unknown as ViewStyle,
    [backgroundUri]
  );
  const largeText = fontScale > 1.2;
  const shortWindow = viewportHeight < SHORT_WINDOW_HEIGHT || largeText;
  // The painting opens above each step's copy. Whenever the copy would reach the call to
  // action (a short window such as the folded iPhone Duo, a long translation), the opening
  // keeps only what the copy leaves above the button, so the button never covers the last
  // choice or the privacy link. Longer copy scrolls in its own viewport.
  const artworkSpaceFor = (renderedStep: OnboardingStep) => {
    const artworkFraction = renderedStep === 'path'
      ? (largeText ? 0.10 : 0.18)
      : (largeText ? 0.18 : 0.25);
    const ideal = Math.max(72, Math.min(260, viewportHeight * artworkFraction));
    const copyHeight = copyHeights[renderedStep];
    if (!copyHeight || !scrollHeight || stageTop === undefined) return ideal;
    const copyGap = (renderedStep === 'path' ? styles.paths : styles.intro).gap;
    const room = scrollHeight - CTA_CLEARANCE - stageTop - copyGap - copyHeight;
    return Math.max(MIN_ARTWORK_SPACE, Math.min(ideal, room));
  };
  const introArtworkSpace = artworkSpaceFor('intro');
  const pathArtworkSpace = artworkSpaceFor('path');

  useEffect(() => {
    if (loading || pathPreloaded || step === 'path' || isLeaving) return;
    const task = scheduleIdleTask(() => {
      // The screen can start leaving between scheduling and draining this task.
      // Mounting the path layer into a detaching screen makes Fabric insert a
      // subtree while `react-native-screens` re-parents the same surface.
      if (isLeavingRef.current) return;
      setPathPreloaded(true);
    });
    return () => task.cancel();
  }, [isLeaving, loading, pathPreloaded, step]);

  useEffect(() => {
    if (isReplay || loading || startedRef.current || state.status !== 'not_started') return;
    startedRef.current = true;
    void transition({ type: 'START' })
      .then(() => trackProductEvent('onboarding_started', { experience_version: 2 }))
      .catch(() => {
        startedRef.current = false;
        setFailedAction({ type: 'start' });
      });
  }, [isReplay, loading, state.status, transition]);

  useEffect(() => {
    if (isReplay || loading) return;
    if (!viewedStepsRef.current.has(step)) {
      viewedStepsRef.current.add(step);
      void trackProductEvent('onboarding_step_viewed', { step });
    }
  }, [isReplay, loading, step]);

  const handleTitleLayout = useCallback((renderedStep: OnboardingStep) => {
    if (loading || step !== renderedStep || focusedStepRef.current === renderedStep) return;
    markPerformance('onboarding.step_rendered', { step: renderedStep });
    focusedStepRef.current = renderedStep;
    if (process.env.EXPO_OS === 'web') {
      (renderedStep === 'intro' ? introTitleRef : pathTitleRef).current?.focus();
    } else {
      const node = findNodeHandle(
        (renderedStep === 'intro' ? introTitleRef : pathTitleRef).current
      );
      if (node) AccessibilityInfo.setAccessibilityFocus(node);
    }
    AccessibilityInfo.announceForAccessibility(
      t('onboarding.progress', { current: renderedStep === 'intro' ? 1 : 2, total: 2 })
    );
    markPerformance('onboarding.accessibility_focus', { step: renderedStep });
  }, [loading, step, t]);

  useEffect(() => {
    if (
      Platform.OS !== 'android'
      || loading
      || focusedStepRef.current === null
      || focusedStepRef.current === step
    ) return;
    const frame = requestAnimationFrame(() => handleTitleLayout(step));
    return () => cancelAnimationFrame(frame);
  }, [handleTitleLayout, loading, step]);

  const openRecording = useCallback((nextState: typeof state, path: 'analyze' | 'memory') => {
    const pending = nextState.pendingRecordingIntent;
    if (!pending) {
      router.replace('/recording');
      return;
    }
    if (keptQuestion.current) doorQuestion.carryTo(pending.entryId, keptQuestion.current);
    router.replace({
      pathname: '/recording',
      params: {
        entryId: pending.entryId,
        intent: pending.intent,
        source: pending.source,
        postSave: path === 'analyze' ? 'analyze' : 'journal',
      },
    });
  }, [doorQuestion]);

  const runStepTransition = useCallback(async (nextStep: OnboardingStep) => {
    if (stepTransitionRef.current || isLeavingRef.current) return;
    if (isReplay) {
      setReplayStep(nextStep);
      return;
    }
    markPerformance('onboarding.continue_pressed', { next_step: nextStep });
    setIsStepTransitioning(true);
    setFailedAction(null);
    await whileHeld(stepTransitionRef, async () => {
      await transition({ type: 'GO_TO_STEP', step: nextStep });
      if (nextStep === 'intro') keptQuestion.current = undefined;
      void trackProductEvent('onboarding_choice_selected', {
        surface: 'app_onboarding',
        step: 'intro',
        choice: 'continue',
      });
    }, {
      catch: () => {
        setFailedAction({ type: 'step', step: nextStep });
      },
      finally: () => { setIsStepTransitioning(false); },
    });
  }, [isReplay, transition]);

  const startIntro = () => {
    if (!featureSheetsEnabled || guidedTourSeenRef.current) {
      void runStepTransition('path');
      return;
    }
    guidedTourSeenRef.current = true;
    openStories('capture');
  };

  const passThroughDoor = (question?: DoorAssociation) => {
    keptQuestion.current = isReplay ? undefined : question;
    guidedTourSeenRef.current = true;
    closeStories();
    setDoorPassage(true);
  };

  // Closing the guided stories skips straight to the path.
  // Leaving the stories skips to the path step, the last one of the onboarding.
  const leaveStories = () => {
    guidedTourSeenRef.current = true;
    closeStories();
    void runStepTransition('path');
  };

  // The cross means "I want out": confirm first, so a stray tap does not end the stories.
  const confirmLeaveStories = () => {
    const title = t('onboarding.story.leave.title');
    const message = t('onboarding.story.leave.message');
    // react-native-web's Alert is a no-op: use the browser's own confirmation there.
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && typeof window.confirm === 'function' && window.confirm(`${title}\n\n${message}`)) leaveStories();
      return;
    }
    setLeaveAsked(true);
    Alert.alert(title, message, [
      { text: t('onboarding.story.leave.stay'), style: 'cancel', onPress: () => setLeaveAsked(false) },
      { text: t('onboarding.story.leave.confirm'), onPress: () => { setLeaveAsked(false); leaveStories(); } },
    ], { cancelable: true, onDismiss: () => setLeaveAsked(false) });
  };

  const waitForExitFade = useCallback(() => (reducedMotion
    ? Promise.resolve()
    : new Promise<void>((resolve) => setTimeout(resolve, STORY.exitFadeDelay + STORY.exitFade))), [reducedMotion]);

  /** A replay ends where it started, without touching the saved onboarding. */
  const leaveReplay = useCallback(async () => {
    isLeavingRef.current = true;
    setIsLeaving(true);
    await waitForExitFade();
    if (router.canGoBack()) router.back();
    else router.replace('/settings');
  }, [waitForExitFade]);

  /**
   * A replayed choice still opens what its button names, but as a plain visit:
   * no onboarding source or post-save step, so nothing is saved or counted as
   * an onboarding destination.
   */
  const openReplayDestination = useCallback(async (path: OnboardingPath) => {
    isLeavingRef.current = true;
    setIsLeaving(true);
    await waitForExitFade();
    if (path === 'dictionary') {
      router.replace('/symbol-dictionary');
      return;
    }
    router.replace({
      pathname: '/recording',
      params: {
        entryId: `replay-${Date.now().toString(36)}`,
        intent: path === 'memory' ? 'remembered' : 'fresh',
      },
    });
  }, [waitForExitFade]);

  const completePath = useCallback(async (path: OnboardingPath) => {
    if (isLeavingRef.current || stepTransitionRef.current) return;
    if (isReplay) {
      await openReplayDestination(path);
      return;
    }
    isLeavingRef.current = true;
    setIsLeaving(true);
    setFailedAction(null);
    const authReturn = getAuthReturnSnapshot().intent;
    try {
      const next = await transition({ type: 'COMPLETE', path });
      void trackProductEvent('onboarding_completed', {
        reason: path,
        experience_version: 2,
      });
      if (authReturn) return; // Root resumes only after persistence settles.
      await waitForExitFade();
      const pendingPaywall = peekReturnToPaywallTrigger();
      if (pendingPaywall) {
        // The user signed in from the paywall and onboarding intercepted the
        // redirect (fresh user scope): finish where they wanted to go.
        router.replace(buildPaywallHref(getPaywallTrigger(pendingPaywall)));
      } else if (path === 'dictionary') {
        router.replace({ pathname: '/symbol-dictionary', params: { source: 'onboarding' } });
      } else {
        openRecording(next, path);
      }
    } catch {
      // Only the failure path restores the idle CTA. After a successful
      // navigation this screen is detaching, and re-mounting the CTA subtree in
      // the same commit races the native screen transition.
      isLeavingRef.current = false;
      setIsLeaving(false);
      setFailedAction({ type: 'complete', path });
    }
  }, [isReplay, openRecording, openReplayDestination, transition, waitForExitFade]);

  const skip = useCallback(async () => {
    if (isLeavingRef.current) return;
    if (isReplay) {
      await leaveReplay();
      return;
    }
    isLeavingRef.current = true;
    setIsLeaving(true);
    setFailedAction(null);
    const authReturn = getAuthReturnSnapshot().intent;
    await attempt(async () => {
      await transition({ type: 'SKIP' });
      void trackProductEvent('onboarding_choice_selected', {
        surface: 'app_onboarding',
        step,
        choice: 'skip',
      });
      void trackProductEvent('onboarding_completed', { reason: 'skip', experience_version: 2 });
      if (authReturn) return;
      await waitForExitFade();
      const pendingPaywall = peekReturnToPaywallTrigger();
      // Skipped from the intro, the reader asked for the app itself: the journal. From the
      // last step, the first dream is one tap away, as before.
      router.replace(pendingPaywall ? buildPaywallHref(getPaywallTrigger(pendingPaywall)) : step === 'intro' ? '/(tabs)/journal' : '/recording');
    }, {
      catch: () => {
        // See `completePath`: the idle CTA only comes back when we stay.
        isLeavingRef.current = false;
        setIsLeaving(false);
        setFailedAction({ type: 'skip' });
      },
    });
  }, [isReplay, leaveReplay, step, transition, waitForExitFade]);

  const selectPath = useCallback((path: OnboardingPath) => {
    const selectionVersion = selectionVersionRef.current + 1;
    selectionVersionRef.current = selectionVersion;
    setSelectedPathOverride(path);
    setFailedAction(null);
    if (isReplay) return;
    void transition({ type: 'SELECT_PATH', path })
      .then(() => {
        if (selectionVersionRef.current !== selectionVersion) return;
        void trackProductEvent('onboarding_choice_selected', {
          surface: 'app_onboarding',
          step: 'path',
          choice: path,
        });
      })
      .catch(() => {
        if (selectionVersionRef.current !== selectionVersion) return;
        setSelectedPathOverride(state.selectedPath);
        setFailedAction({ type: 'select', path });
      });
  }, [isReplay, state.selectedPath, transition]);

  const retry = useCallback(async () => {
    const action = failedAction;
    if (!action) {
      await reload().catch(() => undefined);
      return;
    }
    if (action.type === 'start') {
      startedRef.current = false;
      await reload().catch(() => undefined);
      return;
    }
    if (action.type === 'step') {
      await runStepTransition(action.step);
      return;
    }
    if (action.type === 'select') {
      setFailedAction(null);
      await transition({ type: 'SELECT_PATH', path: action.path }).catch(() => {
        setFailedAction(action);
      });
      return;
    }
    if (action.type === 'skip') {
      await skip();
      return;
    }
    await completePath(action.path);
  }, [completePath, failedAction, reload, runStepTransition, skip, transition]);

  const continueWithoutSaving = useCallback(() => {
    const action = failedAction;
    if (!action || (action.type !== 'skip' && action.type !== 'complete')) return;
    const reason = action.type === 'skip' ? 'skip' : action.path;
    const authReturn = getAuthReturnSnapshot().intent;
    continueForSession(reason);
    setFailedAction(null);
    void trackProductEvent('onboarding_completed', { reason, experience_version: 2 });
    if (authReturn) return;
    if (action.type === 'skip') {
      router.replace('/recording');
      return;
    }
    if (action.path === 'dictionary') {
      router.replace({ pathname: '/symbol-dictionary', params: { source: 'onboarding' } });
      return;
    }
    const entryId = `session-${Date.now().toString(36)}`;
    if (keptQuestion.current) doorQuestion.carryTo(entryId, keptQuestion.current);
    router.replace({
      pathname: '/recording',
      params: {
        entryId,
        intent: action.path === 'memory' ? 'remembered' : 'fresh',
        source: 'onboarding',
        postSave: action.path === 'memory' ? 'journal' : 'analyze',
      },
    });
  }, [continueForSession, doorQuestion, failedAction]);

  const openPrivacy = useCallback(() => {
    setShowPrivacySheet(true);
    setAnalyticsPreferenceError(false);
    setAnalyticsPreferenceLoading(true);
    void getProductAnalyticsPreference()
      .then((preference) => {
        setAnalyticsEnabled(preference === 'enabled');
        // The usage box starts from the saved choice each time the sheet opens.
        setUsageChecked(preference === 'enabled');
      })
      .catch(() => setAnalyticsPreferenceError(true))
      .finally(() => setAnalyticsPreferenceLoading(false));
  }, []);

  const toggleAnalytics = useCallback(async (enabled: boolean) => {
    setAnalyticsEnabled(enabled);
    setAnalyticsPreferenceLoading(true);
    setAnalyticsPreferenceError(false);
    return attempt(async () => {
      await setProductAnalyticsEnabled(enabled);
      return true;
    }, {
      catch: () => {
        setAnalyticsEnabled((current) => !current);
        setAnalyticsPreferenceError(true);
        return false;
      },
      finally: () => { setAnalyticsPreferenceLoading(false); },
    });
  }, []);
  const handleScrollLayout = useCallback((event: LayoutChangeEvent) => {
    const measuredHeight = event.nativeEvent?.layout?.height;
    if (Number.isFinite(measuredHeight) && measuredHeight > 0) setScrollHeight(Math.floor(measuredHeight));
  }, []);
  const handleStageLayout = useCallback((event: LayoutChangeEvent) => {
    const measuredTop = event.nativeEvent?.layout?.y;
    if (Number.isFinite(measuredTop)) setStageTop(Math.ceil(measuredTop));
  }, []);
  const handleCopyLayout = useCallback((renderedStep: OnboardingStep, event: LayoutChangeEvent) => {
    const measuredHeight = event.nativeEvent?.layout?.height;
    // A step hidden with display: none (iOS, web) measures nothing; it keeps the height it had when shown.
    if (!Number.isFinite(measuredHeight) || measuredHeight <= 0) return;
    const nextHeight = Math.ceil(measuredHeight);
    setCopyHeights((current) => current[renderedStep] === nextHeight
      ? current
      : { ...current, [renderedStep]: nextHeight });
  }, []);
  const handleStepLayout = useCallback((renderedStep: OnboardingStep, event: LayoutChangeEvent) => {
    const measuredHeight = event.nativeEvent?.layout?.height;
    if (!Number.isFinite(measuredHeight) || measuredHeight <= 0) return;
    const nextHeight = Math.ceil(measuredHeight);
    setStepHeights((current) => current[renderedStep] === nextHeight
      ? current
      : { ...current, [renderedStep]: nextHeight });
  }, []);

  if (loading) {
    return (
      <View style={[styles.loading, { backgroundColor: background }]} testID={TID.Screen.Onboarding}>
        <ActivityIndicator color={noctalia.accent.text} />
      </View>
    );
  }

  const visibleError = Boolean(contextError || failedAction);
  const canContinueForSession = failedAction?.type === 'skip' || failedAction?.type === 'complete';
  const selectedPath = selectedPathOverride ?? state.selectedPath ?? 'analyze';
  const selectedDefinition = PATHS.find((path) => path.id === selectedPath) ?? PATHS[0];
  const analyticsAvailable = isProductAnalyticsAvailable();
  // Saves the usage box when it changed (and this build collects at all), then closes.
  const closePrivacy = async () => {
    if (analyticsAvailable && usageChecked !== analyticsEnabled) {
      const saved = await toggleAnalytics(usageChecked);
      if (!saved) return;
    }
    setShowPrivacySheet(false);
  };
  const ctaLabel = step === 'intro' ? t('journal.tonight.write') : t('common.continue');
  const showExample = featureSheetsEnabled && !visitedPath;
  const tallestStep = Math.max(stepHeights.intro ?? 0, stepHeights.path ?? 0);
  const layeredStepHeight = tallestStep || undefined;

  return (
    <View
      style={[styles.screen, { backgroundColor: background }]}
      testID={TID.Screen.Onboarding}
    >
      <View style={StyleSheet.absoluteFill} pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants">
        {Platform.OS === 'web' ? (
          <>
            <View style={[StyleSheet.absoluteFill, backgroundWebStyle]} />
            <LinearGradient
              colors={['rgba(3,4,13,0.12)', 'rgba(3,4,13,0.08)', 'rgba(3,4,13,0.60)', 'rgba(3,4,13,0.88)']}
              locations={[0, 0.25, 0.62, 1]}
              style={StyleSheet.absoluteFill}
            />
          </>
        ) : (
          <NightSky step={step} leaving={isLeaving} arrival={arrival} lifted={featureSheetsEnabled && storiesOpen}
            covered={(featureSheetsEnabled && activeFeature !== null) || doorPassage} />
        )}
      </View>
      <Animated.ScrollView
        style={[{ flex: 1 }, recede]}
        onLayout={handleScrollLayout}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: Math.max(insets.top + 12, 28),
            paddingBottom: CTA_CLEARANCE,
          },
        ]}
      >
        <View style={styles.topBar}>
          <View style={styles.topBarLeading}>
            {/* The wordmark and the back control hand the corner over to each other. */}
            <Animated.Text
              accessibilityElementsHidden={step !== 'intro'}
              importantForAccessibility={step === 'intro' ? 'auto' : 'no-hide-descendants'}
              pointerEvents="none"
              style={[
                styles.brand,
                narrowTopBar && styles.brandNarrow,
                { color: noctalia.text.primary },
                handover(step === 'intro'),
              ]}
            >
              Noctalia
            </Animated.Text>
            <Animated.View style={[styles.topBarBack, handover(step === 'path')]}>
            <PressableScale
              accessibilityElementsHidden={step !== 'path'}
              accessibilityRole="button"
              accessibilityLabel={t('onboarding.back')}
              onPress={() => void runStepTransition('intro')}
              disabled={isStepTransitioning}
              importantForAccessibility={step === 'path' ? 'auto' : 'no-hide-descendants'}
              pointerEvents={step === 'path' ? 'auto' : 'none'}
              style={styles.iconButton}
              testID={TID.Button.OnboardingBack}
            >
              <IconSymbol name="chevron.left" size={22} color={noctalia.text.primary} />
            </PressableScale>
            </Animated.View>
          </View>
          <View style={[styles.stepProgress, narrowTopBar && styles.stepProgressNarrow]} accessible accessibilityLabel={t('onboarding.progress', { current: step === 'intro' ? 1 : 2, total: 2 })}>
            <View accessible={false} style={styles.stepMarks}>
              {[0, 1].map((index) => <Animated.View key={index} style={[styles.stepMark, {
                backgroundColor: titleAccent,
                opacity: index <= (step === 'intro' ? 0 : 1) ? 1 : 0.25,
                transitionProperty: 'opacity', transitionDuration: DURATION.fast, transitionTimingFunction: EASE.out,
              }]} />)}
            </View>
            {narrowTopBar ? null : (
              <StorySwap swapKey={step} value={step} fadeIn duration={DURATION.fast}
                render={(shown) => <Text accessible={false} style={[styles.stepNumber, { color: noctalia.text.secondary }]}>{shown === 'intro' ? '01' : '02'}{' / 02'}</Text>} />
            )}
          </View>
          <PressableScale
            accessibilityRole="button"
            onPress={() => void skip()}
            disabled={isLeaving || isStepTransitioning}
            style={styles.skipButton}
            testID={TID.Button.OnboardingSkip}
          >
            <Text style={[styles.skipText, { color: noctalia.text.secondary }]}>
              {t(step === 'intro' ? 'onboarding.story.leave' : 'onboarding.skip')}
            </Text>
          </PressableScale>
        </View>

        {step === 'intro' ? <QAEnvironmentPicker /> : null}
        <View
          // Keep this stage and its step layers as real native views: letting
          // Fabric flatten/unflatten them while router.replace() detaches the
          // screen reparents their children mid-commit and crashes Android
          // with "addViewAt: view already has a parent".
          collapsable={false}
          onLayout={handleStageLayout}
          style={Platform.OS === 'android'
            ? [
                styles.stepStage,
                styles.column,
                {
                  height: layeredStepHeight,
                },
              ]
            : styles.column}
        >
          <View
            collapsable={false}
            accessibilityElementsHidden={step !== 'intro'}
            importantForAccessibility={step === 'intro' ? 'auto' : 'no-hide-descendants'}
            onLayout={Platform.OS === 'android'
              ? (event) => handleStepLayout('intro', event)
              : undefined}
            pointerEvents={step === 'intro' ? 'auto' : 'none'}
            style={[styles.intro, stepPlace('intro')]}
            testID={TID.Component.OnboardingIntro}
          >
            <Animated.View collapsable={false} style={[styles.intro, { width: '100%' }, stepFade('intro')]}>

            <View style={{ height: introArtworkSpace }} accessible={false} />
            {/* A soft dark pool behind the copy, so the subtitle and legends stay readable
                wherever the painting's moon and clouds fall at this screen size. */}
            <View pointerEvents="none" accessible={false} style={[styles.copyVeil, { top: introArtworkSpace - 70 }]}>
              <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100">
                <Defs>
                  <RadialGradient id="copyVeil" cx="50%" cy="50%" rx="50%" ry="50%">
                    <Stop offset="0" stopColor="#03040D" stopOpacity="0.72" />
                    <Stop offset="0.62" stopColor="#03040D" stopOpacity="0.45" />
                    <Stop offset="1" stopColor="#03040D" stopOpacity="0" />
                  </RadialGradient>
                </Defs>
                <Ellipse cx="50" cy="50" rx="50" ry="50" fill="url(#copyVeil)" />
              </Svg>
            </View>
            <View style={[styles.intro, { width: '100%' }]} onLayout={(event) => handleCopyLayout('intro', event)}>
            <View style={styles.titleBlock}>
              <Animated.View style={introEnter(STORY.titleLead)}>
                <Text
                  ref={introTitleRef}
                  {...(process.env.EXPO_OS === 'web' ? { tabIndex: -1 as const } : {})}
                  accessible
                  accessibilityRole="header"
                  accessibilityLabel={`${t('onboarding.intro.title_lead')} ${t('onboarding.intro.title_accent')}`}
                  onLayout={() => handleTitleLayout('intro')}
                  style={[styles.title, webTitleFocusResetStyle, { color: noctalia.text.primary }]}
                >
                  {t('onboarding.intro.title_lead')}
                </Text>
              </Animated.View>
              {/* The header's label already says this line: hidden from assistive technology on every platform (the web reads only aria-hidden). */}
              <Animated.View style={introEnter(STORY.titleAccent)} accessible={false} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <Text style={[styles.title, styles.titleAccent, { color: titleAccent }]}>
                  {t('onboarding.intro.title_accent')}
                </Text>
              </Animated.View>
            </View>
            {!shortWindow ? <Animated.View style={introEnter(STORY.subtitle)}>
              <Text style={[styles.subtitle, { color: noctalia.text.secondary }]}>
                {t('onboarding.intro.subtitle')}
              </Text>
            </Animated.View> : null}
            <Animated.View
              style={[styles.signalList, visitedPath ? introEnter(STORY.node) : null]}
              testID={TID.Component.OnboardingIntroSignals}
            >
              <LoopConstellation
                nodes={signalNodes}
                accent={titleAccent as string}
                text={noctalia.text.primary as string}
                muted={noctalia.text.secondary as string}
                play={arrival && step === 'intro'}
                renderNode={(node, content) => {
                  if (!featureSheetsEnabled) {
                    return <View testID={`btn.onboarding.feature.${node.id}`}>{content}</View>;
                  }
                  const feature = node.id as OnboardingFeature;
                  return (
                    <PressableScale
                      ref={(handle) => { featureTriggers.current[feature] = handle; }}
                      accessibilityRole="button"
                      accessibilityLabel={node.title}
                      accessibilityHint={t('onboarding.feature.open_hint')}
                      onPress={() => {
                        if (featureFocusTimer.current) clearTimeout(featureFocusTimer.current);
                        openStories(feature);
                      }}
                      disabled={isLeaving || isStepTransitioning}
                      testID={`btn.onboarding.feature.${node.id}`}
                    >
                      {content}
                    </PressableScale>
                  );
                }}
              />
            </Animated.View>
            <Animated.View style={[styles.introLinks, introEnter(STORY.privacy)]}>
              <PressableScale
                accessibilityRole="button"
                onPress={openPrivacy}
                style={styles.introLink}
                testID={TID.Button.OnboardingPrivacy}
              >
                <Text style={[styles.introLinkText, { color: titleAccent }]}>
                  {t('onboarding.privacy.link')}
                </Text>
              </PressableScale>
              {scope === 'guest' && !isReplay ? (
                <>
                  <View accessible={false} style={[styles.linkDot, { backgroundColor: noctalia.text.tertiary }]} />
                  <PressableScale
                    accessibilityRole="link"
                    onPress={() => router.push(SIGN_IN_ROUTE)}
                    disabled={isLeaving || isStepTransitioning}
                    style={styles.introLink}
                    testID="btn.onboarding.signIn"
                  >
                    <Text style={[styles.introLinkText, { color: noctalia.text.secondary }]}>
                      {t('settings.account.button.sign_in')}
                    </Text>
                  </PressableScale>
                </>
              ) : null}
            </Animated.View>
            </View>
            </Animated.View>
          </View>

          {pathPreloaded || step === 'path' ? (
            <View
              collapsable={false}
              accessibilityElementsHidden={step !== 'path'}
              importantForAccessibility={step === 'path' ? 'auto' : 'no-hide-descendants'}
              onLayout={Platform.OS === 'android'
                ? (event) => handleStepLayout('path', event)
                : undefined}
              pointerEvents={step === 'path' ? 'auto' : 'none'}
              style={[styles.paths, stepPlace('path')]}
              testID={TID.Component.OnboardingPath}
            >
            <Animated.View collapsable={false} style={[styles.paths, { width: '100%' }, stepFade('path')]}>

            <View style={{ height: pathArtworkSpace }} accessible={false} />
            <View style={styles.paths} onLayout={(event) => handleCopyLayout('path', event)}>
            <View style={styles.titleBlock}>
              <Animated.View style={pathEnter(STORY.titleLead - 200)}>
                <Text
                  ref={pathTitleRef}
                  {...(process.env.EXPO_OS === 'web' ? { tabIndex: -1 as const } : {})}
                  accessible
                  accessibilityRole="header"
                  accessibilityLabel={`${t('onboarding.path.title_lead')} ${t('onboarding.path.title_accent')}`}
                  onLayout={() => handleTitleLayout('path')}
                  style={[styles.pathHeading, shortWindow && styles.shortHeading, webTitleFocusResetStyle, { color: noctalia.text.primary }]}
                >
                  {t('onboarding.path.title_lead')}
                </Text>
              </Animated.View>
              <Animated.View style={pathEnter(STORY.titleLead)} accessible={false} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <Text style={[styles.pathHeading, shortWindow && styles.shortHeading, styles.titleAccent, { color: titleAccent }]}>
                  {t('onboarding.path.title_accent')}
                </Text>
              </Animated.View>
            </View>
            {!shortWindow ? <Animated.View style={pathEnter(STORY.titleLead + 120)}>
              <Text style={[styles.pathSubtitle, { color: noctalia.text.secondary }]}>
                {t('onboarding.subtitle')}
              </Text>
            </Animated.View> : null}
            <View style={styles.pathList}>
              {PATHS.map((path, index) => {
                const selected = path.id === selectedPath;
                return (
                  <Animated.View key={path.id} style={pathEnter(STORY.titleLead + 220 + STORY.choiceGaps[index])}>
                    <PressableScale
                      accessibilityRole="radio"
                      // The rows sit 10 pt apart: any slop would reach into the next one.
                      hitSlop={0}
                      // Named by its words alone: iOS would otherwise read the icon's symbol name first.
                      accessibilityLabel={`${t(`onboarding.path.${path.id}.title`)}. ${t(`onboarding.path.${path.id}.body`)}`}
                      aria-checked={selected}
                      accessibilityState={{ checked: selected }}
                      onPress={() => selectPath(path.id)}
                      style={[
                        styles.pathRow,
                        shortWindow && styles.pathRowShort,
                        { borderColor: noctalia.surface.border },
                      ]}
                      testID={TID.Button.OnboardingPath(path.id)}
                    >
                      <Animated.View pointerEvents="none" accessible={false} style={[StyleSheet.absoluteFill, styles.pathSelection, {
                        borderColor: titleAccent,
                        backgroundColor: 'rgba(234,212,180,0.10)',
                        opacity: selected ? 1 : 0,
                        transitionProperty: 'opacity', transitionDuration: DURATION.fast, transitionTimingFunction: EASE.out,
                      }]} />
                      <View style={[styles.pathIcon, shortWindow && styles.pathIconShort, { borderColor: selected ? titleAccent : noctalia.surface.border }]}>
                        <IconSymbol name={path.icon} size={23} color={titleAccent as ColorValue} />
                      </View>
                      <View style={styles.pathCopy}>
                        <Text style={[styles.pathTitle, { color: noctalia.text.primary }]}>
                          {t(`onboarding.path.${path.id}.title`)}
                        </Text>
                        {!shortWindow ? <Text style={[styles.pathBody, { color: noctalia.text.secondary }]}>
                          {t(`onboarding.path.${path.id}.body`)}
                        </Text> : null}
                      </View>
                      <ChoiceMark selected={selected} size={28} checkSize={13}
                        ring={noctalia.text.tertiary} fill={titleAccent} check={noctalia.text.onAccent} />
                    </PressableScale>
                  </Animated.View>
                );
              })}
            </View>
            </View>
            </Animated.View>
            </View>
          ) : null}
        </View>

        {visibleError ? (
          <View
            accessibilityLiveRegion="assertive"
            style={[
              styles.errorCard,
              { backgroundColor: noctalia.status.danger.background, borderColor: noctalia.status.danger.border },
            ]}
            testID={TID.Component.OnboardingError}
          >
            <Text style={[styles.errorText, { color: noctalia.status.danger.text }]}>
              {t('onboarding.persistence_error')}
            </Text>
            <View style={styles.errorActions}>
              <Pressable
                accessibilityRole="button"
                onPress={() => void retry()}
                style={[styles.errorButton, { borderColor: noctalia.status.danger.border }]}
                testID={TID.Button.OnboardingRetry}
              >
                <Text style={[styles.errorButtonText, { color: noctalia.status.danger.text }]}>
                  {t('onboarding.retry')}
                </Text>
              </Pressable>
              {canContinueForSession ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={continueWithoutSaving}
                  style={styles.errorButton}
                  testID={TID.Button.OnboardingContinueSession}
                >
                  <Text style={[styles.errorButtonText, { color: noctalia.status.danger.text }]}>
                    {t('onboarding.continue_session')}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        ) : null}
      </Animated.ScrollView>

      <View
        style={[
          styles.footer,
          {
            paddingBottom: Math.max(insets.bottom + 10, 18),
            backgroundColor: 'transparent',
          },
        ]}
      >
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(3,4,13,0)', 'rgba(3,4,13,0.92)', background]}
          locations={[0, 0.45, 1]}
          style={StyleSheet.absoluteFill}
        />
        <Animated.View style={styles.column}>
        <View>
        {arrival && !reducedMotion ? (
          <Animated.View pointerEvents="none" style={[styles.ctaInvite, { borderColor: titleAccent }, ctaInvite]} />
        ) : null}
        <PressableScale
          accessibilityLabel={ctaLabel}
          accessibilityHint={step === 'path' ? t(`onboarding.path.${selectedDefinition.id}.cta`) : undefined}
          accessibilityRole="button"
          hitSlop={0}
          onPress={() => void completePath(step === 'intro' ? 'analyze' : selectedDefinition.id)}
          disabled={isLeaving || isStepTransitioning}
          style={[
            styles.primaryButton,
            { backgroundColor: noctalia.action.primary, borderColor: noctalia.action.primaryBorder },
            // Busy, it dims; pressed, it sinks a little (the pressable's own answer).
            (isLeaving || isStepTransitioning) && styles.primaryBusy,
          ]}
          testID={step === 'intro' ? 'btn.onboarding.intro.write' : TID.Button.OnboardingPrimary}
        >
          {isLeaving ? (
            <ActivityIndicator color={noctalia.action.primaryText} />
          ) : (
            // The button stays; its words hand over when the step or the choice changes.
            <StorySwap swapKey={ctaLabel} value={ctaLabel} fadeIn style={styles.primarySwap} duration={STORY.stepLeave}
              render={(label) => <View style={styles.primaryContent}>
                <Text style={[styles.primaryText, { color: noctalia.action.primaryText }]}>{label}</Text>
                <IconSymbol name="arrow.right" size={22} color={noctalia.action.primaryText} />
              </View>} />
          )}
        </PressableScale>
        </View>
        {step === 'intro' ? (
          <PressableScale
            accessibilityRole="button"
            onPress={startIntro}
            disabled={isLeaving || isStepTransitioning}
            hitSlop={0}
            style={styles.introNext}
            testID={TID.Button.OnboardingIntroNext}
          >
            <IconSymbol name={showExample ? 'play.fill' : 'list.bullet.rectangle.fill'} size={15} color={titleAccent} />
            <Text style={[styles.introNextText, { color: titleAccent }]}>
              {t(showExample ? 'onboarding.intro.example' : 'onboarding.intro.cta')}
            </Text>
          </PressableScale>
        ) : null}
        </Animated.View>
      </View>

      {featureSheetsEnabled && activeFeature ? (
        <React.Suspense fallback={null}>
          <OnboardingFeatureSheet feature={activeFeature} visible={storiesOpen} held={leaveAsked} onClose={confirmLeaveStories} ending={{
              label: t('onboarding.narrative.finish_guided'),
              canKeepQuestion: !isReplay,
              onFinish: passThroughDoor,
            }} />
        </React.Suspense>
      ) : null}

      {/* Nothing stands in for the door while it loads: its night closes in by itself, and a
          stand-in showed as a dark flash before it. */}
      {doorPassage ? <React.Suspense fallback={null}>
        <DoorPassage
          onCovered={() => { setDoorHold(true); void runStepTransition('path'); }}
          onReveal={() => setDoorHold(false)}
          onDone={() => { setDoorHold(false); setDoorPassage(false); }} />
      </React.Suspense> : null}

      {showPrivacySheet ? <StandardBottomSheet
        visible
        onClose={() => setShowPrivacySheet(false)}
        title={t('onboarding.privacy.title')}
        subtitle={t('onboarding.privacy.body')}
        testID={TID.Sheet.OnboardingPrivacy}
        // An information page: "Done" saves the usage box and closes. AI consent is asked at first use.
        actions={{
          primaryLabel: t('common.done'),
          onPrimary: () => void closePrivacy(),
          primaryLoading: analyticsPreferenceLoading,
        }}
      >
        {/* Three plain promises, one line each; the policy holds the details. */}
        <View style={styles.privacyPoints}>
          {([
            ['lock.fill', 'onboarding.privacy.private'],
            ['sparkles', 'onboarding.privacy.ai_body'],
            ['chart.bar', 'onboarding.privacy.no_content'],
          ] as const).map(([icon, key]) => (
            <View key={key} style={styles.privacyPoint} testID={key === 'onboarding.privacy.ai_body' ? 'component.onboarding.privacy.ai' : undefined}>
              {/* Decorative: iOS would read the symbol's name ("lock") before the promise. */}
              <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <IconSymbol name={icon} size={18} color={sheetTokens.accent.text} />
              </View>
              <Text style={[styles.privacyAssuranceText, { color: sheetTokens.text.secondary }]}>{t(key)}</Text>
            </View>
          ))}
        </View>
        <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(getLegalLink('privacyPolicy', currentLang)).catch(() => undefined)}
          testID="btn.onboarding.privacy.policy" style={styles.privacyPolicyLink}>
          <Text style={[styles.privacyDetails, { color: sheetTokens.accent.text }]}>{t('onboarding.privacy.details')}</Text>
        </Pressable>
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: usageChecked, disabled: !analyticsAvailable || analyticsPreferenceLoading }}
          disabled={!analyticsAvailable || analyticsPreferenceLoading} onPress={() => setUsageChecked((value) => !value)}
          testID="checkbox.onboarding.privacy.usage" style={styles.privacyCheckRow}>
          <View style={[styles.privacyCheckbox, {
            borderColor: usageChecked ? sheetTokens.accent.text : sheetTokens.surface.border,
            backgroundColor: usageChecked ? sheetTokens.accent.text : 'transparent',
          }]}>
            {usageChecked ? <IconSymbol name="checkmark" size={14} color={sheetTokens.screen.background} /> : null}
          </View>
          <View style={styles.privacyCheckCopy}>
            <Text style={[styles.privacyToggleLabel, { color: sheetTokens.text.primary }]}>{t('onboarding.privacy.toggle_label')}</Text>
            {analyticsPreferenceError || !analyticsAvailable ? (
              <Text accessibilityLiveRegion="polite"
                style={[styles.privacyStatus, { color: analyticsPreferenceError ? sheetTokens.status.danger.text : sheetTokens.accent.text }]}>
                {analyticsPreferenceError ? t('onboarding.privacy.error') : t('analytics.privacy.unavailable')}
              </Text>
            ) : null}
          </View>
        </Pressable>
      </StandardBottomSheet> : null}
      <Animated.View
        pointerEvents="none"
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        style={[StyleSheet.absoluteFill, { backgroundColor: sheetTokens.screen.background }, exitFadeStyle]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { flexGrow: 1, paddingHorizontal: 24, gap: 8 },
  topBar: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  stepProgress: { alignItems: 'center', gap: 6, marginLeft: -20 },
  // The marks alone (the bar keeps its spoken label), sitting where the space falls.
  stepProgressNarrow: { marginLeft: 0 },
  stepMarks: { flexDirection: 'row', gap: 5 },
  stepMark: { width: 18, height: 2, borderRadius: 1 },
  // A halo of the night keeps the counter legible where the painting's moon rises behind it.
  stepNumber: { fontFamily: Fonts.outfit.medium, fontSize: 11, lineHeight: 14, letterSpacing: 1.5, textShadowColor: 'rgba(3,4,13,0.85)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 10 },
  topBarLeading: { position: 'relative', minWidth: 80, height: 44, justifyContent: 'center' },
  topBarBack: { position: 'absolute', top: 0, left: 0 },
  brand: { fontFamily: Fonts.fraunces.regular, fontSize: TypeScale.h1.fontSize, lineHeight: TypeScale.h1.lineHeight, minWidth: 80 },
  brandNarrow: { fontSize: TypeScale.h3.fontSize, lineHeight: TypeScale.h3.lineHeight },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  skipButton: { minWidth: 72, flexShrink: 1, minHeight: 44, alignItems: 'flex-end', justifyContent: 'center' },
  // Quiet beside the one call to action; a halo of the night keeps it legible over the painting.
  skipText: { fontFamily: Fonts.outfit.medium, fontSize: TypeScale.bodySm.fontSize, textShadowColor: 'rgba(3,4,13,0.85)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 10 },
  intro: { alignItems: 'center', gap: 16 },
  title: {
    fontFamily: Fonts.fraunces.regular,
    fontSize: TypeScale.display.fontSize,
    lineHeight: 40,
    textAlign: 'center',
  },
  subtitle: {
    maxWidth: 520,
    fontFamily: Fonts.outfit.regular,
    fontSize: TypeScale.body.fontSize,
    lineHeight: TypeScale.body.lineHeight,
    textAlign: 'center',
  },
  signalList: { width: '100%', alignItems: 'center' },
  titleBlock: { alignItems: 'center' },
  titleAccent: { marginTop: -2 },
  introLinks: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', maxWidth: '100%' },
  introLink: { minHeight: 44, flexShrink: 1, justifyContent: 'center', paddingHorizontal: 8 },
  introLinkText: { fontFamily: Fonts.outfit.medium, fontSize: TypeScale.bodySm.fontSize, textAlign: 'center', textDecorationLine: 'underline' },
  linkDot: { width: 3, height: 3, borderRadius: 2 },
  stepStage: { position: 'relative', alignSelf: 'stretch' },
  column: { width: '100%', maxWidth: 560, alignSelf: 'center' },
  copyVeil: { position: 'absolute', left: -60, right: -60, height: 560 },
  stepLayer: { position: 'absolute', top: 0, left: 0, right: 0 },
  paths: { gap: 12 },
  hiddenStep: { display: 'none' },
  pathHeading: { fontFamily: Fonts.fraunces.regular, fontSize: TypeScale.display.fontSize, lineHeight: 40, textAlign: 'center' },
  shortHeading: { fontSize: TypeScale.h1.fontSize, lineHeight: TypeScale.h1.lineHeight },
  pathSubtitle: { fontFamily: Fonts.outfit.regular, fontSize: TypeScale.body.fontSize, lineHeight: TypeScale.body.lineHeight, textAlign: 'center' },
  pathList: { marginTop: 10, gap: 10 },
  pathRow: { minHeight: 88, paddingHorizontal: 16, paddingVertical: 14, flexDirection: 'row', alignItems: 'center', gap: 14, borderWidth: StyleSheet.hairlineWidth, borderRadius: 22, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: 'rgba(14, 10, 26, 0.72)' },
  pathRowShort: { minHeight: 60, paddingHorizontal: 10, paddingVertical: 8, gap: 8 },
  pathSelection: { borderWidth: 1, borderRadius: 22, borderCurve: 'continuous' },
  pathIcon: { width: 46, height: 46, borderRadius: 23, borderWidth: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(3,4,13,0.45)' },
  pathIconShort: { width: 40, height: 40, borderRadius: 20 },
  pathCopy: { flex: 1, gap: 4 },
  pathTitle: { fontFamily: Fonts.fraunces.medium, fontSize: TypeScale.h3.fontSize, lineHeight: TypeScale.h3.lineHeight },
  pathBody: { fontFamily: Fonts.outfit.regular, fontSize: TypeScale.bodySm.fontSize, lineHeight: TypeScale.bodySm.lineHeight },
  errorCard: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 10 },
  errorText: { fontFamily: Fonts.outfit.medium, fontSize: TypeScale.bodySm.fontSize, lineHeight: 20 },
  errorActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  errorButton: { minHeight: 44, justifyContent: 'center', borderWidth: 1, borderColor: 'transparent', borderRadius: 12, paddingHorizontal: 12 },
  errorButtonText: { fontFamily: Fonts.outfit.bold, fontSize: TypeScale.bodySm.fontSize },
  ctaInvite: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderWidth: 1, borderRadius: 28, borderCurve: 'continuous' },
  footer: { flexShrink: 0, paddingHorizontal: 24, paddingTop: 10 },
  primaryButton: { minHeight: 56, borderRadius: 28, borderCurve: 'continuous', borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 18 },
  primaryBusy: { opacity: 0.78 },
  introNext: { alignSelf: 'center', minHeight: 44, flexDirection: 'row', gap: 8, alignItems: 'center', paddingHorizontal: 12, justifyContent: 'center', marginTop: 2 },
  introNextText: { flexShrink: 1, fontFamily: Fonts.outfit.medium, fontSize: TypeScale.bodySm.fontSize, lineHeight: 20 },
  primarySwap: { flex: 1 },
  primaryContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, paddingVertical: 14 },
  primaryText: { flexShrink: 1, fontFamily: Fonts.outfit.bold, fontSize: TypeScale.body.fontSize, lineHeight: TypeScale.body.lineHeight, textAlign: 'center' },
  privacyAssuranceText: { flex: 1, fontFamily: Fonts.outfit.regular, fontSize: TypeScale.bodySm.fontSize, lineHeight: TypeScale.bodySm.lineHeight },
  privacyPoints: { gap: 12, marginBottom: 14 },
  privacyPolicyLink: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', marginBottom: 6 },
  privacyDetails: { fontFamily: Fonts.outfit.medium, fontSize: TypeScale.bodySm.fontSize, lineHeight: TypeScale.bodySm.lineHeight, textDecorationLine: 'underline' },
  privacyCheckRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, marginBottom: 16 },
  privacyCheckbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  privacyCheckCopy: { flex: 1, gap: 2 },
  privacyPoint: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  privacyToggleLabel: { fontFamily: Fonts.outfit.bold, fontSize: TypeScale.body.fontSize, lineHeight: TypeScale.body.lineHeight },
  privacyStatus: { fontFamily: Fonts.outfit.medium, fontSize: TypeScale.caption.fontSize, lineHeight: 16 },
});

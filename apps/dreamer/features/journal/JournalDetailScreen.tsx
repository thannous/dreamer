import { getSavedAnalysisAction } from '@/apps/dreamer/features/quota/savedAnalysisAccess';
import { attempt, whileHeld } from '@/shared/platform/attempt';
import { AnalysisPreviewCard } from '@/apps/dreamer/features/journal/ui/AnalysisPreviewCard';
import { DreamAnalysisContent, DreamQuote } from '@/apps/dreamer/features/journal/ui/DreamAnalysisContent';
import { countStoryWords } from '@/apps/dreamer/features/badges/ledger';
import { isPoeticDreamQuote } from '@/apps/dreamer/core/dream/quote';
import { CaptureOriginal } from '@/apps/dreamer/features/capture/ui/CaptureOriginal';
import { DreamLengthCounter } from '@/apps/dreamer/features/capture/ui/DreamLengthCounter';
import { getDreamRecallStorageId } from '@/apps/dreamer/features/capture/recall/identity';
import { getDreamRouteParams, resolveDreamRoute } from '@/apps/dreamer/core/dream/route';
import { getDreamIdentityKey, matchesDreamTarget } from '@/apps/dreamer/core/dream/identity';
import { getDreamTextInputLimit, isDreamTextTooLong } from '@/apps/dreamer/features/capture/dreamTextLimit';
import { markPerformance, markPerformanceAfterFrames, performanceTraceId } from '@/shared/platform/performanceTrace';
import { getInitialDreamCategorizationKey, isInitialDreamCategorizationPending, subscribeInitialDreamCategorization } from '@/apps/dreamer/features/capture/initialDreamCategorization';
import { useDreamCoverPlaceholder } from '@/apps/dreamer/features/journal/media/useDreamCoverPlaceholder';
import { useDreamMedia } from '@/apps/dreamer/features/journal/media/useDreamMedia';
import { keyboardCoversWindow } from '@/apps/dreamer/core/hooks/useKeyboardVisible';
import { Toast } from '@/apps/dreamer/core/ui/Toast';
import { DreamRecallAssistantCard } from '@/apps/dreamer/features/capture/recall/DreamRecallAssistantCard';
import { JournalAfterStory } from '@/apps/dreamer/features/journal/ui/JournalAfterStory';
import { JournalEditActions } from '@/apps/dreamer/features/journal/ui/JournalEditActions';
import { DreamPersonalNotes } from '@/apps/dreamer/features/journal/ui/DreamPersonalNotes';
import { BOOK_MEASURE, BookOrnament, BookProse, BookSectionMark } from '@/apps/dreamer/features/journal/ui/JournalBook';
import { MetadataChoice } from '@/apps/dreamer/features/journal/ui/MetadataChoice';
import { repeatsOpening } from '@/apps/dreamer/core/lib/textPreview';
import { journalAppearance, journalCoverHeight, journalPlateLayout } from './ui/journalAppearance';
import { JournalReadingLayout } from './ui/JournalReadingLayout';
import { JournalCoverHeading } from './ui/JournalCoverHeading';
import { JournalCoverPlate, JournalStatusBar } from '@/apps/dreamer/features/journal/ui/JournalCoverPlate';
import { JournalEditLink } from '@/apps/dreamer/features/journal/ui/JournalEditLink';
import { JournalSealShare } from '@/apps/dreamer/features/journal/share/JournalSealShare';
import { JournalFolio } from '@/apps/dreamer/features/journal/ui/JournalFolio';
import { JournalPageEdges } from '@/apps/dreamer/features/journal/ui/JournalPageEdges';
import {
  JournalPageTurner, JournalSpreadLeaf, useJournalPageTurnedTo, useJournalPageTurnLock, useJournalPageVisible,
} from '@/apps/dreamer/features/journal/ui/JournalPageTurner';
import { JournalPaper } from '@/apps/dreamer/features/journal/ui/JournalPaper';
import { returnTabAnswers, returnTabVisibility } from '@/apps/dreamer/features/journal/ui/returnTabVisibility';
import { JournalRunningHead, RUNNING_HEAD_GAP, RUNNING_HEAD_HEIGHT } from '@/apps/dreamer/features/journal/ui/JournalRunningHead';
import { StaleAnalysisBanner } from '@/apps/dreamer/features/journal/ui/StaleAnalysisBanner';
import { DreamStarLink, READING_SEAL_SCALE, SavedDreamMoment, useJournalSeal, type SavedDreamAction, type SavedDreamPhase, type SealMark } from '@/apps/dreamer/features/journal/ui/SavedDreamMoment';
import { useSealSurfaceEntrance } from '@/apps/dreamer/features/journal/ui/DreamSealSurface';
import { CoverFlight } from '@/apps/dreamer/features/journal/story/CoverFlight';
import { SEAL_GOLD, SEAL_HEADING_GAP, SEAL_MEASURES, SEAL_NAME_TOP, sealTextScales, sealTitleBlockHeight } from '@/apps/dreamer/features/journal/story/sealMarks';
import { WrittenTitle } from '@/apps/dreamer/features/journal/story/WrittenTitle';
import { DreamPaintedArtwork } from '@/apps/dreamer/features/journal/story/DreamPaintedArtwork';
import { DreamPaintingWait } from '@/apps/dreamer/features/journal/story/DreamPaintingWait';
import { PaintingCanvas } from '@/apps/dreamer/features/journal/story/PaintingCanvas';
import { DREAM_STORY } from '@/apps/dreamer/features/journal/story/dreamStoryMotion';
import { useJournalSpread } from '@/apps/dreamer/features/journal/ui/useJournalSpread';
import { DreamReadingWait } from '@/apps/dreamer/features/journal/story/DreamReadingWait';
import { markDreamStoryEpilogue } from '@/apps/dreamer/features/journal/story/epilogue';
import { markDreamNamed } from '@/apps/dreamer/core/dream/naming';
import { DREAM_THEMES } from '@/apps/dreamer/core/dream/themes';
import { getDreamStoryHandoffName, hasDreamStoryHandoff, markDreamStoryPageReady } from '@/apps/dreamer/features/journal/story/prologue';
import { DreamShareComposer } from '@/apps/dreamer/features/journal/share/DreamShareComposer';
import { getImageJobFailure } from '@/apps/dreamer/features/analysis/imageJobErrors';
import { ImageRetry } from '@/apps/dreamer/features/journal/ui/ImageRetry';
import {
  AnalysisNoticeSheet,
  DeleteConfirmSheet,
  ImageErrorSheet,
  QuotaLimitSheet,
  ReanalyzeSheet,
  ReplaceImageSheet,
  type AnalysisNotice,
} from '@/apps/dreamer/features/journal/ui/JournalDetailSheets';
import { DURATION, EASING, PressableScale, Reveal } from '@/shared/ui/motion';
import { SPREAD_GUTTER, isTabletWindow } from '@/shared/design/layout';
import { DREAM_TITLE_MAX_CHARS, DREAM_TRANSCRIPT_MAX_CHARS, QUOTAS } from '@/apps/dreamer/features/quota/limits';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { useContentWindow, useSideGutters } from '@/shared/design/ContentWindowContext';
import { useAuth } from '@/shared/auth/AuthContext';
import { SignInToOpenDream } from '@/apps/dreamer/features/journal/ui/SignInToOpenDream';
import { dreamAuthReturnDestination } from '@/apps/dreamer/core/authReturnRoutes';
import { useOnboarding } from '@/apps/dreamer/features/onboarding/OnboardingContext';
import { useScreenReaderEnabled } from '@/apps/dreamer/features/onboarding/story/useScreenReaderEnabled';
import { useDreamsData, useDreamsActions } from '@/apps/dreamer/features/journal/DreamsContext';
import { useLanguage } from '@/shared/i18n/LanguageContext';
import { useTheme } from '@/shared/design/ThemeContext';
import { useClearWebFocus } from '@/apps/dreamer/core/hooks/useClearWebFocus';
import { useLocaleFormatting } from '@/apps/dreamer/core/hooks/useLocaleFormatting';
import { getGuestQuotaSummary, guestBalanceText } from '@/apps/dreamer/features/quota/guestSummary';
import { useQuota } from '@/apps/dreamer/features/quota/useQuota';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { requestAiConsent } from '@/apps/dreamer/core/lib/aiConsent';
import { CONTACT_EMAIL, openContactMail } from '@/apps/dreamer/core/lib/contact';
import { blurActiveElement } from '@/shared/platform/accessibility';
import { buildFirstValueProperties } from '@/apps/dreamer/core/lib/activationAnalytics';
import { trackProductEvent } from '@/shared/analytics/analytics';
import { useJournalReview } from './useJournalReview';
import {
  isRecoverablePendingAnalysis,
  isResumableAnalysisRequest,
} from '@/apps/dreamer/features/analysis/request';
import { getDreamThemeLabel, getDreamTypeLabel } from '@/apps/dreamer/core/dream/labels';
import { isDraftTitle, generateUUID, getDreamSyncState, normalizeDreamMemoryMetadata, sortDreams } from '@/apps/dreamer/core/dream/utils';
import {
  buildReflectionResumeHref,
  getDreamAnalysisState,
  getJournalDetailPrimaryFamily,
  getReflectionJourney,
  getReflectionQuotaHint,
  type ReflectionQuotaHint,
} from '@/apps/dreamer/features/journal/usage';
import { getDreamAnalysisFreshness } from '@/apps/dreamer/features/analysis/freshness';
import { isAnalysisJobsEnabled, isMockModeEnabled } from '@/shared/platform/env';
import { isFullMoonDream } from '@/apps/dreamer/core/dream/fullMoon';
import { AiConsentWithdrawnError, classifyError, ErrorType } from '@/shared/network/errors';
import { QuotaError, QuotaErrorCode } from '@/apps/dreamer/features/quota/errors';
import { getDreamImageVersion, getDreamOriginalImageSource, getImageConfig, getPictureCachePolicy } from '@/apps/dreamer/core/dream/images';
import {
  resolveJournalIllustrationAccess,
  resolveJournalIllustrationCta,
  resolveJournalIllustrationSidecar,
  shouldReplaceExistingImage,
  shouldShowCompletedJournalReading,
} from '@/apps/dreamer/features/journal/illustrationPolicy';
import { resolveJournalDreamRecallOfferEligible } from '@/apps/dreamer/features/capture/recall/journalOffer';
import {
  isJournalSavedConfirmationParam,
  shouldOfferSavedDreamAnalysis,
} from '@/apps/dreamer/features/journal/savedConfirmation';
import { FreeAnalysesNudge, getFreeAnalysesNudge } from '@/apps/dreamer/features/quota/FreeAnalysesNudge';
import {
  buildAnalysisPaywallHref, consumePurchasedAnalysisReturn, hasPendingPurchasedAnalysisReturn,
  PURCHASE_RETURN_TTL_MS,
} from '@/apps/dreamer/features/paywall/analysisOffer';
import { buildPaywallHref } from '@/apps/dreamer/features/paywall/route';
import { sortWithSelectionFirst } from '@/apps/dreamer/core/lib/sorting';
import { TID } from '@/shared/platform/testIDs';
import type { DreamAnalysis, DreamTheme, DreamType } from '@/apps/dreamer/core/types';
import { recordBadgeEvent } from '@/apps/dreamer/features/badges/ledgerStore';
import { categorizeDream } from '@/apps/dreamer/features/analysis/ai';
import { playSignature } from '@/apps/dreamer/core/signatureSounds';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import React, { memo, useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewInstance,
  type TextInputInstance,
  type ViewInstance,
} from 'react-native';
import Animated, {
  interpolate, ReduceMotion, useAnimatedReaction, useAnimatedScrollHandler, useAnimatedStyle, useDerivedValue, useReducedMotion, useSharedValue, withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { PaintingTilt } from '@/apps/dreamer/core/ui/PaintingTilt';
import { useOnScreen } from '@/shared/ui/headerStretch';
import { isRestingScroll, pageDrift, useHeaderScrollY, usePageParallax } from '@/shared/ui/scrollDepth';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FullMoonSeal } from '@/apps/dreamer/core/ui/FullMoonSeal';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { userTextDirectionStyle } from '@/apps/dreamer/core/dream/textDirection';

const ReadingScrollView = Platform.OS === 'web' ? ScrollView : Animated.ScrollView;

type ShareNavigator = Navigator & {
  share?: (data: { title?: string; text?: string; url?: string }) => Promise<void>;
  clipboard?: {
    writeText?: (text: string) => Promise<void>;
  };
};

const getShareNavigator = (): ShareNavigator | undefined => {
  if (typeof navigator === 'undefined') {
    return undefined;
  }
  return navigator as ShareNavigator;
};

const DREAM_TYPES: DreamType[] = ['Lucid Dream', 'Recurring Dream', 'Nightmare', 'Symbolic Dream', 'Everyday Dream', 'Fantastical Dream'];
const isMockMode = isMockModeEnabled();
const DREAM_IMAGE_ASPECT = 9 / 16;
const DREAM_IMAGE_CROP_EPSILON = 0.01;
const GUEST_DEMO_QUOTA_WAIT_MS = 30_000;

const humanizeMemoryValue = (value: string): string => value.replace(/_/g, ' ');

// A conflict that could not be settled because the server was out of reach (useDreamJournal).
const isConnectionConflict = (message?: string | null): boolean => {
  const text = String(message ?? '');
  return text.includes('internet connection is required') || text.includes('could not be loaded');
};

// Refusals of the server's anti-abuse limits: the dream stays on the device until it passes.
const getDreamLimitSyncError = (message?: string | null): 'too_long' | 'daily_limit' | null => {
  const text = String(message ?? '');
  if (text.includes('DREAM_TRANSCRIPT_TOO_LONG')) return 'too_long';
  if (text.includes('DAILY_DREAM_LIMIT')) return 'daily_limit';
  return null;
};

type PickedImageAsset = {
  uri: string;
  width?: number;
  height?: number;
  base64?: string | null;
  mimeType?: string | null;
};

const getCenteredCropRect = (width: number, height: number, targetAspect: number) => {
  if (!width || !height) return null;
  const currentAspect = width / height;
  if (Math.abs(currentAspect - targetAspect) <= DREAM_IMAGE_CROP_EPSILON) return null;

  if (currentAspect > targetAspect) {
    const cropWidth = Math.floor(height * targetAspect);
    const originX = Math.max(0, Math.floor((width - cropWidth) / 2));
    return { originX, originY: 0, width: cropWidth, height };
  }

  const cropHeight = Math.floor(width / targetAspect);
  const originY = Math.max(0, Math.floor((height - cropHeight) / 2));
  return { originX: 0, originY, width, height: cropHeight };
};

// Loaded when a picture is first chosen. Outside the component: React Compiler does not
// compile a function that holds an `import()`.
const loadImagePicker = () => import('expo-image-picker');

const cropDreamImageToAspect = async (
  asset: PickedImageAsset,
  errorMessage: string
): Promise<PickedImageAsset> => {
  if (!asset.width || !asset.height) {
    throw new Error(errorMessage);
  }

  const crop = getCenteredCropRect(asset.width, asset.height, DREAM_IMAGE_ASPECT);
  if (!crop) {
    return asset;
  }

  try {
    const manipulator = await import('expo-image-manipulator');
    const result = await manipulator.manipulateAsync(asset.uri, [{ crop }], {
      compress: 1,
      format: manipulator.SaveFormat.JPEG,
      base64: Platform.OS === 'web',
    });

    return {
      ...asset,
      uri: result.uri,
      width: result.width,
      height: result.height,
      base64: result.base64 ?? asset.base64 ?? null,
      mimeType: 'image/jpeg',
    };
  } catch {
    throw new Error(errorMessage);
  }
};

/** After the medallion starts to settle, so the dream's own content follows it. */
const ARRIVAL_REVEAL_DELAY = 360;
/** On arrival from the capture seal, the next steps wait for the astrolabe to settle. */
/** Held back until the naming ends: an entrance that has not started yet. */
const ARRIVAL_NOT_YET = 60 * 60 * 1000;
/** How long the reading is held in place after the plate comes in above it. */
const PLATE_SETTLE_MS = 800;
/** On the web, a pause this long in the scrolling ends it, as the end of a drag does on a device. */
const SCROLL_REST_MS = 160;
/** How long the reader's place is kept while a fold lays the reading out again. */
const KEEP_PLACE_MS = 600;

/** Staggers the arrival from capture once; every other visit shows sections immediately. */
function ArrivalReveal({ play, index, className, children }: {
  play: boolean;
  index: number;
  className?: string;
  children: React.ReactNode;
}) {
  return play
    ? <Reveal index={index} delay={ARRIVAL_REVEAL_DELAY} className={className}>{children}</Reveal>
    : <View className={className}>{children}</View>;
}

/** Where the running head has scrolled up under the page's top margin. */
const RUNNING_HEAD_TOP = 12;
/** How far the reader scrolls back up before the way back returns, and on before it leaves. */
const RETURN_REVEAL = 24;
const RETURN_CONCEAL = 8;
const PINNED_SEAL_ORBIT = 112;
const PINNED_SEAL_APPROACH = 48;

/**
 * The way back to the journal once the running head has gone up with the page: away
 * while the page is read, it comes back as a small tab of the page's paper as soon as
 * the reader scrolls back up a little, and leaves when the reading goes on or the running
 * head is in sight again.
 */
function JournalReturnTab({ top, introTop, introHeight, onPress }: {
  top: number;
  introTop: number;
  introHeight: number | null;
  onPress: () => void;
}) {
  const scrollY = useHeaderScrollY();
  const reduced = useReducedMotion();
  const { t } = useTranslation();
  const { colors, mode, shadows } = useTheme();
  const ink = getNoctaliaDesignTokens(colors, mode).text.primary;
  const [reachable, setReachable] = useState(false);
  const wanted = useSharedValue(0);
  const shown = useSharedValue(0);
  const heading = useSharedValue(1);
  const turnedAt = useSharedValue(0);

  useAnimatedReaction(() => scrollY.get(), (y, previous) => {
    if (previous == null || y === previous) return;
    const way = y < previous ? -1 : 1;
    if (way !== heading.get()) {
      heading.set(way);
      turnedAt.set(previous);
    }
    const headGone = y > RUNNING_HEAD_TOP + RUNNING_HEAD_HEIGHT;
    let next = wanted.get();
    if (!headGone) next = 0;
    else if (way < 0 && turnedAt.get() - y >= RETURN_REVEAL) next = 1;
    else if (way > 0 && y - turnedAt.get() >= RETURN_CONCEAL) next = 0;
    if (next === wanted.get()) return;
    wanted.set(next);
    // A fade is kept under Reduce Motion; Reanimated would otherwise jump to the end.
    shown.set(withTiming(next, { duration: DURATION.fast, easing: EASING.out, reduceMotion: ReduceMotion.Never }));
  });

  // Keep the gesture's intent while the heading passes. Its measured position can
  // change without another scroll event, for example when the font size changes.
  const clearance = useDerivedValue(() => returnTabVisibility(top, introTop - scrollY.get(), introHeight));
  useAnimatedReaction(() => returnTabAnswers(wanted.get(), clearance.get()),
    (available, previous) => {
      if (available !== previous) scheduleOnRN(setReachable, available);
    });

  const tab = useAnimatedStyle(() => ({
    opacity: shown.get() * clearance.get(),
    transform: [{ translateY: reduced ? 0 : interpolate(shown.get(), [0, 1], [-6, 0]) }],
  }));

  return (
    <Animated.View pointerEvents={reachable ? 'box-none' : 'none'} accessibilityElementsHidden={!reachable}
      importantForAccessibility={reachable ? 'auto' : 'no-hide-descendants'}
      style={[{ position: 'absolute', top, left: 16 }, tab]}>
      <PressableScale onPress={onPress} testID="journal.detail.returnTab" accessibilityRole="button"
        accessibilityLabel={t('journal.back_button')} hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
        className="h-10 w-10 items-center justify-center rounded-full border border-line bg-ink" style={shadows.sm}>
        <IconSymbol name="chevron.left" size={18} color={ink} />
      </PressableScale>
    </Animated.View>
  );
}

/**
 * On arrival from the seal, the page's secondary details and steps join once the dream has
 * been named. Keyed, so their entrance starts afresh then rather than resuming a delay.
 */
function ArrivalLater({ play, ready, children }: { play: boolean; ready: boolean; children: React.ReactNode }) {
  if (!play) return <>{children}</>;
  return <Reveal key={ready ? 'named' : 'naming'} delay={ready ? 120 : ARRIVAL_NOT_YET} distance={6}>{children}</Reveal>;
}

// Each page mounts only the sheets it opens. Keep the host for its dismissal animation
// and pass the current element through, including any new image or action on reopening.
function OnDemandSheet({ children }: { children: React.ReactElement<{ visible: boolean }> }) {
  const [opened, setOpened] = useState(false);
  if (!opened && children.props.visible) setOpened(true);
  return opened ? children : null;
}

export function JournalDetailScreen() {
  const route = useLocalSearchParams<{ id: string; returnTo?: string; fromSky?: string; remoteId?: string; clientRequestId?: string; saved?: string | string[];
    recall?: string | string[]; autoAnalyze?: string; analyzeAfterPurchase?: string; share?: string; edit?: string; fromTrendsPreview?: string; storyY?: string }>();
  // Arriving from the capture seal, the page has its own ceremony: it does not also fall shut.
  const [arrivedFromSeal] = useState(() => isJournalSavedConfirmationParam(route.saved));
  const { user } = useAuth();
  const { dreams } = useDreamsData();
  const dream = resolveDreamRoute(dreams, route);
  const { state: onboardingState } = useOnboarding();
  // On a phone, opened to be read, it shows its likeness at once. Not when it is asked to act or
  // scroll on arrival, opens on its saved moment, or shows a reading under way, none of which its
  // likeness draws; nor on the web, where a wheel would scroll the page hidden beneath it.
  // On iOS the constellation sheet has already previewed the dream, so open the readable page.
  const [opensOnLikeness] = useState(() => Platform.OS !== 'web' && !arrivedFromSeal && !route.recall && !route.storyY
    && !(Platform.OS === 'ios' && route.fromTrendsPreview === '1')
    && !route.autoAnalyze && !route.analyzeAfterPurchase && !route.share && route.edit !== '1' && dream?.analysisStatus !== 'pending'
    && !shouldOfferSavedDreamAnalysis({
      savedParam: route.saved,
      recallRequested: false,
      pendingPhase: onboardingState.pendingRecordingIntent?.phase,
      pendingSavedDreamId: onboardingState.pendingRecordingIntent?.savedDreamId,
      dreamId: route.id,
    }));
  // The journal's pages in the order they were written: a later dream lies one page on.
  const neighbours = useMemo(() => {
    if (!dream) return { newer: null, older: null, folio: undefined };
    // Recomputed on every page turn. The journal is stored newest-first, so it is checked
    // rather than copied and sorted, and the page is found by reference before by key.
    const pages = dreams.every((page, index) => index === 0 || dreams[index - 1].id >= page.id)
      ? dreams : sortDreams(dreams);
    const exactIndex = pages.indexOf(dream);
    const dreamKey = exactIndex < 0 ? getDreamIdentityKey(dream) : null;
    const index = exactIndex >= 0 ? exactIndex : pages.findIndex((page) => getDreamIdentityKey(page) === dreamKey);
    return {
      newer: index > 0 ? pages[index - 1] : null,
      older: index >= 0 && index < pages.length - 1 ? pages[index + 1] : null,
      // Pages are numbered from the first dream written.
      folio: index >= 0 ? pages.length - index : undefined,
    };
  }, [dream, dreams]);
  // The stack keeps the exact opening screen, including its scroll position.
  // Visiting a star has already dismissed this stack entry, so popping the
  // restored reading would loop back to the sky. A capture ends in the Journal.
  const exitReading = useCallback(() => {
    if (!arrivedFromSeal && route.fromSky !== '1' && router.canGoBack()) {
      router.back();
      return;
    }
    const destination = arrivedFromSeal ? 'journal' : route.returnTo;
    if (destination === 'home') router.dismissTo('/(tabs)');
    else if (destination === 'trends') router.dismissTo('/(tabs)/statistics');
    else router.dismissTo('/(tabs)/journal');
  }, [arrivedFromSeal, route.fromSky, route.returnTo]);
  // The restored page sits above the sky. Android Back must leave the book
  // through the same exit as its arrow, even before the page has been drawn.
  const readingFocused = useOnScreen();
  useEffect(() => {
    if (Platform.OS !== 'android' || !readingFocused || route.fromSky !== '1') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      exitReading();
      return true;
    });
    return () => subscription.remove();
  }, [exitReading, readingFocused, route.fromSky]);

  // Turning a page stays on this screen: the page's own arrival and offers do not follow it.
  const turnTo = useCallback((target: DreamAnalysis) => {
    router.setParams({
      ...getDreamRouteParams(target),
      remoteId: target.remoteId != null ? String(target.remoteId) : undefined,
      clientRequestId: target.clientRequestId || undefined,
      saved: undefined, recall: undefined, autoAnalyze: undefined, share: undefined, edit: undefined,
      analyzeAfterPurchase: undefined, analysisOwnerId: undefined, fromTrendsPreview: undefined, storyY: undefined,
    });
  }, []);
  // Held here, above the turner: once the dream leaves the store, the page is no longer
  // under it and mounts afresh, forgetting it was deleting.
  const [deleting, setDeleting] = useState(false);
  const onAnalysisRead = useJournalReview(dreams, opensOnLikeness && Boolean(dream?.transcript?.trim()), deleting || !dream);
  const content = <JournalDetailContent key={JSON.stringify([user?.id, route.id, route.remoteId, route.clientRequestId])}
    dream={dream} folio={neighbours.folio} storyY={route.storyY} onExit={exitReading} onDeletingChange={setDeleting} onAnalysisRead={onAnalysisRead} />;
  // The dream is gone before router.replace lands: the plain ground for those few frames,
  // not the "not found" page.
  if (!dream && deleting) return <View className="flex-1 bg-ink" />;
  return dream
    ? <JournalPageTurner dream={dream} newer={neighbours.newer} older={neighbours.older} folio={neighbours.folio} tonight
      hint={!arrivedFromSeal} opensOnLikeness={opensOnLikeness} onTurn={turnTo} onExit={exitReading}>{content}</JournalPageTurner>
    : content;
}

const JournalDetailContent = memo(function JournalDetailContent({ dream, folio, storyY, onExit, onDeletingChange, onAnalysisRead }: {
  storyY?: string;
  onExit: () => void;
  onAnalysisRead: () => void;
  dream?: DreamAnalysis; folio?: number; onDeletingChange?: (deleting: boolean) => void;
}) {
  const { id, returnTo, remoteId, clientRequestId, saved: savedParam, recall: recallParam, autoAnalyze: autoAnalyzeParam, analyzeAfterPurchase, analysisOwnerId, share: shareParam, edit: editParam } = useLocalSearchParams<{ id: string; returnTo?: string; remoteId?: string; clientRequestId?: string; saved?: string | string[]; recall?: string | string[]; autoAnalyze?: string; analyzeAfterPurchase?: string; analysisOwnerId?: string; share?: string; edit?: string }>();
  const recallRequested = isJournalSavedConfirmationParam(recallParam);
  const firstGuestAutoAnalysis = autoAnalyzeParam === 'firstGuest';
  const hasAutoAnalysisIntent = autoAnalyzeParam === '1' || firstGuestAutoAnalysis;
  const { state: onboardingState, transition: transitionOnboarding } = useOnboarding();
  const [savedConfirmationVisible, setSavedConfirmationVisible] = useState(
    () => isJournalSavedConfirmationParam(savedParam)
  );
  const [isSavedArrival] = useState(
    () =>
      editParam !== '1' && analyzeAfterPurchase !== '1' && shouldOfferSavedDreamAnalysis({
        savedParam,
        recallRequested,
        pendingPhase: onboardingState.pendingRecordingIntent?.phase,
        pendingSavedDreamId: onboardingState.pendingRecordingIntent?.savedDreamId,
        dreamId: id,
      })
  );
  // The arrival either opens on the saved moment or, with artwork already present, on the
  // cover with a toast. Decided once so the confirmation is never shown twice.
  const [opensOnSavedMoment] = useState(() => isSavedArrival && !dream?.imageUrl?.trim());
  // Arriving from the capture seal, the window is already open: it is taken over, not opened again.
  const [windowHandedOver] = useState(() => opensOnSavedMoment && !!dream && hasDreamStoryHandoff(dream));
  // First words that stood in for a name stay shown on this visit as they were written: a
  // pre-analysis that renames the dream later shows from its next opening, not under the
  // reader's eyes. Opening the name to edit it lets the current one show.
  const [heldTitle, setHeldTitle] = useState<string | null>(() => {
    const written = windowHandedOver && dream ? getDreamStoryHandoffName(dream) : undefined;
    return written?.provisional ? written.title : null;
  });
  // Act III: an illustration present when the dream is first shown opens the page as its
  // cover. One painted during this visit lands where the reader is instead, so nothing
  // they are reading moves; the cover becomes how the next visit opens.
  const [artworkAtArrival, setArtworkAtArrival] = useState<boolean | null>(
    () => dream ? Boolean(dream.imageUrl?.trim()) : null
  );
  if (artworkAtArrival === null && dream) {
    setArtworkAtArrival(Boolean(dream.imageUrl?.trim()));
  }
  // An illustration painted during this visit leaves the seal for the top of the page and
  // becomes its plate there, as every illustrated dream opens.
  const [plateRevealed, setPlateRevealed] = useState(false);
  // For a moment after the plate comes in above the reading, the reading is held where it was.
  const [plateSettling, setPlateSettling] = useState(false);
  const revealPlate = useCallback(() => {
    setPlateRevealed(true);
    setPlateSettling(true);
  }, []);
  useEffect(() => {
    if (!plateSettling) return;
    const timer = setTimeout(() => setPlateSettling(false), PLATE_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [plateSettling]);
  const [coverFlight, setCoverFlight] = useState<{
    from: { x: number; y: number; size: number };
    to: { top: number; drift: number; left?: number; width?: number };
    landed: boolean;
  } | null>(null);
  const sealWindowRef = useRef<ViewInstance | null>(null);
  const analysisLaunchInFlightRef = useRef(false);
  const autoAnalysisHandledRef = useRef(false);
  const autoAnalysisExpiresAtRef = useRef<number | null>(null);
  const analysisPressInFlightRef = useRef(false);
  const purchaseAnalysisHandledRef = useRef(false);
  // The recall offer outlives the saved=1 param for the dream it was made for.
  const [recallEligibleDreamId, setRecallEligibleDreamId] = useState<string | null>(() =>
    resolveJournalDreamRecallOfferEligible({
      dreamId: id,
      savedParam,
      previouslyEligibleDreamId: null,
    }).eligibleDreamId
  );
  const recallOffer = resolveJournalDreamRecallOfferEligible({
    dreamId: id,
    savedParam,
    previouslyEligibleDreamId: recallEligibleDreamId,
  });
  if (recallOffer.eligibleDreamId !== recallEligibleDreamId) {
    setRecallEligibleDreamId(recallOffer.eligibleDreamId);
  }
  const {
    toggleFavorite,
    updateDream,
    deleteDream,
    retryDreamSync,
    resolveDreamConflict,
    generateDreamImage,
    analyzeDream,
    applyDreamCategorization,
  } = useDreamsActions();
  const { user } = useAuth();
  const { colors, shadows, mode, ambience } = useTheme();
  const ink = journalAppearance(mode, ambience);
  const insets = useSafeAreaInsets();
  const windowSize = useContentWindow();
  const tabletWindow = isTabletWindow(windowSize.width, windowSize.height);
  const sideGutters = useSideGutters();
  // On the open iPhone Duo held as a book, the dream lies open on two facing pages: its
  // picture, name and quote on the left, its reading and story on the right.
  const spread = useJournalSpread();
  const spreadOpen = spread !== null;
  const { compact: compactTextScale, title: titleTextScale } = sealTextScales(windowSize.fontScale);
  // Starts as the window: a page that fills it is not drawn again when its layout says the same.
  const [coverViewport, setCoverViewport] = useState(() => ({ width: windowSize.width, height: windowSize.height }));
  const [readingActionVisible, setReadingActionVisible] = useState(false);
  const [failedCoverUri, setFailedCoverUri] = useState<string | null>(null);
  const [actionDockHeight, setActionDockHeight] = useState(100);
  // Until its card is drawn it holds the offer, as it does while it loads.
  const [previewHoldsOffer, setPreviewHoldsOffer] = useState(true);
  const [previewShowsReading, setPreviewShowsReading] = useState(false);
  const [coverIntroHeight, setCoverIntroHeight] = useState<number | null>(null);
  const viewportHeight = coverViewport.height;
  const navigationHeight = insets.top + SEAL_NAME_TOP;
  const readingHeadPadding = navigationHeight - RUNNING_HEAD_HEIGHT - RUNNING_HEAD_GAP;
  // On a single leaf, leave room for the first lines of the story below its painting. On two
  // facing pages the plate fills its own: a keyboard up for a note beside it does not shrink it.
  const coverHeight = journalCoverHeight(spreadOpen ? windowSize.height : viewportHeight, spreadOpen);
  const plate = journalPlateLayout(coverHeight, coverIntroHeight, insets.top, ink.light);
  // The illustration lies a little deeper than the page and drifts as it scrolls; on the
  // left-hand page of two facing pages it holds still beside the reading.
  const coverTravel = spreadOpen ? 0 : Math.round(coverHeight * 0.06);
  const headerScrollY = useHeaderScrollY();
  // A page turned to opens at its top: the screen's scroll, which its painting follows, starts over.
  useEffect(() => {
    if (!isRestingScroll(headerScrollY)) headerScrollY.set(0);
  }, [headerScrollY]);
  // Behind another screen, the painting stays in its seal until the page is in front again.
  const onScreen = useOnScreen();
  const noctalia = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);
  const { language } = useLanguage();
  useClearWebFocus();

  useEffect(() => {
    if (!isJournalSavedConfirmationParam(savedParam)) {
      return;
    }
    router.setParams({ saved: undefined });
  }, [savedParam]);
  const [isRetryingImage, setIsRetryingImage] = useState(false);
  const [illustrationAskedOnSeal, setIllustrationAskedOnSeal] = useState(false);
  const [isRetryingSync, setIsRetryingSync] = useState(false);
  const [isResolvingConflict, setIsResolvingConflict] = useState(false);
  const resolvingConflictRef = useRef(false);
  const savingEditRef = useRef(false);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [syncRetryFailed, setSyncRetryFailed] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  // The tap was heard and the allowance is being asked: not a reading in progress yet.
  const [isCheckingAnalysis, setIsCheckingAnalysis] = useState(false);
  const [isRecoveringMetadata, setIsRecoveringMetadata] = useState(false);
  const [metadataRecoveryFailed, setMetadataRecoveryFailed] = useState(false);
  const metadataRecoveryInFlightRef = useRef(false);
  const [analysisRecoveryClock, setAnalysisRecoveryClock] = useState(() => Date.now());
  // One decision at a time: image policy and quota cannot own competing sheets.
  const [analysisPrompt, setAnalysisPrompt] = useState<
    | { kind: 'closed' }
    | { kind: 'replace_image' }
    | { kind: 'reanalyze'; imagePolicy: 'keep' | 'regenerate' }
    | { kind: 'quota' }
  >({ kind: 'closed' });
  const showReplaceImageSheet = analysisPrompt.kind === 'replace_image';
  const showReanalyzeSheet = analysisPrompt.kind === 'reanalyze';
  const reanalyzeImagePolicy = analysisPrompt.kind === 'reanalyze' ? analysisPrompt.imagePolicy : 'keep';
  const showQuotaLimitSheet = analysisPrompt.kind === 'quota';
  const [showDeleteSheet, setShowDeleteSheet] = useState(false);
  const [isIllustrationFullscreen, setIsIllustrationFullscreen] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [isShareModalVisible, setShareModalVisible] = useState(false);
  const [shareCopyStatus, setShareCopyStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [favoriteError, setFavoriteError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [analysisNotice, setAnalysisNotice] = useState<AnalysisNotice | null>(null);
  const [imageErrorMessage, setImageErrorMessage] = useState<string | null>(null);
  const [imageErrorCanRetry, setImageErrorCanRetry] = useState(true);
  const [imageErrorNeedsSubscription, setImageErrorNeedsSubscription] = useState(false);

  const trackedAnalysisResultRef = useRef<string | null>(null);

  useEffect(() => {
    if (isShareModalVisible) {
      blurActiveElement();
    }
  }, [isShareModalVisible]);
  const { formatDreamDate, formatDreamTime, formatDreamStamp, formatNumber, locale } = useLocaleFormatting();
  const {
    canAnalyzeNow,
    canAnalyze,
    canGenerateImageNow,
    refreshSubscription,
    tier,
    usage,
    loading: quotaLoading,
    error: quotaError,
    quotaStatus,
  } = useQuota();
  const { t } = useTranslation();
  const isPlus = tier === 'plus';
  const savedAnalysisAction = getSavedAnalysisAction({
    tier, loading: quotaLoading, error: quotaError, status: quotaStatus,
  });
  // After an analysis, warn when the included analyses are about to run out.
  const lastFreeAnalysesNudge = getFreeAnalysesNudge({
    tier, signedIn: Boolean(user), loading: quotaLoading, error: quotaError, usage, maxRemaining: 1,
  });

  const canResumeAnalysis = Boolean(dream && isResumableAnalysisRequest(dream));
  const guestNeedsAccount = !user && !canResumeAnalysis
    && savedAnalysisAction === 'signup';
  const guestQuota = guestNeedsAccount ? getGuestQuotaSummary(quotaStatus, locale) : null;
  const guestRenewal = guestQuota?.resetDate ? guestBalanceText(guestQuota, t) : null;
  const categorizationIdentity = dream ? getInitialDreamCategorizationKey(dream) : '';
  const getInitialCategorizationPending = useCallback(
    () => Boolean(categorizationIdentity && isInitialDreamCategorizationPending(categorizationIdentity)),
    [categorizationIdentity]
  );
  const initialCategorizationPending = useSyncExternalStore(
    subscribeInitialDreamCategorization,
    getInitialCategorizationPending,
    () => false
  );
  const latestMetadataDreamRef = useRef(dream);
  useLayoutEffect(() => {
    latestMetadataDreamRef.current = dream;
    return () => { latestMetadataDreamRef.current = undefined; };
  }, [dream]);
  const hasUncategorizedDraft = Boolean(dream && !dream.isAnalyzed && dream.analysisStatus !== 'pending'
    && !dream.theme && isDraftTitle(dream.title, dream.transcript));
  const needsMetadataRecovery = hasUncategorizedDraft && !initialCategorizationPending;
  // They start as the dream has them: the effect below then finds nothing to set on arrival,
  // and the page is not rendered a second time for it.
  const [editableTitle, setEditableTitle] = useState(dream?.title || '');
  const [editableTheme, setEditableTheme] = useState<string>(dream?.theme || '');
  const [editableDreamType, setEditableDreamType] = useState<string>(dream?.dreamType || '');
  // For the collection: the story as it stood when editing began.
  const editStartTranscriptRef = useRef<string | null>(null);
  const recoverMetadata = useCallback(async () => {
    if (!dream || !needsMetadataRecovery || isInitialDreamCategorizationPending(getInitialDreamCategorizationKey(dream))
      || metadataRecoveryInFlightRef.current) return;
    // Metadata recovery sends the dream text to the AI provider.
    if (!(await requestAiConsent(t))) return;
    // Fields changed while the name is being found keep what was entered.
    const asked = { title: editableTitle, theme: editableTheme, dreamType: editableDreamType };
    setIsRecoveringMetadata(true);
    setMetadataRecoveryFailed(false);
    await whileHeld(metadataRecoveryInFlightRef, async () => {
      const result = await categorizeDream(dream.transcript, language);
      if (latestMetadataDreamRef.current !== dream) return;
      const named = await applyDreamCategorization(dream, result);
      // Asked while editing: the fields being edited take what was found, where it is new.
      if (named) {
        const found = (field: 'title' | 'theme' | 'dreamType', current: string) => (
          current === asked[field] && named[field] && named[field] !== dream[field] ? named[field] : current);
        setEditableTitle((current) => found('title', current));
        setEditableTheme((current) => found('theme', current));
        setEditableDreamType((current) => found('dreamType', current));
      }
    }, {
      catch: (error) => {
        if (error instanceof AiConsentWithdrawnError) return;
        if (latestMetadataDreamRef.current === dream) setMetadataRecoveryFailed(true);
      },
      finally: () => {
        setIsRecoveringMetadata(false);
      },
    });
  }, [applyDreamCategorization, dream, editableDreamType, editableTheme, editableTitle, language, needsMetadataRecovery, t]);
  const handleImageUpgrade = useCallback(() => {
    router.push(buildPaywallHref('image_generation'));
  }, []);
  const handleDiscoverPlus = useCallback(() => {
    router.push(buildPaywallHref('analysis_limit'));
  }, []);
  useEffect(() => {
    if (dream?.analysisStatus !== 'pending' || isAnalyzing) return undefined;

    const timer = setInterval(() => setAnalysisRecoveryClock(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, [dream?.analysisStatus, dream?.clientUpdatedAt, dream?.updatedAt, isAnalyzing]);
  const dreamSyncState = useMemo(
    () => (dream && !isMockMode ? getDreamSyncState(dream) : 'clean'),
    [dream]
  );
  const media = useDreamMedia(dream);
  const coverPlaceholder = useDreamCoverPlaceholder(dream);
  const hasExistingImage = useMemo(() => Boolean(dream?.imageUrl?.trim()), [dream?.imageUrl]);
  const dreamTypeLabel = useMemo(
    () => (dream ? getDreamTypeLabel(dream.dreamType, t) ?? dream.dreamType : undefined),
    [dream, t]
  );
  const dreamThemeLabel = useMemo(
    () => (dream ? getDreamThemeLabel(dream.theme, t) ?? dream.theme : undefined),
    [dream, t]
  );
  const dreamMemory = useMemo(
    () => (dream ? normalizeDreamMemoryMetadata(dream.memory) : undefined),
    [dream]
  );
  const dreamMemoryItems = useMemo(() => {
    if (!dreamMemory) return [];

    const translatedMemoryValue = (key: string, fallback: string) => {
      const label = t(key);
      return label === key ? humanizeMemoryValue(fallback) : label;
    };

    const items: { key: string; label: string; value: string }[] = [];

    if (dreamMemory.rememberedKind) {
      items.push({
        key: 'kind',
        label: t('recording.remembered_profile.kind_label'),
        value: translatedMemoryValue(
          `recording.remembered_profile.kind.${dreamMemory.rememberedKind}`,
          dreamMemory.rememberedKind,
        ),
      });
    }
    if (dreamMemory.approximatePeriod) {
      items.push({
        key: 'period',
        label: t('recording.remembered_profile.period_label'),
        value: translatedMemoryValue(
          `recording.remembered_profile.period.${dreamMemory.approximatePeriod}`,
          dreamMemory.approximatePeriod,
        ),
      });
    }
    if (dreamMemory.strongestFragment) {
      items.push({
        key: 'fragment',
        label: t('recording.remembered_profile.fragment_label'),
        value: translatedMemoryValue(
          `recording.remembered_profile.fragment.${dreamMemory.strongestFragment}`,
          dreamMemory.strongestFragment,
        ),
      });
    }
    if (items.length === 0) {
      items.push({
        key: 'origin',
        label: t('journal.detail.zone.memory'),
        value: t('recording.activation_insight.signal.memory'),
      });
    }

    return items;
  }, [dreamMemory, t]);
  const [editableTranscript, setEditableTranscript] = useState(dream?.transcript || '');
  const [isEditing, setIsEditing] = useState(false);
  const [isInteractingWithNote, setIsInteractingWithNote] = useState(false);
  const [isPickingImage, setIsPickingImage] = useState(false);
  // A page being written in, or its illustration held open, is not leafed through.
  useJournalPageTurnLock(isEditing || isInteractingWithNote || isIllustrationFullscreen);
  const screenReader = useScreenReaderEnabled();
  const turnedTo = useJournalPageTurnedTo();
  const pageVisible = useJournalPageVisible();
  const [coverShown, setCoverShown] = useState(false);
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
  // Where the reading starts in the page: under the running head and the name, or the plate.
  const [readingContentTop, setReadingContentTop] = useState(navigationHeight);
  const readingScrollOffset = useSharedValue(0);
  const readingContentRef = useRef<ViewInstance | null>(null);
  // Folding or unfolding the device lays the dream out on one page or on two: the reader
  // keeps their place in its reading, at the same share of it whatever its new line lengths.
  // The new layout may settle over a few passes (the plate follows the measured viewport), so
  // the place is kept through each of them for a moment, unless the reader scrolls meanwhile.
  const readingHeightRef = useRef(0);
  const spreadShownRef = useRef(spreadOpen);
  const keptPlaceRef = useRef<{ share: number; until: number } | null>(null);
  useLayoutEffect(() => {
    if (spreadShownRef.current === spreadOpen) return;
    spreadShownRef.current = spreadOpen;
    const height = readingHeightRef.current;
    keptPlaceRef.current = height > 0
      ? { share: (readingScrollOffset.get() - readingContentTop) / height, until: Date.now() + KEEP_PLACE_MS } : null;
  }, [readingContentTop, readingScrollOffset, spreadOpen]);
  // Past the plate, the page's actions come in as soon as its reading is on the screen: the
  // first words of the story or the seal handed over by the capture.
  const readingActionThreshold = Math.max(1, readingContentTop - viewportHeight + Math.min(144, viewportHeight * 0.2));
  const updateReadingChrome = useCallback((offsetY: number) => {
    setReadingActionVisible(offsetY >= readingActionThreshold);
  }, [readingActionThreshold, setReadingActionVisible]);
  // Continuous offsets stay on the UI runtime. Only crossing the dock's threshold
  // changes React state; a long scroll never schedules a JS update per frame.
  // Rotation, text scaling and measured content move the threshold without a scroll
  // event: the reaction restarts with it and compares the latest observed offset.
  useAnimatedReaction(() => readingScrollOffset.get() >= readingActionThreshold,
    (visible, previous) => {
      if (visible !== previous) scheduleOnRN(setReadingActionVisible, visible);
    }, [readingActionThreshold]);
  const handleReadingScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      readingScrollOffset.set(event.contentOffset.y);
      headerScrollY.set(event.contentOffset.y);
    },
  });
  const scrollViewRef = useRef<ScrollViewInstance | null>(null);
  const afterStoryRef = useRef<{ draw: () => void } | null>(null);
  const resumeFromStar = useRef(Number(storyY));
  const leftPageScrollRef = useRef<ScrollViewInstance | null>(null);
  const editingStoryInputRef = useRef<TextInputInstance | null>(null);
  const recallInputRef = useRef<TextInputInstance | null>(null);
  const revealRecallInput = useCallback(() => {
    const input = recallInputRef.current;
    if (Platform.OS !== 'web' && input?.isFocused()) {
      scrollViewRef.current?.scrollResponderScrollNativeHandleToKeyboard(input, 24, true);
    }
  }, []);
  const handleRecallLayout = useCallback((input: TextInputInstance) => {
    if (Platform.OS !== 'web' && !input.isFocused()) {
      // The newly opened field must be reachable before its first focus hides the dock.
      scrollViewRef.current?.scrollResponderScrollNativeHandleToKeyboard(input, actionDockHeight + 24, true);
    }
  }, [actionDockHeight]);
  const handleRecallFocus = useCallback((input: TextInputInstance) => {
    recallInputRef.current = input;
    revealRecallInput();
  }, [revealRecallInput]);
  const revealStoryInput = useCallback(() => {
    const input = editingStoryInputRef.current;
    if (Platform.OS !== 'web' && input?.isFocused()) {
      scrollViewRef.current?.scrollResponderScrollNativeHandleToKeyboard(input, 24, true);
    }
  }, []);
  const [lastAnalysisNotice, setLastAnalysisNotice] = useState<AnalysisNotice | null>(null);
  const previousDreamRef = useRef(dream);

  const sortedDreamTypes = useMemo(() => {
    return sortWithSelectionFirst<string>(DREAM_TYPES, editableDreamType);
  }, [editableDreamType]);

  const sortedDreamThemes = useMemo(() => {
    return sortWithSelectionFirst<string>([...DREAM_THEMES], editableTheme);
  }, [editableTheme]);

  useEffect(() => {
    const changedDream = !dream || !previousDreamRef.current
      || !matchesDreamTarget(dream, previousDreamRef.current);
    previousDreamRef.current = dream;
    // Background categorization/sync refreshes the same dream object. Keep
    // active drafts until the user saves or cancels, and reset on navigation.
    if (changedDream || !isEditing) {
      setEditableTitle(dream?.title || '');
      setEditableTheme(dream?.theme || '');
      setEditableDreamType(dream?.dreamType || '');
      setEditableTranscript(dream?.transcript || '');
    }
    if (changedDream) {
      setIsEditing(false);
    }
  }, [dream, isEditing]);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (event) => setIsKeyboardVisible(keyboardCoversWindow(event.endCoordinates)));
    const hideSub = Keyboard.addListener(hideEvent, () => setIsKeyboardVisible(false));
    const shownSub = Keyboard.addListener('keyboardDidShow', () => {
      revealRecallInput();
      revealStoryInput();
    });

    return () => {
      showSub.remove();
      hideSub.remove();
      shownSub.remove();
    };
  }, [revealRecallInput, revealStoryInput]);


  const analysisState = useMemo(() => getDreamAnalysisState(dream), [dream]);
  // Analyses, AI illustrations and conversations can be reported to us.
  const hasGeneratedContent = Boolean(dream && (analysisState.isAnalyzed
    || analysisState.hasModelResponse
    || (dream.imageUrl && dream.imageSource !== 'user')));
  const guestImageAvailable = useMemo(() => {
    if (quotaLoading) return false;
    const image = usage?.image;
    if (image) {
      return image.limit === null || image.used < image.limit;
    }
    return canGenerateImageNow;
  }, [canGenerateImageNow, quotaLoading, usage?.image]);
  const firstDreamBonusImage = Boolean(quotaStatus?.guestFirstDreamBonusImageRequestId
    && quotaStatus.guestFirstDreamBonusImageRequestId === dream?.analysisRequestId && !dream?.imageUrl);
  const illustrationAccess = useMemo(
    () =>
      resolveJournalIllustrationAccess({
        tier,
        canGenerateImageNow: tier === 'guest' ? guestImageAvailable || firstDreamBonusImage : canGenerateImageNow,
        isAnalyzed: analysisState.isAnalyzed,
        imageUrl: dream?.imageUrl,
        analysisRequestId: dream?.analysisRequestId,
      }),
    [
      analysisState.isAnalyzed,
      canGenerateImageNow,
      dream?.analysisRequestId,
      dream?.imageUrl,
      firstDreamBonusImage,
      guestImageAvailable,
      tier,
    ]
  );
  const illustrationSidecar = useMemo(
    () =>
      resolveJournalIllustrationSidecar({
        imageUrl: dream?.imageUrl,
        imageGenerationFailed: dream?.imageGenerationFailed,
        imageJobStatus: dream?.imageJobStatus,
      }),
    [dream?.imageGenerationFailed, dream?.imageJobStatus, dream?.imageUrl]
  );
  const illustrationCta = useMemo(
    () =>
      resolveJournalIllustrationCta({
        sidecar: illustrationSidecar,
        isAnalyzed: analysisState.isAnalyzed,
        allowed: illustrationAccess.allowed,
        reason: illustrationAccess.reason,
        tier,
      }),
    [
      analysisState.isAnalyzed,
      illustrationAccess.allowed,
      illustrationAccess.reason,
      illustrationSidecar,
      tier,
    ]
  );
  const showCompletedReading = shouldShowCompletedJournalReading(
    dream?.analysisStatus,
    analysisState.isAnalyzed
  );
  const analysisFreshness = useMemo(() => getDreamAnalysisFreshness(dream), [dream]);
  const isAnalysisStale = analysisFreshness === 'stale';
  const visibleIllustrationCta =
    quotaLoading && illustrationCta === 'quota' ? 'none' : illustrationCta;
  // A guest out of illustrations goes to Plus too: a free account adds none of its own.
  const canOfferImageUpgrade = visibleIllustrationCta === 'upgrade' || visibleIllustrationCta === 'quota';

  useEffect(() => {
    if (
      !dream ||
      !analysisState.isAnalyzed ||
      !dream.interpretation?.trim() ||
      trackedAnalysisResultRef.current === getDreamIdentityKey(dream)
    ) {
      return;
    }

    trackedAnalysisResultRef.current = getDreamIdentityKey(dream);
    const isOnboardingResult =
      onboardingState.pendingRecordingIntent?.savedDreamId === dream.id;

    void trackProductEvent('analysis_result_viewed', {
      source: isOnboardingResult ? 'recording_flow' : 'journal_detail',
    });
    onAnalysisRead();
    if (onboardingState.completionReason === 'analyze') {
      void trackProductEvent(
        'first_value_viewed',
        buildFirstValueProperties(onboardingState, 'analysis_result')
      );
    }

    if (isOnboardingResult) {
      void transitionOnboarding({ type: 'CLEAR_PENDING_INTENT' }).catch(() => {
        // The result remains visible and the persisted intent will be retried
        // safely on the next launch.
      });
    }
  }, [analysisState.isAnalyzed, dream, onAnalysisRead, onboardingState, transitionOnboarding]);
  const reflectionJourney = useMemo(
    () => getReflectionJourney(dream, analysisRecoveryClock, { tier }),
    [analysisRecoveryClock, dream, tier]
  );
  const primaryKind = reflectionJourney.primary.kind;
  const primaryAction = getJournalDetailPrimaryFamily(primaryKind);
  const isStalePrimaryAction = isAnalysisStale && !isEditing;
  const visiblePrimaryAction = isStalePrimaryAction ? 'analyze' : primaryAction;
  const quotaHint = useMemo(
    () =>
      getReflectionQuotaHint(
        isStalePrimaryAction ? 'analysis' : reflectionJourney.primary.consumesQuota,
        usage
      ),
    [isStalePrimaryAction, reflectionJourney.primary.consumesQuota, usage]
  );
  const formatQuotaHint = useCallback(
    (hint: ReflectionQuotaHint) => {
      if (hint.kind === 'none') return null;
      if (hint.kind === 'unlimited') {
        return t('journal.detail.quota_hint.unlimited');
      }
      const quotaKey = `journal.detail.quota_hint.quota.${hint.quota}` as const;
      if (hint.kind === 'remaining') {
        return t('journal.detail.quota_hint.remaining', {
          quota: t(quotaKey),
          remaining: hint.remaining,
        });
      }
      return t('journal.detail.quota_hint.unknown', { quota: t(quotaKey) });
    },
    [t]
  );
  const quotaHintLabel = quotaHint.kind === 'none' ? null
    : quotaLoading ? t('journal.detail.quota_hint.loading')
    : quotaHint.kind === 'remaining' && quotaHint.remaining <= 0
      ? t('journal.detail.quota_hint.empty')
      : formatQuotaHint(quotaHint);
  const canRecoverPendingAnalysis = useMemo(
    () => !isAnalyzing && isRecoverablePendingAnalysis(dream, analysisRecoveryClock),
    [analysisRecoveryClock, dream, isAnalyzing]
  );
  const isAnalysisPending = reflectionJourney.isPendingFresh && !isAnalyzing;
  const [purchaseReturnLapsed, setPurchaseReturnLapsed] = useState(false);
  const hasPurchasedAnalysisReturn = !purchaseReturnLapsed && Boolean(dream && user && analysisOwnerId === user.id
    && hasPendingPurchasedAnalysisReturn(getDreamRouteParams(dream), user.id));
  const awaitingPurchasedAnalysis = analyzeAfterPurchase === '1' && hasPurchasedAnalysisReturn
    && Boolean(dream && !dream.isAnalyzed && dream.analysisStatus !== 'pending');
  // A purchase return lapses on its own, and nothing else tells this page: a page still
  // waiting for its subscription then stops waiting, instead of staying locked.
  useEffect(() => {
    if (!awaitingPurchasedAnalysis) return undefined;
    const timer = setTimeout(() => setPurchaseReturnLapsed(true), PURCHASE_RETURN_TTL_MS);
    return () => clearTimeout(timer);
  }, [awaitingPurchasedAnalysis]);
  const isPrimaryActionBusy = visiblePrimaryAction === 'analyze'
    && (awaitingPurchasedAnalysis || isAnalyzing || isAnalysisPending);
  const detailActionCard = useMemo(() => {
    if (!dream) {
      return null;
    }

    if (awaitingPurchasedAnalysis || isAnalyzing || isAnalysisPending) {
      return {
        icon: 'sparkles' as const,
        title: t('loading.analyzing'),
        message: t('journal.detail.action.pending.message'),
        step: t('journal.detail.action.pending.step'),
        cta: t('loading.analyzing'),
        disabled: true,
      };
    }

    if (isStalePrimaryAction) {
      return {
        icon: 'arrow.clockwise' as const,
        title: t('journal.detail.stale.action_title'),
        // The banner above already says the previous analysis stays.
        message: t(isPlus ? 'journal.detail.stale.action_message' : 'journal.detail.stale.action_message_plus'),
        step: t('journal.detail.action.analyze.step'),
        cta: t(isPlus ? 'journal.detail.stale.cta' : 'journal.detail.analyze_with_plus'),
        disabled: false,
      };
    }

    if (primaryAction === 'analyze') {
      if (user && savedAnalysisAction === 'upgrade' && !canResumeAnalysis) {
        return {
          icon: 'sparkles' as const,
          title: t('recording.saved_analysis.title'),
          message: t('journal.detail.analysis_exhausted'),
          step: t('journal.detail.action.analyze.step'),
          cta: t('journal.detail.analyze_with_plus'),
          disabled: false,
        };
      }
      if (guestNeedsAccount) {
        return {
          icon: 'person.fill' as const,
          title: t('recording.saved_analysis.title'),
          message: guestRenewal ?? t('journal.detail.quota_limit.message_guest'),
          step: t('journal.detail.action.analyze.step'),
          cta: t('journal.detail.quota_limit.cta_guest'),
          disabled: false,
        };
      }
      const failed = dream.analysisStatus === 'failed' || canRecoverPendingAnalysis;
      return {
        icon: failed ? 'arrow.clockwise' as const : 'sparkles' as const,
        title: failed
          ? t('journal.detail.action.retry.title')
          : t('journal.detail.action.analyze.title'),
        message: failed
          ? t('journal.detail.action.retry.message')
          : t('journal.detail.action.analyze.message'),
        step: t('journal.detail.action.analyze.step'),
        cta: failed
          ? t('journal.detail.analyze_button.retry')
          : t('journal.detail.analyze_button.default'),
        disabled: false,
      };
    }

    if (primaryKind === 'retry_chat') {
      return {
        icon: 'arrow.clockwise' as const,
        title: t('journal.detail.action.retry_chat.title'),
        message: t('journal.detail.action.retry_chat.message'),
        step: t('journal.detail.action.continue.step'),
        cta: t('journal.detail.action.retry_chat.cta'),
        disabled: false,
      };
    }

    if (primaryAction === 'continue') {
      return {
        icon: 'bubble.left.and.bubble.right.fill' as const,
        title: t('journal.detail.action.continue.title'),
        message: t('journal.detail.action.continue.message'),
        step: t('journal.detail.action.continue.step'),
        cta: t('journal.detail.explore_button.continue'),
        disabled: false,
      };
    }

    return {
      icon: 'bubble.left.and.bubble.right' as const,
      title: t('journal.detail.action.explore.title'),
      message: t('journal.detail.action.explore.message'),
      step: t('journal.detail.action.explore.step'),
      cta: t('journal.detail.explore_button.new'),
      disabled: false,
    };
  }, [awaitingPurchasedAnalysis, canRecoverPendingAnalysis, canResumeAnalysis, dream, guestNeedsAccount, guestRenewal, isAnalyzing, isAnalysisPending, isPlus, isStalePrimaryAction, primaryAction, primaryKind, savedAnalysisAction, t, user]);
  const isAnalysisLaunchBlocked = !!dream && (isAnalysisPending || isAnalyzing);
  const isAnalysisLocked = isAnalysisLaunchBlocked || awaitingPurchasedAnalysis;
  // Act II of the dream story follows the dream's real state: waiting while an analysis
  // runs, then a reveal only when the reading lands while this screen watches. A dream
  // still marked pending keeps the story waiting even after the local request settles;
  // a reading saved before the request returns (sync and quota run after it) lands at once.
  const readingInFlight = isAnalysisLocked;
  const readingAwaited = readingInFlight && !showCompletedReading;
  const [readingStory, setReadingStory] = useState<'idle' | 'waiting' | 'revealed'>('idle');
  if (readingAwaited && readingStory !== 'waiting') {
    setReadingStory('waiting');
  } else if (!readingAwaited && readingStory === 'waiting') {
    setReadingStory(showCompletedReading ? 'revealed' : 'idle');
  }
  const savedMomentPhase: SavedDreamPhase = readingInFlight ? 'reading'
    : showCompletedReading ? 'read' : 'saved';
  const reducedMotion = useReducedMotion();
  const readingZoneTopRef = useRef<number | null>(null);
  const readingLayoutKey = dream?.analysisRequestId ?? `${dream?.id}:${dream?.analyzedAt ?? 0}`;
  const [interpretationLayout, setInterpretationLayout] = useState<{ key: string; top: number } | null>(null);
  const interpretationTop = interpretationLayout?.key === readingLayoutKey ? interpretationLayout.top : null;
  const readingRevealScrolledRef = useRef(false);
  const followAnalysis = useRef(autoAnalyzeParam === '1' || analyzeAfterPurchase === '1');
  const isImageJobPending = illustrationSidecar === 'pending';
  const isSyncPending = dreamSyncState === 'pending';
  const isSyncFailed = dreamSyncState === 'failed';
  const isSyncConflict = dreamSyncState === 'conflict';
  const shareMessage = useMemo(() => {
    if (!dream) return '';
    const sections: string[] = [];
    if (dream.title) {
      sections.push(`🌙 ${dream.title}`);
    }
    const quote = dream.shareableQuote?.trim();
    if (quote) {
      sections.push(t('common.quoted', { text: quote }));
      if (isPoeticDreamQuote(dream)) sections.push(t('journal.detail.quote_attribution'));
    }
    if (dream.interpretation?.trim()) {
      sections.push(
        `${t('journal.detail.share.interpretation_label')} ${dream.interpretation.trim()}`,
      );
    }
    const metadata: string[] = [];
    if (dream.dreamType) {
      metadata.push(t('journal.detail.share.type_label', { type: dreamTypeLabel || dream.dreamType }));
    }
    if (dream.theme) {
      metadata.push(
        t('journal.detail.share.theme_label', {
          theme: dreamThemeLabel || dream.theme,
        }),
      );
    }
    if (metadata.length) {
      sections.push(metadata.join(' • '));
    }
    sections.push(t('journal.detail.share.footer'));
    return sections.join('\n\n');
  }, [dream, dreamThemeLabel, dreamTypeLabel, t]);
  const shareTitle = useMemo(
    () => (dream?.title ? dream.title : t('journal.title')),
    [dream, t],
  );
  // On a phone, the dreamer chooses what the shared card shows, over the page, from the
  // painting the page already shows.
  const [isShareSheetVisible, setShareSheetVisible] = useState(false);
  const shareMedia = useMemo(() => ({
    imageUrl: media.imageUrl,
    imageCacheKey: media.imageCacheKey,
    thumbnailUrl: media.thumbnailUrl,
    loading: media.loading,
    placeholder: coverPlaceholder,
  }), [coverPlaceholder, media.imageCacheKey, media.imageUrl, media.loading, media.thumbnailUrl]);
  const closeShareSheet = useCallback(() => setShareSheetVisible(false), []);
  const shareInFlightRef = useRef(false);
  const shareScreenMountedRef = useRef(true);
  useEffect(() => {
    shareScreenMountedRef.current = true;
    return () => { shareScreenMountedRef.current = false; };
  }, []);

  // The page has one way to edit it: its name, details and story together.
  const startEditing = useCallback(() => {
    if (isAnalysisLocked) return;
    editStartTranscriptRef.current = dream ? dream.transcript : null;
    setHeldTitle(null);
    setIsEditing(true);
    keptPlaceRef.current = null;
    scrollViewRef.current?.scrollTo({ y: 0, animated: false });
    leftPageScrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [dream, isAnalysisLocked]);

  const openedEditorFromRoute = useRef(false);
  useEffect(() => {
    if (editParam !== '1' || !dream || isAnalysisLocked || openedEditorFromRoute.current) return;
    // The edit route scrolls to the top once the restored page has been laid out.
    // A lock or navigation change before that frame cancels the pending scroll.
    const frame = requestAnimationFrame(() => {
      openedEditorFromRoute.current = true;
      startEditing();
    });
    return () => cancelAnimationFrame(frame);
  }, [dream, editParam, isAnalysisLocked, startEditing]);

  const finishEditing = useCallback(() => {
    setIsEditing(false);
    if (editParam === '1') router.setParams({ edit: undefined });
  }, [editParam]);

  const cancelEditing = useCallback(() => {
    Keyboard.dismiss();
    finishEditing();
  }, [finishEditing]);

  // A legacy entry without a story can still be renamed.
  const storyCleared = isEditing && !editableTranscript.trim() && Boolean(dream?.transcript?.trim());

  const handleSave = useCallback(async () => {
    if (!dream || storyCleared) return;

    const normalizedTitle = editableTitle.trim() || dream.title;
    const normalizedTheme = editableTheme.trim() || dream.theme;
    const normalizedDreamType = editableDreamType.trim() || dream.dreamType;
    const normalizedTranscript = editableTranscript.trim().length === 0 ? dream.transcript : editableTranscript;
    Keyboard.dismiss();
    if (normalizedTitle === dream.title && normalizedTheme === dream.theme
      && normalizedDreamType === dream.dreamType && normalizedTranscript === dream.transcript) {
      finishEditing();
      return;
    }
    // A dream stored before the limit may keep its length; a dream not yet synced has none stored.
    if (normalizedTranscript !== dream.transcript
      && isDreamTextTooLong(normalizedTranscript, dream.remoteId != null ? dream.transcript : '')) {
      Alert.alert(
        t('recording.alert.too_long.title'),
        t('recording.alert.too_long.message', { max: formatNumber(DREAM_TRANSCRIPT_MAX_CHARS) })
      );
      return;
    }

    const updatedDream: DreamAnalysis = {
      ...dream,
      title: normalizedTitle,
      // User can only meaningfully choose among the known themes/types today,
      // but we keep runtime flexible and trust persisted values here.
      theme: normalizedTheme as DreamAnalysis['theme'],
      dreamType: normalizedDreamType as DreamAnalysis['dreamType'],
      transcript: normalizedTranscript,
    };

    // One save at a time: a second tap would write twice and count the story twice.
    if (savingEditRef.current) return;
    setIsSavingEdit(true);
    const saved = await whileHeld(savingEditRef, async () => {
      await updateDream(updatedDream);
      return true;
    }, {
      catch: (error) => {
        // The editor stays open with the text: nothing typed is lost, and the failure is said.
        Alert.alert(
          t('common.error_title'),
          classifyError(error instanceof Error ? error : new Error(String(error)), t).userMessage
        );
        return false;
      },
      finally: () => { setIsSavingEdit(false); },
    });
    if (!saved) return;
    finishEditing();
    // Saved: a story the dreamer completed by hand counts once it gained enough words.
    const start = editStartTranscriptRef.current;
    if (start !== null) {
      const addedWords = countStoryWords(normalizedTranscript) - countStoryWords(start);
      if (addedWords > 0) recordBadgeEvent({ type: 'narrative_enriched', dream: updatedDream, addedWords });
    }
  }, [dream, editableTitle, editableTheme, editableDreamType, editableTranscript, storyCleared, finishEditing, formatNumber, t, updateDream]);

  const handlePickImage = useCallback(async () => {
    if (!dream || isAnalysisLocked) return;

    const cropErrorMessage = t('journal.detail.image.crop_error');
    await attempt(async () => {
      setIsPickingImage(true);
      const ImagePicker = await loadImagePicker();
      const allowCropInPicker = Platform.OS === 'android';
      const pickerQuality = allowCropInPicker ? 1 : 0.9;
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: allowCropInPicker,
        ...(allowCropInPicker ? { aspect: [9, 16] as [number, number] } : {}),
        quality: pickerQuality,
        base64: Platform.OS === 'web',
      });

      if (result.canceled || !result.assets?.length) {
        return;
      }

      const asset = result.assets[0] as PickedImageAsset | undefined;
      if (!asset) {
        return;
      }

      const croppedAsset = await cropDreamImageToAspect(asset, cropErrorMessage);
      const selectedUri = Platform.OS === 'web' && croppedAsset.base64
        ? `data:${croppedAsset.mimeType ?? 'image/jpeg'};base64,${croppedAsset.base64}`
        : croppedAsset.uri;

      if (!selectedUri) {
        return;
      }

      const imageUpdatedAt = Date.now();
      const analysisRequestId = generateUUID();
      const updatedDream: DreamAnalysis = {
        ...dream,
        imageUrl: selectedUri,
        thumbnailUrl: selectedUri,
        imageGenerationFailed: false,
        imageUpdatedAt,
        analysisRequestId,
        imageSource: 'user',
      };

      await updateDream(updatedDream);
    }, {
      catch: (error) => {
        // A raw exception message is technical and often English: show a plain one.
        const msg = error instanceof Error && error.message === cropErrorMessage
          ? cropErrorMessage
          : classifyError(error instanceof Error ? error : new Error(String(error)), t).userMessage;
        Alert.alert(t('common.error_title'), msg);
      },
      finally: () => {
        setIsPickingImage(false);
      },
    });
  }, [dream, isAnalysisLocked, updateDream, t]);

  // Read as the window opens, not during a render: the compiled page keeps what a render
  // reads from the browser.
  const [clipboardSupported, setClipboardSupported] = useState(false);
  const openShareModal = useCallback(() => {
    setClipboardSupported(Platform.OS === 'web' && Boolean(getShareNavigator()?.clipboard?.writeText));
    setShareCopyStatus('idle');
    setShareModalVisible(true);
  }, []);
  const closeShareModal = useCallback(() => {
    setShareModalVisible(false);
    setShareCopyStatus('idle');
  }, []);
  const handleCopyShareText = useCallback(async () => {
    const webNavigator = getShareNavigator();
    if (!webNavigator?.clipboard?.writeText) {
      setShareCopyStatus('error');
      return;
    }
    await attempt(async () => {
      await webNavigator.clipboard.writeText(shareMessage || '');
      setShareCopyStatus('success');
      if (dream) recordBadgeEvent({ type: 'dream_shared', dream });
    }, {
      catch: () => {
        setShareCopyStatus('error');
      },
    });
  }, [dream, shareMessage]);
  const { imageUrl: resolvedImageUrl, imageCacheKey: resolvedImageKey } = media;
  const originalImage = useMemo(() => getDreamOriginalImageSource(dream, {
    imageUrl: resolvedImageUrl, imageCacheKey: resolvedImageKey,
  }), [dream, resolvedImageKey, resolvedImageUrl]);
  const displayImageUrl = originalImage?.uri;
  // Use full-resolution image config for detail view
  const imageConfig = useMemo(() => getImageConfig('full', displayImageUrl), [displayImageUrl]);

  const imageTraceKey = `image:${dream?.clientRequestId ?? dream?.id}`;
  useEffect(() => {
    if (dream?.imageUrl) markPerformance('image.reference_committed', { trace: performanceTraceId(imageTraceKey) });
  }, [dream?.imageUrl, imageTraceKey]);
  useEffect(() => {
    if (displayImageUrl) markPerformance('image.source_resolved', { trace: performanceTraceId(imageTraceKey) });
  }, [displayImageUrl, imageTraceKey]);
  const markImageDisplayed = useCallback(() => {
    markPerformance('image.native_displayed', { trace: performanceTraceId(imageTraceKey) });
  }, [imageTraceKey]);


  // Define callbacks before early return (hooks must be called unconditionally)
  const onShare = useCallback(async () => {
    if (!dream || isAnalysisLocked || shareInFlightRef.current) return;
    // Mobile (iOS/Android): the dreamer first chooses what the card shows.
    if (Platform.OS !== 'web') {
      setShareSheetVisible(true);
      return;
    }
    setIsSharing(true);
    await whileHeld(shareInFlightRef, async () => {
      const webNavigator = getShareNavigator();
      if (webNavigator?.share) {
        // Shared, or given up by the dreamer: either way the text is not offered to copy.
        const settled = await attempt(async () => {
          await webNavigator.share({ text: shareMessage, title: shareTitle });
          recordBadgeEvent({ type: 'dream_shared', dream });
          return true;
        }, { catch: (error) => error instanceof DOMException && error.name === 'AbortError' });
        if (settled) return;
      }
      openShareModal();
    }, {
      catch: (error) => {
        if (!shareScreenMountedRef.current) return;
        console.error('Share failed:', error);
        openShareModal();
      },
      finally: () => {
        if (shareScreenMountedRef.current) setIsSharing(false);
      },
    });
  }, [dream, isAnalysisLocked, openShareModal, shareMessage, shareTitle]);

  // Opened from a journal card's share icon: share once the dream is here, then drop the request.
  const autoShareDoneRef = useRef(false);
  useEffect(() => {
    if (shareParam !== '1' || !dream || autoShareDoneRef.current) return;
    autoShareDoneRef.current = true;
    router.setParams({ share: undefined });
    void onShare();
  }, [dream, onShare, shareParam]);

  const handleToggleFavorite = useCallback(async () => {
    if (!dream || isAnalysisLocked) return;
    try {
      setFavoriteError(null);
      await toggleFavorite(dream);
    } catch (error) {
      if (__DEV__) {
        console.error('Failed to toggle favorite', error);
      }
      setFavoriteError(t('journal.detail.favorite.error'));
    }
  }, [dream, isAnalysisLocked, toggleFavorite, t]);

  const handleRetrySync = useCallback(async () => {
    if (!dream) return;
    await attempt(async () => {
      setSyncRetryFailed(false);
      setIsRetryingSync(true);
      await retryDreamSync(dream);
    }, {
      catch: (error) => {
        if (__DEV__) {
          console.warn('[JournalDetail] Failed to retry sync', error);
        }
        setSyncRetryFailed(true);
      },
      finally: () => {
        setIsRetryingSync(false);
      },
    });
  }, [dream, retryDreamSync]);

  // Resolving fetches the server copy and then writes. A second tap must not
  // start another resolution, and a failure must be said, as for the retry.
  const resolveConflict = useCallback(async (choice: 'use_server' | 'keep_local') => {
    if (!dream || resolvingConflictRef.current) return;
    setSyncRetryFailed(false);
    setIsResolvingConflict(true);
    await whileHeld(resolvingConflictRef, () => resolveDreamConflict(dream, choice), {
      catch: (error) => {
        if (__DEV__) {
          console.warn('[JournalDetail] Failed to resolve sync conflict', error);
        }
        setSyncRetryFailed(true);
      },
      finally: () => {
        setIsResolvingConflict(false);
      },
    });
  }, [dream, resolveDreamConflict]);

  const handleUseServerVersion = useCallback(() => resolveConflict('use_server'), [resolveConflict]);
  const handleKeepLocalVersion = useCallback(() => resolveConflict('keep_local'), [resolveConflict]);

  const deleteAndNavigate = useCallback(async () => {
    if (!dream) return;
    await attempt(async () => {
      setIsDeleting(true);
      onDeletingChange?.(true);
      await deleteDream(dream);
      // One haptic, at the moment the dream is actually gone, in the same frame as the
      // sheet closing and the journal replacing this screen. Never the only feedback.
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setShowDeleteSheet(false);
      router.replace('/(tabs)/journal');
    }, {
      catch: (error) => {
        if (__DEV__) {
          console.error('Failed to delete dream', error);
        }
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        Alert.alert(t('common.error_title'), t('common.unknown_error'));
        setIsDeleting(false);
        onDeletingChange?.(false);
      },
    });
  }, [deleteDream, dream, onDeletingChange, t]);

  const handleCloseDeleteSheet = useCallback(() => {
    if (isDeleting) return;
    setShowDeleteSheet(false);
  }, [isDeleting]);

  const onDelete = useCallback(() => {
    if (!dream || isAnalysisLocked) return;
    setShowDeleteSheet(true);
  }, [dream, isAnalysisLocked]);

  // The reference lets us find the reported analysis, image or conversation.
  const onReportGeneratedContent = useCallback(() => {
    if (!dream) return;
    void openContactMail({
      subject: t('journal.detail.report.subject'),
      body: t('journal.detail.report.body', { reference: String(dream.remoteId ?? dream.clientRequestId ?? dream.id) }),
      unavailableTitle: t('journal.detail.report.button'),
      unavailableMessage: t('contact.mail_unavailable', { email: CONTACT_EMAIL }),
    });
  }, [dream, t]);

  const handleConfirmDelete = useCallback(() => {
    if (!dream || isAnalysisLocked || isDeleting) return;
    void deleteAndNavigate();
  }, [deleteAndNavigate, dream, isAnalysisLocked, isDeleting]);

  const onRetryImage = useCallback(async () => {
    if (!dream) return;
    setImageErrorCanRetry(true);
    setImageErrorNeedsSubscription(false);
    if (!illustrationAccess.allowed) {
      setImageErrorCanRetry(false);
      setImageErrorNeedsSubscription(Boolean(user));
      setImageErrorMessage(t('journal.detail.image.quota_exceeded_message'));
      return;
    }
    if (!(await requestAiConsent(t))) return;

    setIsRetryingImage(true);
    await attempt(async () => {
      const sourceText = dream.transcript?.trim() || dream.interpretation?.trim();
      if (!sourceText) {
        throw new Error(t('journal.detail.image.no_source'));
      }

      await generateDreamImage(dream, {
        transcript: sourceText,
        previousImageUrl: dream.imageUrl || undefined,
        clientRequestId: illustrationAccess.bundledRequestId,
      });
    }, {
      catch: (error) => {
        if (error instanceof AiConsentWithdrawnError) return;
        if (error instanceof QuotaError) {
          setImageErrorCanRetry(false);
          setImageErrorNeedsSubscription(Boolean(user));
          setImageErrorMessage(t('journal.detail.image.quota_exceeded_message'));
          return;
        }
        const classified = classifyError(
          error instanceof Error ? error : new Error(t('common.unknown_error')),
          t
        );
        setImageErrorCanRetry(classified.canRetry);
        setImageErrorNeedsSubscription(classified.type === ErrorType.IMAGE_AUTHORIZATION);
        setImageErrorMessage(
          classified.userMessage === t('error.interpretation_limit')
            ? t('journal.detail.image.quota_exceeded_message')
            : classified.userMessage
        );
      },
      finally: () => {
        setIsRetryingImage(false);
      },
    });
  }, [dream, generateDreamImage, illustrationAccess.allowed, illustrationAccess.bundledRequestId, t, user]);

  const leaveDream = useCallback((destination: 'back' | 'journal' | 'sky') => {
    autoAnalysisHandledRef.current = true;
    const leave = () => {
      if (destination === 'sky' && dream) {
        const { id: star, ...identity } = getDreamRouteParams(dream);
        // Return to the tab stack under the dream. Pushing a new stack would
        // keep another live sky (and all its stars) for every recorded dream.
        // A newly saved page has its own layout. Return to the regular page, without replaying the seal.
        const y = opensOnSavedMoment ? 0 : Math.max(0, Math.round(readingScrollOffset.get()));
        router.dismissTo({ pathname: '/(tabs)/statistics', params: {
          star, ...identity, ...(y > 0 ? { storyY: String(y) } : {}),
          ...(returnTo === 'home' ? { storySource: 'home' } : {}),
        } });
        return;
      }
      // A pending analysis can also reappear during an ordinary reading. Only the
      // explicit “Return to journal” action overrides the route's back destination.
      if (destination === 'journal') router.dismissTo('/(tabs)/journal');
      else onExit();
    };
    // Epilogue: leaving a just-captured dream for the journal lets its card glow once there.
    if (dream && opensOnSavedMoment && (destination === 'journal' || (destination === 'back' && !returnTo))) {
      markDreamStoryEpilogue(getDreamIdentityKey(dream));
    }
    const pending = onboardingState.pendingRecordingIntent;
    if (dream && pending?.savedDreamId === dream.id && pending.phase === 'analysis_confirmation') {
      void transitionOnboarding({ type: 'CLEAR_PENDING_INTENT' }).catch(() => {
        console.warn('[JournalDetail] Failed to dismiss the saved dream analysis choice');
      }).finally(leave);
      return;
    }
    leave();
  }, [dream, onExit, onboardingState.pendingRecordingIntent, opensOnSavedMoment, readingScrollOffset, returnTo, transitionOnboarding]);
  const handleBackPress = useCallback(() => leaveDream('back'), [leaveDream]);
  const openStar = useCallback(() => leaveDream('sky'), [leaveDream]);

  const handleJourneyPress = useCallback(() => {
    if (!dream) return;
    const href = buildReflectionResumeHref(dream, reflectionJourney.primary.resume);
    if (!href) {
      return;
    }
    router.push(href);
  }, [dream, reflectionJourney.primary.resume]);

  const showAnalysisNotice = useCallback(
    (title: string, message: string, tone: AnalysisNotice['tone'] = 'info', retryable: AnalysisNotice['retryable'] = false) => {
      const notice = { title, message, tone, retryable };
      setLastAnalysisNotice(notice);
      setAnalysisNotice(notice);
    },
    []
  );

  const handleDismissAnalysisNotice = useCallback(() => {
    setAnalysisNotice(null);
  }, []);

  const handleDismissImageError = useCallback(() => {
    setImageErrorMessage(null);
  }, []);

  const handleRetryImageError = useCallback(() => {
    setImageErrorMessage(null);
    void onRetryImage();
  }, [onRetryImage]);

  const ensureAnalyzeAllowed = useCallback((): Promise<boolean> => {
    const knownAllowed = isPlus || (!quotaLoading && Boolean(usage?.analysis) && canAnalyzeNow);
    return Promise.resolve().then(() => {
      if (knownAllowed) return true;
      setIsCheckingAnalysis(true);
      return canAnalyze();
    }).then((allowed) => {
      if (allowed) return true;
      // A refusal is always the server's word here: a check that could not be made is thrown.
      // Don't show for paid users
      if (isPlus) return false;
      if (tier === 'free' && user && dream) {
        router.push(buildAnalysisPaywallHref(dream, user.id));
      } else if (!user) {
        router.push('/settings?section=account&auth=signup');
      } else {
        setAnalysisPrompt({ kind: 'quota' });
      }
      return false;
    }).catch((error: unknown) => {
      if (__DEV__) {
        console.error('[JournalDetail] Quota check failed:', error);
      }
      showAnalysisNotice(
        t('common.error_title'),
        t('journal.detail.quota_check_error'),
        'error'
      );
      return false;
    }).finally(() => setIsCheckingAnalysis(false));
  }, [canAnalyze, canAnalyzeNow, dream, isPlus, quotaLoading, showAnalysisNotice, t, tier, usage, user]);

  const handleQuotaLimitDismiss = useCallback(() => {
    setAnalysisPrompt({ kind: 'closed' });
  }, []);

  const handleQuotaLimitPrimary = useCallback(() => {
    setAnalysisPrompt({ kind: 'closed' });
    if (tier === 'guest') {
      router.push('/settings?section=account&auth=signup');
    } else {
      if (dream && user) router.push(buildAnalysisPaywallHref(dream, user.id));
    }
  }, [dream, tier, user]);

  const handleFirstValueBackup = useCallback(() => {
    router.push('/settings?section=account&auth=signup');
  }, []);

  const showActivationPending = useCallback(() => {
    showAnalysisNotice(
      t('subscription.paywall.activation_pending.title'),
      t('journal.detail.verify_plus'),
      'warning',
      'verifyPlus'
    );
  }, [showAnalysisNotice, t]);

  // A retry checks the existing subscription. Only the server can confirm Plus.
  const verifyPlus = useCallback(() => refreshSubscription().catch(() => null).then((access) => {
    if (access?.serverConfirmed && access.isActive && access.tier === 'plus') return true;
    showActivationPending();
    return false;
  }), [refreshSubscription, showActivationPending]);

  const runAnalyze = useCallback(
    (replaceImage: boolean, skipAllowanceCheck = false, retry: AnalysisNotice['retryable'] = false): Promise<void> => {
      const canObservePending = retry === true && isAnalysisPending && !isAnalyzing;
      if (!dream || (isAnalysisLaunchBlocked && !canObservePending) || analysisLaunchInFlightRef.current) return Promise.resolve();
      // Lock synchronously, including the asynchronous quota check and consent.
      analysisLaunchInFlightRef.current = true;
      const consented = retry === 'verifyPlus'
        ? verifyPlus().then((allowed) => allowed && requestAiConsent(t))
        : skipAllowanceCheck || isResumableAnalysisRequest(dream)
          ? requestAiConsent(t)
          : ensureAnalyzeAllowed().then((allowed) => allowed && requestAiConsent(t));
      // Only the button changes before the quota check and the consent prompt settle.
      return consented.then(async (granted) => {
        if (!granted) return;
        // Only now is anything being analysed: never show progress behind the consent prompt.
        setIsAnalyzing(true);

        const pending = onboardingState.pendingRecordingIntent;
        if (pending?.savedDreamId === dream.id && pending.phase === 'analysis_confirmation') {
          await transitionOnboarding({
            type: 'SET_PENDING_PHASE',
            phase: 'analysis_requested',
            savedDreamId: dream.id,
          });
        }

        setAnalysisPrompt({ kind: 'closed' });
        await analyzeDream(dream, dream.transcript, {
          replaceExistingImage: replaceImage,
          lang: language,
          analyticsSource: 'journal_detail',
        });
        setAnalysisNotice(null);
      }).catch((error: unknown) => {
        if (error instanceof AiConsentWithdrawnError) return;
        if (error instanceof QuotaError) {
          // Show quota limit sheet with upgrade CTA for non-paid users
          if (!isPlus) {
            if (tier === 'free' && user) {
              router.push(buildAnalysisPaywallHref(dream, user.id));
            } else {
              setAnalysisPrompt({ kind: 'quota' });
            }
          } else if (error.code === QuotaErrorCode.ANALYSIS_LIMIT_REACHED && error.tier !== 'plus') {
            showActivationPending();
          } else {
            showAnalysisNotice(t('common.error_title'), t('journal.detail.quota_check_error'), 'error');
          }
        } else {
          const classified = classifyError(error as Error, t);
          showAnalysisNotice(t('analysis_error.title'), classified.userMessage, 'error', classified.canRetry);
        }
      }).finally(() => {
        analysisLaunchInFlightRef.current = false;
        setIsAnalyzing(false);
      });
    },
    [
      analyzeDream,
      dream,
      ensureAnalyzeAllowed,
      verifyPlus,
      showActivationPending,
      isAnalysisLaunchBlocked,
      isAnalysisPending,
      isAnalyzing,
      isPlus,
      language,
      onboardingState.pendingRecordingIntent,
      showAnalysisNotice,
      t,
      tier,
      transitionOnboarding,
      user,
    ]
  );

  useEffect(() => {
    if (!hasAutoAnalysisIntent || autoAnalysisHandledRef.current) return;
    if (autoAnalysisExpiresAtRef.current === null) {
      autoAnalysisExpiresAtRef.current = Date.now() + GUEST_DEMO_QUOTA_WAIT_MS;
    }
    const remaining = autoAnalysisExpiresAtRef.current - Date.now();
    if (remaining <= 0) {
      autoAnalysisHandledRef.current = true;
      router.setParams({ autoAnalyze: undefined });
      return;
    }
    // A first guest session may be provisional while Play Integrity and the
    // remote quota settle. Keep the saved-dream intent briefly, never forever.
    const timeout = setTimeout(() => {
      if (autoAnalysisHandledRef.current) return;
      autoAnalysisHandledRef.current = true;
      router.setParams({ autoAnalyze: undefined });
    }, remaining);
    return () => clearTimeout(timeout);
  }, [hasAutoAnalysisIntent]);

  useEffect(() => {
    if (analyzeAfterPurchase !== '1' || purchaseAnalysisHandledRef.current) return;
    // Wait for the verified subscription to reach this screen; never consume a
    // free credit while the purchase result is still propagating.
    if (!user || analysisOwnerId !== user.id || (dream && !hasPurchasedAnalysisReturn)) {
      purchaseAnalysisHandledRef.current = true;
      router.setParams({ analyzeAfterPurchase: undefined, analysisOwnerId: undefined });
      return;
    }
    if (!dream || !isPlus || quotaLoading) return;
    purchaseAnalysisHandledRef.current = true;
    router.setParams({ analyzeAfterPurchase: undefined, analysisOwnerId: undefined });
    if (consumePurchasedAnalysisReturn(getDreamRouteParams(dream), user.id)
      && !dream.isAnalyzed && dream.analysisStatus !== 'pending') {
      // Consume an external purchase-navigation event, guarded above to run once.
      void runAnalyze(!hasExistingImage);
    }
  }, [analysisOwnerId, analyzeAfterPurchase, dream, hasExistingImage, hasPurchasedAnalysisReturn, isPlus, quotaLoading, runAnalyze, user]);

  const handleAnalyze = useCallback(async () => {
    if (!dream || analysisPressInFlightRef.current) return;
    // The explicit tap owns the action if quota recovery happens concurrently.
    autoAnalysisHandledRef.current = true;
    if (hasAutoAnalysisIntent) router.setParams({ autoAnalyze: undefined });
    await whileHeld(analysisPressInFlightRef, async () => {
      if (user && savedAnalysisAction === 'upgrade' && !canResumeAnalysis) {
        router.push(buildAnalysisPaywallHref(dream, user.id));
        return;
      }
      if (guestNeedsAccount) {
        router.push('/settings?section=account&auth=signup');
        return;
      }

      if (!canResumeAnalysis) {
        const allowed = await ensureAnalyzeAllowed();
        if (!allowed) return;
      }

      if (hasExistingImage) {
        setAnalysisPrompt({ kind: 'replace_image' });
        return;
      }

      const includeGuestImage = tier === 'guest' && (
        firstDreamBonusImage || quotaStatus?.guestFirstDreamBonusAvailable === true
        || (!canResumeAnalysis && guestImageAvailable)
      );
      await runAnalyze(includeGuestImage || (Boolean(user) && isAnalysisJobsEnabled()), true);
    });
  }, [canResumeAnalysis, dream, ensureAnalyzeAllowed, firstDreamBonusImage, guestImageAvailable, guestNeedsAccount,
    hasAutoAnalysisIntent, hasExistingImage, quotaStatus?.guestFirstDreamBonusAvailable,
    runAnalyze, savedAnalysisAction, tier, user]);

  // Start the saved dream's reading once its allowance is confirmed.
  useEffect(() => {
    if (!hasAutoAnalysisIntent || autoAnalysisHandledRef.current || !dream) return;
    if (!isSavedArrival || recallRequested
      || dream.isAnalyzed || dream.analysisStatus !== 'none' || dream.analysisRequestId
      || (firstGuestAutoAnalysis && (user || tier !== 'guest'))) {
      autoAnalysisHandledRef.current = true;
      router.setParams({ autoAnalyze: undefined });
      return;
    }
    // An unavailable credit can be a stale quota response during the first
    // guest bootstrap. Wait for a confirmed eligible response or the timeout.
    if (quotaLoading || savedAnalysisAction !== 'analyze') return;
    if (firstGuestAutoAnalysis) {
      const analysesUsed = usage?.analysis?.used;
      if (analysesUsed === undefined) return;
      if (!(quotaStatus?.guestFirstDreamBonusAvailable ?? (analysesUsed === 0))) {
        autoAnalysisHandledRef.current = true;
        router.setParams({ autoAnalyze: undefined });
        return;
      }
    }
    const timer = setTimeout(() => {
      if (autoAnalysisHandledRef.current) return;
      void handleAnalyze();
    }, 0);
    return () => clearTimeout(timer);
  }, [dream, firstGuestAutoAnalysis, handleAnalyze, hasAutoAnalysisIntent, isSavedArrival, quotaLoading,
    quotaStatus?.guestFirstDreamBonusAvailable, recallRequested, savedAnalysisAction, tier, usage?.analysis?.used, user]);

  const handleReplaceImage = useCallback(() => {
    void runAnalyze(shouldReplaceExistingImage('replace'));
  }, [runAnalyze]);

  const handleKeepImage = useCallback(() => {
    void runAnalyze(shouldReplaceExistingImage('keep'));
  }, [runAnalyze]);

  const handleDismissReanalyzeSheet = useCallback(() => {
    setAnalysisPrompt({ kind: 'closed' });
  }, []);

  const handleReanalyzeImagePolicyChange = useCallback((next: 'keep' | 'regenerate') => {
    setAnalysisPrompt(current => current.kind === 'reanalyze' ? { ...current, imagePolicy: next } : current);
  }, []);

  const handleConfirmReanalyze = useCallback(() => {
    setAnalysisPrompt({ kind: 'closed' });
    void runAnalyze(
      shouldReplaceExistingImage(reanalyzeImagePolicy === 'regenerate' ? 'regenerate' : 'keep')
    );
  }, [reanalyzeImagePolicy, runAnalyze]);

  const handleStaleReanalyze = useCallback(() => {
    if (isAnalysisLocked) return;
    if (!isPlus) {
      handleDiscoverPlus();
      return;
    }
    setAnalysisPrompt({ kind: 'reanalyze', imagePolicy: 'keep' });
  }, [handleDiscoverPlus, isAnalysisLocked, isPlus]);

  const handleDismissReplaceSheet = useCallback(() => {
    setAnalysisPrompt({ kind: 'closed' });
  }, []);

  const displayedAnalysisNotice = analysisNotice ?? lastAnalysisNotice;

  const keyboardBehavior: 'padding' | 'height' | undefined = Platform.select({
    ios: 'padding',
    android: 'height',
    default: undefined,
  });
  const coverImageFailed = Boolean((failedCoverUri && failedCoverUri === displayImageUrl) || (!displayImageUrl && media.error));
  const hasIllustratedCover = (artworkAtArrival === true || plateRevealed) && Boolean(dream?.imageUrl?.trim())
    && !isEditing && !coverImageFailed;
  // Reopening a dream always keeps the plate, including when a picture is missing
  // or fails to load. Capture keeps its live seal until the painting lands.
  const hasCoverPlate = hasIllustratedCover || (!isEditing && !opensOnSavedMoment && !recallRequested);
  // Only a real painting drifts and waits for image decoding. The web keeps it still: it would
  // move there on the thread that lays out the page.
  const coverDepth = reducedMotion || Platform.OS === 'web' ? 0 : coverTravel;
  const coverReach = (windowSize.height + plate.pictureHeight) / 2;
  const coverDrift = usePageParallax(readingScrollOffset, hasIllustratedCover ? coverDepth : 0, coverReach);
  useEffect(() => {
    if (readingStory === 'waiting') {
      readingRevealScrolledRef.current = false;
      return;
    }
    // A background completion must not take someone away from the words they opened.
    if (!followAnalysis.current || isEditing || readingStory !== 'revealed' || readingRevealScrolledRef.current || interpretationTop === null) return;
    // The dock resizes as the reading lands, which re-runs this effect and cancels the
    // pending frame: only the frame that actually runs marks the reveal as handled.
    const frame = requestAnimationFrame(() => {
      readingRevealScrolledRef.current = true;
      const zoneTop = readingZoneTopRef.current;
      if (zoneTop == null) return;
      const top = zoneTop + interpretationTop;
      const visibleBottom = readingScrollOffset.get() + viewportHeight - actionDockHeight;
      // The reader asked for this reading: bring it into view when its first line lands below
      // the fold, never pull them back up from further down the page. Keep the heading
      // and the first line of the interpretation clear of the dock.
      if (readingContentTop + top > visibleBottom - 120) {
        const readingHead = readingContentTop + zoneTop - 12;
        const firstLineClear = readingContentTop + top - (viewportHeight - actionDockHeight - 120);
        scrollViewRef.current?.scrollTo({ y: Math.max(readingHead, firstLineClear, 0), animated: !reducedMotion });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [actionDockHeight, interpretationTop, isEditing, readingContentTop, readingScrollOffset, readingStory, reducedMotion, viewportHeight]);
  // A page just turned to takes over from its likeness once it has laid itself out: its
  // heading measured and its illustration, sized to it, on screen.
  const pageReady = coverIntroHeight !== null && (!hasIllustratedCover || coverShown);
  // What names the dream elsewhere: the same object for as long as it is the same dream.
  const dreamId = dream?.id;
  const dreamRemoteId = dream?.remoteId;
  const dreamClientRequestId = dream?.clientRequestId;
  const dreamTarget = useMemo(
    () => (dreamId === undefined ? undefined : { id: dreamId, remoteId: dreamRemoteId, clientRequestId: dreamClientRequestId }),
    [dreamId, dreamRemoteId, dreamClientRequestId]);
  useEffect(() => {
    if (!pageReady || !windowHandedOver || !dreamTarget) return;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => markDreamStoryPageReady(dreamTarget));
    });
    return () => cancelAnimationFrame(frame);
  }, [dreamTarget, pageReady, windowHandedOver]);
  const paintedArtwork = coverImageFailed ? null : originalImage;
  // Act III keeps painting until the image can actually be shown: stored artwork is
  // saved on the dream before its signed URL resolves. Its landing plays once per visit,
  // even when an editor hides and remounts the illustration.
  const artworkResolving = Boolean(dream?.imageUrl?.trim()) && !paintedArtwork && !coverImageFailed;
  // Act III starts on the tap: a request in flight already paints, before the job reports.
  const paintingRequested = illustrationSidecar === 'pending' || (isRetryingImage && !dream?.imageUrl);
  const paintingInProgress = paintingRequested || (artworkAtArrival === false && artworkResolving);
  // A plate painted again keeps its picture until the new one lands, painted over meanwhile.
  const repaintingCover = hasIllustratedCover && (isRetryingImage
    || dream?.imageJobStatus === 'queued' || dream?.imageJobStatus === 'running');
  const generatingIllustration = paintingRequested || repaintingCover;
  const artworkReference = dream?.imageUrl?.trim() ? `${dream.imageUrl}|${getDreamImageVersion(dream) ?? ''}` : null;
  // Keep the generating seal through URL resolution and decoding. When repainting, only a
  // new version belongs in its window, which would otherwise show the old painting at once.
  const [paintingOrigin, setPaintingOrigin] = useState<{ artwork: string | null } | null>(null);
  const generatedArtwork = paintingOrigin !== null && artworkReference !== null && paintingOrigin.artwork !== artworkReference;
  const [displayedArtworkUri, setDisplayedArtworkUri] = useState<string | null>(null);
  const [landedArtworkUri, setLandedArtworkUri] = useState<string | null>(null);
  const artworkDisplayed = paintedArtwork !== null && displayedArtworkUri === paintedArtwork.uri;
  const artworkLanded = paintedArtwork !== null && landedArtworkUri === paintedArtwork.uri;
  const artworkNeedsFlight = artworkAtArrival === false && !plateRevealed;
  const artworkLanding = (artworkNeedsFlight || generatedArtwork) && artworkDisplayed && !artworkLanded;
  if (!paintingOrigin && generatingIllustration) {
    setPaintingOrigin({ artwork: artworkReference });
  } else if (paintingOrigin && !generatingIllustration && (!generatedArtwork || coverImageFailed || (!artworkNeedsFlight && artworkLanded))) {
    setPaintingOrigin(null);
  }
  const markLandingArtworkDisplayed = useCallback(() => {
    markImageDisplayed();
    if (displayImageUrl) setDisplayedArtworkUri(displayImageUrl);
  }, [displayImageUrl, markImageDisplayed]);
  const markLandingArtworkFailed = useCallback(() => {
    if (!displayImageUrl) return;
    setFailedCoverUri(displayImageUrl);
    setDisplayedArtworkUri(previous => previous === displayImageUrl ? null : previous);
    setLandedArtworkUri(previous => previous === displayImageUrl ? null : previous);
  }, [displayImageUrl, setFailedCoverUri, setDisplayedArtworkUri, setLandedArtworkUri]);
  useEffect(() => {
    if (!artworkLanding || !displayImageUrl || !onScreen || isEditing || isIllustrationFullscreen) return;
    const timer = setTimeout(() => setLandedArtworkUri(displayImageUrl), DREAM_STORY.paintSettle);
    return () => clearTimeout(timer);
  }, [artworkLanding, displayImageUrl, isEditing, isIllustrationFullscreen, onScreen]);
  const showSavedMoment = opensOnSavedMoment && !hasIllustratedCover && !isEditing;

  // The arrival seals the dream: once the page has come in, the seal chooses among the four
  // signs and is struck with the dream's, then the name is written, unless the capture seal
  // already wrote it in the journal. Both wait a moment at most for a pre-analysis still on
  // its way; without it the seal stays plain and the page writes the name it has. Whichever
  // name it writes stays the dream's.
  const [naming, setNaming] = useState<{
    stage: 'waiting' | 'striking' | 'writing' | 'named';
    title?: string;
    seal?: SealMark | null;
    /** Struck by the capture seal, which named the dream too: the page shows both as left. */
    settled?: boolean;
  }>(() => {
    const sealed = windowHandedOver && dream ? getDreamStoryHandoffName(dream) : undefined;
    if (sealed) return { stage: 'named', title: sealed.title, seal: sealed.mark ?? null, settled: true };
    return { stage: opensOnSavedMoment ? 'waiting' : 'named' };
  });
  const [namingTime, setNamingTime] = useState<'early' | 'due' | 'late'>('early');
  const namingWaits = naming.stage === 'waiting';
  useEffect(() => {
    if (!namingWaits) return;
    const due = setTimeout(() => setNamingTime('due'), DREAM_STORY.namingFrom);
    // After the capture seal the pre-analysis has already been waited for; without it, the
    // page opens at the save and waits for it as long as the seal would have.
    const late = setTimeout(() => setNamingTime('late'),
      windowHandedOver ? DREAM_STORY.namingFrom + DREAM_STORY.namingHold : DREAM_STORY.nameDeadline);
    return () => { clearTimeout(due); clearTimeout(late); };
  }, [namingWaits, windowHandedOver]);
  // The name is taken as the dream has it at that moment, during render so nothing stale is written.
  if (namingWaits && dream && namingTime !== 'early' && (!initialCategorizationPending || namingTime === 'late')) {
    const legend = [dream.dreamType === 'Unknown' ? null : dreamTypeLabel, dreamThemeLabel].filter(Boolean).join(' · ');
    const seal = dream.theme ? { theme: dream.theme, legend } : null;
    const title = dream.title || t('journal.detail.untitled_dream');
    setNaming({ stage: showSavedMoment ? 'striking' : windowHandedOver ? 'named' : 'writing', title, seal });
    if (!seal && !windowHandedOver) setHeldTitle(title);
  }
  const namedDream = naming.title ? dreamTarget : undefined;
  const namedProvisionally = !naming.seal;
  useEffect(() => {
    if (namedDream) markDreamNamed(namedDream, namedProvisionally);
  }, [namedDream, namedProvisionally]);
  useEffect(() => {
    if (naming.stage !== 'striking') return;
    const timer = setTimeout(() => setNaming((current) => ({ ...current, stage: windowHandedOver ? 'named' : 'writing' })),
      reducedMotion ? 240 : naming.seal ? DREAM_STORY.sealStrike : DREAM_STORY.sealChoice);
    return () => clearTimeout(timer);
  }, [naming.seal, naming.stage, reducedMotion, windowHandedOver]);
  const sealing = useMemo(() => ({ mark: naming.seal ?? null, settled: naming.settled }), [naming.seal, naming.settled]);
  // A name changed meanwhile, by the reader's own hand, ends the ceremony: that name stands.
  const namingOn = naming.stage !== 'named'
    && (!naming.title || naming.title === (heldTitle ?? (dream?.title || t('journal.detail.untitled_dream'))));
  const captureTraceKey = dream ? `capture:${dream.clientRequestId ?? dream.id}` : undefined;
  useEffect(() => {
    if (!isSavedArrival || !captureTraceKey) return;
    markPerformance('journal.saved_page_committed', { trace: performanceTraceId(captureTraceKey) });
  }, [captureTraceKey, isSavedArrival]);
  useEffect(() => {
    if (!isSavedArrival || !captureTraceKey || namingOn) return;
    return markPerformanceAfterFrames('journal.saved_actions_reveal_elapsed',
      { trace: performanceTraceId(captureTraceKey), analysis_locked: isAnalysisLocked },
      opensOnSavedMoment && !windowHandedOver ? 120 + DURATION.normal : 0);
  }, [captureTraceKey, isAnalysisLocked, isSavedArrival, namingOn, opensOnSavedMoment, windowHandedOver]);
  const finishNaming = useCallback(() => {
    setNaming((current) => (current.stage === 'writing' ? { ...current, stage: 'named' } : current));
  }, []);

  // Keep the handoff from capture in place. On revisits the reader's own words
  // come first, even if a pending analysis arrives while they are reading.
  const [storyFirst] = useState(!opensOnSavedMoment || firstGuestAutoAnalysis);
  const showReadingWait = !isEditing && (isAnalysisPending || readingAwaited);
  const showReading = !isEditing && showCompletedReading && !showReadingWait;
  const readingBegun = readingInFlight || showCompletedReading;
  // Past its monthly analyses, a free account may still read the start of this dream's analysis,
  // once the server holds the text it reads: an edit still syncing would be read in its former words.
  const analysisPreviewDreamId = user && !isPlus && savedAnalysisAction === 'upgrade' && !canResumeAnalysis
    && !readingBegun && !isAnalysisLocked && !isEditing && dreamSyncState === 'clean'
    && dream && !dream.isAnalyzed ? dream.remoteId ?? null : null;
  // What the preview shows was written and painted by the models: it can be reported like an analysis.
  const reportable = hasGeneratedContent || (analysisPreviewDreamId != null && previewShowsReading);
  // Its card then holds the dream's next step: the seal and the action dock would only repeat the Plus offer.
  // Right after a capture the dock stays, as it holds the way back to the journal.
  const previewHoldsStep = analysisPreviewDreamId != null && previewHoldsOffer;
  const previewHidesDock = previewHoldsStep && !isSavedArrival;
  const paintingSealSticks = !isEditing && !coverFlight && paintingOrigin !== null
    && (generatedArtwork ? !coverImageFailed && (!artworkLanded || artworkNeedsFlight) : generatingIllustration);
  const sealSticks = !isEditing && (readingInFlight || paintingSealSticks);
  // Follow the scroll only after the seal reaches the safe area. Its caption stays in the page.
  const sealTop = insets.top;
  const sealVisible = !isEditing;
  // Only the capture handoff needs the seal at its original screen position.
  const captureSealFirst = !storyFirst && !showReading && analysisPreviewDreamId == null;
  const sealArtwork = paintingSealSticks ? (generatedArtwork ? paintedArtwork : null)
    : artworkAtArrival === false ? paintedArtwork : null;
  const sealPainting = paintingSealSticks ? !generatedArtwork || !artworkDisplayed : paintingInProgress && !plateRevealed;
  // Leave the text at its natural size. Only the disk shrinks in a short or narrow pane.
  const sealScale = !captureSealFirst && !paintingSealSticks ? READING_SEAL_SCALE : sealSticks
    ? Math.max(0.45, Math.min(1, viewportHeight * 0.45 / SEAL_MEASURES.orbit, (coverViewport.width - 32) / SEAL_MEASURES.orbit))
    : 1;
  const sealOrbit = SEAL_MEASURES.orbit * sealScale;
  const pinnedOrbit = Math.min(sealOrbit, PINNED_SEAL_ORBIT);
  // A painting can begin below a long interpretation. Pin from the untransformed
  // seal container's actual position, whether it is in the reading or by the story.
  const sealAnchorRef = useRef<ViewInstance | null>(null);
  const sealOffset = useSharedValue<number | null>(null);
  const measureSealOffset = useCallback(() => {
    const content = readingContentRef.current;
    const anchor = sealAnchorRef.current;
    if (!sealSticks || !content || !anchor) return;
    if (Platform.OS === 'web') {
      const top = (anchor as unknown as HTMLElement).getBoundingClientRect().top;
      sealOffset.set(top - (content as unknown as HTMLElement).getBoundingClientRect().top);
      return;
    }
    anchor.measureLayout(content, (_, top) => {
      if (anchor === sealAnchorRef.current) sealOffset.set(top);
    });
  }, [sealOffset, sealSticks]);
  useLayoutEffect(() => {
    sealOffset.set(null);
    measureSealOffset();
  }, [captureSealFirst, measureSealOffset, sealOffset, showReading]);
  const stickyScrollOffset = sealSticks ? readingScrollOffset : null;
  const sealTravel = useDerivedValue(() => {
    const offset = sealOffset.get();
    return stickyScrollOffset && offset !== null
      ? sealTop + stickyScrollOffset.get() - readingContentTop - offset : -PINNED_SEAL_APPROACH;
  });
  const stickySealMotion = useAnimatedStyle(() => {
    const travel = sealTravel.get();
    const approach = Math.min(1, Math.max(0, 1 + travel / PINNED_SEAL_APPROACH));
    const scale = 1 - (1 - pinnedOrbit / sealOrbit) * approach;
    return { transform: [{ translateY: Math.max(0, travel) - sealOrbit * (1 - scale) / 2 }, { scale }] };
  });
  // Fade the lines at the edge of the scroll viewport so they stay clear of the seal.
  const sealEdgeFade = useAnimatedStyle(() => ({
    opacity: Math.min(1, Math.max(0, sealTravel.get() / 16)),
    transform: [{ translateY: Math.max(0, sealTravel.get()) }],
  }));
  const pageSeal = useJournalSeal(dream, analysisState.isAnalyzed);
  const sealShows = captureSealFirst ? (naming.stage === 'waiting' ? null : sealing) : pageSeal;
  // On reopening, an illustrated page keeps the seal behind its cover until scrolled into view.
  // Only a reading already on the page gets this entrance. A reading made during the visit
  // has its own ceremony, including when started from an existing, unread dream.
  const [reopensReading] = useState(() => showCompletedReading && !isSavedArrival && !readingInFlight);
  const strikesSeal = Boolean(sealShows?.mark && !sealShows.settled && !windowHandedOver);
  const showsReopenedSeal = reopensReading && (spreadOpen || !hasCoverPlate || readingActionVisible);
  const surfaceLight = useSealSurfaceEntrance(sealShows?.mark?.theme,
    sealVisible && onScreen && pageVisible && (strikesSeal || showsReopenedSeal),
    strikesSeal ? DREAM_STORY.sealContact : 0);

  // The illustration waits in the seal until the reading has landed and the seal is in
  // sight, then flies out to become the page's plate.
  const sealHoldsArtwork = sealVisible && artworkNeedsFlight && artworkLanded && !readingInFlight;
  const releaseArtwork = useCallback(() => {
    const seal = sealWindowRef.current;
    if (!seal || !onScreen || coverFlight || isEditing || isIllustrationFullscreen) return;
    seal.measureInWindow((x, y, sealWidth, sealHeight) => {
      // The flight is drawn inside the page, which starts after the left safe area.
      const centre = { x: x - sideGutters.left + sealWidth / 2, y: y + sealHeight / 2 };
      const size = SEAL_MEASURES.medallion * sealWidth / SEAL_MEASURES.orbit;
      if (centre.y < insets.top + 24 || centre.y > viewportHeight - 96) return;
      // The painting leaves the seal: heard and felt once, as it goes.
      playSignature('painting');
      if (reducedMotion) {
        revealPlate();
        return;
      }
      // On two facing pages the plate fills the left-hand page, across the binding from the seal,
      // which opens at its top to receive it.
      if (spread) {
        leftPageScrollRef.current?.scrollTo({ y: 0, animated: false });
        setCoverFlight({ from: { ...centre, size }, to: { top: plate.pictureTop, drift: 0, left: 0, width: spread.spine }, landed: false });
        return;
      }
      // The plate takes the place of the running head and the name, above the reading,
      // which stays where the reader has it: on the screen it ends just above the reading.
      const top = readingContentTop - readingScrollOffset.get() - plate.plate + plate.pictureTop;
      // The page scrolls to keep the reading in place, and its picture drifts by as much.
      const drift = pageDrift(plate.pictureTop - top, coverDepth, coverReach);
      setCoverFlight({ from: { ...centre, size }, to: { top, drift }, landed: false });
    });
  }, [coverFlight, plate.plate, plate.pictureTop, coverDepth, coverReach, insets.top, isEditing, isIllustrationFullscreen, onScreen, readingContentTop,
    readingScrollOffset, reducedMotion, revealPlate, sideGutters.left, spread, viewportHeight]);
  useEffect(() => {
    if (!sealHoldsArtwork) return;
    const frame = requestAnimationFrame(releaseArtwork);
    return () => cancelAnimationFrame(frame);
  }, [releaseArtwork, sealHoldsArtwork]);
  const scrollRestRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (scrollRestRef.current) clearTimeout(scrollRestRef.current);
  }, []);
  const coverFlightGone = useCallback(() => setCoverFlight(null), []);
  // While the seal holds the illustration, while it flies and as the plate settles in.
  const holdsReading = sealHoldsArtwork || Boolean(coverFlight) || plateSettling;
  // The web has no maintainVisibleContentPosition, and its layout events follow sizes only,
  // so a reading moved by the plate (coming in, or resized by a rotation) keeps a stale top.
  // After each commit, before the browser paints, its top is read again; while the plate
  // comes in above, the page scrolls by as much, leaving the reading where the reader has it.
  const readingPlaceRef = useRef<number | null>(null);
  const followReadingPlace = useEffectEvent(() => {
    if (Platform.OS !== 'web') return;
    const place = (readingContentRef.current as unknown as HTMLElement | null)?.offsetTop ?? null;
    const previous = readingPlaceRef.current;
    readingPlaceRef.current = place;
    if (place === null || place === previous) return;
    setReadingContentTop(place);
    if (!holdsReading || previous === null) return;
    scrollViewRef.current?.scrollTo({ y: Math.max(0, readingScrollOffset.get() + place - previous), animated: false });
  });
  // Every commit, on purpose: any of them may move the reading. A top that did not move sets nothing.
  useLayoutEffect(() => {
    followReadingPlace();
  });
  // The flight fades once the plate shows under it, or after a moment at most.
  const plateUnderFlight = plateRevealed && Boolean(coverFlight) && !coverFlight?.landed;
  useEffect(() => {
    if (!plateUnderFlight) return;
    const landed = () => setCoverFlight((current) => (current ? { ...current, landed: true } : current));
    if (coverShown) {
      const frame = requestAnimationFrame(landed);
      return () => cancelAnimationFrame(frame);
    }
    const timer = setTimeout(landed, 700);
    return () => clearTimeout(timer);
  }, [coverShown, plateUnderFlight]);

  if (!dream && isDeleting) {
    // The dream is gone from the store before router.replace lands: show the plain
    // ground, not the "not found" page, for those few frames.
    return <View className="flex-1 bg-ink" />;
  }

  if (!dream) {
    return (
      <View className="relative flex-1 overflow-hidden bg-ink">
        <KeyboardAvoidingView
          className="flex-1"
          behavior={keyboardBehavior}
        >
          <View className="flex-1 items-center justify-center p-5">
            <Text className="text-[18px] text-ivory">
              {t('journal.detail.not_found.title')}
            </Text>
            {!user ? (
              <SignInToOpenDream destination={dreamAuthReturnDestination('journal', { id, remoteId, clientRequestId })} />
            ) : null}
            <PressableScale
              onPress={handleBackPress}
              className="mt-4 rounded-sm bg-champagne px-6 py-3"
            >
              <Text className="font-sans-bold text-[16px] text-on-champagne">
                {t('journal.detail.not_found.back')}
              </Text>
            </PressableScale>
          </View>
          {savedConfirmationVisible ? (
            <Toast
              message={t('recording.save.confirmation')}
              mode="success"
              onHide={() => setSavedConfirmationVisible(false)}
              testID={TID.Text.RecordingSaveConfirmation}
            />
          ) : null}
        </KeyboardAvoidingView>
      </View>
    );
  }

  const renderTranscriptBody = () => (
    <View
      testID={TID.Component.TranscriptCard}
      className="font-sans text-[15px] leading-6"
    >
      <BookSectionMark key={`story-heading-${windowSize.fontScale}`} label={t('journal.original_transcript')}
        testID={TID.Text.DreamDetailDreamZone} scale={compactTextScale} className="mb-5" />
      {isEditing ? (
        <TextInput
          ref={editingStoryInputRef}
          testID={TID.Input.DreamTranscript}
          className="min-h-[140px] rounded-md border border-line bg-ink-active p-3 font-sans text-[15px] leading-[22px] text-ivory"
          multiline
          style={{ maxHeight: Math.max(160, windowSize.height * 0.36) }}
          value={editableTranscript}
          onChangeText={setEditableTranscript}
          maxLength={getDreamTextInputLimit(editableTranscript.length, dream.transcript.length)}
          onFocus={revealStoryInput}
          placeholder={t('recording.placeholder.accessibility')}
          accessibilityLabel={t('recording.placeholder.accessibility')}
          placeholderTextColor={noctalia.text.secondary}
          selectionColor={noctalia.accent.base}
          textAlignVertical="top"
          editable={!isSavingEdit}
        />
      ) : (
        <BookProse key={dream.id} text={dream.transcript} testID={TID.Text.DreamDetailTranscript} />
      )}
      {storyCleared ? (
        <Text accessibilityRole="alert" accessibilityLiveRegion="polite" className="mt-2 font-sans-medium text-[15px] leading-5 text-ivory">
          {t('journal.detail.story_required')}
        </Text>
      ) : null}
      {isEditing ? <DreamLengthCounter length={editableTranscript.length} style={{ marginTop: 6 }} /> : null}
      {dream.captureOriginalTranscript ? <CaptureOriginal source={dream.captureOriginalTranscript} /> : null}
    </View>
  );

  const entryTitle = heldTitle ?? (dream.title || t('journal.detail.untitled_dream'));
  const headingText = (storyFirst || guestNeedsAccount) && sealVisible && !spreadOpen && !hasCoverPlate
    && repeatsOpening(entryTitle, dream.transcript) ? formatDreamDate(dream.id) : entryTitle;

  const coverHeading = hasCoverPlate && !(namingOn && !windowHandedOver);
  const renderMetadataCard = () => (
    <View testID={TID.Component.MetadataCard}
      className="mx-2" style={{ marginBottom: isEditing ? 28 : SEAL_HEADING_GAP }}>
      {coverHeading ? (
        <JournalCoverHeading title={entryTitle} transcript={dream.transcript} date={formatDreamDate(dream.id)} time={formatDreamTime(dream.id)}
          titleScale={titleTextScale} dateScale={compactTextScale} />
      ) : isEditing ? (
        <TextInput
          testID={TID.Input.DreamTitle}
          nativeID={TID.Input.DreamTitle}
          className="mb-3 border-b border-line pb-1 font-serif-bold text-[24px] leading-8 text-ivory"
          selectTextOnFocus
          multiline
          scrollEnabled={false}
          submitBehavior="blurAndSubmit"
          textAlignVertical="top"
          value={editableTitle}
          onChangeText={(text) => setEditableTitle(text.replace(/[\r\n]+/g, ' '))}
          maxLength={Math.max(DREAM_TITLE_MAX_CHARS, dream.title.length)}
          editable={!isSavingEdit}
          placeholder={t('journal.detail.title_placeholder')}
          accessibilityLabel={t('journal.detail.title_placeholder')}
          placeholderTextColor={noctalia.text.secondary}
          selectionColor={noctalia.accent.base}
        />
      ) : (
        // Only the capture handoff needs to reserve a fixed height for the seal.
        <View style={captureSealFirst && sealVisible && !hasCoverPlate && !spreadOpen
          ? { minHeight: sealTitleBlockHeight(windowSize.fontScale) } : undefined}>
          {namingOn && !windowHandedOver ? (
            <View className="mb-2">
              <WrittenTitle key={`dream-heading-${windowSize.fontScale}`}
                text={storyFirst || guestNeedsAccount ? headingText : naming.title ?? entryTitle}
                writing={naming.stage === 'writing'} onWritten={finishNaming} lineHeight={32 * titleTextScale}
                style={{ fontSize: 26 * titleTextScale, lineHeight: 32 * titleTextScale }}
                className="font-display-semibold text-[26px] leading-8 text-ivory" />
            </View>
          ) : (
            <Text key={`dream-heading-${windowSize.fontScale}`} allowFontScaling={false} style={[{ fontSize: 26 * titleTextScale, lineHeight: 32 * titleTextScale }, userTextDirectionStyle(headingText)]} accessibilityRole="header" className="mb-2 font-display-semibold text-[26px] leading-8 text-ivory">
              {headingText}
            </Text>
          )}
        </View>
      )}
      {/* The date, unless the seal's rim carries it. */}
      {coverHeading || sealVisible ? null : (
        <View className={`${opensOnSavedMoment ? 'mb-2' : 'mb-5'} flex-row items-center justify-between gap-3`}>
          <Text key={`dream-date-${windowSize.fontScale}`} allowFontScaling={false} style={{ fontSize: 13 * compactTextScale, lineHeight: 20 * compactTextScale }} className="shrink font-serif-italic text-[13px] leading-5 text-ivory-muted">
            {formatDreamDate(dream.id)} · {formatDreamTime(dream.id)}
          </Text>
        </View>
      )}
      {hasUncategorizedDraft && initialCategorizationPending ? (
        <Text testID="text.dreamMetadata.pending" accessibilityLiveRegion="polite" className="mb-4 font-sans text-[13px] text-ivory-muted">
          {t('journal.detail.metadata.loading')}
        </Text>
      ) : null}
      {/* Asked of the page being edited, with its name and details: the page as read stays as it opens. */}
      {isEditing && needsMetadataRecovery ? (
        <View className="mb-2 gap-1">
          <Pressable onPress={recoverMetadata} disabled={isRecoveringMetadata}
            accessibilityRole="button" accessibilityState={{ disabled: isRecoveringMetadata, busy: isRecoveringMetadata }}
            className="min-h-[44px] justify-center self-start"
            testID="dream-metadata-retry">
            <View className="flex-row items-center gap-1.5 rounded-full border border-line px-3 py-1.5">
              {isRecoveringMetadata
                ? <ActivityIndicator size="small" color={noctalia.accent.text} />
                : <IconSymbol name="arrow.clockwise" size={14} color={noctalia.accent.text} />}
              <Text className="shrink font-sans-medium text-[13px] text-champagne-on">
                {t(isRecoveringMetadata ? 'journal.detail.metadata.loading' : 'journal.detail.metadata.retry')}
              </Text>
            </View>
          </Pressable>
          {metadataRecoveryFailed ? <Text accessibilityRole="alert" className="font-sans text-[13px] text-ivory-muted">
            {t('journal.detail.metadata.error')}
          </Text> : null}
        </View>
      ) : null}

      {isEditing ? <>
        <MetadataChoice field="type" label={t('journal.detail.dream_type_label')}
          options={sortedDreamTypes} value={editableDreamType} onChange={setEditableDreamType} disabled={isSavingEdit}
          display={type => getDreamTypeLabel(type as DreamType, t) ?? type} />
        <MetadataChoice field="theme" label={t('journal.detail.theme_label')}
          options={sortedDreamThemes} value={editableTheme} onChange={setEditableTheme} disabled={isSavingEdit}
          display={theme => getDreamThemeLabel(theme as DreamTheme, t) ?? theme} />
      </> : null}
    </View>
  );

  const renderEditActions = () => (
    <View className="mx-2">
      {dream.imageUrl ? (
        <View className="mb-3 w-full items-center border-transparent bg-transparent">
          {dream.imageSource !== 'ai' ? (
            <PressableScale
              onPress={handlePickImage}
              disabled={isPickingImage || isAnalysisLocked || isSavingEdit}
              className={`flex-row items-center gap-2 rounded-[10px] border border-line bg-ink-raised px-3.5 py-2.5 ${
                (isPickingImage || isAnalysisLocked || isSavingEdit) ? 'opacity-70' : ''
              }`}
            >
              {isPickingImage ? (
                <ActivityIndicator color={noctalia.text.primary} />
              ) : (
                <IconSymbol name="photo" size={18} color={noctalia.text.primary} />
              )}
              <Text className="font-sans-bold text-[14px] text-ivory">
                {isPickingImage
                  ? t('journal.detail.image.adding_from_library')
                  : t('journal.detail.image.replace_user_button')}
              </Text>
            </PressableScale>
          ) : (
            <Text className="rounded-[10px] bg-ink-raised px-3.5 py-2.5 text-center font-sans-medium text-[13px] leading-[18px] text-ivory-muted">
              {t('journal.detail.image.ai_locked_note')}
            </Text>
          )}
        </View>
      ) : null}
      <View className="mt-3">
        <JournalEditActions onCancel={cancelEditing} onSave={handleSave}
          saveLabel={t(isSavingEdit ? 'notes.saving' : 'journal.detail.save_edit')}
          cancelTestID={TID.Button.CancelDreamEdit} saveTestID={TID.Button.SaveDreamEdit}
          cancelDisabled={isPickingImage || isSavingEdit}
          saveDisabled={isAnalysisLocked || isPickingImage || storyCleared || isSavingEdit} />
      </View>
    </View>
  );

  const renderSyncStatusCard = () => {
    if (!dream || dreamSyncState === 'clean') {
      return null;
    }

    const limitSyncError = getDreamLimitSyncError(dream.lastSyncError);
    const title = isSyncConflict
      ? t('journal.detail.sync.conflict_title')
      : isSyncFailed
        ? t('journal.detail.sync.failed_title')
        : t('journal.detail.sync.pending_title');
    // The recorded error is for logs: it can be a raw network exception or English-only text.
    const message = isSyncConflict
      ? t(isConnectionConflict(dream.lastSyncError) ? 'journal.detail.sync.retry_error' : 'journal.detail.sync.conflict_message')
      : isSyncFailed
        ? (limitSyncError === 'too_long'
            ? t('journal.detail.sync.too_long_message', { max: formatNumber(DREAM_TRANSCRIPT_MAX_CHARS) })
            : limitSyncError === 'daily_limit'
              ? t('journal.detail.sync.daily_limit_message')
              : t('journal.detail.sync.failed_message'))
        : t('journal.detail.sync.pending_message');
    // Icon colours go to a prop, not a style, so they stay on the TS tokens.
    const toneIconColor = isSyncConflict
      ? noctalia.status.danger.icon
      : isSyncFailed
        ? noctalia.status.warning.icon
        : noctalia.accent.text;
    const cardToneClassName = isSyncConflict
      ? 'bg-danger border-danger-line'
      : isSyncFailed
        ? 'bg-warning border-warning-line'
        : 'bg-ink-active border-line';
    const titleToneClassName = isSyncConflict
      ? 'text-danger-on'
      : isSyncFailed
        ? 'text-warning-on'
        : 'text-ivory';
    const messageToneClassName = isSyncConflict
      ? 'text-danger-on'
      : isSyncFailed
        ? 'text-warning-on'
        : 'text-ivory-muted';
    const iconName = isSyncConflict
      ? 'exclamationmark.octagon.fill'
      : isSyncFailed
        ? 'exclamationmark.triangle.fill'
        : 'arrow.triangle.2.circlepath';

    return (
      <View className={`mb-4 rounded-lg border p-6 ${cardToneClassName}`}>
        <View className="mb-3 flex-row items-center gap-3">
          <IconSymbol name={iconName} size={24} color={toneIconColor} />
          <Text className={`flex-1 font-serif-bold text-[22px] ${titleToneClassName}`}>{title}</Text>
        </View>
        <Text className={`mb-5 font-sans text-[15px] leading-[22px] ${messageToneClassName}`}>{message}</Text>
        {syncRetryFailed ? (
          <Text accessibilityRole="alert" className="mb-4 font-sans text-[15px] text-ivory-muted">
            {t('journal.detail.sync.retry_error')}
          </Text>
        ) : null}
        {isSyncPending || isSyncFailed ? (
          <PressableScale
            className="mb-4 flex-row items-center justify-center gap-2.5 rounded-md bg-champagne p-4"
            onPress={handleRetrySync}
            disabled={isRetryingSync}
            accessibilityState={{ disabled: isRetryingSync }}
          >
            {isRetryingSync ? (
              <ActivityIndicator size="small" color={noctalia.action.primaryText} />
            ) : (
              <IconSymbol name="arrow.clockwise" size={18} color={noctalia.action.primaryText} />
            )}
            <Text className="font-sans-bold text-[16px] text-on-champagne">
              {t('journal.detail.sync.retry')}
            </Text>
          </PressableScale>
        ) : null}
        {isSyncConflict ? (
          <View className="mt-2 flex-row gap-3">
            <PressableScale
              className="flex-1 items-center justify-center rounded-[14px] bg-danger-icon py-3.5"
              onPress={handleKeepLocalVersion}
              disabled={isResolvingConflict}
              accessibilityRole="button"
              accessibilityState={{ disabled: isResolvingConflict, busy: isResolvingConflict }}
            >
              <Text className="font-sans-bold text-[15px] text-on-champagne">
                {t('journal.detail.sync.keep_local')}
              </Text>
            </PressableScale>
            <PressableScale
              className="flex-1 items-center justify-center rounded-[14px] border border-danger-line py-3.5"
              onPress={handleUseServerVersion}
              disabled={isResolvingConflict}
              accessibilityRole="button"
              accessibilityState={{ disabled: isResolvingConflict, busy: isResolvingConflict }}
            >
              <Text className="font-sans-bold text-[15px] text-danger-on">
                {t('journal.detail.sync.use_server')}
              </Text>
            </PressableScale>
          </View>
        ) : null}
      </View>
    );
  };

  // While allowances load, keep the regular card so it does not reflow under the user's thumb.
  const analysisAccessLabel = visiblePrimaryAction !== 'analyze' || quotaLoading || isPrimaryActionBusy || canResumeAnalysis || guestNeedsAccount || savedAnalysisAction === 'upgrade' ? null
    : quotaHint.kind === 'unknown' ? t('journal.detail.check_analysis')
      : quotaHint.kind === 'remaining' && quotaHint.remaining <= 0
        ? t('journal.detail.analysis_options') : null;

  const renderQuotaHint = (align: 'start' | 'center' = 'start') => {
    if (!quotaHintLabel || canResumeAnalysis) {
      return null;
    }
    return (
      <Text
        className={`font-sans text-[12px] leading-[16px] text-ivory-muted ${align === 'center' ? 'text-center' : ''}`}
        testID={TID.Text.DreamDetailQuotaHint}
        accessibilityLiveRegion="polite"
      >
        {quotaHintLabel}
      </Text>
    );
  };

  // The page's next step, as the dock and, after a capture, the seal both offer it.
  const primaryDisabled = !detailActionCard || detailActionCard.disabled || isPrimaryActionBusy || isAnalysisLocked || isCheckingAnalysis;
  // The button alone answers the tap while the allowance is checked, so nothing around it moves.
  const primaryLabel = isCheckingAnalysis ? t('journal.detail.quota_hint.loading') : analysisAccessLabel ?? detailActionCard?.cta;
  const primaryPress = visiblePrimaryAction === 'analyze' || isStalePrimaryAction
    ? () => {
      followAnalysis.current = true;
      return isStalePrimaryAction ? handleStaleReanalyze() : handleAnalyze();
    }
    : handleJourneyPress;
  const primaryButtonTestID = isStalePrimaryAction
    ? TID.Button.AnalysisStaleCta
    : TID.Button.DreamDetailPrimaryCta;
  const analysisIcon = guestNeedsAccount ? 'person.fill' : visiblePrimaryAction === 'analyze'
    ? (isStalePrimaryAction ? 'arrow.clockwise' : 'sparkles') : 'arrow.right';
  // The saved moment already confirms the save; only a message explaining the offer remains.
  // The arrival has no card title, so a guest out of readings is told so in the caption itself.
  const arrivalMessage = guestNeedsAccount && savedAnalysisAction === 'signup'
    ? guestRenewal ?? t('recording.saved_analysis.guest_exhausted')
    : !detailActionCard || analysisAccessLabel
      || detailActionCard.message === t('journal.detail.action.analyze.message') ? null : detailActionCard.message;
  // After a capture the struck seal offers the dream's reading itself, then shows it read.
  const sealReads = sealVisible && isSavedArrival && !isStalePrimaryAction && Boolean(detailActionCard)
    && (visiblePrimaryAction === 'analyze' || readingInFlight);
  const hideGuestSavedAnalysisDock = tier === 'guest' && sealReads && savedAnalysisAction === 'analyze'
    && !readingInFlight && !previewHoldsStep;
  // The story already announces progress. Keep the dock quiet during this step.
  const sealShowsReading = sealVisible && readingInFlight;
  // Once read, the seal offers the dream's illustration, which it then paints in its own window,
  // and says so under it however the painting was asked. Asked there, it keeps its words while
  // it paints, so the seal stays the same button meanwhile.
  const sealSettled = sealVisible && !readingInFlight && !sealReads;
  const sealPaints = sealSettled && sealPainting;
  // Only a dream with no illustration yet: a failed one keeps its own card and its own step.
  const sealIllustrates = showCompletedReading && sealSettled && illustrationSidecar === 'empty' && !paintingInProgress
    && (visibleIllustrationCta === 'illustrate' || visibleIllustrationCta === 'upgrade');
  const sealAction: SavedDreamAction | null = !sealVisible ? null
    : readingInFlight ? null
      : sealPaints ? (illustrationAskedOnSeal ? {
        label: t('journal.detail.image.generating_title'),
        icon: 'paintbrush.pointed.fill',
        onPress: () => {},
        disabled: true,
        testID: TID.Button.JournalIllustrate,
        emphasis: 'secondary',
      } : { label: t('journal.detail.image.generating_title'), icon: 'paintbrush.pointed.fill' })
        : sealIllustrates ? (visibleIllustrationCta === 'upgrade' ? {
          label: t('journal.detail.image.seal_upgrade'),
          icon: 'sparkles',
          onPress: handleImageUpgrade,
          hint: t('journal.detail.image.upgrade_action'),
          testID: TID.Button.ImageUpgrade,
          emphasis: 'secondary',
        } : {
          label: t('journal.detail.image.generate_action'),
          icon: 'sparkles',
          onPress: () => {
            setIllustrationAskedOnSeal(true);
            void onRetryImage();
          },
          disabled: isRetryingImage || isImageJobPending,
          testID: TID.Button.JournalIllustrate,
          emphasis: 'secondary',
        })
          : !sealReads || !detailActionCard || previewHoldsStep ? null : {
            label: primaryLabel ?? detailActionCard.cta,
            icon: analysisIcon,
            onPress: primaryPress,
            disabled: primaryDisabled,
            hint: quotaHintLabel,
            testID: primaryButtonTestID,
            emphasis: 'primary',
          };

  // A guest out of readings is asked for an account first; Plus stays one quiet step away.
  const renderDiscoverPlus = () => guestNeedsAccount && savedAnalysisAction === 'signup' ? (
    <PressableScale accessibilityRole="button" onPress={handleDiscoverPlus}
      testID={TID.Button.SavedDreamDiscoverPlus}
      className="min-h-[44px] items-center justify-center px-4">
      <Text className="font-sans-medium text-[15px] text-champagne-on">
        {t('journal.detail.quota_limit.discover_plus')}
      </Text>
    </PressableScale>
  ) : null;

  const renderReturnToJournal = (quiet: boolean) => (
    <PressableScale accessibilityRole="button" onPress={() => leaveDream('journal')}
      testID="btn.savedDream.returnToJournal"
      className={quiet
        ? 'min-h-[44px] items-center justify-center px-4'
        : 'min-h-[48px] items-center justify-center rounded-md border border-line-strong px-4 py-2.5'}>
      <Text className={quiet
        ? 'font-sans-medium text-[15px] text-ivory'
        : 'font-sans-medium text-[16px] text-ivory'}>
        {t('journal.detail.saved.return')}
      </Text>
    </PressableScale>
  );

  const renderDetailActionCard = (
    visibleFamilies?: ('analyze' | 'explore' | 'continue')[]
  ) => {
    if (!detailActionCard || isEditing) {
      return null;
    }
    if (visibleFamilies && !visibleFamilies.includes(visiblePrimaryAction)) {
      return null;
    }
    // The journal only needs the return action on the first arrival.
    if (sealShowsReading && !isSavedArrival) {
      return null;
    }
    // The seal offers the reading, or shows it under way: the dock keeps the offer's one
    // caption (why it is what it is, otherwise the allowance) and leads back.
    if (sealReads) {
      const caption = readingInFlight ? null
        : arrivalMessage ? (
          <Text testID={TID.Text.DreamDetailActionMessage}
            className="text-center font-sans text-[12px] leading-[17px] text-ivory-muted">
            {arrivalMessage}
          </Text>
        ) : guestNeedsAccount ? null : renderQuotaHint('center');
      // A guest out of readings is invited to the account the seal offers, not back to the journal.
      return (
        <View testID={TID.Component.DreamDetailActionCard} className="gap-1">
          {caption ? <View className="px-2">{caption}</View> : null}
          {guestNeedsAccount ? renderDiscoverPlus() : renderReturnToJournal(true)}
        </View>
      );
    }

    if (readingInFlight) return null;

    const disabled = primaryDisabled;
    const onPress = primaryPress;
    const isCompactExplorationAction =
      !isStalePrimaryAction &&
      (visiblePrimaryAction === 'continue' || visiblePrimaryAction === 'explore');

    if (isCompactExplorationAction) {
      return (
        <View className="gap-2">
          <PressableScale testID={TID.Component.DreamDetailActionCard} onPress={onPress}
            disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled }}
            accessibilityHint={quotaHintLabel ?? undefined}
            className={`min-h-[52px] flex-row items-center justify-between gap-3 rounded-xl bg-champagne px-4 py-3 ${disabled ? 'opacity-75' : ''}`}>
            <IconSymbol name={detailActionCard.icon} size={20} color={noctalia.action.primaryText} />
            <Text key={`continue-${windowSize.fontScale}`} allowFontScaling={false} style={{ fontSize: 16 * compactTextScale, lineHeight: 24 * compactTextScale }} testID={TID.Text.DreamDetailActionTitle} className="flex-1 text-center font-sans-bold text-[16px] text-on-champagne">
              {detailActionCard.cta}
            </Text>
            <IconSymbol name="arrow.right" size={20} color={noctalia.action.primaryText} />
          </PressableScale>
          {renderQuotaHint()}
        </View>
      );
    }

    if (isSavedArrival && !isStalePrimaryAction) {
      // Act I ends on one clear next step: the story continues into the analysis when the
      // permission allows it, otherwise the journal is the way out and the offer stays secondary.
      // A guest out of readings is led to create an account rather than back to the journal.
      const analysisFirst = visiblePrimaryAction === 'analyze' && !analysisAccessLabel
        && (savedAnalysisAction === 'analyze' || canResumeAnalysis || guestNeedsAccount);
      // One caption at most: the explanation of the offer, otherwise the allowance.
      const quotaCaption = guestNeedsAccount || arrivalMessage ? null : renderQuotaHint('center');
      const captions = arrivalMessage || quotaCaption ? (
        <View className="gap-1 px-2">
          {arrivalMessage ? (
            <Text testID={TID.Text.DreamDetailActionMessage}
              className="text-center font-sans text-[12px] leading-[17px] text-ivory-muted">
              {arrivalMessage}
            </Text>
          ) : null}
          {quotaCaption}
        </View>
      ) : null;
      const analysisButton = (
        <PressableScale
          testID={primaryButtonTestID}
          onPress={onPress}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityState={{ disabled, busy: isCheckingAnalysis }}
          accessibilityHint={quotaHintLabel ?? undefined}
          className={`flex-row items-center justify-center gap-2 px-4 ${
            analysisFirst ? 'min-h-[52px] rounded-md bg-champagne py-3' : 'min-h-[40px]'
          } ${disabled ? 'opacity-75' : ''}`}
        >
          {isCheckingAnalysis ? (
            <ActivityIndicator size="small" color={analysisFirst ? noctalia.action.primaryText : noctalia.accent.text} />
          ) : (
            <IconSymbol name={analysisIcon} size={18}
              color={analysisFirst ? noctalia.action.primaryText : noctalia.accent.text} />
          )}
          <Text testID={TID.Text.DreamDetailActionTitle}
            className={`shrink text-center ${analysisFirst ? 'font-sans-bold text-[16px] text-on-champagne' : 'font-sans-medium text-[15px] text-champagne-on'}`}>
            {primaryLabel}
          </Text>
        </PressableScale>
      );
      const returnButton = guestNeedsAccount ? null : renderReturnToJournal(analysisFirst);

      return (
        <View testID={TID.Component.DreamDetailActionCard} className={analysisFirst ? 'gap-2.5' : 'gap-1.5'}>
          {analysisFirst
            ? <>{analysisButton}{captions}{returnButton}{renderDiscoverPlus()}</>
            : <>{returnButton}{analysisButton}{captions}</>}
        </View>
      );
    }

    return (
      <View
        testID={TID.Component.DreamDetailActionCard}
        className="gap-3"
      >
        <View className="flex-row items-start gap-3">
          <View className={`h-[34px] w-[34px] items-center justify-center rounded-full bg-ink-active`}>
            <IconSymbol name={detailActionCard.icon} size={18} color={noctalia.accent.text} />
          </View>
          <View className="flex-1 gap-1">
            <Text
              className={`font-sans-bold text-[11px] uppercase text-champagne-on`}
              testID={TID.Text.DreamDetailActionStep}
            >
              {detailActionCard.step}
            </Text>
            <Text
              key={`action-${windowSize.fontScale}`}
              allowFontScaling={false}
              style={{ fontSize: 17 * compactTextScale, lineHeight: 23 * compactTextScale }}
              className={`font-display-medium text-[17px] leading-[23px] text-ivory`}
              testID={TID.Text.DreamDetailActionTitle}
            >
              {guestNeedsAccount && savedAnalysisAction === 'signup' ? t('journal.detail.quota_limit.title_guest') : detailActionCard.title}
            </Text>
            {analysisAccessLabel ? null : (
              <Text
                className="font-sans text-[13px] leading-[18px] text-ivory-muted"
                testID={TID.Text.DreamDetailActionMessage}
              >
                {detailActionCard.message}
              </Text>
            )}
            {guestNeedsAccount ? null : renderQuotaHint()}
          </View>
        </View>
        <PressableScale
          testID={primaryButtonTestID}
          onPress={onPress}
          disabled={disabled}
          className={`flex-row items-center justify-center gap-2 rounded-md bg-champagne px-4 py-[13px] ${
            disabled ? 'opacity-75' : ''
          }`}
          accessibilityRole="button"
          accessibilityState={{ disabled, busy: isPrimaryActionBusy || isCheckingAnalysis }}
          accessibilityHint={quotaHintLabel ?? undefined}
        >
          {isPrimaryActionBusy || isCheckingAnalysis ? (
            <ActivityIndicator size="small" color={noctalia.action.primaryText} />
          ) : (
            <IconSymbol name={analysisIcon} size={18} color={noctalia.action.primaryText} />
          )}
          <Text className="shrink text-center font-sans-bold text-[15px] text-on-champagne">
            {primaryLabel}
          </Text>
        </PressableScale>
        {renderDiscoverPlus()}
      </View>
    );
  };

  // After a guest's reading, as they read on: what a free account keeps safe and adds.
  const renderFirstValueBackupCard = () => {
    if (user || !analysisState.isAnalyzed || isEditing) {
      return null;
    }
    const benefits = [
      { icon: 'lock.shield' as const, text: t('journal.detail.account_invite.benefit.backup') },
      { icon: 'sparkles' as const, text: t('journal.detail.account_invite.benefit.analyses', { count: QUOTAS.free.analysis ?? 0 }) },
      { icon: 'book.fill' as const, text: t('journal.detail.account_invite.benefit.dreams') },
    ];

    return (
      <View testID={TID.Component.FirstValueBackupCard}
        className="mx-2 mb-7 gap-3 rounded-lg border border-line-strong bg-ink-soft p-5">
        <Text testID={TID.Text.FirstValueBackupTitle} accessibilityRole="header"
          className="font-display-semibold text-[20px] leading-[26px] text-ivory">
          {t('journal.detail.account_invite.title')}
        </Text>
        <Text className="font-sans text-[14px] leading-[20px] text-ivory-muted">
          {t('journal.detail.account_invite.message')}
        </Text>
        <View className="gap-2.5">
          {benefits.map((benefit) => (
            <View key={benefit.icon} className="flex-row items-start gap-2.5">
              <IconSymbol name={benefit.icon} size={16} color={noctalia.accent.text} style={{ marginTop: 2 }} />
              <Text className="flex-1 font-sans text-[14px] leading-[20px] text-ivory">{benefit.text}</Text>
            </View>
          ))}
        </View>
        <PressableScale
          testID={TID.Button.FirstValueBackupCta}
          onPress={handleFirstValueBackup}
          accessibilityRole="button"
          className="mt-1 min-h-[48px] flex-row items-center justify-center gap-2 rounded-md bg-champagne px-4 py-3"
        >
          <Text className="font-sans-bold text-[15px] text-on-champagne">
            {t('journal.detail.account_invite.cta')}
          </Text>
          <IconSymbol name="arrow.right" size={18} color={noctalia.action.primaryText} />
        </PressableScale>
      </View>
    );
  };

  const shouldShowIllustrationSection =
    Boolean(dream.imageUrl?.trim()) ||
    illustrationSidecar === 'pending' ||
    illustrationSidecar === 'failed' ||
    (analysisState.isAnalyzed && visibleIllustrationCta !== 'none');

  // The plate's picture: the illustration, drifting as the page scrolls, opens whole when pressed.
  const coverPicture = hasIllustratedCover ? (
    <PressableScale
      testID={TID.Button.JournalIllustrationExpand}
      onPress={() => setIsIllustrationFullscreen(true)}
      accessibilityRole="button"
      accessibilityLabel={t('journal.detail.image.expand_accessibility')}
      className="absolute inset-0"
    >
      <Animated.View pointerEvents="none"
        style={[{ position: 'absolute', left: 0, right: 0, top: -coverTravel, bottom: -coverTravel }, coverDrift]}>
      {/* While the plate fills the screen, it follows the phone's tilt. */}
      <PaintingTilt active={!isEditing && !isIllustrationFullscreen && !(coverFlight && !coverFlight.landed)}
        dominantUntil={spreadOpen ? Number.POSITIVE_INFINITY : coverHeight * 0.35}>
      {/* Beneath, the painting the journal's card already holds: the page opens on it, and the
          original sharpens it once loaded. Even the same file has to be decoded again for the
          page's size, and whenever its address changes. */}
      {coverPlaceholder ? (
        <Image source={coverPlaceholder} style={StyleSheet.absoluteFill} contentFit="cover"
          cachePolicy={getPictureCachePolicy(coverPlaceholder.uri)} transition={0} accessible={false} />
      ) : null}
      <Image
        key={displayImageUrl ?? dream.imageUrl}
        source={originalImage}
        style={{ width: '100%', height: '100%' }}
        contentFit="cover"
        onError={() => setFailedCoverUri(displayImageUrl ?? null)}
        onLoad={() => markPerformance('image.native_loaded', { trace: performanceTraceId(imageTraceKey) })}
        onDisplay={() => { setCoverShown(true); markImageDisplayed(); }}
        transition={turnedTo || plateRevealed ? 0 : imageConfig.transition}
        cachePolicy={imageConfig.cachePolicy}
        priority={imageConfig.priority}
      />
      </PaintingTilt>
      </Animated.View>
      {/* On a covered page, show the brush until scrolling brings the seal into view. */}
      {repaintingCover && (!paintingSealSticks || (!spreadOpen && !readingActionVisible)) ? (
        <PaintingCanvas testID={TID.Component.CoverPainting} travel={coverViewport.width}
          ink={SEAL_GOLD} brush={30} label={t('journal.detail.image.generating_title')}
          centre={{ bottom: 0 }} />
      ) : null}
    </PressableScale>
  ) : null;

  const renderIllustrationSection = () => {
    if (!shouldShowIllustrationSection) {
      return null;
    }
    // The seal paints the illustration in its window, then lets it out to the plate.
    if (sealVisible && !coverImageFailed && (dream.imageUrl?.trim() || paintingRequested)) {
      return null;
    }

    return (
      <View testID={TID.Component.JournalIllustration} className="mb-5 overflow-hidden rounded-lg">
        {coverImageFailed ? (
          <View testID="journal.detail.image.unavailable" className="mx-2 mb-5 flex-row items-center gap-3 rounded-lg bg-ink-soft p-3">
            <IconSymbol name="photo" size={24} color={noctalia.text.secondary} />
            <Text className="flex-1 font-sans text-[13px] text-ivory-muted">{t('analysis.reading.image_unavailable')}</Text>
            <Pressable onPress={() => { setFailedCoverUri(null); media.retry(); }} accessibilityRole="button" className="min-h-11 justify-center">
              <Text className="font-sans-medium text-champagne-on">{t('journal.persistence.retry')}</Text>
            </Pressable>
          </View>
        ) : dream.imageUrl && !hasIllustratedCover ? (
          paintedArtwork ? (
            <DreamPaintedArtwork source={paintedArtwork} land={artworkLanding} waiting={artworkNeedsFlight && !artworkDisplayed}
              onDisplay={markLandingArtworkDisplayed}
              onOpen={() => setIsIllustrationFullscreen(true)}
              onError={markLandingArtworkFailed} />
          ) : (
            <DreamPaintingWait theme={dream.theme} queued={false} />
          )
        ) : dream.imageUrl ? null : paintingRequested ? (
          <DreamPaintingWait theme={dream.theme} queued={dream.imageJobStatus === 'queued'} />
        ) : illustrationSidecar === 'failed' ? (
          visibleIllustrationCta === 'retry' || getImageJobFailure(dream.imageJobErrorCode) ? (
            <ImageRetry onRetry={onRetryImage} isRetrying={isRetryingImage}
              errorCode={dream.imageJobErrorCode}
              onManageSubscription={() => router.push('/settings?section=account')} />
          ) : (
            <View className="min-h-[180px] flex-col items-center justify-center gap-2.5 rounded-lg border border-line bg-ink-soft px-5 py-6">
              <IconSymbol name="photo" size={40} color={noctalia.text.secondary} />
              <Text className="text-center font-sans-bold text-[16px] text-ivory">
                {t('journal.detail.image.generation_failed')}
              </Text>
              <Text className="px-2 text-center font-sans text-[13px] leading-5 text-ivory-muted">
                {t('journal.detail.image.quota_exceeded_message')}
              </Text>
              {canOfferImageUpgrade ? (
                <PressableScale
                  onPress={handleImageUpgrade}
                  accessibilityRole="button"
                  testID={TID.Button.ImageUpgrade}
                  className="min-w-[150px] flex-row items-center justify-center gap-2 rounded-md bg-champagne px-4 py-3"
                  style={shadows.md}
                >
                  <IconSymbol name="sparkles" size={18} color={noctalia.action.primaryText} />
                  <Text className="font-sans-bold text-[15px] text-on-champagne">
                    {t('journal.detail.image.upgrade_action')}
                  </Text>
                </PressableScale>
              ) : null}
            </View>
          )
        ) : sealIllustrates ? (
          // The seal offers the illustration; the page keeps only the dreamer's own picture.
          <PressableScale
            onPress={handlePickImage}
            disabled={isPickingImage || isAnalysisLocked}
            testID={TID.Button.JournalAddImageFromLibrary}
            accessibilityRole="button"
            accessibilityState={{ disabled: isPickingImage || isAnalysisLocked }}
            className={`min-h-[44px] flex-row items-center justify-center gap-2 self-center px-3 ${
              (isPickingImage || isAnalysisLocked) ? 'opacity-70' : ''
            }`}
          >
            {isPickingImage ? (
              <ActivityIndicator size="small" color={noctalia.text.secondary} />
            ) : (
              <IconSymbol name="photo" size={16} color={noctalia.text.secondary} />
            )}
            <Text className="font-sans-medium text-[14px] text-ivory-muted">
              {isPickingImage
                ? t('journal.detail.image.adding_from_library')
                : t('journal.detail.image.add_from_library')}
            </Text>
          </PressableScale>
        ) : (
          <View className="min-h-[180px] flex-col items-center justify-center gap-2.5 rounded-lg border border-line bg-ink-soft px-5 py-6">
            <IconSymbol name="photo" size={28} color={noctalia.text.secondary} />
            <Text className="text-center font-sans-bold text-[16px] text-ivory">
              {t('journal.detail.image.no_image_title')}
            </Text>
            {visibleIllustrationCta === 'quota' ? (
              <Text className="px-2 text-center font-sans text-[13px] leading-5 text-ivory-muted">
                {t('journal.detail.image.quota_exceeded_message')}
              </Text>
            ) : null}
            {!isRetryingImage && !isImageJobPending && (
              <View className="w-full items-center gap-3">
                {canOfferImageUpgrade && (
                  <PressableScale
                    onPress={handleImageUpgrade}
                    accessibilityRole="button"
                    testID={TID.Button.ImageUpgrade}
                    className="min-w-[150px] flex-row items-center justify-center gap-2 rounded-md bg-champagne px-4 py-3"
                    style={shadows.md}
                  >
                    <IconSymbol name="sparkles" size={18} color={noctalia.action.primaryText} />
                    <Text className="font-sans-bold text-[15px] text-on-champagne">
                      {t('journal.detail.image.upgrade_action')}
                    </Text>
                  </PressableScale>
                )}
                {visibleIllustrationCta === 'illustrate' && (
                  <PressableScale
                    onPress={onRetryImage}
                    disabled={isRetryingImage || isImageJobPending}
                    testID={TID.Button.JournalIllustrate}
                    accessibilityRole="button"
                    className={`min-w-[150px] flex-row items-center justify-center gap-2 rounded-md bg-champagne px-4 py-3 ${
                      isRetryingImage ? 'opacity-70' : ''
                    }`}
                    style={shadows.md}
                  >
                    <IconSymbol name="sparkles" size={18} color={noctalia.action.primaryText} />
                    <Text className="font-sans-bold text-[15px] text-on-champagne">
                      {t('journal.detail.image.generate_action')}
                    </Text>
                  </PressableScale>
                )}
                <PressableScale
                  onPress={handlePickImage}
                  disabled={isPickingImage || isAnalysisLocked}
                  className={`min-w-[150px] flex-row items-center justify-center gap-2 rounded-md border border-line bg-transparent px-4 py-3 ${
                    (isPickingImage || isAnalysisLocked) ? 'opacity-70' : ''
                  }`}
                >
                  {isPickingImage ? (
                    <ActivityIndicator color={noctalia.text.primary} />
                  ) : (
                    <IconSymbol name="photo" size={18} color={noctalia.text.primary} />
                  )}
                  <Text className="font-sans-bold text-[15px] text-ivory">
                    {isPickingImage
                      ? t('journal.detail.image.adding_from_library')
                      : t('journal.detail.image.add_from_library')}
                  </Text>
                </PressableScale>
              </View>
            )}
          </View>
        )}
        {isRetryingImage && dream.imageUrl ? (
          <View className="absolute inset-0 items-center justify-center rounded-lg bg-ink-overlay">
            <ActivityIndicator color={noctalia.text.primary} />
          </View>
        ) : null}
      </View>
    );
  };

  // A dream noted after a full moon's night wears its silver seal at the head of its page.
  const fullMoonSeal = isFullMoonDream(dream.id) ? (
    <View testID="journal.detail.fullMoon" accessible accessibilityLabel={t('full_moon.seal')}
      className="flex-row items-center gap-2 rounded-full py-1.5 pl-1.5 pr-3"
      style={{ backgroundColor: noctalia.illustration.scrim }}>
      <FullMoonSeal size={24 * compactTextScale} />
      <Text key={`full-moon-${windowSize.fontScale}`} allowFontScaling={false}
        style={{ fontSize: 13 * compactTextScale, lineHeight: 20 * compactTextScale }}
        className="font-serif-italic text-[13px] leading-5 text-illustration-text">
        {t('full_moon.seal')}
      </Text>
    </View>
  ) : null;
  // Over a plate the head carries only the way back; on the paper it is printed with the journal's name,
  // which gives the line to the seal when there is one.
  // On two facing pages the left-hand page carries the way back, and the right-hand page the
  // journal's name and the full moon's seal.
  const runningHead = (
    <JournalRunningHead onBack={handleBackPress} testID="journal.detail.navigation" backTestID={TID.Button.NavigateJournal}
      label={spreadOpen || (hasCoverPlate && !ink.light) || fullMoonSeal ? undefined : t('nav.sidebar_tagline')}
      aside={spreadOpen ? undefined : fullMoonSeal} />
  );
  const facingHead = (
    <JournalRunningHead arrow={false} label={fullMoonSeal ? undefined : t('nav.sidebar_tagline')} aside={fullMoonSeal} />
  );
  // The weekly preview owns the Plus offer. Visiting a star never uses an analysis.
  // A second tap on Save can land on the new page while automatic reading starts.
  const canVisitStar = !hasAutoAnalysisIntent && !readingInFlight && !sealPainting;
  const storyBlock = (
    <View collapsable={false}>
      {!isEditing && recallRequested ? (
        <DreamRecallAssistantCard
          dreamId={getDreamRecallStorageId(dream, user?.id ?? null)}
          originalTranscript={dream.transcript}
          originalPersistedSegmentId={dream.clientRequestId ?? (dream.remoteId != null ? getDreamIdentityKey(dream) : String(dream.id))}
          onAnswerFocus={handleRecallFocus}
          onAnswerLayout={handleRecallLayout}
          offerEligible
          startRequested
        />
      ) : null}
      <View>{renderSyncStatusCard()}</View>

      <ArrivalReveal play={!isEditing && opensOnSavedMoment && !windowHandedOver} index={1} className="mt-2 mb-5">
        <View className="px-2">{renderTranscriptBody()}</View>
      </ArrivalReveal>
      {showReadingWait ? <DreamReadingWait /> : null}
    </View>
  );
  const sealBlock = (
    <SavedDreamMoment phase={savedMomentPhase} painting={sealPainting} artworkScale={sealScale} sealRef={sealWindowRef}
      sealStyle={stickySealMotion}
      pinnedSealTestID={sealSticks ? (paintingSealSticks ? 'journal.detail.paintingSeal' : 'journal.detail.analysisSeal') : undefined}
      handedOver={windowHandedOver} action={sealAction} sealing={sealShows} surfaceLight={reopensReading || strikesSeal ? surfaceLight : undefined}
      artwork={sealArtwork} artworkAway={!paintingSealSticks && (Boolean(coverFlight) || plateRevealed)}
      landArtwork={artworkLanding} onOpenArtwork={() => setIsIllustrationFullscreen(true)}
      onArtworkDisplay={markLandingArtworkDisplayed}
      onArtworkError={markLandingArtworkFailed}
      date={formatDreamStamp(dream.id)} still={!captureSealFirst && !readingInFlight}
      announce={opensOnSavedMoment && !showReading} wordsLine={false} />
  );
  const sealSection = sealVisible ? (
    <View ref={sealAnchorRef} collapsable={false} onLayout={measureSealOffset}
      className={captureSealFirst ? 'mb-8' : '-mx-2'} style={sealSticks ? { zIndex: 2 } : undefined}>
      {sealSticks ? (
        <Animated.View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants"
          style={[{ position: 'absolute', top: -sealTop, left: -16, right: -16, height: sealTop + pinnedOrbit + 16 }, sealEdgeFade]}>
          <LinearGradient
            colors={[noctalia.screen.background, noctalia.screen.background, `${noctalia.screen.background}00`]}
            locations={[0, (sealTop + pinnedOrbit) / (sealTop + pinnedOrbit + 16), 1]}
            style={StyleSheet.absoluteFill} />
        </Animated.View>
      ) : null}
      {sealBlock}
      {hideGuestSavedAnalysisDock && quotaHintLabel ? (
        <View className="mb-4">{renderQuotaHint('center')}</View>
      ) : null}
      {!readingInFlight ? (
        <JournalSealShare onShare={onShare} disabled={isSharing || isAnalysisLocked} busy={isSharing} />
      ) : null}
    </View>
  ) : null;
  const heading = (
    <View pointerEvents="box-none" className="w-full self-center" style={{ maxWidth: BOOK_MEASURE - 32 }}
      onLayout={({ nativeEvent: { layout } }) => {
        setCoverIntroHeight(previous => previous === layout.height ? previous : layout.height);
      }}>
      {/* After the seal, the name and date are already in place: they do not enter again. */}
      <ArrivalReveal play={!isEditing && opensOnSavedMoment && !windowHandedOver} index={0}>{renderMetadataCard()}</ArrivalReveal>
      {showReading ? <DreamQuote dream={dream} /> : null}
    </View>
  );
  // A failed analysis keeps its retry immediately accessible on every cover.
  const showActionDock = spreadOpen || !hasCoverPlate || readingActionVisible || primaryKind === 'retry_analysis';
  const coverPlate = hasCoverPlate ? (
    <JournalCoverPlate testID={hasIllustratedCover ? TID.Component.JournalIllustration : 'journal.detail.sealCover'}
      height={coverHeight} titleHeight={coverIntroHeight} picture={coverPicture} sealTheme={dream.theme}
      fixedStatusBar={!spreadOpen} head={spreadOpen ? null : runningHead}>
      {spreadOpen ? <View style={{ paddingRight: SPREAD_GUTTER - 16 }}>{heading}</View> : heading}
    </JournalCoverPlate>
  ) : null;
  // On a spread, the plate scrolls under the pinned way back.
  const leftPage = spread ? (
    <JournalSpreadLeaf side="left" spread={spread} edges={!isEditing}>
      <ScrollView ref={leftPageScrollRef} className="flex-1" showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1 }}>
        {coverPlate ?? (
          <View style={{ paddingTop: navigationHeight - RUNNING_HEAD_HEIGHT - RUNNING_HEAD_GAP, paddingBottom: insets.bottom + 24 }}>
            <View style={{ height: RUNNING_HEAD_HEIGHT, marginBottom: RUNNING_HEAD_GAP }} />
            <View className="px-4" style={{ paddingRight: SPREAD_GUTTER }}>
              {heading}
              {!isEditing ? renderIllustrationSection() : null}
            </View>
          </View>
        )}
      </ScrollView>
      <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, top: navigationHeight - RUNNING_HEAD_HEIGHT - RUNNING_HEAD_GAP }}>
        {runningHead}
      </View>
    </JournalSpreadLeaf>
  ) : null;
  const coverFlightView = coverFlight && paintedArtwork ? (
    <CoverFlight source={paintedArtwork} from={coverFlight.from} to={coverFlight.to} height={plate.pictureHeight} travel={coverTravel}
      landed={coverFlight.landed} onArrived={revealPlate} onGone={coverFlightGone} />
  ) : null;

  return (
    <View testID="screen.dreamDetail" className="relative flex-1 overflow-hidden"
      style={spreadOpen ? undefined : { backgroundColor: ink.paper }}>
      {/* Two facing pages lie each on its own paper, so that a leaf turning shows what lies beneath. */}
      {spreadOpen ? null : <JournalPaper />}
      <KeyboardAvoidingView
        className="flex-1"
        behavior={keyboardBehavior}
      >
        {/* Kept as real views: blocks come and go inside them while the page is read (the
            dock, the plate taking the running head's place), and the native mounting
            tracks those changes reliably only under parents that exist natively. */}
        <View className="flex-1" collapsable={false}>
        {leftPage}
        {/* The reading's page: the whole screen, or the right-hand page of two. */}
        <JournalSpreadLeaf side="right" spread={spread} edges={!isEditing}>
        <View className="flex-1" collapsable={false} onLayout={({ nativeEvent: { layout } }) => {
          setCoverViewport(previous => (
            Math.abs(previous.width - layout.width) < 0.5 && Math.abs(previous.height - layout.height) < 0.5
              ? previous : { width: layout.width, height: layout.height }));
        }}>
        <ReadingScrollView
          ref={scrollViewRef}
          testID={isEditing ? TID.Component.DreamEditor : 'journal.detail.readingScroll'}
          onContentSizeChange={(_width, height) => {
            revealRecallInput();
            const y = resumeFromStar.current;
            if (Number.isSafeInteger(y) && y > 0 && height > viewportHeight) {
              resumeFromStar.current = 0;
              scrollViewRef.current?.scrollTo({ y: Math.min(y, height - viewportHeight), animated: false });
            }
          }}
          className="flex-1"
          onLayout={revealStoryInput}
          removeClippedSubviews={sealSticks ? false : undefined}

          contentContainerStyle={{
            paddingTop: hasCoverPlate && !spreadOpen ? 0 : readingHeadPadding,
            paddingBottom: (isEditing || previewHidesDock || hideGuestSavedAnalysisDock ? 32 : actionDockHeight + 32) + insets.bottom,
          }}
          scrollEventThrottle={16}
          onScroll={Platform.OS === 'web' ? (event) => {
            const { nativeEvent } = event;
            headerScrollY.set(nativeEvent.contentOffset.y);
            readingScrollOffset.set(nativeEvent.contentOffset.y);
            updateReadingChrome(nativeEvent.contentOffset.y);
            afterStoryRef.current?.draw();
            // The web has no end of drag or momentum: a pause in the scrolling stands for it.
            if (sealHoldsArtwork) {
              if (scrollRestRef.current) clearTimeout(scrollRestRef.current);
              scrollRestRef.current = setTimeout(releaseArtwork, SCROLL_REST_MS);
            }
          } : handleReadingScroll}
          // The reader's own scroll ends the place kept through a fold.
          onScrollBeginDrag={() => { keptPlaceRef.current = null; resumeFromStar.current = 0; afterStoryRef.current?.draw(); }}
          // Scrolled back to a seal still holding its illustration, the reader sees it leave.
          onScrollEndDrag={sealHoldsArtwork ? releaseArtwork : undefined}
          onMomentumScrollEnd={sealHoldsArtwork ? releaseArtwork : undefined}
          // While the illustration leaves for the plate, the reading holds still on the screen
          // as the plate comes in above it. The reading is the third block under the running
          // head and the name, the second under the plate: the index must name it, or the
          // native side keeps an anchor it can no longer find and drifts on every update.
          // Two facing pages set the plate beside the reading, which it never moves.
          maintainVisibleContentPosition={!isEditing && holdsReading && !spreadOpen
            ? { minIndexForVisible: hasCoverPlate ? 1 : 2 } : undefined}
          keyboardDismissMode={Platform.OS === 'ios' && isInteractingWithNote ? 'interactive' : undefined}
          keyboardShouldPersistTaps="handled"
          // Android hands the focus of a page that leaves to the next text that can be selected,
          // the story, and scrolls to it under the reader's finger. Only a field being written in,
          // or what a screen reader reaches, is scrolled to.
          scrollsChildToFocus={isEditing || isInteractingWithNote || screenReader}
        >
          {spreadOpen ? (
            <View style={{ marginBottom: RUNNING_HEAD_GAP }} collapsable={false}>{facingHead}</View>
          ) : coverPlate ?? (
            <View style={{ marginBottom: RUNNING_HEAD_GAP }} collapsable={false}>{runningHead}</View>
          )}
          {/* The plate or the facing page already carries the name. */}
          {hasCoverPlate || spreadOpen ? null : <View className="px-4" collapsable={false}>{heading}</View>}
          <View ref={readingContentRef} collapsable={false} className="w-full self-center px-4 pb-6"
            style={{ maxWidth: BOOK_MEASURE, paddingLeft: spreadOpen ? SPREAD_GUTTER : undefined }}
            onLayout={({ nativeEvent: { layout } }) => {
              measureSealOffset();
              readingHeightRef.current = layout.height;
              setReadingContentTop((previous) => (previous === layout.y ? previous : layout.y));
              const kept = keptPlaceRef.current;
              if (!kept) return;
              if (Date.now() > kept.until) {
                keptPlaceRef.current = null;
                return;
              }
              // Above the reading (on the plate or the name), the page opens at its top again.
              scrollViewRef.current?.scrollTo({ y: kept.share <= 0 ? 0 : layout.y + kept.share * layout.height, animated: false });
            }}>
            {captureSealFirst ? sealSection : null}
            {storyBlock}
            <JournalAfterStory ref={afterStoryRef} height={viewportHeight} pageReady={pageReady}
              atOnce={isEditing || isSavedArrival || readingInFlight
                || Boolean(storyY || savedParam || recallParam || autoAnalyzeParam || shareParam)}>
            <View><StaleAnalysisBanner visible={isAnalysisStale && !isEditing} /></View>
            {showReading ? (
              <View onLayout={({ nativeEvent }) => { readingZoneTopRef.current = nativeEvent.layout.y; }}>
                <DreamAnalysisContent dream={dream} seal={sealSection}
                  onInterpretationLayout={({ nativeEvent: { layout } }) => setInterpretationLayout((current) =>
                    current?.key === readingLayoutKey && current.top === layout.y
                      ? current : { key: readingLayoutKey, top: layout.y })}
                  reveal={readingStory === 'revealed'} />
              </View>
            ) : analysisPreviewDreamId != null && user ? (
              <AnalysisPreviewCard remoteDreamId={analysisPreviewDreamId} transcript={dream.transcript} seal={sealSection}
                onOpenPlus={(prepared) => router.push(buildAnalysisPaywallHref(dream, user.id, { prepared }))}
                onOfferChange={setPreviewHoldsOffer} onReadingChange={setPreviewShowsReading} />
            ) : sealVisible && !captureSealFirst ? <JournalReadingLayout seal={sealSection} /> : null}
            {!isEditing && canVisitStar && !recallRequested ? (
              <View className="mb-3"><DreamStarLink onPress={openStar} /></View>
            ) : null}
            {!isEditing ? <DreamPersonalNotes key={JSON.stringify([user?.id, dream.clientRequestId ?? getDreamIdentityKey(dream)])} dream={dream} disabled={isAnalysisLocked} onInteractionChange={setIsInteractingWithNote} /> : null}
            {!isEditing && showCompletedReading && !readingInFlight && lastFreeAnalysesNudge ? (
              <FreeAnalysesNudge nudge={lastFreeAnalysesNudge} className="mx-2 mb-6" />
            ) : null}
            {!isEditing && dreamMemoryItems.length > 0 && (
              <View className="mx-2 mb-8 gap-3">
                <BookSectionMark label={t('journal.detail.zone.memory')} scale={compactTextScale} className="mb-1" />
                {dreamMemoryItems.map((item) => (
                  <View key={item.key} className="gap-0.5">
                    <Text className="font-serif-italic text-[13px] leading-[18px] text-ivory-muted">
                      {item.label}
                    </Text>
                    <Text className="font-serif text-[16px] leading-6 text-ivory">
                      {item.value}
                    </Text>
                  </View>
                ))}
              </View>
            )}

            {/* A guest reads on into what an account keeps and adds. */}
            {showCompletedReading && !readingInFlight ? renderFirstValueBackupCard() : null}
            {!isEditing && !hasIllustratedCover && (!spreadOpen || hasCoverPlate) ? renderIllustrationSection() : null}
            {!isEditing && !recallRequested ? (
              <ArrivalReveal play={opensOnSavedMoment && !windowHandedOver} index={2}>
                <DreamRecallAssistantCard dreamId={getDreamRecallStorageId(dream, user?.id ?? null)}
                  originalTranscript={dream.transcript}
                  originalPersistedSegmentId={dream.clientRequestId ?? (dream.remoteId != null ? getDreamIdentityKey(dream) : String(dream.id))}
                  onAnswerFocus={handleRecallFocus}
                onAnswerLayout={handleRecallLayout}
                  offerEligible={recallOffer.offerEligible} />
              </ArrivalReveal>
            ) : null}


            {isEditing ? renderEditActions() : <View>
              {/* The page ends as a book's last page does: an ornament, then what can be done with it. */}
              <BookOrnament className="mt-3 mb-4" />
              <View accessibilityRole="toolbar" accessibilityLabel={t('journal.detail.zone.actions')}
                className="mb-1 flex-row flex-wrap items-center justify-center">
                <PressableScale
                  onPress={handleToggleFavorite}
                  disabled={isAnalysisLocked}
                  testID={TID.Button.DreamFavorite}
                  accessibilityRole="button"
                  accessibilityLabel={t('journalDetail.a11y.toggleFavorite')}
                  hitSlop={{ top: 4, bottom: 4, left: 0, right: 0 }}
                  className={`min-h-[44px] flex-row items-center justify-center gap-2 px-4 ${
                    isAnalysisLocked ? 'opacity-60' : ''
                  }`}
                >
                  <IconSymbol
                    name={dream.isFavorite ? 'heart.fill' : 'heart'}
                    size={18}
                    color={noctalia.accent.text}
                  />
                  <Text className="font-serif-italic text-[16px] text-ivory">
                    {dream.isFavorite
                      ? t('journal.detail.favorite.on')
                      : t('journal.detail.favorite.off')}
                  </Text>
                </PressableScale>
                <View accessible={false} className="h-5 w-px bg-line" />
                <PressableScale
                  onPress={onShare}
                  disabled={isSharing || isAnalysisLocked}
                  testID={TID.Button.DreamShare}
                  accessibilityRole="button"
                  accessibilityLabel={t('journalDetail.a11y.shareDream')}
                  hitSlop={{ top: 4, bottom: 4, left: 0, right: 0 }}
                  className={`min-h-[44px] flex-row items-center justify-center gap-2 px-4 ${
                    isSharing || isAnalysisLocked ? 'opacity-70' : ''
                  }`}
                >
                  {isSharing ? (
                    <ActivityIndicator size="small" color={noctalia.accent.text} />
                  ) : (
                    <IconSymbol name="square.and.arrow.up" size={18} color={noctalia.accent.text} />
                  )}
                  <Text className="font-serif-italic text-[16px] text-ivory">
                    {isSharing
                      ? t('journal.detail.share.button_loading')
                      : t('journal.detail.share.button_default')}
                  </Text>
                </PressableScale>
              </View>

              <View className="flex-row items-center justify-center self-center">
              <JournalEditLink onEdit={startEditing} disabled={isAnalysisLocked} />
              <View accessible={false} className="h-5 w-px bg-line" />
              <PressableScale
                onPress={onDelete}
                disabled={isAnalysisLocked}
                accessibilityState={{ disabled: isAnalysisLocked }}
                className={`min-h-[44px] min-w-[44px] flex-row items-center justify-center gap-1.5 px-3 ${isAnalysisLocked ? 'opacity-70' : ''}`}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityRole="button"
                testID={TID.Button.DreamDelete}
                accessibilityLabel={t('journalDetail.a11y.deleteDream')}
              >
                <IconSymbol name="trash" size={16} color={noctalia.status.danger.icon} />
                <Text className={`font-serif-italic text-[15px] text-danger-on`}>
                  {t('journal.menu.delete')}
                </Text>
              </PressableScale>
              </View>
              {reportable ? (
                <PressableScale
                  onPress={onReportGeneratedContent}
                  className="mt-2 min-h-[44px] flex-row items-center justify-center gap-1.5 self-center px-3"
                  hitSlop={{ top: 4, bottom: 4, left: 8, right: 8 }}
                  accessibilityRole="link"
                  testID={TID.Button.DreamReport}
                >
                  <IconSymbol name="flag" size={15} color={noctalia.text.tertiary} />
                  <Text className="font-sans text-[13px] text-ivory-muted">
                    {t('journal.detail.report.button')}
                  </Text>
                </PressableScale>
              ) : null}
              <JournalFolio folio={folio} className="mt-8" turns="dream" />
            </View>}
            </JournalAfterStory>
            </View>
        </ReadingScrollView>
        </View>
        {Platform.OS === 'ios' && isEditing && isKeyboardVisible ? (
          <Pressable onPress={Keyboard.dismiss} testID="btn.journal.dismissKeyboard"
            accessibilityRole="button" className="min-h-11 items-end justify-center bg-ink px-7">
            <Text className="font-sans-medium text-[15px] text-champagne-on">{t('common.done')}</Text>
          </Pressable>
        ) : null}
        {/* On a single page the way back and the painting's flight pass under the page's next step. */}
        {spreadOpen ? null : (
          <JournalReturnTab top={insets.top + 6} introTop={hasCoverPlate ? plate.titleTop : navigationHeight}
            introHeight={coverIntroHeight} onPress={handleBackPress} />
        )}
        {spreadOpen ? null : coverFlightView}
        {insets.top > 0 ? (
          <JournalStatusBar inset={insets.top} paper={ink.paper} scrollY={readingScrollOffset}
            picture={hasIllustratedCover && !spreadOpen ? plate : undefined} />
        ) : null}
        {/* The page's next step, at the foot of the reading's page. */}
        {!isEditing && !isInteractingWithNote && !isKeyboardVisible && showActionDock
          && !(sealShowsReading && !isSavedArrival) && !previewHidesDock && !hideGuestSavedAnalysisDock ? (
          <View testID="component.dreamDetail.actionDock"
            className={`absolute bottom-0 left-0 right-0 bg-ink px-6 pt-3 ${isSavedArrival ? '' : 'border-t border-line'}`}
            style={{ backgroundColor: ink.paper, paddingBottom: Math.max(insets.bottom, 12), paddingLeft: spreadOpen ? SPREAD_GUTTER : undefined }}
            onLayout={({ nativeEvent }) => setActionDockHeight(nativeEvent.layout.height)}>
            <View pointerEvents="none" className="absolute inset-0 overflow-hidden">
              <View style={{ position: 'absolute', left: 0, right: 0, top: actionDockHeight - windowSize.height, height: windowSize.height }}>
                <JournalPaper />
              </View>
            </View>
            {isSavedArrival ? (
              <LinearGradient pointerEvents="none"
                colors={[`${ink.paper}00`, ink.paper]}
                style={{ position: 'absolute', left: 0, right: 0, top: -32, height: 32 }} />
            ) : null}
            <View className="w-full self-center" style={{ maxWidth: BOOK_MEASURE - 32 }}>
              <ArrivalLater play={opensOnSavedMoment && !windowHandedOver} ready={!namingOn}>{renderDetailActionCard()}</ArrivalLater>
            </View>
          </View>
        ) : null}
        </JournalSpreadLeaf>
        {/* On two facing pages the painting flies across the binding, from the seal to the left-hand page. */}
        {spreadOpen ? coverFlightView : null}

        <OnDemandSheet>
          <AnalysisNoticeSheet
            visible={Boolean(analysisNotice)}
            onClose={handleDismissAnalysisNotice}
            notice={displayedAnalysisNotice}
            onRetry={() => {
              setAnalysisNotice(null);
              const includeFirstImage = Boolean(user) && isAnalysisJobsEnabled() && !hasExistingImage && !dream.isAnalyzed;
              void runAnalyze(includeFirstImage, false, displayedAnalysisNotice?.retryable);
            }}
          />
        </OnDemandSheet>
        <OnDemandSheet>
          <ReplaceImageSheet
            visible={showReplaceImageSheet}
            onClose={handleDismissReplaceSheet}
            onReplace={handleReplaceImage}
            onKeep={handleKeepImage}
            isLocked={isAnalysisLocked || isCheckingAnalysis}
          />
        </OnDemandSheet>
        <OnDemandSheet>
          <ReanalyzeSheet
            visible={showReanalyzeSheet}
            onClose={handleDismissReanalyzeSheet}
            onConfirm={handleConfirmReanalyze}
            isLocked={isAnalysisLocked || isCheckingAnalysis}
            imagePolicy={reanalyzeImagePolicy}
            onImagePolicyChange={handleReanalyzeImagePolicyChange}
          />
        </OnDemandSheet>
        <Modal
          visible={isIllustrationFullscreen}
          transparent
          animationType="fade"
          onRequestClose={() => setIsIllustrationFullscreen(false)}
        >
          <View
            testID={TID.Modal.JournalIllustrationFullscreen}
            className="flex-1 bg-ink"
          >
            <Pressable
              className="absolute inset-0"
              onPress={() => setIsIllustrationFullscreen(false)}
              accessibilityRole="button"
              accessibilityLabel={t('journal.detail.image.close_fullscreen')}
            />
            <View className="flex-1 items-center justify-center"
              style={{ paddingLeft: 16 + insets.left, paddingRight: 16 + insets.right,
                // A tablet leaves room beside an upright painting for the way back, so it takes the height.
                paddingTop: tabletWindow ? 16 + insets.top : 0, paddingBottom: tabletWindow ? 16 + insets.bottom : 0 }}>
              {dream.imageUrl ? (
                <Image
                  source={originalImage}
                  style={{ width: '100%', height: tabletWindow ? '100%' : '80%' }}
                  contentFit="contain"
                  cachePolicy={imageConfig.cachePolicy}
                />
              ) : null}
            </View>
            <PressableScale
              onPress={() => setIsIllustrationFullscreen(false)}
              testID={TID.Button.JournalIllustrationClose}
              accessibilityRole="button"
              accessibilityLabel={t('journal.detail.image.close_fullscreen')}
              className="absolute items-center justify-center rounded-full border border-line bg-ink-raised"
              style={{ top: insets.top + 12, right: 20 + insets.right, height: 44, width: 44 }}
            >
              <IconSymbol name="xmark" size={18} color={noctalia.text.primary} />
            </PressableScale>
          </View>
        </Modal>
        <OnDemandSheet>
          <DeleteConfirmSheet
            visible={showDeleteSheet}
            onClose={handleCloseDeleteSheet}
            onConfirm={handleConfirmDelete}
            isDeleting={isDeleting}
          />
        </OnDemandSheet>
        <OnDemandSheet>
          <QuotaLimitSheet
            visible={showQuotaLimitSheet}
            onClose={handleQuotaLimitDismiss}
            onPrimary={handleQuotaLimitPrimary}
            onSecondary={handleQuotaLimitDismiss}
            tier={tier}
            usageLimit={usage?.analysis.limit}
            onDiscoverPlus={() => {
              setAnalysisPrompt({ kind: 'closed' });
              handleDiscoverPlus();
            }}
          />
        </OnDemandSheet>
        <OnDemandSheet>
          <ImageErrorSheet
            visible={Boolean(imageErrorMessage)}
            onClose={handleDismissImageError}
            onRetry={handleRetryImageError}
            isRetrying={isRetryingImage}
            message={imageErrorMessage}
            canRetry={imageErrorCanRetry}
            onManageSubscription={imageErrorNeedsSubscription ? () => {
              setImageErrorMessage(null);
              router.push('/settings?section=account');
            } : undefined}
          />
        </OnDemandSheet>
        <OnDemandSheet>
          <DreamShareComposer
            dream={dream}
            visible={isShareSheetVisible}
            onClose={closeShareSheet}
            media={shareMedia}
            locked={isAnalysisLocked}
          />
        </OnDemandSheet>
        <Modal
          visible={isShareModalVisible}
          transparent
          animationType="fade"
          onRequestClose={closeShareModal}
        >
          <View className="flex-1 items-center justify-center bg-ink-overlay p-6"
            style={{ paddingLeft: 24 + insets.left, paddingRight: 24 + insets.right }}>
            <Pressable className="absolute inset-0" onPress={closeShareModal} />
            <View className="w-full max-w-[420px] gap-4 rounded-[20px] bg-ink-raised p-6"
            >
              <Text className="font-serif-bold text-[20px] text-ivory">
                {t('journal.detail.share_modal.title')}
              </Text>
              <Text className="font-sans text-[15px] leading-[22px] text-ivory-muted"
              >
                {clipboardSupported
                  ? t('journal.detail.share_modal.description.clipboard')
                  : t('journal.detail.share_modal.description.manual')}
              </Text>
              <View className="rounded-[14px] border border-line bg-ink-soft p-4">
                <Text selectable className="font-serif text-body text-ivory"
                >
                  {shareMessage || t('journal.detail.share_modal.empty')}
                </Text>
              </View>
              {clipboardSupported && (
                <PressableScale
                  className="flex-row items-center justify-center gap-2 rounded-full bg-champagne py-3"
                  onPress={handleCopyShareText}
                  testID={TID.Button.ShareCopy}
                  accessibilityLabel={t('journalDetail.a11y.copyShareText')}
                >
                  <IconSymbol
                    name={shareCopyStatus === 'success' ? 'checkmark' : 'doc.on.doc'}
                    size={18}
                    color={noctalia.action.primaryText}
                  />
                  <Text className="font-sans-bold text-[15px] text-on-champagne"
                  >
                    {shareCopyStatus === 'success'
                      ? t('journal.detail.share_modal.copied')
                      : t('journal.detail.share_modal.copy')}
                  </Text>
                </PressableScale>
              )}
              {shareCopyStatus === 'error' && (
                <Text className="text-center font-sans-medium text-[13px] text-danger-on"
                >
                  {t('journal.detail.share_modal.copy_failed')}
                </Text>
              )}
              <PressableScale
                className="items-center rounded-full border border-line py-3"
                onPress={closeShareModal}
                testID={TID.Button.ShareClose}
                accessibilityLabel={t('journalDetail.a11y.closeShareModal')}
              >
                <Text className="font-sans-medium text-[14px] text-ivory-muted"
                >
                  {t('journal.detail.share_modal.close')}
                </Text>
              </PressableScale>
            </View>
          </View>
        </Modal>

        {/* Notices land on the reading's page: on two facing pages, the right-hand one, clear of the fold. */}
        <View pointerEvents="box-none" style={spread ? { position: 'absolute', top: 0, bottom: 0, left: spread.spine, right: 0 } : StyleSheet.absoluteFill}>
          {savedConfirmationVisible && !opensOnSavedMoment ? (
            <Toast
              message={t('recording.save.confirmation')}
              mode="success"
              onHide={() => setSavedConfirmationVisible(false)}
              testID={TID.Text.RecordingSaveConfirmation}
            />
          ) : null}

          {favoriteError ? (
            <Toast
              message={favoriteError}
              mode="error"
              onHide={() => setFavoriteError(null)}
            />
          ) : null}
        </View>

        {/* The journal page's own edges, over everything that rests on it (each of two facing pages has its own). */}
        {!isEditing && !spreadOpen ? <JournalPageEdges /> : null}
        </View>
      </KeyboardAvoidingView>
    </View>
  );
});

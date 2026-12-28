import { markPerformance } from '@/shared/platform/performanceTrace';
import { RecordingDurationLabel } from '@/apps/dreamer/features/capture/ui/RecordingDurationLabel';
import { BOTTOM_NAV_HREFS, NoctaliaBottomNav } from '@/apps/dreamer/core/navigation/NoctaliaBottomNav';
import { NoctaliaScreenHeader } from '@/apps/dreamer/core/ui/NoctaliaScreenHeader';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { NightSkyBand } from '@/apps/dreamer/core/ui/NightSkyBand';
import { RecordingFooter } from '@/apps/dreamer/features/capture/ui/RecordingFooter';
import { DictationOffSheet, MicPermissionRationaleSheet } from '@/apps/dreamer/features/capture/ui/RecordingSheets';
import { RecordingInputModeSelect } from '@/apps/dreamer/features/capture/ui/RecordingInputModeSelect';
import { CaptureDraftEditor } from '@/apps/dreamer/features/capture/ui/CaptureDraftEditor';
import { parseCaptureEditableDraft, serializeCaptureEditableDraft, updateCaptureDraftSection, type CaptureEditableDraft } from '@/apps/dreamer/features/capture/draft/editableDraft';
import { CaptureReviewPanel } from '@/apps/dreamer/features/capture/ui/CaptureReviewPanel';
import { buildCaptureNarrative, decodeCaptureDraft, encodeCaptureDraft, encodeCaptureReview, type CaptureMemory, type CaptureReview } from '@/apps/dreamer/features/capture/draft/reviewDraft';
import { RecordingConversation } from '@/apps/dreamer/features/capture/ui/RecordingConversation';
import { DoorQuestionNote } from './ui/DoorQuestionNote';
import type { DoorAssociation } from '@/apps/dreamer/features/onboarding/doorQuestion';
import { useCaptureConversation } from '@/apps/dreamer/features/capture/conversation/useCaptureConversation';
import { useCaptureSave } from '@/apps/dreamer/features/capture/useCaptureSave';
import { useCaptureReviewPreparation } from '@/apps/dreamer/features/capture/useCaptureReviewPreparation';
import { useRecordingDraftScope } from '@/apps/dreamer/features/capture/draft/useRecordingDraftScope';
import { dreamFilmsAvailable } from '@/apps/dreamer/features/guides/films/availability';
import { getFilmCopy } from '@/apps/dreamer/features/guides/films/copy';
import { RecordingTextInput } from '@/apps/dreamer/features/capture/ui/RecordingTextInput';
import { RecordingDraftProgress } from '@/apps/dreamer/features/capture/ui/RecordingDraftProgress';
import { RecordingDraftHydrationNotice } from '@/apps/dreamer/features/capture/ui/RecordingDraftHydrationNotice';
import { RememberedDreamProfileChips } from '@/apps/dreamer/features/capture/ui/RememberedDreamProfileChips';
import { Toast } from '@/apps/dreamer/core/ui/Toast';
import { StandardBottomSheet } from '@/shared/ui/StandardBottomSheet';
import { DESKTOP_BREAKPOINT } from '@/shared/design/layout';
import { DREAM_TRANSCRIPT_MAX_CHARS, GUEST_DREAM_RECORDING_LIMIT } from '@/apps/dreamer/features/quota/limits';
import { getGuestRecordedDreamCount } from '@/apps/dreamer/features/quota/providers/GuestDreamCounter';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { WholeWindow, useContentWindow } from '@/shared/design/ContentWindowContext';
import { useSideColumnTabBar, useTabBarInSideColumn } from '@/apps/dreamer/core/navigation/SideColumnTabBarContext';
import { useDreamsData } from '@/apps/dreamer/features/journal/DreamsContext';
import { useAuth } from '@/shared/auth/AuthContext';
import { useLanguage } from '@/shared/i18n/LanguageContext';
import { useOnboarding } from '@/apps/dreamer/features/onboarding/OnboardingContext';
import { useKeyboardVisible } from '@/apps/dreamer/core/hooks/useKeyboardVisible';
import { useQuota } from '@/apps/dreamer/features/quota/useQuota';
import { getSavedAnalysisAction } from '@/apps/dreamer/features/quota/savedAnalysisAccess';
import { useQuickSettings } from '@/apps/dreamer/features/settings/QuickSettingsContext';
import { useTheme } from '@/shared/design/ThemeContext';
import { useRecordingDraftPersistence } from '@/apps/dreamer/features/capture/draft/useRecordingDraftPersistence';
import { useRecordingSession } from '@/apps/dreamer/core/speech/useRecordingSession';
import { useLocaleFormatting } from '@/apps/dreamer/core/hooks/useLocaleFormatting';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { blurActiveElement } from '@/shared/platform/accessibility';
import { attempt, whileHeld } from '@/shared/platform/attempt';
import {
  getRecordingDurationBucket,
  getTranscriptLengthBucket,
  trackProductEvent,
} from '@/shared/analytics/analytics';
import {
  buildDraftDream as buildDraftDreamPure,
  buildRememberedDream,
} from '@/apps/dreamer/core/dream/utils';
import { DreamPersistenceError } from '@/apps/dreamer/features/journal/storage/storageRead';
import { resolveDreamTarget } from '@/apps/dreamer/core/dream/identity';
import { getDreamThemeLabel, getDreamTypeLabel } from '@/apps/dreamer/core/dream/labels';
import { markDreamNamed } from '@/apps/dreamer/core/dream/naming';
import { markDreamStoryHandoff } from '@/apps/dreamer/features/journal/story/prologue';
import { shouldShowDreamLengthCounter } from '@/apps/dreamer/features/capture/dreamTextLimit';
import { classifyError, GuestDreamLimitError } from '@/shared/network/errors';
import { requestAiConsent } from '@/apps/dreamer/core/lib/aiConsent';
import { CaptureSaveValidationError } from '@/apps/dreamer/features/capture/save';
import { isPreparingReview } from '@/apps/dreamer/features/capture/reviewPreparation';
import {
  getInitialDreamCategorizationKey,
  isInitialDreamCategorizationPending,
  subscribeInitialDreamCategorization,
} from '@/apps/dreamer/features/capture/initialDreamCategorization';
import { getTranscriptionLocale } from '@/apps/dreamer/core/lib/locale';
import { createScopedLogger } from '@/shared/platform/logger';
import {
  parseRecordingRouteParams,
  resolveRecordingEntryIntent,
  type RecordingRouteParams,
} from '@/apps/dreamer/features/onboarding/state';
import {
  type RecordingCaptureIntent,
  resolveRememberedCaptureSource,
  type RememberedCaptureSource,
} from '@/apps/dreamer/features/capture/activation';
import {
  preserveVoiceModeAfterFailure,
  type VoiceCaptureFailure,
  type VoiceFallbackReason,
} from '@/apps/dreamer/features/capture/voiceMode';
import { useDictationAvailability } from '@/apps/dreamer/core/speech/useDictationAvailability';
import { buildJournalDetailHref, type JournalDetailNavigationOptions } from '@/apps/dreamer/features/journal/savedConfirmation';
import { isTranscriptSaveable } from '@/apps/dreamer/features/capture/draft/progress';
import {
  insertDictation,
  rebaseDictation,
  type DictationAnchor,
  type DictationInsertion,
  type TranscriptSelection,
} from '@/apps/dreamer/features/capture/draft/dictationInsertion';
import { TID } from '@/shared/platform/testIDs';
import type {
  DreamAnalysis,
  DreamApproximatePeriod,
  DreamStrongestFragment,
  RecordingDraftScope,
  RecordingInputModePreference,
  RememberedDreamKind,
} from '@/apps/dreamer/core/types';
import { playSignature } from '@/apps/dreamer/core/signatureSounds';
import { shouldRestartHandsFreeSpeech } from '@/apps/dreamer/core/speech/nativeRecognition';
import {
  getRecordingInputModePreference,
  getRecordingVoiceHintCompleted,
  saveRecordingVoiceHintCompleted,
  saveRecordingInputModePreference,
} from '@/apps/dreamer/core/preferences';
import { JournalHeaderShade } from '@/apps/dreamer/features/journal/ui/JournalPaintingEdge';
import { journalAppearance } from '@/apps/dreamer/features/journal/ui/journalAppearance';
import { JournalPaper } from '@/apps/dreamer/features/journal/ui/JournalPaper';
import { JournalSeparator } from '@/apps/dreamer/features/journal/ui/JournalSeparator';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  type LayoutChangeEvent,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  type TextInputInstance,
  View,
} from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SealMark } from '@/apps/dreamer/features/journal/story/sealMarks';
import { getCaptureStage, useCaptureMeasure } from '@/apps/dreamer/features/capture/ui/captureLayout';
import { DreamCaptureSeal } from '@/apps/dreamer/features/capture/ui/DreamCaptureSeal';
import { DREAM_STORY } from '@/apps/dreamer/features/journal/story/dreamStoryMotion';
import { HeaderScrollView, useHeaderScroll } from '@/shared/ui/headerStretch';

const log = createScopedLogger('[Recording]');

const trackedOnboardingRecordingDestinations = new Set<string>();

type CaptureIntent = RecordingCaptureIntent;

type RecordingScreenProps = { draftScope: RecordingDraftScope | null };

function RecordingScreen({ draftScope }: RecordingScreenProps) {
  // This screen's own scroll, published to its header painting and title.
  const onHeaderScroll = useHeaderScroll();
  const { dreams } = useDreamsData();
  const { user } = useAuth();

  const { colors, mode, ambience } = useTheme();
  const ink = journalAppearance(mode, ambience);
  const { language } = useLanguage();
  const { t } = useTranslation();
  const { formatDreamStamp, formatNumber } = useLocaleFormatting();
  const openQuickSettings = useQuickSettings();
  const {
    state: onboardingState,
    scope: onboardingScope,
    doorQuestion,
    transition: transitionOnboarding,
  } = useOnboarding();
  const insets = useSafeAreaInsets();
  // Android reports the keyboard in screen coordinates. In a window starting below
  // the status bar, only the part outside our own safe area is missing from layout.
  const keyboardOffset = Platform.OS === 'android' ? Math.max(0, (StatusBar.currentHeight ?? 0) - insets.top) : 0;
  const { width: viewportWidth, height: viewportHeight, fontScale } = useContentWindow();
  const measure = useCaptureMeasure();
  const recordingParams = useLocalSearchParams<RecordingRouteParams & { film?: string | string[] }>();
  const parsedRecordingParams = useMemo(
    () => parseRecordingRouteParams(recordingParams),
    [recordingParams]
  );
  const resolvedRecordingEntryIntent = useMemo(
    () => resolveRecordingEntryIntent(
      parsedRecordingParams,
      onboardingState.pendingRecordingIntent
    ),
    [onboardingState.pendingRecordingIntent, parsedRecordingParams]
  );

  const [transcript, setTranscript] = useState('');
  // The text of the last render, for the handlers: reading it here instead of the state, they
  // keep their identity while the dreamer types, and what they are passed to is not rendered again.
  // Written with the commit itself, so that a tap handled right after it reads that render's text.
  const transcriptRef = useRef('');
  useLayoutEffect(() => {
    transcriptRef.current = transcript;
  }, [transcript]);
  const [headerHeight, setHeaderHeight] = useState(0);
  const [editableCapture, setEditableCapture] = useState<CaptureEditableDraft | null>(null);
  const [captureReviewState, setCaptureReview] = useState<CaptureReview | null>(null);
  const captureReviewRef = useRef<CaptureReview | null>(null);
  const captureReview = useMemo(() => captureReviewState && captureReviewState.text === captureReviewState.source
    ? { ...captureReviewState, text: buildCaptureNarrative(captureReviewState.source) }
    : captureReviewState, [captureReviewState]);
  useEffect(() => { captureReviewRef.current = captureReview; }, [captureReview]);
  const [reviewExitStep, setReviewExitStep] = useState<'options' | 'confirm' | null>(null);
  const [isLeavingReview, setIsLeavingReview] = useState(false);
  const leavingReviewRef = useRef(false);
  const { state: reviewPreparation, prepare: prepareCaptureReview, cancel: cancelReviewPreparation,
    getSnapshot: getReviewPreparation } = useCaptureReviewPreparation(language);
  const isFormatting = isPreparingReview(reviewPreparation);
  // Handlers read the store, not the last render: a preparation may have started since.
  const isReviewPreparationPending = useCallback(() => isPreparingReview(getReviewPreparation()), [getReviewPreparation]);
  const [currentAnswer, setCurrentAnswer] = useState('');
  const [answerBase, setAnswerBase] = useState<string | null>(null);
  const answerInsertionRef = useRef<(DictationInsertion & { storyBase: string }) | null>(null);
  const { state: captureSaveState, save: saveCapture, reset: resetCaptureSave } = useCaptureSave();
  const draftDream = captureSaveState.dream;
  // A committed capture stays locked while the seal hands it to the journal.
  const isSaveLocked = captureSaveState.status === 'saving' || captureSaveState.status === 'saved';
  const [isRestartingCapture, setIsRestartingCapture] = useState(false);
  const [captureRestartCount, setCaptureRestartCount] = useState(0);
  const restartingCaptureRef = useRef(false);
  const discardDictationRef = useRef(false);
  const [isPreparingRecording, setIsPreparingRecording] = useState(false);
  const recordingTransitionRef = useRef(false);
  const baseTranscriptRef = useRef('');
  const transcriptSelectionRef = useRef<TranscriptSelection | undefined>(undefined);
  const [transcriptSelection, setTranscriptSelection] = useState<TranscriptSelection | undefined>();
  const dictationInsertionRef = useRef<DictationAnchor | null>(null);
  // A new dictation must not start before the stopping one has written its final words.
  const stopsInFlightRef = useRef(0);
  const dictationIntentRef = useRef<'idle' | 'listening' | 'paused'>('idle');
  const [dictationIntent, setDictationIntent] = useState<'idle' | 'listening' | 'paused'>('idle');
  const [isHandsFreeRestarting, setIsHandsFreeRestarting] = useState(false);
  const handsFreeRestartGenerationRef = useRef(0);
  const handsFreeRestartInFlightRef = useRef(false);
  const consecutiveEmptyHandsFreeRestartsRef = useRef(0);
  const [captureIntent, setCaptureIntent] = useState<CaptureIntent>('fresh');
  const [rememberedCaptureSource, setRememberedCaptureSource] =
    useState<RememberedCaptureSource>('journal');
  const [rememberedKind, setRememberedKind] = useState<RememberedDreamKind | undefined>();
  const [rememberedApproximatePeriod, setRememberedApproximatePeriod] =
    useState<DreamApproximatePeriod | undefined>();
  const [rememberedStrongestFragment, setRememberedStrongestFragment] =
    useState<DreamStrongestFragment | undefined>();
  const [showRememberedDetailsSheet, setShowRememberedDetailsSheet] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const memory = useMemo(() => captureIntent === 'remembered' ? {
    createdFrom: rememberedCaptureSource,
    rememberedKind,
    approximatePeriod: rememberedApproximatePeriod,
    strongestFragment: rememberedStrongestFragment,
  } : undefined, [captureIntent, rememberedCaptureSource, rememberedKind, rememberedApproximatePeriod, rememberedStrongestFragment]);
  const handleRestoreDraft = useCallback((savedValue: string) => {
    const { transcript: savedTranscript, review, memory: restored } = decodeCaptureDraft(savedValue);
    if (restored) {
      setCaptureIntent('remembered');
      setRememberedCaptureSource(resolveRememberedCaptureSource(restored.createdFrom));
      setRememberedKind(restored.rememberedKind);
      setRememberedApproximatePeriod(restored.approximatePeriod);
      setRememberedStrongestFragment(restored.strongestFragment);
    } else {
      // A route may have selected memory mode before storage finished loading.
      // An existing ordinary draft keeps its own intent, including on the next edit.
      setCaptureIntent('fresh');
      setRememberedKind(undefined);
      setRememberedApproximatePeriod(undefined);
      setRememberedStrongestFragment(undefined);
    }
    captureReviewRef.current = review;
    setCaptureReview(review);
    setTranscript(savedTranscript);
    answerInsertionRef.current = null;
    setAnswerBase(null);
    setCurrentAnswer(review?.pendingAnswer ?? '');
    baseTranscriptRef.current = savedTranscript;
    dictationInsertionRef.current = null;
    transcriptSelectionRef.current = undefined;
    setTranscriptSelection(undefined);
  }, []);
  const draftContent = useMemo(
    () => captureReview ? encodeCaptureReview(captureReview) : transcript,
    [captureReview, transcript]
  );
  const persistedDraftValue = useMemo(() => encodeCaptureDraft(draftContent, memory), [draftContent, memory]);
  const { noteInput: noteDraft, flushPending, persistBeforeExit, clearAfterSuccessfulSave, isHydrated, hydrationStatus, retryHydration } = useRecordingDraftPersistence({
    transcript: persistedDraftValue,
    onRestore: handleRestoreDraft,
    scope: draftScope,
  });
  // Event writes and lifecycle flushes must carry the same details as render-driven saves.
  const noteInput = useCallback((value: string) => noteDraft(encodeCaptureDraft(value, memory)), [noteDraft, memory]);
  // The guided questions need the AI: ask for consent when the first one is due, not before.
  const requestCaptureConsent = useCallback(() => requestAiConsent(t), [t]);
  const conversation = useCaptureConversation({ language, t, scope: onboardingScope, requestConsent: requestCaptureConsent });
  const { ask: askCaptureQuestion, discard: discardConversation, forgetSaved: forgetSavedQuestion, cancel: cancelConversation, invalidateSource: invalidateCaptureSource } = conversation;
  // Freeze the question when an answer begins. Persist the pair as editable text
  // so draft restoration and analysis retain context without another AI request.
  const getAnswerInsertion = useCallback(() => {
    if (answerInsertionRef.current) return answerInsertionRef.current;
    const storyBase = baseTranscriptRef.current;
    const question = storyBase.trim()
      ? conversation.question ?? t('dream_recall.question.what_else')
      : null;
    const base = question
      ? `${storyBase}\n\n${t('recording.conversation.question_label')} ${question}\n${t('recording.conversation.answer_label')} `
      : storyBase;
    const insertion = { base, storyBase, selection: { start: base.length, end: base.length } };
    answerInsertionRef.current = insertion;
    setAnswerBase(storyBase);
    return insertion;
  }, [conversation.question, t]);
  const captureMicrophoneMutedRef = useRef(false);
  const hasAutoStoppedRecordingRef = useRef(false);
  const [showMicRationaleSheet, setShowMicRationaleSheet] = useState(false);
  const [showDictationOffSheet, setShowDictationOffSheet] = useState(false);
  const hasSeenMicRationaleRef = useRef(false);
  const recordingStartedAtRef = useRef<number | null>(null);
  const [voiceFallbackReason, setVoiceFallbackReason] = useState<VoiceFallbackReason>(null);
  const [isVoiceFallbackToastVisible, setIsVoiceFallbackToastVisible] = useState(false);
  const [recordingVoiceHintLoadedScope, setRecordingVoiceHintLoadedScope] =
    useState<string | null>(null);
  const [recordingVoiceHintDismissed, setRecordingVoiceHintDismissed] = useState(false);
  const recordingVoiceHintCompletedRef = useRef(false);
  const [inputMode, setInputMode] = useState<RecordingInputModePreference>('text');
  const keyboardVisible = useKeyboardVisible();
  const [footerHeight, setFooterHeight] = useState(0);
  const [bottomNavHeight, setBottomNavHeight] = useState(0);
  const [scrollViewportHeight, setScrollViewportHeight] = useState(0);
  const [draftProgressHeight, setDraftProgressHeight] = useState(0);
  const [appliedRouteEntries, setAppliedRouteEntries] = useState<ReadonlySet<string>>(() => new Set());
  const [appliedEntry, setAppliedEntry] = useState<{
    intent: NonNullable<typeof resolvedRecordingEntryIntent>; clearParams: boolean;
    film?: 'memory' | 'patterns';
  } | null>(null);
  const [doorNote, setDoorNote] = useState<{ entryId: string; association: DoorAssociation; folded: boolean }>();
  const toggleDoorNote = useCallback(() => {
    setDoorNote(current => current && { ...current, folded: !current.folded });
  }, []);
  useLayoutEffect(() => {
    if (!appliedEntry || !isHydrated) return;
    const association = doorQuestion?.take(onboardingScope, appliedEntry.intent);
    // A restored draft already belongs to a different story.
    if (association && !transcriptRef.current.trim()) {
      setDoorNote({ entryId: appliedEntry.intent.entryId, association, folded: false });
    }
  }, [appliedEntry, doorQuestion, isHydrated, onboardingScope]);
  const activePostSaveRef = useRef<'confirm_analysis' | 'journal_first' | null>(null);
  const captureStartedTrackedRef = useRef(false);
  const restoredPendingIntentRef = useRef<string | null>(null);
  const initialRouteModeRef = useRef(parsedRecordingParams.mode);
  const preferenceScopeRef = useRef(onboardingScope);

  useEffect(() => {
    const isExplicitOnboardingDestination = resolvedRecordingEntryIntent?.source === 'onboarding';
    const isSkipDestination = onboardingState.completionReason === 'skip';
    if (!isExplicitOnboardingDestination && !isSkipDestination) return;
    if (
      resolvedRecordingEntryIntent
      && appliedRouteEntries.has(resolvedRecordingEntryIntent.entryId)
      && appliedEntry?.intent.entryId !== resolvedRecordingEntryIntent.entryId
    ) return;

    const path = isExplicitOnboardingDestination
      ? resolvedRecordingEntryIntent?.postSave === 'journal_first' ? 'memory' : 'analyze'
      : 'skip';
    const key = isExplicitOnboardingDestination
      ? `entry:${resolvedRecordingEntryIntent?.entryId ?? onboardingState.completedAt ?? path}`
      : `skip:${onboardingState.completedAt ?? 'session'}`;
    if (trackedOnboardingRecordingDestinations.has(key)) return;

    trackedOnboardingRecordingDestinations.add(key);
    void trackProductEvent('onboarding_destination_viewed', {
      destination: 'recording',
      path,
    });
  }, [
    appliedEntry,
    appliedRouteEntries,
    onboardingState.completedAt,
    onboardingState.completionReason,
    resolvedRecordingEntryIntent,
  ]);

  const persistInputModePreference = useCallback((preference: RecordingInputModePreference) => {
    saveRecordingInputModePreference(preference, onboardingScope).catch((error) => {
      if (__DEV__) {
        console.warn('[Recording] Failed to save input mode preference', error);
      }
    });
  }, [onboardingScope]);

  useEffect(() => {
    let isActive = true;
    const scopeChanged = preferenceScopeRef.current !== onboardingScope;
    preferenceScopeRef.current = onboardingScope;
    if (scopeChanged || parsedRecordingParams.mode) {
      initialRouteModeRef.current = parsedRecordingParams.mode;
    }

    getRecordingInputModePreference(onboardingScope)
      .then((preference) => {
        if (isActive) {
          setInputMode(initialRouteModeRef.current ?? preference ?? 'text');
        }
      })
      .catch((error) => {
        if (__DEV__) {
          console.warn('[Recording] Failed to load input mode preference', error);
        }
      });

    return () => {
      isActive = false;
    };
  }, [onboardingScope, parsedRecordingParams.mode]);

  useEffect(() => {
    let isActive = true;
    recordingVoiceHintCompletedRef.current = false;

    getRecordingVoiceHintCompleted(onboardingScope)
      .then((completed) => {
        if (!isActive || recordingVoiceHintCompletedRef.current) {
          return;
        }
        recordingVoiceHintCompletedRef.current = completed;
        setRecordingVoiceHintDismissed(completed);
        setRecordingVoiceHintLoadedScope(onboardingScope);
      })
      .catch((error) => {
        if (__DEV__) {
          console.warn('[Recording] Failed to load voice hint preference', error);
        }
        if (isActive) {
          setRecordingVoiceHintLoadedScope(onboardingScope);
        }
      });

    return () => {
      isActive = false;
    };
  }, [onboardingScope]);

  const trimmedTranscript = useMemo(() => transcript.trim(), [transcript]);
  // Only an empty, restored editor can show the prompt. It never becomes draft content.
  const film = appliedEntry?.film;
  const filmHint = film && isHydrated && !transcript && captureIntent === 'fresh'
    ? getFilmCopy(language).captureHints[film]
    : undefined;
  const interactionDisabled = isSaveLocked || isFormatting || isLeavingReview || isRestartingCapture || !isHydrated;
  const isCompactLandscape = viewportWidth > viewportHeight && viewportHeight < 600;
  const hasSaveableContent = useMemo(() => isTranscriptSaveable(captureReview?.text ??
    (editableCapture ?? parseCaptureEditableDraft(transcript)).sections.map(section => section.text).join('\n')),
    [captureReview, editableCapture, transcript]);
  const isSaveDisabled = !hasSaveableContent || interactionDisabled;
  const textInputRef = useRef<TextInputInstance | null>(null);
  const scrollViewRef = useRef<React.ElementRef<typeof ScrollView> | null>(null);
  const lastInputSourceRef = useRef<RecordingInputModePreference>('text');
  // For the collection: whether this capture recognized speech.
  const voicedCaptureRef = useRef(false);
  const transcriptionLocale = useMemo(() => getTranscriptionLocale(language), [language]);

  const switchToTextWhenVoiceUnavailable = useCallback(() => {
    setVoiceFallbackReason('voice_unsupported');
    setInputMode('text');
  }, []);
  const isVoiceSupported = useDictationAvailability(transcriptionLocale, switchToTextWhenVoiceUnavailable);

  const handleTranscriptChange = useCallback(
    (text: string) => {
      if (!isHydrated || noteInput(text) !== true) return;
      // A draft emptied by hand has ended too: its saved question must not outlive it.
      if (!text.trim()) forgetSavedQuestion();
      lastInputSourceRef.current = 'text';
      if (!captureStartedTrackedRef.current && text.trim().length > 0) {
        captureStartedTrackedRef.current = true;
        void trackProductEvent('dream_capture_started', {
          input_mode: 'text',
          capture_context: captureIntent,
        });
      }
      answerInsertionRef.current = null;
      setAnswerBase(null);
      setCurrentAnswer('');
      setTranscript(text);
      baseTranscriptRef.current = text;
      dictationInsertionRef.current = dictationInsertionRef.current && rebaseDictation(dictationInsertionRef.current, text);
      transcriptSelectionRef.current = undefined;
      setTranscriptSelection(undefined);
    },
    [captureIntent, forgetSavedQuestion, isHydrated, noteInput]
  );

  const handleTranscriptSelectionChange = useCallback((event: { nativeEvent: { selection: TranscriptSelection } }) => {
    transcriptSelectionRef.current = event.nativeEvent.selection;
    setTranscriptSelection(event.nativeEvent.selection);
  }, []);

  const noteReviewAnswer = useCallback((answer: string): boolean => {
    const review = captureReviewRef.current;
    if (!review) return false;
    const next = { ...review, pendingAnswer: answer };
    if (!noteInput(encodeCaptureReview(next))) return false;
    captureReviewRef.current = next;
    setCaptureReview(next);
    setCurrentAnswer(answer);
    return true;
  }, [noteInput]);

  const applyDictationTranscript = useCallback((speech: string): boolean => {
    if (!isHydrated || discardDictationRef.current || restartingCaptureRef.current || getReviewPreparation().status === 'formatting' || !speech.trim()) return false;
    const review = captureReviewRef.current;
    if (review) {
      const answer = review.pendingAnswer ?? '';
      const insertion = dictationInsertionRef.current ?? { base: answer, selection: { start: answer.length, end: answer.length } };
      const result = insertDictation(insertion, speech);
      dictationInsertionRef.current = insertion;
      const applied = noteReviewAnswer(result.text);
      if (applied) voicedCaptureRef.current = true;
      return applied;
    }
    const base = baseTranscriptRef.current;
    const insertion = dictationInsertionRef.current ?? {
      base,
      selection: transcriptSelectionRef.current ?? { start: base.length, end: base.length },
    };
    const result = insertDictation(insertion, speech);
    if (noteInput(result.text) !== true) return false;
    dictationInsertionRef.current = { ...insertion, speech };
    baseTranscriptRef.current = result.text;
    transcriptSelectionRef.current = result.selection;
    setTranscriptSelection(result.selection);
    setTranscript(result.text);
    if (answerInsertionRef.current) {
      setCurrentAnswer(result.text.slice(answerInsertionRef.current.base.length).trimStart());
    }
    voicedCaptureRef.current = true;
    return true;
  }, [getReviewPreparation, isHydrated, noteInput, noteReviewAnswer]);

  const stopRecordingFromNativeEndRef = useRef<(() => void) | null>(null);

  const openDictationOffSheet = useCallback(() => setShowDictationOffSheet(true), []);
  // The Dictation sheet stays up through a retry and closes once listening has begun.
  const closeDictationOffSheet = useCallback(() => setShowDictationOffSheet(false), []);

  const recordingSession = useRecordingSession({
    transcriptionLocale,
    t,
    onDictationOff: openDictationOffSheet,
    onListeningStart: closeDictationOffSheet,
    waitForListening: true,
    onNativeEnd: () => {
      stopRecordingFromNativeEndRef.current?.();
    },
    onPartialTranscript: (text) => {
      if (applyDictationTranscript(text)) {
        consecutiveEmptyHandsFreeRestartsRef.current = 0;
      }
    },
  });

  const {
    isRecording,
    isSpeechListening,
    speechInput,
    isRecordingRef,
    recordingPermissionState,
    startRecording: startSessionRecording,
    stopRecording: stopSessionRecording,
    forceStopRecording,
  } = recordingSession;

  useEffect(() => {
    return () => {
      dictationIntentRef.current = 'idle';
      handsFreeRestartGenerationRef.current += 1;
      handsFreeRestartInFlightRef.current = false;
      baseTranscriptRef.current = '';
      dictationInsertionRef.current = null;
      transcriptSelectionRef.current = undefined;
      void forceStopRecording('unmount');
      blurActiveElement();
    };
  }, [forceStopRecording]);

  useFocusEffect(
    useCallback(() => {
      return () => {
        dictationIntentRef.current = 'idle';
        handsFreeRestartGenerationRef.current += 1;
        handsFreeRestartInFlightRef.current = false;
        void forceStopRecording('blur');
        blurActiveElement();
        // On native the editor stays first responder of this hidden screen, and iOS
        // gives it the keyboard back as soon as the capture is shown again.
        Keyboard.dismiss();
      };
    }, [forceStopRecording])
  );

  const buildDraftDream = useCallback(
    (text: string): DreamAnalysis => {
      if (captureIntent === 'remembered') {
        return buildRememberedDream(text, {
          defaultTitle: t('recording.remembered.default_title'),
          rememberedKind: rememberedKind ?? 'old',
          approximatePeriod: rememberedApproximatePeriod,
          strongestFragment: rememberedStrongestFragment,
          createdFrom: rememberedCaptureSource,
        });
      }

      return buildDraftDreamPure(text, {
        defaultTitle: t('recording.draft.default_title'),
      });
    },
    [
      captureIntent,
      rememberedApproximatePeriod,
      rememberedCaptureSource,
      rememberedKind,
      rememberedStrongestFragment,
      t,
    ]
  );

  const resetComposer = useCallback(() => {
    setDoorNote(undefined);
    captureReviewRef.current = null;
    setCaptureReview(null);
    setReviewExitStep(null);
    setEditableCapture(null);
    cancelReviewPreparation();
    // Every caller ends the draft (cleared, saved or discarded), so its saved question goes too.
    discardConversation();
    captureMicrophoneMutedRef.current = false;
    answerInsertionRef.current = null;
    setAnswerBase(null);
    setCurrentAnswer('');
    setTranscript('');
    setVoiceFallbackReason(null);
    setCaptureIntent('fresh');
    setShowRememberedDetailsSheet(false);
    setConfirmClear(false);
    setRememberedCaptureSource('journal');
    setRememberedKind(undefined);
    setRememberedApproximatePeriod(undefined);
    setRememberedStrongestFragment(undefined);
    baseTranscriptRef.current = '';
    dictationInsertionRef.current = null;
    transcriptSelectionRef.current = undefined;
    setTranscriptSelection(undefined);
    captureStartedTrackedRef.current = false;
    voicedCaptureRef.current = false;
  }, [cancelReviewPreparation, discardConversation]);

  const navigateToSavedDream = useCallback((
    dream: DreamAnalysis,
    options?: JournalDetailNavigationOptions
  ) => {
    router.replace(buildJournalDetailHref(dream, options));
  }, []);

  // Prologue of the dream story: the journal turns to a fresh page, where the saved dream
  // is named by its pre-analysis, then opens onto its page. The veil is lifted only once
  // the next page covers this one, so the emptied composer is never glimpsed during the
  // transition.
  const reducedMotion = useReducedMotion();
  // The journal only asks whether to read a dream now when it can be read now. A guest's
  // first reading is not asked for: it is the demonstration, read and illustrated at once.
  const { tier: quotaTier, loading: quotaLoading, error: quotaError, quotaStatus, usage: quotaUsage } = useQuota();
  const savedAnalysisAction = getSavedAnalysisAction({
    tier: quotaTier, loading: quotaLoading, error: quotaError, status: quotaStatus,
  });
  const readingOffered = savedAnalysisAction === 'analyze';
  const firstGuestReading = !user && quotaTier === 'guest' && dreams.length === 0
    && (savedAnalysisAction === 'checking' || savedAnalysisAction === 'check'
      || (readingOffered && (quotaStatus?.guestFirstDreamBonusAvailable ?? (quotaUsage?.analysis?.used === 0))));
  // An empty journal can follow a deletion. Check the lifetime count before naming
  // the action, then check it again on save in case another session saved first.
  const [guestHasRecorded, setGuestHasRecorded] = useState(false);
  useEffect(() => {
    if (!firstGuestReading) return;
    let active = true;
    void getGuestRecordedDreamCount(0).then(count => {
      if (active) setGuestHasRecorded(count > 0);
    }, () => { /* Keep the possible reading visible until save can check again. */ });
    return () => { active = false; };
  }, [firstGuestReading]);
  /** The dream being sealed until its page takes over, null otherwise. */
  const [sealing, setSealing] = useState<{
    /** Its pre-analysis's key, as the save registered it. */
    identity: string;
    /** The dream itself, still found once synchronization gives it its remote id. */
    target: Pick<DreamAnalysis, 'id' | 'remoteId' | 'clientRequestId'>;
    /** Its first words, which name it if the pre-analysis does not in time. */
    provisionalName: string;
    /** The journal held a dream before this one. */
    previousPage: boolean;
    /** Its date and time, as its page shows them under its name. */
    date: string;
    /** A new dream, written without help: the journal asks whether to read it now. */
    askReading: boolean;
    /** A guest's first dream: it is read at once, unasked. */
    readAtOnce: boolean;
    open: (read: boolean) => void;
  } | null>(null);
  const sealTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sealHandoffCleanupRef = useRef<(() => void) | null>(null);
  useEffect(() => () => {
    if (sealTimerRef.current) clearTimeout(sealTimerRef.current);
    sealHandoffCleanupRef.current?.();
  }, []);
  // The seal is a guarded transition: hardware Back cannot pop the capture before the
  // saved dream opens. The guard ends as the next page takes focus.
  useFocusEffect(useCallback(() => {
    if (!sealing) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => subscription.remove();
  }, [sealing]));
  // The name the seal writes: the pre-analysis's once it has categorized the dream, or the
  // first words once it has ended without doing so (a moment after, as its result reaches
  // the journal just behind its end).
  const sealedDream = useMemo(
    () => (sealing ? resolveDreamTarget(dreams, sealing.target) : undefined),
    [dreams, sealing]
  );
  const [preAnalysisOver, setPreAnalysisOver] = useState(false);
  useEffect(() => {
    if (!sealing) return;
    let settling: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      if (settling || isInitialDreamCategorizationPending(sealing.identity)) return;
      settling = setTimeout(() => setPreAnalysisOver(true), 200);
    };
    const unsubscribe = subscribeInitialDreamCategorization(check);
    check();
    return () => {
      unsubscribe();
      if (settling) clearTimeout(settling);
    };
  }, [sealing]);
  const sealName = sealedDream?.theme ? sealedDream.title : preAnalysisOver ? sealing?.provisionalName ?? null : null;
  // What the same pre-analysis classed the dream as, which the seal strikes while its name is written.
  const sealMark = useMemo<SealMark | null>(() => (sealedDream?.theme ? {
    theme: sealedDream.theme,
    legend: [
      getDreamTypeLabel(sealedDream.dreamType, t) ?? sealedDream.dreamType,
      getDreamThemeLabel(sealedDream.theme, t) ?? sealedDream.theme,
    ].filter(Boolean).join(' · '),
  } : null), [sealedDream, t]);
  const sealWrote = useRef<{ title: string; provisional: boolean; mark?: SealMark } | undefined>(undefined);
  const sealNamed = useCallback((title: string, provisional: boolean, mark: SealMark | null) => {
    if (!sealing) return;
    sealWrote.current = { title, provisional, ...(mark ? { mark } : null) };
    markDreamNamed(sealing.target, provisional);
  }, [sealing]);
  const sealOpened = useCallback((read: boolean) => {
    if (!sealing) return;
    // The seal ends on the saved moment's window and the name in its place: the page takes them over as they are.
    sealHandoffCleanupRef.current?.();
    sealHandoffCleanupRef.current = markDreamStoryHandoff(sealing.target, sealWrote.current, Date.now(), () => {
      if (sealTimerRef.current) clearTimeout(sealTimerRef.current);
      sealTimerRef.current = null;
      sealHandoffCleanupRef.current = null;
      setSealing(null);
    });
    sealing.open(read || sealing.readAtOnce);
    sealTimerRef.current = setTimeout(() => {
      sealTimerRef.current = null;
      sealHandoffCleanupRef.current?.();
      sealHandoffCleanupRef.current = null;
      setSealing(null);
    }, DREAM_STORY.prologueVeilHold);
  }, [sealing]);

  useEffect(() => {
    const pending = onboardingState.pendingRecordingIntent;
    if (
      isSaveLocked
      || !pending?.savedDreamId
      || pending.phase === 'capture'
      || restoredPendingIntentRef.current === pending.entryId
    ) {
      return;
    }

    const savedDream = dreams.find((dream) => dream.id === pending.savedDreamId);
    if (!savedDream) return;
    restoredPendingIntentRef.current = pending.entryId;
    // The capture seal asks about the reading and opens the page; a dream already read
    // leaves nothing to confirm, so the step ends here instead of sending the reader back.
    // A reading still on its way or failed reopens its page, which follows or retries it.
    if (savedDream.isAnalyzed || savedDream.analysisStatus === 'done') {
      void transitionOnboarding({ type: 'CLEAR_PENDING_INTENT' }).catch(() => {});
      return;
    }
    // Opened as it is, not as a dream just saved: that arrival belongs to the capture seal.
    navigateToSavedDream(savedDream);
  }, [dreams, isSaveLocked, navigateToSavedDream, onboardingState.pendingRecordingIntent, transitionOnboarding]);

  const handleVoiceCaptureFailure = useCallback((failure: VoiceCaptureFailure) => {
    setVoiceFallbackReason(failure);
    if (inputMode !== 'voice') {
      return;
    }

    const outcome = preserveVoiceModeAfterFailure(failure);
    setInputMode(outcome.inputMode);
    persistInputModePreference(outcome.preferenceToPersist);
  }, [inputMode, persistInputModePreference]);

  const setDictationIntentState = useCallback((next: 'idle' | 'listening' | 'paused') => {
    dictationIntentRef.current = next;
    setDictationIntent(next);
  }, []);

  const cancelHandsFreeRestart = useCallback(() => {
    handsFreeRestartGenerationRef.current += 1;
    handsFreeRestartInFlightRef.current = false;
    setIsHandsFreeRestarting(false);
  }, []);

  const speechPlatform = (
    Platform.OS === 'android' ? 'android' : Platform.OS === 'ios' ? 'ios' : 'web'
  ) as 'android' | 'ios' | 'web';

  const applyStoppedTranscript = applyDictationTranscript;

  const stopRecording = useCallback(async (options?: {
    silent?: boolean;
    reason?: 'pause' | 'stop' | 'background';
  }) => {
    const silent = options?.silent ?? false;
    const reason = options?.reason ?? 'stop';
    cancelHandsFreeRestart();
    setDictationIntentState(reason === 'pause' ? 'paused' : 'idle');
    stopsInFlightRef.current += 1;
    await attempt(async () => {
      setIsPreparingRecording(false);
      const result = await stopSessionRecording();
      const transcriptText = result.transcript?.trim() ?? '';

      if (applyStoppedTranscript(transcriptText)) {
        consecutiveEmptyHandsFreeRestartsRef.current = 0;
        // The words are kept, but nothing listens any more: say so.
        if (result.interrupted && !silent && reason === 'stop') handleVoiceCaptureFailure('interrupted');
        return;
      }

      const startedAt = recordingStartedAtRef.current;
      recordingStartedAtRef.current = null;
      // The session already told the user why speech stopped (iOS Dictation off or speech
      // recognition refused). It ends listening even when the stop came from the system.
      if (result.error === 'dictation_off' || result.error === 'permission_denied') {
        setDictationIntentState('idle');
        handleVoiceCaptureFailure(result.error === 'dictation_off' ? 'stt_unavailable' : 'permission_denied');
        return;
      }
      // A quick tap to cancel stays quiet. After dictating, explain the empty field
      // even when the user ends the session before iOS reports no speech.
      if (
        speechPlatform === 'ios' && reason === 'pause' && result.error === 'no_speech'
        && startedAt !== null && Date.now() - startedAt >= 3_000
      ) {
        handleVoiceCaptureFailure('no_speech');
        return;
      }
      if (silent || reason === 'pause' || reason === 'background') {
        return;
      }
      if (result.error === 'rate_limited') {
        Alert.alert(t('common.error_title'), t('error.rate_limit'));
        return;
      }
      if (result.error === 'stt_unavailable') {
        handleVoiceCaptureFailure('stt_unavailable');
        return;
      }
      if (result.error === 'language_pack_missing' || result.error === 'interrupted') {
        handleVoiceCaptureFailure(result.error);
        return;
      }
      if (result.error && result.error !== 'no_speech') {
        Alert.alert(t('recording.alert.transcription_failed.title'), result.error);
        return;
      }
      handleVoiceCaptureFailure('no_speech');
    }, {
      catch: (err) => {
        log.error('Failed to stop recording:', err);
        Alert.alert(t('common.error_title'), t('recording.alert.stop_failed'));
      },
      finally: () => {
        stopsInFlightRef.current -= 1;
        hasAutoStoppedRecordingRef.current = false;
        if (inputMode === 'voice' && reason === 'pause') void askCaptureQuestion(baseTranscriptRef.current);
      },
    });
  }, [
    askCaptureQuestion,
    inputMode,
    applyStoppedTranscript,
    cancelHandsFreeRestart,
    handleVoiceCaptureFailure,
    setDictationIntentState,
    speechPlatform,
    stopSessionRecording,
    t,
  ]);

  const handleClearTranscript = useCallback(async () => {
    if (!isHydrated || isSaveLocked || restartingCaptureRef.current) return;
    restartingCaptureRef.current = true;
    discardDictationRef.current = true;
    setIsRestartingCapture(true);
    await attempt(async () => {
      await stopRecording({ silent: true, reason: 'stop' });
      if (!await persistBeforeExit('')) {
        discardDictationRef.current = false;
        setConfirmClear(false);
        Alert.alert(t('common.error_title'), t('recording.review.exit_error'));
        return;
      }
      // Starting over keeps the dreamer in the mode they were telling it in.
      resetCaptureSave();
      resetComposer();
      setCaptureRestartCount(count => count + 1);
      Keyboard.dismiss();
    }, {
      finally: () => {
        restartingCaptureRef.current = false;
        setIsRestartingCapture(false);
      },
    });
  }, [isHydrated, isSaveLocked, persistBeforeExit, resetCaptureSave, resetComposer, stopRecording, t]);

  const handleRestartCapture = useCallback(() => {
    if (!isHydrated || isSaveLocked || restartingCaptureRef.current) return;
    Alert.alert(
      t('recording.conversation.restart_title'),
      t('recording.conversation.restart_message'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('recording.conversation.restart'), style: 'destructive',
          onPress: handleClearTranscript,
        },
      ]
    );
  }, [handleClearTranscript, isHydrated, isSaveLocked, t]);

  const startRecording = useCallback(async (options?: { preserveDraft?: boolean; restartGeneration?: number }) => {
    if (!isHydrated || restartingCaptureRef.current || stopsInFlightRef.current > 0) return false;
    discardDictationRef.current = false;
    captureMicrophoneMutedRef.current = false;
    const previousIntent = dictationIntentRef.current;
    return attempt(async () => {
      setIsPreparingRecording(true);
      setVoiceFallbackReason(null);
      if (!options?.preserveDraft) {
        baseTranscriptRef.current = transcriptRef.current || baseTranscriptRef.current;
        consecutiveEmptyHandsFreeRestartsRef.current = 0;
      }

      const readyReview = captureReviewRef.current;
      let sourceTranscript = readyReview ? readyReview.pendingAnswer ?? '' : baseTranscriptRef.current || transcriptRef.current;
      if (inputMode === 'voice' && !readyReview) {
        const answerInsertion = getAnswerInsertion();
        // An unanswered question is only persisted once words are entered.
        if (sourceTranscript === answerInsertion.storyBase) sourceTranscript = answerInsertion.base;
        transcriptSelectionRef.current = { start: sourceTranscript.length, end: sourceTranscript.length };
      }
      dictationInsertionRef.current = {
        base: sourceTranscript,
        selection: readyReview ? { start: sourceTranscript.length, end: sourceTranscript.length } : transcriptSelectionRef.current ?? {
          start: sourceTranscript.length,
          end: sourceTranscript.length,
        },
      };
      const response = await startSessionRecording(sourceTranscript);
      if (response.error === 'cancelled') return false;
      if (response.success) {
        // A pause or stop that landed while a hands-free restart was starting keeps its word;
        // the restart closes the session it opened.
        if (options?.restartGeneration !== undefined && options.restartGeneration !== handsFreeRestartGenerationRef.current) {
          return true;
        }
        // Permission dialogs can take focus away from the editor. Restore it
        // after startup without moving the user's selected insertion point.
        if (inputMode === 'text' && !options?.preserveDraft) {
          textInputRef.current?.focus();
        }
        setDictationIntentState('listening');
        lastInputSourceRef.current = 'voice';
        if (!captureStartedTrackedRef.current) {
          captureStartedTrackedRef.current = true;
          void trackProductEvent('dream_capture_started', {
            input_mode: 'voice',
            capture_context: captureIntent,
          });
        }
        if (!recordingStartedAtRef.current) {
          recordingStartedAtRef.current = Date.now();
        }
        void trackProductEvent('recording_started', {
          input_mode: 'voice',
          language,
          speech_available: true,
          offline_model_state: 'unknown',
        });
        return true;
      }
      recordingStartedAtRef.current = null;
      setDictationIntentState(previousIntent === 'paused' ? 'paused' : 'idle');
      if (response.error === 'offline_model_not_ready') {
        return false;
      }
      if (response.error === 'dictation_off') {
        // The session has already opened the iOS Dictation sheet.
        handleVoiceCaptureFailure('stt_unavailable');
        return false;
      }
      if (
        response.error === 'permission_denied' ||
        response.error === 'stt_unavailable' ||
        response.error === 'language_pack_missing' ||
        response.error === 'interrupted'
      ) {
        handleVoiceCaptureFailure(response.error);
        if (response.error === 'stt_unavailable' && process.env.EXPO_OS === 'ios') {
          Alert.alert(
            t('recording.alert.stt_unavailable.title'),
            t('recording.alert.stt_unavailable.message')
          );
        }
        return false;
      }
      handleVoiceCaptureFailure('start_failed');
      Alert.alert(t('common.error_title'), t('recording.alert.start_failed'));
      return false;
    }, { finally: () => setIsPreparingRecording(false) });
  }, [captureIntent, getAnswerInsertion, handleVoiceCaptureFailure, inputMode, isHydrated, language, setDictationIntentState, startSessionRecording, t]);

  const handleUnexpectedNativeEnd = useCallback(async () => {
    // A user pause already cleared the listening intent. Do not stop a second time.
    if (speechPlatform === 'ios') {
      if (dictationIntentRef.current !== 'listening') return;
      if (inputMode === 'voice') captureMicrophoneMutedRef.current = true;
      await stopRecording({ reason: 'stop' });
      return;
    }
    if (inputMode === 'voice') {
      if (dictationIntentRef.current !== 'listening') return;
      captureMicrophoneMutedRef.current = true;
      await stopRecording({ silent: true, reason: 'stop' });
      return;
    }
    const canRestart = shouldRestartHandsFreeSpeech({
      platform: speechPlatform,
      dictationIntent: dictationIntentRef.current,
      stopRequested: false,
      restartInFlight: handsFreeRestartInFlightRef.current,
      consecutiveEmptyRestarts: consecutiveEmptyHandsFreeRestartsRef.current,
    });
    if (!canRestart) {
      if (handsFreeRestartInFlightRef.current || dictationIntentRef.current !== 'listening') {
        return;
      }
      await stopRecording({ silent: true, reason: 'pause' });
      return;
    }

    const generation = ++handsFreeRestartGenerationRef.current;
    handsFreeRestartInFlightRef.current = true;
    setIsHandsFreeRestarting(true);
    await attempt(async () => {
      setIsPreparingRecording(false);
      const result = await stopSessionRecording();
      if (generation !== handsFreeRestartGenerationRef.current) {
        return;
      }
      const applied = applyStoppedTranscript(result.transcript ?? '');
      if (dictationIntentRef.current !== 'listening') {
        return;
      }
      if (result.error === 'dictation_off' || result.error === 'permission_denied') {
        setDictationIntentState('idle');
        handleVoiceCaptureFailure(result.error === 'dictation_off' ? 'stt_unavailable' : 'permission_denied');
        return;
      }
      if (applied) {
        consecutiveEmptyHandsFreeRestartsRef.current = 0;
      } else {
        consecutiveEmptyHandsFreeRestartsRef.current += 1;
      }
      if (
        !shouldRestartHandsFreeSpeech({
          platform: speechPlatform,
          dictationIntent: dictationIntentRef.current,
          stopRequested: false,
          restartInFlight: false,
          consecutiveEmptyRestarts: consecutiveEmptyHandsFreeRestartsRef.current,
        })
      ) {
        setDictationIntentState('paused');
        return;
      }
      const started = await startRecording({ preserveDraft: true, restartGeneration: generation });
      if (generation !== handsFreeRestartGenerationRef.current) {
        // A pause or stop landed while this restart was starting and found no session to
        // stop, so the one opened here must not keep listening behind it.
        if (started) {
          const late = await stopSessionRecording();
          applyStoppedTranscript(late.transcript ?? '');
        }
        return;
      }
      if (!started) {
        setDictationIntentState('paused');
      }
    }, {
      catch: (error) => {
        log.warn('Hands-free speech restart failed', error);
        if (generation === handsFreeRestartGenerationRef.current) {
          setDictationIntentState('paused');
        }
      },
      finally: () => {
        if (generation === handsFreeRestartGenerationRef.current) {
          handsFreeRestartInFlightRef.current = false;
          setIsHandsFreeRestarting(false);
        }
      },
    });
  }, [
    inputMode,
    applyStoppedTranscript,
    handleVoiceCaptureFailure,
    setDictationIntentState,
    speechPlatform,
    startRecording,
    stopRecording,
    stopSessionRecording,
  ]);

  useEffect(() => {
    stopRecordingFromNativeEndRef.current = () => {
      void handleUnexpectedNativeEnd();
    };
    return () => {
      stopRecordingFromNativeEndRef.current = null;
    };
  }, [handleUnexpectedNativeEnd]);

  const toggleRecording = useCallback(async () => {
    if (!isHydrated || recordingTransitionRef.current) {
      return;
    }
    await whileHeld(recordingTransitionRef, async () => {
      if (
        isRecordingRef.current
        || dictationIntentRef.current === 'listening'
        || handsFreeRestartInFlightRef.current
      ) {
        await stopRecording({ silent: true, reason: 'pause' });
      } else {
        if (recordingPermissionState !== 'granted' && !hasSeenMicRationaleRef.current) {
          setShowMicRationaleSheet(true);
          return;
        }
        await startRecording();
      }
    });
  }, [isHydrated, isRecordingRef, recordingPermissionState, startRecording, stopRecording]);

  useEffect(() => {
    const keepAlive = isRecording || dictationIntent === 'listening' || isHandsFreeRestarting;
    if (!keepAlive) {
      return;
    }

    hasAutoStoppedRecordingRef.current = false;

    const subscription = AppState.addEventListener('change', (state) => {
      if (
        (state === 'background' || state === 'inactive') &&
        !hasAutoStoppedRecordingRef.current
      ) {
        hasAutoStoppedRecordingRef.current = true;
        void stopRecording({ silent: true, reason: 'background' });
      }
    });

    return () => {
      subscription.remove();
    };
  }, [dictationIntent, isHandsFreeRestarting, isRecording, stopRecording]);

  const handleSaveDream = useCallback(async (completeWithHelp = false) => {
    // The save operation itself refuses a second save while one is pending or done.
    if (!isHydrated || isReviewPreparationPending() || captureReviewRef.current?.pendingAnswer?.trim()) return;
    await attempt(async () => {
      // The recording count survives deletion and monthly analysis renewal.
      const firstGuestRecording = firstGuestReading
        && await getGuestRecordedDreamCount(0).then(count => count === 0, () => false);
      const saved = await saveCapture({
        prepare: async () => {
          if (isRecordingRef.current || dictationIntentRef.current === 'listening') {
            await stopRecording({ silent: true, reason: 'stop' });
          }
          const review = captureReviewRef.current;
          return {
            transcript: review ? review.text : baseTranscriptRef.current || transcriptRef.current,
            originalTranscript: review?.source,
            voiced: voicedCaptureRef.current,
          };
        },
        buildDream: buildDraftDream,
        clearDraft: clearAfterSuccessfulSave,
        language,
        onCategorizationError: (error) => {
          log.warn('Quick categorization failed:', error);
          Alert.alert(t('recording.analysis_offer.title'), t('recording.categorization.error'));
        },
      });
      if (!saved) return;
      const { dream: savedDream, capture, isNewDream, trace: saveTrace } = saved;
      void trackProductEvent('recording_saved', {
        input_mode: lastInputSourceRef.current,
        capture_context: captureIntent,
        duration_bucket: getRecordingDurationBucket(
          recordingStartedAtRef.current ? Date.now() - recordingStartedAtRef.current : null
        ),
        transcript_length_bucket: getTranscriptLengthBucket(capture.transcript),
      });
      recordingStartedAtRef.current = null;

      resetComposer();
      restoredPendingIntentRef.current = onboardingState.pendingRecordingIntent?.entryId ?? null;
      const onboardingPostSave = activePostSaveRef.current;
      activePostSaveRef.current = null;
      if (onboardingPostSave) {
        const pendingEvent = onboardingPostSave === 'confirm_analysis'
          ? {
              type: 'SET_PENDING_PHASE' as const,
              phase: 'analysis_confirmation' as const,
              savedDreamId: savedDream.id,
            }
          : { type: 'CLEAR_PENDING_INTENT' as const };
        await transitionOnboarding(pendingEvent).catch((error) => {
          if (__DEV__) {
            console.warn('[Recording] Failed to persist post-save onboarding phase', error);
          }
        });
      }
      // Written or told, a saved dream enters the story the same way: the seal, then its saved moment.
      // The detail checks first-guest eligibility even if it was unknown at save time.
      const readAtOnce = isNewDream && !completeWithHelp && firstGuestRecording;
      const openSavedDream = (read: boolean) => {
        markPerformance('journal.saved_navigation_started', { trace: saveTrace });
        navigateToSavedDream(savedDream, {
          saved: true,
          recall: completeWithHelp,
          autoAnalyze: readAtOnce ? 'firstGuest' : read,
        });
      };
      // One success haptic and the seal's sound at the causal moment; the seal then marks its
      // star's birth and arrival.
      playSignature('seal');
      if (reducedMotion) {
        // The local name is already usable. Reduced motion must not restart a
        // naming wait on the destination after skipping the capture ceremony.
        markDreamStoryHandoff(savedDream, { title: savedDream.title, provisional: true });
        openSavedDream(readAtOnce);
      } else {
        setPreAnalysisOver(false);
        setSealing({
          identity: getInitialDreamCategorizationKey(savedDream),
          target: { id: savedDream.id, remoteId: savedDream.remoteId, clientRequestId: savedDream.clientRequestId },
          provisionalName: savedDream.title || t('journal.detail.untitled_dream'),
          previousPage: dreams.some((dream) => dream.id !== savedDream.id),
          date: formatDreamStamp(savedDream.id),
          askReading: isNewDream && !completeWithHelp && !readAtOnce,
          readAtOnce,
          open: openSavedDream,
        });
      }
    }, {
      catch: (error) => {
        if (error instanceof CaptureSaveValidationError) {
          Alert.alert(
            t(`recording.alert.${error.reason}.title`),
            t(`recording.alert.${error.reason}.message`, { max: formatNumber(DREAM_TRANSCRIPT_MAX_CHARS) })
          );
          return;
        }
        if (error instanceof GuestDreamLimitError) {
          Alert.alert(t('recording.guest_recording.limit_title'), t('recording.guest_recording.limit_message', { limit: GUEST_DREAM_RECORDING_LIMIT }), [
            { text: t('recording.guest_recording.signup'), onPress: () => router.push('/settings?section=account&auth=signup') },
            { text: t('recording.guest_recording.keep_draft'), style: 'cancel' },
          ]);
          return;
        }
        const message = error instanceof DreamPersistenceError
          ? t(
              error.operation === 'read'
                ? error.target === 'device'
                  ? 'journal.persistence.read_device'
                  : 'journal.persistence.read_cache'
                : error.target === 'device'
                  ? 'journal.persistence.write_device'
                  : 'journal.persistence.write_cache'
            )
          // A raw exception message is technical and often English: show a plain one.
          : classifyError(error instanceof Error ? error : new Error(String(error)), t).userMessage;
        Alert.alert(t('common.error_title'), message);
      },
    });
  }, [
    buildDraftDream,
    captureIntent,
    clearAfterSuccessfulSave,
    dreams,
    firstGuestReading,
    formatDreamStamp,
    formatNumber,
    isHydrated,
    isRecordingRef,
    isReviewPreparationPending,
    language,
    navigateToSavedDream,
    onboardingState.pendingRecordingIntent,
    reducedMotion,
    resetComposer,
    saveCapture,
    stopRecording,
    t,
    transitionOnboarding,
  ]);


  const noctalia = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);
  const marginNote = doorNote && doorNote.entryId === appliedEntry?.intent.entryId
    && !editableCapture && !captureReview && !isFormatting
    ? <DoorQuestionNote association={doorNote.association} tokens={noctalia} folded={doorNote.folded}
        onToggle={toggleDoorNote} />
    : null;
  const isDesktopWeb = Platform.OS === 'web' && viewportWidth >= DESKTOP_BREAKPOINT;
  const shortPortrait = viewportHeight < 700 && !isCompactLandscape && !isDesktopWeb;
  // On the iPhone Duo the navigation stands in the side column, beside the screen.
  const navInSideColumn = useTabBarInSideColumn();
  const showsNavigation = !keyboardVisible && !isDesktopWeb && !editableCapture;
  const chatMode = inputMode === 'voice' && !editableCapture;
  const chatLayout = chatMode && !isCompactLandscape;
  const storyTranscript = captureReview?.source ?? answerBase ?? transcript;
  // Keep the first view open to the painting. Give that space back to replies and review.
  const captureStage = !keyboardVisible && !isDesktopWeb && !isCompactLandscape && !shortPortrait
    && !editableCapture && !captureReview && fontScale < 1.5;
  const hasReplies = chatMode && Boolean(storyTranscript.trim());
  const stage = getCaptureStage({ width: viewportWidth, height: viewportHeight, hasReplies, barAtBottom: !navInSideColumn });
  const stageHeight = stage.opening;
  const paintingHeight = Math.max(insets.top + (headerHeight || 140), captureStage ? stageHeight : 0);

  const openReviewExit = useCallback(() => {
    if (!captureReview || interactionDisabled || leavingReviewRef.current) return;
    Keyboard.dismiss();
    setReviewExitStep('options');
  }, [captureReview, interactionDisabled]);

  const dismissReviewExit = useCallback(() => {
    if (leavingReviewRef.current) return;
    setReviewExitStep(step => step === 'confirm' ? 'options' : null);
  }, []);

  const leaveReview = useCallback(async (discard: boolean) => {
    if (!captureReview || !isHydrated || isSaveLocked || leavingReviewRef.current) return;
    leavingReviewRef.current = true;
    setIsLeavingReview(true);
    await attempt(async () => {
      const saved = await persistBeforeExit(discard ? '' : persistedDraftValue);
      if (!saved) {
        Alert.alert(t('common.error_title'), t('recording.review.exit_error'));
        return;
      }
      if (discard) {
        resetCaptureSave();
        resetComposer();
      }
      setReviewExitStep(null);
      router.replace('/(tabs)');
    }, {
      finally: () => {
        leavingReviewRef.current = false;
        setIsLeavingReview(false);
      },
    });
  }, [captureReview, isHydrated, isSaveLocked, persistBeforeExit, persistedDraftValue, resetCaptureSave, resetComposer, t]);

  const fixedFooterBottomOffset = showsNavigation && !navInSideColumn
    ? Math.max(bottomNavHeight, insets.bottom)
    : insets.bottom;
  // Keep the scroll viewport above Save and navigation at every text size.
  // Content padding alone still lets the draft status paint behind the button.
  const separateFooterViewport = !keyboardVisible;
  // In short landscape windows, keep Save in the scroll document so its
  // reserved area cannot squeeze the editor out of the viewport.
  // On desktop, Save follows the editor instead of sitting at the bottom of a
  // tall window, far from the text it saves.
  const inlineFooter = isCompactLandscape || (isDesktopWeb && !chatMode);
  const scrollBottomReservation = separateFooterViewport
    ? fixedFooterBottomOffset + (inlineFooter || chatMode ? 0 : footerHeight)
    : 0;
  const mainContentStyle = useMemo(
    () => [
      styles.mainContent,
      (inlineFooter || !!editableCapture) && styles.inlineFooterContent,
      chatLayout && styles.chatMainContent,
      isCompactLandscape && styles.mainContentCompact,
      {
        paddingTop: keyboardVisible || isDesktopWeb ? 16 : 4,
        // Unless Save follows the editor in the document, it sits outside it: below the scroll
        // view, whose margin keeps clear of it, or right after it with the keyboard up. Room for it
        // here would be an empty end, brought into view with the keyboard up at the editor's top.
        // Following the editor, with the keyboard up on iOS, it keeps only its own 8 points above
        // the keyboard, as right after the scroll view: the keyboard covers the home indicator.
        // On the folded iPhone Duo the view above the keyboard is 220 points, and the 50 of an
        // end padded for the indicator took the writing area's first line off the screen.
        paddingBottom: chatMode || (shortPortrait && !keyboardVisible) ? 8 : inlineFooter
          ? keyboardVisible ? Platform.OS === 'ios' ? 0 : 16 + insets.bottom : 16
          : 16,
      },
    ],
    [
      chatMode,
      chatLayout,
      editableCapture,
      isCompactLandscape,
      isDesktopWeb,
      shortPortrait,
      inlineFooter,
      keyboardVisible,
      insets.bottom,
    ]
  );
  const showsDraftProgress = hydrationStatus === 'ready' && !editableCapture && inputMode !== 'voice'
    && shouldShowDreamLengthCounter((captureReview?.text ?? transcript).length);
  // With the keyboard up the screen shows the document's end: the editor and its border (2), the
  // draft count and its gap (12) and the end's padding (16), below a margin that keeps the
  // editor's top clear of the status bar's veil. On a short window (the folded iPhone Duo, a small
  // phone) the editor gives up part of its 260 pt rather than its top.
  const keyboardEditorRoom = keyboardVisible && scrollViewportHeight > 0
    ? scrollViewportHeight - (insets.top > 0 ? 28 : 12) - 2 - (showsDraftProgress ? 12 + draftProgressHeight : 0) - 16
    : undefined;
  const fixedFooterStyle = useMemo(
    () => keyboardVisible
      ? styles.keyboardFooter
      : [
          styles.fixedFooter,
          {
            bottom: fixedFooterBottomOffset,
          },
        ],
    [fixedFooterBottomOffset, keyboardVisible]
  );
  const handleFooterLayout = useCallback((event: LayoutChangeEvent) => {
    const nextHeight = Math.ceil(event.nativeEvent.layout.height);
    setFooterHeight((current) => current === nextHeight ? current : nextHeight);
  }, []);
  const handleScrollViewportLayout = useCallback((event: LayoutChangeEvent) => {
    const nextHeight = Math.floor(event.nativeEvent.layout.height);
    setScrollViewportHeight((current) => current === nextHeight ? current : nextHeight);
  }, []);
  const handleDraftProgressLayout = useCallback((event: LayoutChangeEvent) => {
    const nextHeight = Math.ceil(event.nativeEvent.layout.height);
    setDraftProgressHeight((current) => current === nextHeight ? current : nextHeight);
  }, []);

  // A scroll run as the keyboard starts to show can stop short of the end, or not move at all: on
  // iOS the view is still animating its padding above the keyboard. So once the keyboard has
  // shown the end comes into view again, until the writer types or drags; after that another
  // keyboard or the suggestions bar leaves the scroll where it is.
  const keyboardSettlingRef = useRef(false);
  useEffect(() => {
    keyboardSettlingRef.current = keyboardVisible;
  }, [keyboardVisible]);
  useEffect(() => {
    // The voice reply sits above the full story: scrolling to the document end
    // would hide the focused answer when the keyboard opens. Save after the scroll view is
    // measured first; Save in the document, as on the folded iPhone Duo, is never measured.
    if (!keyboardVisible || (footerHeight === 0 && !inlineFooter) || inputMode === 'voice') {
      keyboardSettlingRef.current = false;
      return;
    }

    const frame = requestAnimationFrame(() => {
      scrollViewRef.current?.scrollToEnd({ animated: true });
    });

    return () => cancelAnimationFrame(frame);
  }, [footerHeight, inlineFooter, inputMode, keyboardVisible]);
  useEffect(() => {
    let frame: number | undefined;
    const subscription = Keyboard.addListener('keyboardDidShow', () => {
      if (!keyboardSettlingRef.current) return;
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        scrollViewRef.current?.scrollToEnd({ animated: true });
      });
    });
    return () => {
      subscription.remove();
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
  }, []);
  useEffect(() => {
    keyboardSettlingRef.current = false;
  }, [transcript, captureReview?.text]);
  const handleScrollBeginDrag = useCallback(() => {
    keyboardSettlingRef.current = false;
  }, []);

  const focusTranscriptEnd = useCallback((value: string) => {
    const len = value.length;
    transcriptSelectionRef.current = { start: len, end: len };
    setTranscriptSelection({ start: len, end: len });
    const focus = () => {
      const input = textInputRef.current;
      if (!input) return;
      input.focus();
      // React Native
      input.setNativeProps?.({ selection: { start: len, end: len } });
      // Web fallback
      (input as unknown as { setSelectionRange?: (start: number, end: number) => void })
        ?.setSelectionRange?.(len, len);
    };

    requestAnimationFrame(focus);
    setTimeout(focus, 80);
    setTimeout(focus, 240);
  }, []);

  // A new entry adjusts this blank composer before it renders. Existing text
  // and hydrated dreams keep ownership; clearing URL params cannot apply twice.
  if (resolvedRecordingEntryIntent && !appliedRouteEntries.has(resolvedRecordingEntryIntent.entryId)
    && !trimmedTranscript && !draftDream) {
    const routeEntryKey = resolvedRecordingEntryIntent.entryId;
    const nextApplied = new Set(appliedRouteEntries);
    nextApplied.add(routeEntryKey);
    if (resolvedRecordingEntryIntent.source === 'lucid_trainer') {
      setCaptureIntent('remembered');
    } else if (resolvedRecordingEntryIntent.intent) {
      setCaptureIntent(resolvedRecordingEntryIntent.intent);
    }
    setRememberedCaptureSource(resolveRememberedCaptureSource(resolvedRecordingEntryIntent.source));
    setRememberedKind(
      resolvedRecordingEntryIntent.source === 'lucid_trainer'
        ? resolvedRecordingEntryIntent.lucidHandoffOutcome === 'lucid'
          ? 'lucid'
          : 'old'
        : undefined
    );
    setRememberedApproximatePeriod(undefined);
    setRememberedStrongestFragment(undefined);
    setVoiceFallbackReason(null);
    if (resolvedRecordingEntryIntent.mode) {
      setInputMode(resolvedRecordingEntryIntent.mode);
    }

    if (resolvedRecordingEntryIntent.origin === 'route') {
      const pendingEntry = onboardingState.pendingRecordingIntent;
      if (pendingEntry?.phase === 'capture' && pendingEntry.entryId !== routeEntryKey) {
        // Do not let clearing the explicit URL immediately apply a different
        // persisted entry in the same mounted composer. It remains resumable
        // after a remount because this set is intentionally session-local.
        nextApplied.add(pendingEntry.entryId);
      }
    }

    setAppliedRouteEntries(nextApplied);
    const { film: requestedFilm } = recordingParams;
    setAppliedEntry({
      intent: resolvedRecordingEntryIntent,
      film: (requestedFilm === 'memory' || requestedFilm === 'patterns')
        && parsedRecordingParams.intent === 'fresh' && parsedRecordingParams.mode === 'text' && dreamFilmsAvailable()
        ? requestedFilm : undefined,
      clearParams: resolvedRecordingEntryIntent.origin === 'route'
        || !!parsedRecordingParams.entryId || !!parsedRecordingParams.mode,
    });
  }

  useEffect(() => {
    if (!appliedEntry) return;
    activePostSaveRef.current = appliedEntry.intent.postSave;
    if (appliedEntry.intent.mode) initialRouteModeRef.current = appliedEntry.intent.mode;
    if (appliedEntry.clearParams) {
      router.setParams({
        film: undefined,
        entryId: undefined,
        intent: undefined,
        source: undefined,
        v: undefined,
        technique: undefined,
        outcome: undefined,
        lucidity: undefined,
        recall: undefined,
        postSave: undefined,
        next: undefined,
        mode: undefined,
      });
    }
  }, [appliedEntry]);

  const isVoiceListening = isSpeechListening;
  const waitingForInput = speechPlatform === 'ios' && isVoiceListening && speechInput !== 'detected';
  const noInput = waitingForInput && speechInput === 'silent';
  const listeningLabel = waitingForInput
    ? t(noInput ? 'recording.mic.no_input' : 'recording.mic.waiting')
    : t('recording.conversation.listening');
  const recordingDurationLabel = isVoiceListening
    ? <RecordingDurationLabel startedAtRef={recordingStartedAtRef} />
    : undefined;
  const voiceControlStatus = isPreparingRecording && !isVoiceListening
    ? 'preparing'
    : isVoiceListening
      ? 'recording'
      : 'idle';
  const voiceControlLabel = useMemo(() => {
    if (isVoiceListening) {
      return t('recording.mic.pause');
    }
    if (isPreparingRecording) {
      return t('recording.status.preparing.title');
    }
    if (voiceFallbackReason) {
      return t('recording.status.retry_voice');
    }
    if (dictationIntent === 'paused' || trimmedTranscript) {
      return t('recording.mic.resume');
    }
    return t('recording.mode.switch_to_voice');
  }, [dictationIntent, isPreparingRecording, isVoiceListening, t, trimmedTranscript, voiceFallbackReason]);
  const showRecordingVoiceHint = hydrationStatus === 'ready'
    && recordingVoiceHintLoadedScope === onboardingScope
    && !recordingVoiceHintDismissed
    && captureIntent === 'fresh'
    && inputMode === 'voice'
    && !isPreparingRecording
    && !isVoiceListening;
  const textFallbackNotice = useMemo(() => {
    if (noInput) return t('recording.mic.input_help');
    if (!voiceFallbackReason) {
      return '';
    }

    const fallbackKeyByReason: Record<Exclude<VoiceFallbackReason, null>, string> = {
      permission_denied: 'recording.status.fallback.permission_denied',
      stt_unavailable: 'recording.status.fallback.stt_unavailable',
      voice_unsupported: 'recording.status.fallback.voice_unsupported',
      language_pack_missing: 'recording.status.fallback.language_pack_missing',
      no_speech: speechPlatform === 'ios' && inputMode === 'text'
        ? 'recording.status.fallback.no_speech_ios'
        : 'recording.status.fallback.no_speech',
      interrupted: 'recording.status.fallback.interrupted',
      start_failed: 'recording.status.fallback.start_failed',
    };

    return t(fallbackKeyByReason[voiceFallbackReason]);
  }, [inputMode, noInput, speechPlatform, t, voiceFallbackReason]);

  useEffect(() => {
    const timeout = setTimeout(() => {
      setIsVoiceFallbackToastVisible(Boolean(textFallbackNotice));
    }, 0);

    return () => clearTimeout(timeout);
  }, [textFallbackNotice]);
  const switchToTextMode = useCallback(async () => {
    answerInsertionRef.current = null;
    setAnswerBase(null);
    setCurrentAnswer('');
    if (isRecordingRef.current || dictationIntentRef.current === 'listening') {
      await whileHeld(recordingTransitionRef, () => stopRecording({ silent: true, reason: 'stop' }));
    }
    setVoiceFallbackReason(null);
    setInputMode('text');
    persistInputModePreference('text');
    focusTranscriptEnd(baseTranscriptRef.current || transcriptRef.current);
  }, [focusTranscriptEnd, isRecordingRef, persistInputModePreference, stopRecording]);

  const closeCaptureEditor = useCallback(() => {
    Keyboard.dismiss();
    setEditableCapture(null);
  }, []);

  const isAdjustingCapture = editableCapture !== null;
  useFocusEffect(useCallback(() => {
    if (!isAdjustingCapture && !captureReview) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (isReviewPreparationPending() || leavingReviewRef.current || isSaveLocked) return true;
      if (keyboardVisible) {
        Keyboard.dismiss();
        return true;
      }
      if (captureReview) {
        if (reviewExitStep) dismissReviewExit();
        else openReviewExit();
        return true;
      }
      closeCaptureEditor();
      return true;
    });
    return () => subscription.remove();
  }, [isAdjustingCapture, captureReview, closeCaptureEditor, dismissReviewExit, isSaveLocked, isReviewPreparationPending, keyboardVisible, openReviewExit, reviewExitStep]));

  const openCaptureEditor = useCallback(async () => {
    if (!isHydrated || interactionDisabled || recordingTransitionRef.current) return;
    await whileHeld(recordingTransitionRef, async () => {
      captureMicrophoneMutedRef.current = true;
      cancelConversation();
      if (isRecordingRef.current || dictationIntentRef.current === 'listening') {
        await stopRecording({ silent: true, reason: 'stop' });
      }
      // Stop first so the editor includes the final words of the current answer.
      answerInsertionRef.current = null;
      dictationInsertionRef.current = null;
      setAnswerBase(null);
      setCurrentAnswer('');
      setEditableCapture(parseCaptureEditableDraft(baseTranscriptRef.current || transcriptRef.current));
      Keyboard.dismiss();
      scrollViewRef.current?.scrollTo({ y: 0, animated: false });
    });
  }, [cancelConversation, interactionDisabled, isHydrated, isRecordingRef, stopRecording]);

  const handleCaptureSectionChange = useCallback((index: number, text: string) => {
    if (!editableCapture || interactionDisabled) return;
    const draft = updateCaptureDraftSection(editableCapture, index, text);
    const source = serializeCaptureEditableDraft(draft);
    if (!noteInput(source)) return;
    if (source !== baseTranscriptRef.current) invalidateCaptureSource(baseTranscriptRef.current);
    setEditableCapture(draft);
    baseTranscriptRef.current = source;
    setTranscript(source);
  }, [invalidateCaptureSource, editableCapture, interactionDisabled, noteInput]);

  const handleInputModePreferenceChange = useCallback(
    async (preference: RecordingInputModePreference) => {
      if (!isHydrated || preference === inputMode) {
        return;
      }

      answerInsertionRef.current = null;
      setAnswerBase(null);
      setCurrentAnswer('');
      setVoiceFallbackReason(null);

      if (preference === 'text' && (isRecordingRef.current || dictationIntentRef.current === 'listening')) {
        await whileHeld(recordingTransitionRef, () => stopRecording({ silent: true, reason: 'stop' }));
      }

      setInputMode(preference);
      persistInputModePreference(preference);

      if (preference === 'text') {
        focusTranscriptEnd(baseTranscriptRef.current || transcriptRef.current);
      }
    },
    [
      focusTranscriptEnd,
      inputMode,
      isHydrated,
      isRecordingRef,
      persistInputModePreference,
      stopRecording,
    ]
  );

  const completeRecordingVoiceHint = useCallback(() => {
    if (recordingVoiceHintCompletedRef.current) {
      return;
    }

    recordingVoiceHintCompletedRef.current = true;
    setRecordingVoiceHintLoadedScope(onboardingScope);
    setRecordingVoiceHintDismissed(true);
    saveRecordingVoiceHintCompleted(true, onboardingScope).catch((error) => {
      if (__DEV__) {
        console.warn('[Recording] Failed to save voice hint preference', error);
      }
    });
  }, [onboardingScope]);

  const handleVoiceCapturePress = useCallback(async () => {
    if (!isHydrated) return;
    completeRecordingVoiceHint();
    setVoiceFallbackReason(null);
    await toggleRecording();
  }, [completeRecordingVoiceHint, isHydrated, toggleRecording]);

  // On Capture, the bar's own Capture button acts on the open capture: in writing mode it
  // puts the cursor at the end of the text, in speaking mode it turns the microphone on or off
  // by the conversation's own rules: muting never sends the reply, and the microphone waits
  // while a question is on its way.
  const handleCaptureNavPress = useCallback(() => {
    if (interactionDisabled || editableCapture) return;
    if (inputMode === 'voice') {
      if (!isVoiceSupported) {
        setVoiceFallbackReason('voice_unsupported');
        setIsVoiceFallbackToastVisible(true);
        return;
      }
      if (isVoiceListening) {
        captureMicrophoneMutedRef.current = true;
        void stopRecording({ silent: true, reason: 'stop' });
        return;
      }
      if (conversation.loading || isPreparingRecording) return;
      void handleVoiceCapturePress();
      return;
    }
    if (captureReview) return;
    focusTranscriptEnd(baseTranscriptRef.current || transcriptRef.current);
  }, [
    captureReview,
    conversation.loading,
    editableCapture,
    focusTranscriptEnd,
    handleVoiceCapturePress,
    inputMode,
    interactionDisabled,
    isPreparingRecording,
    isVoiceListening,
    isVoiceSupported,
    stopRecording,
  ]);
  const capturePressHint = inputMode !== 'voice'
    ? t('nav.capture_focus_hint')
    : t(isVoiceListening ? 'recording.conversation.mute' : 'recording.mode.switch_to_voice');
  useSideColumnTabBar('recording', showsNavigation ? {
    // Capture sits above the tab navigator: return to that instance, as the bottom bar does.
    onSelect: (key) => router.dismissTo(BOTTOM_NAV_HREFS[key]),
    captureIcon: inputMode === 'voice' ? 'mic' : 'pencil',
    onCapturePress: handleCaptureNavPress,
    capturePressHint,
  } : null);

  // The only way on from the rationale: the system request follows it every time.
  const handleMicRationaleContinue = useCallback(async () => {
    if (!isHydrated) return;
    hasSeenMicRationaleRef.current = true;
    setShowMicRationaleSheet(false);
    await whileHeld(recordingTransitionRef, () => startRecording());
  }, [isHydrated, startRecording]);

  const handleDictationOffClose = useCallback(() => setShowDictationOffSheet(false), []);

  // After turning Dictation on in Settings, the reader starts listening from the sheet.
  // The sheet stays up through the attempt: iOS accepts the start and refuses a moment
  // later when Dictation is still off, so it only closes once listening has begun.
  const handleDictationOffRetry = useCallback(async () => {
    if (!isHydrated || recordingTransitionRef.current) return;
    await whileHeld(recordingTransitionRef, () => startRecording());
  }, [isHydrated, startRecording]);

  const handleDictationOffUseText = useCallback(async () => {
    setShowDictationOffSheet(false);
    await switchToTextMode();
  }, [switchToTextMode]);

  useEffect(() => {
    if (!conversation.needsDecision && !editableCapture && !captureReview && !isFormatting && inputMode === 'voice' && isHydrated && !isRecordingRef.current && !answerInsertionRef.current && !captureMicrophoneMutedRef.current) {
      void askCaptureQuestion(baseTranscriptRef.current);
    }
  }, [askCaptureQuestion, conversation.needsDecision, captureReview, editableCapture, isFormatting, inputMode, isHydrated, isRecordingRef]);

  const handleConversationAnswerChange = useCallback((text: string) => {
    if (!isHydrated) return;
    if (captureReviewRef.current) { noteReviewAnswer(text); return; }
    const insertion = getAnswerInsertion();
    const result = text.trim()
      ? insertDictation(insertion, text)
      : { text: insertion.storyBase, selection: { start: insertion.storyBase.length, end: insertion.storyBase.length } };
    if (noteInput(result.text) !== true) return;
    answerInsertionRef.current = insertion;
    setAnswerBase(insertion.storyBase);
    setCurrentAnswer(text);
    dictationInsertionRef.current = dictationInsertionRef.current && rebaseDictation(dictationInsertionRef.current, result.text);
    baseTranscriptRef.current = result.text;
    setTranscript(result.text);
    transcriptSelectionRef.current = result.selection;
  }, [getAnswerInsertion, isHydrated, noteInput, noteReviewAnswer]);

  const handleValidateCapture = useCallback(async () => {
    if (!isHydrated || isSaveLocked || isReviewPreparationPending()) return;
    cancelConversation();
    captureMicrophoneMutedRef.current = true;
    await attempt(async () => {
      const review = await prepareCaptureReview(async () => {
        if (isRecordingRef.current || dictationIntentRef.current === 'listening') {
          await stopRecording({ silent: true, reason: 'stop' });
        }
        return baseTranscriptRef.current || transcriptRef.current;
      });
      if (!review || !noteInput(encodeCaptureReview(review))) return;
      captureReviewRef.current = review;
      setCaptureReview(review);
      setEditableCapture(null);
      setCurrentAnswer('');
      setAnswerBase(null);
      answerInsertionRef.current = null;
      dictationInsertionRef.current = null;
      Keyboard.dismiss();
      scrollViewRef.current?.scrollTo({ y: 0, animated: false });
    }, {
      catch: () => {
        Alert.alert(t('common.error_title'), t('recording.review.error'), [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('recording.review.save_original'), onPress: () => { void handleSaveDream(); } },
        ]);
      },
    });
  }, [cancelConversation, handleSaveDream, isHydrated, isSaveLocked, isRecordingRef, isReviewPreparationPending, noteInput, prepareCaptureReview, stopRecording, t]);


  const handleConversationSubmit = useCallback(async () => {
    captureMicrophoneMutedRef.current = true;
    if (isRecordingRef.current || dictationIntentRef.current === 'listening') {
      await stopRecording({ silent: true, reason: 'stop' });
    }
    const review = captureReviewRef.current;
    if (review) {
      const answer = review.pendingAnswer?.trim();
      if (!answer) return;
      const source = `${review.source}\n\n${t('recording.conversation.question_label')} ${t('recording.chat.add_detail')}\n${t('recording.conversation.answer_label')} ${answer}`;
      // An added detail keeps the review's provenance: a woven account stays marked as woven.
      const next: CaptureReview = { source, text: `${review.text.trim()}\n\n${answer}`, ...(review.woven ? { woven: true } : {}) };
      if (!noteInput(encodeCaptureReview(next))) return;
      captureReviewRef.current = next;
      setCaptureReview(next);
      baseTranscriptRef.current = source;
      setTranscript(source);
    }
    answerInsertionRef.current = null;
    dictationInsertionRef.current = null;
    setAnswerBase(null);
    setCurrentAnswer('');
    captureMicrophoneMutedRef.current = false;
    if (!review) {
      const done = await askCaptureQuestion(baseTranscriptRef.current);
      if (done) await handleValidateCapture();
    }
    Keyboard.dismiss();
  }, [askCaptureQuestion, handleValidateCapture, isRecordingRef, noteInput, stopRecording, t]);

  const autoReading = firstGuestReading && !guestHasRecorded;
  const finalSaveLabel = memory ? t('recording.remembered.save_button')
    : autoReading ? t('recording.button.save_and_analyze') : t('recording.button.save_dream');
  const validating = !captureReview && (inputMode === 'voice' || !!editableCapture);
  const saveButtonLabel = isFormatting ? t('recording.review.preparing')
    : validating ? t('recording.review.validate') : finalSaveLabel;
  const saveNotice = autoReading && !validating && !isFormatting ? t('recording.button.first_reading') : undefined;
  // Removing the final detail can leave an empty draft. Treat it as an explicit
  // edit, just like removing the last character, even before typing any text.
  const noteDetail = (change: CaptureMemory) =>
    memory && noteDraft(encodeCaptureDraft(draftContent, { ...memory, ...change }));
  const memoryControls = {
    rememberedKind, approximatePeriod: rememberedApproximatePeriod, strongestFragment: rememberedStrongestFragment,
    disabled: interactionDisabled || isPreparingRecording,
    onRememberedKindChange: (value?: RememberedDreamKind) => {
      if (noteDetail({ rememberedKind: value })) setRememberedKind(value);
    },
    onApproximatePeriodChange: (value?: DreamApproximatePeriod) => {
      if (noteDetail({ approximatePeriod: value })) setRememberedApproximatePeriod(value);
    },
    onStrongestFragmentChange: (value?: DreamStrongestFragment) => {
      if (noteDetail({ strongestFragment: value })) setRememberedStrongestFragment(value);
    },
  };
  const closeRememberedDetails = () => {
    flushPending();
    setShowRememberedDetailsSheet(false);
  };
  const voiceNotice = textFallbackNotice && isVoiceFallbackToastVisible ? (
    <Toast
      compact
      message={textFallbackNotice}
      mode="error"
      onHide={() => setIsVoiceFallbackToastVisible(false)}
      style={styles.voiceFallbackToast}
      testID={TID.Text.RecordingFallbackNotice}
    />
  ) : null;
  const noticeAboveKeyboard = keyboardVisible && !inlineFooter && !chatMode;
  const saveFooter = (
    <RecordingFooter
      onSave={() => { void ((inputMode === 'voice' || editableCapture) && !captureReview ? handleValidateCapture() : handleSaveDream()); }}
      isSaveDisabled={isSaveDisabled}
      saveButtonLabel={saveButtonLabel}
      saveButtonAccessibilityLabel={saveButtonLabel}
      saveHint={saveNotice}
    />
  );

  // Named here rather than in the JSX: written there, each would be built again on every
  // keystroke with the block that shows the text, and what receives it would render again.
  const handleReviewChange = (text: string) => {
    const review = captureReviewRef.current;
    if (!review || interactionDisabled) return;
    const next = { ...review, text };
    if (noteInput(encodeCaptureReview(next))) { captureReviewRef.current = next; setCaptureReview(next); }
  };
  const saveReview = () => handleSaveDream();
  const continueQuestions = async () => {
    const done = await askCaptureQuestion(baseTranscriptRef.current);
    if (done) await handleValidateCapture();
  };
  const finishCapture = () => { void handleValidateCapture(); };
  const muteCapture = () => {
    captureMicrophoneMutedRef.current = true;
    return stopRecording({ silent: true, reason: 'stop' });
  };

  return (
    <>
      <View style={[styles.page, { backgroundColor: ink.paper }]}>
        {!isDesktopWeb && !isCompactLandscape ? (
          // On short screens the title sits at the top of the painting, above its bottom fade.
          <View pointerEvents="none" style={[styles.skyFrame, shortPortrait && { opacity: 0.56 }]}>
            <NightSkyBand background={ink.paper} scene="capture" pinned fixed
              height={captureStage ? Math.max(paintingHeight, stage.painting) : paintingHeight}
              fadeEnd={paintingHeight - 16} immersive={!captureStage || hasReplies} />
            {!ink.light && !shortPortrait ? (
              <JournalHeaderShade paper={ink.paper} height={Math.min(paintingHeight, insets.top + 112)} />
            ) : null}
          </View>
        ) : null}
        {/* The desktop sidebar leads everywhere. Keep a back control only
            while a capture review is open, so leaving still offers to keep or
            discard that review. */}
        {isDesktopWeb && captureReview ? (
          <Pressable
            onPress={openReviewExit}
            style={[
              styles.desktopCloseButton,
              {
                top: Math.max(insets.top, 12),
                backgroundColor: noctalia.surface.raised,
                borderColor: noctalia.surface.border,
              },
            ]}
            accessibilityRole="button"
            accessibilityLabel={t('nav.home')}
            testID={TID.Button.RecordingHome}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <IconSymbol name="chevron.left" size={22} color={noctalia.accent.text} />
          </Pressable>
        ) : null}
        {/* On iOS the view keeps its frame and pads its end above the keyboard. Resized to the
            keyboard instead, it adds each overlap to the one it already took, measured on a frame
            that lags behind, and sizes itself from its first height: when the iPhone Duo folded
            with the keyboard up, it took a keyboard of 1135 pt in a window of 466 and pushed the
            writing area and Save above the screen until the keyboard closed. */}
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={keyboardOffset}
          style={[styles.keyboardView, { paddingTop: isDesktopWeb ? insets.top : 0 }]}
        >
          <HeaderScrollView
            ref={scrollViewRef}
            onScroll={onHeaderScroll}
            onLayout={handleScrollViewportLayout}
            onScrollBeginDrag={handleScrollBeginDrag}
            scrollEventThrottle={16}
            style={[
              styles.scrollView,
              !isDesktopWeb && { marginTop: insets.top },
              separateFooterViewport && { marginBottom: scrollBottomReservation },
            ]}
            contentContainerStyle={[styles.scrollContent, chatLayout && styles.chatScrollContent]}
            scrollEnabled={!chatLayout}
            keyboardShouldPersistTaps="handled"
            testID={TID.Screen.Recording}
            accessibilityState={{ busy: hydrationStatus === 'loading' }}
          >
            <View
              style={isDesktopWeb ? styles.desktopColumn : undefined}
              onLayout={(event) => setHeaderHeight(event.nativeEvent.layout.height)}
            >
              <NoctaliaScreenHeader
                includeTopInset={false}
                backdrop={false}
                brand={!shortPortrait}
                prominentTitle={!isCompactLandscape}
                variant={isCompactLandscape || shortPortrait ? 'standard' : 'tab'}
                immersive={captureStage}
                immersiveHeight={stageHeight}
                titleSlot={(
                  <Text accessibilityRole="header" className="text-center font-display" maxFontSizeMultiplier={1.3}
                    style={{ color: ink.title, fontSize: 36, lineHeight: 44,
                      textShadowColor: ink.paper, textShadowRadius: 12 }}>
                    {t('nav.capture_dream')}
                  </Text>
                )}
                titleKey="nav.capture_dream"
                showSignIn={!interactionDisabled && !isPreparingRecording && !isVoiceListening
                  && dictationIntent !== 'listening' && !captureReview && !editableCapture}
                actions={isDesktopWeb ? [] : [{
                  icon: 'gear',
                  onPress: openQuickSettings,
                  accessibilityLabel: t('nav.settings'),
                }]}
              />
            </View>
            <View style={mainContentStyle}>
              <View style={[styles.bodySection, isCompactLandscape && styles.bodySectionCompact, chatLayout && styles.chatBody]}>
                {!noticeAboveKeyboard ? voiceNotice : null}
                {!editableCapture && !keyboardVisible ? (
                  <View style={[styles.modes, { maxWidth: measure }]}>
                    {!captureReview ? (
                      <RecordingInputModeSelect
                        value={inputMode}
                        disabled={interactionDisabled || isPreparingRecording}
                        onChange={handleInputModePreferenceChange}
                      />
                    ) : null}
                    <JournalSeparator testID="capture.separator.mode" />
                  </View>
                ) : null}

                <RecordingDraftHydrationNotice
                  hydrationStatus={hydrationStatus}
                  onRetry={retryHydration}
                  messages={{
                    loading: String(t('recording.draft_restore.loading')),
                    error: String(t('recording.draft_restore.error')),
                    retry: String(t('recording.draft_restore.retry')),
                  }}
                />

                {inputMode !== 'voice' ? marginNote : null}
                {editableCapture ? <CaptureDraftEditor draft={editableCapture} disabled={interactionDisabled}
                  onChange={handleCaptureSectionChange} onClose={closeCaptureEditor} /> : captureReview && inputMode !== 'voice' ? <CaptureReviewPanel
                  text={captureReview.text} source={captureReview.source} disabled={interactionDisabled} onExit={openReviewExit}
                  onChange={(text) => {
                    if (leavingReviewRef.current) return;
                    const review = { ...captureReview, text };
                    if (noteInput(encodeCaptureReview(review))) setCaptureReview(review);
                  }}
                /> : inputMode === 'voice' ? (
                  <RecordingConversation
                    key={captureRestartCount}
                    marginNote={marginNote}
                    roomForMic={captureStage}
                    compact={isCompactLandscape}
                    finishDisabled={isSaveDisabled}
                    review={captureReview ?? undefined}
                    weaving={isFormatting}
                    onReviewChange={handleReviewChange}
                    onSave={saveReview}
                    saveLabel={finalSaveLabel}
                    saveNotice={saveNotice}
                    onExitReview={openReviewExit}
                    onRestart={handleRestartCapture}
                    transcript={transcript}
                    answer={currentAnswer}
                    storyTranscript={storyTranscript}
                    question={conversation.question}
                    loading={conversation.loading}
                    done={conversation.done}
                    needsDecision={conversation.needsDecision}
                    onContinueQuestions={continueQuestions}
                    onFinish={finishCapture}
                    disabled={interactionDisabled}
                    voiceSupported={isVoiceSupported}
                    voiceStatus={voiceControlStatus}
                    listeningLabel={listeningLabel}
                    onVoice={handleVoiceCapturePress}
                    onMute={muteCapture}
                    onReview={openCaptureEditor}
                    onAnswerChange={handleConversationAnswerChange}
                    onAnswerSubmit={handleConversationSubmit}
                  />
                ) : <RecordingTextInput
                  compact={isCompactLandscape}
                  expanded={!isCompactLandscape}
                  // At rest the editor fills what the screen leaves it, and on a short window (the
                  // folded iPhone Duo, the open one on its side) gives up height rather than run
                  // under Save. With the keyboard up it keeps its 260 pt as far as the view above
                  // the keyboard has room, and on desktop, where nothing else sizes it, it keeps them.
                  fitsRoom={!keyboardVisible && !isDesktopWeb}
                  room={keyboardEditorRoom}
                  layout="textFirst"
                  ref={textInputRef}
                  value={transcript}
                  onChange={handleTranscriptChange}
                  selection={transcriptSelection}
                  onSelectionChange={handleTranscriptSelectionChange}
                  disabled={interactionDisabled}
                  limitDreamLength
                  switchToVoiceLabel={voiceControlLabel}
                  voiceSupported={isVoiceSupported}
                  voiceStatus={voiceControlStatus}
                  listeningLabel={listeningLabel}
                  recordingDurationLabel={recordingDurationLabel}
                  showVoiceHint={showRecordingVoiceHint}
                  onVoiceHintDismiss={completeRecordingVoiceHint}
                  placeholder={
                    captureIntent === 'remembered'
                      ? t('recording.remembered.placeholder')
                      : filmHint ?? t('recording.placeholder')
                  }
                  inputAccessibilityLabel={filmHint}
                  autoFocus={false}
                  onSwitchToVoice={handleVoiceCapturePress}
                  onEditTranscript={switchToTextMode}
                  onOpenDetails={memory ? () => {
                    Keyboard.dismiss();
                    setShowRememberedDetailsSheet(true);
                  } : undefined}
                  onClear={() => {
                    flushPending();
                    Keyboard.dismiss();
                    setConfirmClear(true);
                  }}
                />}

                {showsDraftProgress ? (
                  <RecordingDraftProgress value={captureReview?.text ?? transcript} onLayout={handleDraftProgressLayout} />
                ) : null}

              </View>

              {inlineFooter && !chatMode ? saveFooter : null}
            </View>
          </HeaderScrollView>
          {!inlineFooter && !chatMode ? (
            <View pointerEvents="box-none" style={fixedFooterStyle} onLayout={handleFooterLayout}>
              {noticeAboveKeyboard ? voiceNotice : null}
              {saveFooter}
            </View>
          ) : null}
        </KeyboardAvoidingView>
        <JournalPaper />
        {showsNavigation && !navInSideColumn ? (
          <NoctaliaBottomNav
            activeKey="addDream"
            addDreamIcon={inputMode === 'voice' ? 'mic' : 'pencil'}
            onCapturePress={handleCaptureNavPress}
            capturePressHint={capturePressHint}
            onBarHeightChange={setBottomNavHeight}
          />
        ) : null}
      </View>

      <StandardBottomSheet
        visible={confirmClear}
        onClose={() => { if (!restartingCaptureRef.current) setConfirmClear(false); }}
        title={t('recording.review.discard_title')}
        subtitle={t('recording.review.discard_message')}
        dismissBehavior={isRestartingCapture ? 'none' : 'pan'}
        testID="capture-clear-sheet"
        actions={{
          primaryLabel: t('recording.review.discard_confirm'),
          primaryVariant: 'danger',
          onPrimary: handleClearTranscript,
          primaryLoading: isRestartingCapture,
          primaryTestID: 'capture-clear-confirm',
          secondaryLabel: t('common.cancel'),
          onSecondary: () => setConfirmClear(false),
          secondaryDisabled: isRestartingCapture,
          secondaryTestID: 'capture-clear-cancel',
        }}
      />

      <StandardBottomSheet
        visible={reviewExitStep !== null}
        onClose={dismissReviewExit}
        title={t(reviewExitStep === 'confirm' ? 'recording.review.discard_title' : 'recording.review.exit_title')}
        subtitle={reviewExitStep === 'confirm' ? t('recording.review.discard_message') : undefined}
        bodyScrollEnabled={false}
        dismissBehavior={isLeavingReview ? 'none' : 'pan'}
        testID="capture-review-exit-sheet"
        actions={reviewExitStep === 'confirm' ? {
          primaryLabel: t('recording.review.discard_confirm'),
          primaryVariant: 'danger',
          onPrimary: () => { void leaveReview(true); },
          primaryLoading: isLeavingReview,
          primaryTestID: 'capture-review-discard-confirm',
          secondaryLabel: t('common.cancel'),
          onSecondary: dismissReviewExit,
          secondaryDisabled: isLeavingReview,
          secondaryTestID: 'capture-review-discard-cancel',
        } : {
          primaryLabel: t('recording.review.keep_later'),
          onPrimary: () => { void leaveReview(false); },
          primaryLoading: isLeavingReview,
          primaryTestID: 'capture-review-keep',
          secondaryLabel: t('recording.review.discard'),
          onSecondary: () => { if (!leavingReviewRef.current) setReviewExitStep('confirm'); },
          secondaryDisabled: isLeavingReview,
          secondaryTestID: 'capture-review-discard',
          linkLabel: t('recording.review.continue'),
          onLink: dismissReviewExit,
          linkTestID: 'capture-review-continue',
        }}
      />

      <StandardBottomSheet
        visible={captureIntent === 'remembered' && showRememberedDetailsSheet}
        bodyScrollEnabled={false}
        onClose={closeRememberedDetails}
        title={t('recording.remembered_profile.accordion_title')}
        actions={{
          primaryLabel: t('common.done'),
          onPrimary: closeRememberedDetails,
          primaryDisabled: interactionDisabled || isPreparingRecording,
          primaryTestID: TID.Button.RememberedDreamDetailsDone,
        }}
        style={styles.rememberedDetailsSheet}
        testID={TID.Sheet.RememberedDreamDetails}
      >
        <ScrollView
          style={styles.rememberedDetailsScroll}
          contentContainerStyle={styles.rememberedDetailsContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <RememberedDreamProfileChips presentation="form" {...memoryControls} />
        </ScrollView>
      </StandardBottomSheet>

      {sealing ? (
        // It ends where the dream's page begins, over the whole window.
        <WholeWindow>
          <DreamCaptureSeal name={sealName} mark={sealMark} provisionalName={sealing.provisionalName} date={sealing.date}
            previousPage={sealing.previousPage} askReading={sealing.askReading && readingOffered}
            onNamed={sealNamed} onSealed={sealOpened} />
        </WholeWindow>
      ) : null}
      <MicPermissionRationaleSheet
        visible={showMicRationaleSheet}
        onContinue={handleMicRationaleContinue}
      />
      <DictationOffSheet
        visible={showDictationOffSheet}
        onClose={handleDictationOffClose}
        onUseText={handleDictationOffUseText}
        onRetry={handleDictationOffRetry}
      />
    </>
  );
}

const styles = StyleSheet.create({
  skyFrame: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  modes: { width: '100%', alignSelf: 'center', marginBottom: -12 },
  chatScrollContent: { flex: 1, minHeight: 0 },
  chatMainContent: { minHeight: 0 },
  chatBody: { minHeight: 0 },
  page: {
    flex: 1,
    position: 'relative',
  },
  desktopCloseButton: {
    position: 'absolute',
    left: 16,
    zIndex: 50,
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyboardView: {
    flex: 1,
  },
  desktopColumn: {
    width: '100%',
    maxWidth: 544,
    alignSelf: 'center',
    paddingTop: 24,
  },
  voiceFallbackToast: {
    position: 'relative',
    maxWidth: '100%',
    marginBottom: 4,
  },
  rememberedDetailsSheet: {
    maxHeight: '92%',
  },
  rememberedDetailsScroll: {
    flexShrink: 1,
    maxHeight: 500,
  },
  rememberedDetailsContent: {
    paddingBottom: 8,
  },
  scrollContent: {
    flexGrow: 1,
  },
  scrollView: {
    flex: 1,
  },
  mainContent: {
    flex: 1,
    justifyContent: 'flex-start',
    gap: 16,
    paddingHorizontal: 16,
    paddingVertical: 24,
    position: 'relative',
  },
  mainContentCompact: {
    paddingVertical: 8,
  },
  inlineFooterContent: {
    // Let the document grow with the editor and Save instead of shrinking it
    // to the small landscape viewport.
    flexGrow: 0,
    flexShrink: 0,
    flexBasis: 'auto',
  },
  bodySection: {
    flex: 1,
    justifyContent: 'flex-start',
    gap: 12,
  },
  bodySectionCompact: {
    flexGrow: 0,
    flexShrink: 0,
    flexBasis: 'auto',
    gap: 12,
  },
  fixedFooter: {
    position: 'absolute',
    left: 0,
    right: 0,
    paddingHorizontal: 16,
    zIndex: 40,
  },
  keyboardFooter: {
    flexShrink: 0,
    paddingHorizontal: 16,
    zIndex: 40,
  },
});

/**
 * Capture belongs to one account. Signing in or out while the screen stays mounted
 * (under Settings, for instance) remounts it: the next account starts from its own
 * draft and never sees text the previous one left on screen. The first known
 * account binds the screen without a remount.
 */
export function CaptureScreen() {
  const scope = useRecordingDraftScope();
  const [screen, setScreen] = useState({ scope, key: 0 });
  if (scope !== null && scope !== screen.scope) {
    setScreen({ scope, key: screen.scope === null ? screen.key : screen.key + 1 });
  }
  return <RecordingScreen key={screen.key} draftScope={screen.scope} />;
}

/* @jest-environment jsdom */
import React from 'react';
import type { AlertButton } from 'react-native';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import type { DreamAnalysis } from '@/apps/dreamer/core/types';
import { decodeCaptureDraft, encodeCaptureDraft, encodeCaptureReview } from '@/apps/dreamer/features/capture/draft/reviewDraft';
import { getDreamIdentityKey } from '@/apps/dreamer/core/dream/identity';
import { isInitialDreamCategorizationPending } from '@/apps/dreamer/features/capture/initialDreamCategorization';
import { getFilmCopy } from '@/apps/dreamer/features/guides/films/copy';
import { TID } from '@/shared/platform/testIDs';

// Decorative artwork; expo-image needs a native view the test runtime does not provide.
jest.mock('@/apps/dreamer/features/journal/ui/JournalPaper', () => ({ JournalPaper: () => null }));
jest.mock('@/apps/dreamer/core/ui/NightSkyBand', () => ({ NightSkyBand: () => null }));
// The seal's legend asks whether its face has loaded; expo-font needs native assets the test runtime lacks.
jest.mock('expo-font', () => ({ isLoaded: () => true }));
// The capture conversation keeps its last question in AsyncStorage; the native module is absent here.
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
// The seal's length is a motion choice; these journeys only need it to end before the next page.
jest.mock('@/apps/dreamer/features/journal/story/dreamStoryMotion', () => {
  const actual = jest.requireActual('@/apps/dreamer/features/journal/story/dreamStoryMotion');
  return { ...actual, DREAM_STORY: { ...actual.DREAM_STORY, prologue: 300 } };
});

const mockGetGuestRecordedDreamCount = jest.fn(async () => 0);
const mockSubscribeGuestDreamRecordingCount = jest.fn(() => () => undefined);
const mockAddDream = jest.fn();
const mockTrackDreamSaveMilestone = jest.fn(async (..._args: unknown[]) => undefined);
const dreamSaveCohortShape = expect.objectContaining({ storageKey: 'product-analytics-dream-save-cohort-v1' });
const mockAnalyzeDream = jest.fn();
const mockApplyDreamCategorization = jest.fn();
const mockCategorizeDream = jest.fn();
const mockHasAiConsent = jest.fn(async () => true);
const mockForceStopRecording = jest.fn();
const mockGetInputModePreference = jest.fn();
const mockGetSavedTranscript = jest.fn(async (): Promise<string> => '');
const mockGetRecordingVoiceHintCompleted = jest.fn(async () => true);
const mockSaveTranscript = jest.fn(async (_value: string): Promise<void> => undefined);
// When set, drafts are stored per owner scope, as the real storage service does.
let mockDraftStore: Map<string, string> | null = null;
let mockAuthLoading = false;
const mockBack = jest.fn();
const mockCanGoBack = jest.fn(() => false);
const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockSaveInputModePreference = jest.fn();
const mockStartRecording = jest.fn();
const answerPair = (story: string, answer: string, question = 'What else do you remember?') => `${story}\n\nQuestion : ${question}\nRéponse : ${answer}`;
const mockRequestCaptureQuestion = jest.fn(async () => ({ question: 'What else do you remember?', done: false }));
const mockFormatCaptureNarrative = jest.fn(async (_source: string) => 'A blue garden at dawn. A door was open.');
const mockUseFocusEffect = jest.fn();
const mockStopRecording = jest.fn();
const mockTrackProductEvent = jest.fn().mockResolvedValue(undefined);

let mockQuotaState = { tier: 'free' as 'guest' | 'free' | 'plus', loading: false, error: null as Error | null, usage: { analysis: { used: 0, limit: 3, remaining: 3 } } };

let mockCurrentUser: { id: string } | null = { id: 'user-1' };
let mockDreams: DreamAnalysis[] = [];
let mockMemoryEntry = false;
let mockRecordingParams: Record<string, string | string[]> = {};
let mockFilmsAvailable = false;
let mockPendingRecordingIntent: {
  entryId: string;
  savedDreamId?: number;
  phase: string;
  intent?: 'remembered';
  source?: 'onboarding';
  postSave?: 'confirm_analysis';
} | null = null;
let mockTransitionOnboarding = jest.fn().mockResolvedValue(undefined);
let mockPlatformOS: 'android' | 'ios' | 'web' = 'web';
let mockRecordingPermissionState: 'unknown' | 'granted' | 'denied' = 'unknown';
let mockViewportWidth = 390;
let mockViewportHeight = 844;
let mockBottomInset = 0;
let mockTopInset = 0;
let mockFontScale = 1;
let mockFooterLayout: ((event: any) => void) | undefined;
let mockBottomNavHeight: ((height: number) => void) | undefined;
let mockInSideColumn = false;
let mockSideColumnBar: {
  onSelect: (key: string) => void;
  captureIcon?: string;
  onCapturePress?: () => void;
  capturePressHint?: string;
} | null = null;
const mockDismissTo = jest.fn();
let mockScrollLayout: ((event: any) => void) | undefined;
let mockProgressLayout: ((event: any) => void) | undefined;
const mockScrollToEnd = jest.fn();
let mockKeyboardListeners: Record<string, () => void> = {};
type MockKeyboardEvent = { duration: number; endCoordinates: { screenX: number; screenY: number; width: number; height: number } };
let mockKeyboardSubscribers: Record<string, Set<(event: MockKeyboardEvent) => void>> = {};
let mockOnPartialTranscript: ((text: string) => void) | undefined;
let mockOnNativeEnd: (() => void) | undefined;
let mockSpeechInput = 'waiting';
let mockOnDictationOff: (() => void) | undefined;
let mockOnListeningStart: (() => void) | undefined;
let mockAppStateHandler: ((state: string) => void) | undefined;
const mockAppStateHandlers = new Set<(state: string) => void>();
let mockIsRecording = false;
const mockIsRecordingRef = { current: false };
const mockResolveDeviceSpeechCapability = jest.fn();

/** Once the seal is struck, the journal asks whether to analyse the dream now; the reader answers. */
const answerTheJournal = async (answer: 'now' | 'later' = 'later') => {
  fireEvent.click(await screen.findByTestId(answer === 'now' ? 'btn.dreamCaptureSeal.readNow' : 'btn.dreamCaptureSeal.readLater'));
};

const buildDream = (transcript: string, id = 42): DreamAnalysis => ({
  id,
  transcript,
  title: 'Dream',
  interpretation: '',
  shareableQuote: '',
  imageUrl: '',
  dreamType: 'Symbolic Dream',
  theme: 'calm',
  isAnalyzed: false,
  analysisStatus: 'none',
  chatHistory: [],
});

// The rail of a tablet on its side has its own test.
jest.doMock('@/apps/dreamer/core/navigation/NavigationRail', () => ({ withNavigationRail: (Screen: unknown) => Screen }));
jest.doMock('expo-router', () => ({
  router: {
    back: mockBack,
    canGoBack: mockCanGoBack,
    push: mockPush,
    replace: mockReplace,
    dismissTo: mockDismissTo,
    setParams: jest.fn(),
  },
  useFocusEffect: mockUseFocusEffect,
  useLocalSearchParams: () => mockRecordingParams,
}));

jest.doMock('@/apps/dreamer/features/guides/films/availability', () => ({
  dreamFilmsAvailable: () => mockFilmsAvailable,
}));

jest.doMock('react-native', () => {
  const React = require('react');
  const createElement = (tag: string) => {
    const MockNativeElement = React.forwardRef(
      (
        {
          children,
          onLayout,
          pointerEvents: _pointerEvents,
          style: _style,
          testID,
          ...props
        }: {
          children?: React.ReactNode;
          onLayout?: unknown;
          pointerEvents?: unknown;
          style?: unknown;
          testID?: string;
          [key: string]: any;
        },
        ref: React.ForwardedRef<HTMLElement>
      ) => {
        // The draft count reports its own height.
        if (typeof onLayout === 'function' && testID === TID.Component.RecordingDraftProgress) mockProgressLayout = onLayout as (event: any) => void;
        else if (typeof onLayout === 'function') mockFooterLayout = onLayout as (event: any) => void;
        let nativeStyle: string | undefined;
        try { nativeStyle = _style === undefined ? undefined : JSON.stringify(_style); } catch { nativeStyle = undefined; }
        return React.createElement(tag, { ...props, 'data-testid': testID, 'data-native-style': nativeStyle, ref }, children);
      }
    );
    MockNativeElement.displayName = `MockNative${tag}`;
    return MockNativeElement;
  };
  const MockScrollView = React.forwardRef(
    (
      {
        accessibilityState,
        children,
        contentContainerStyle: _contentContainerStyle,
        keyboardShouldPersistTaps: _keyboardShouldPersistTaps,
        onLayout,
        style,
        testID,
        ...props
      }: {
        accessibilityState?: { busy?: boolean };
        children?: React.ReactNode;
        contentContainerStyle?: unknown;
        keyboardShouldPersistTaps?: unknown;
        onLayout?: (event: any) => void;
        style?: unknown;
        testID?: string;
        [key: string]: any;
      },
      ref: React.ForwardedRef<{ scrollToEnd: () => void; scrollTo: () => void }>
    ) => {
      React.useImperativeHandle(ref, () => ({ scrollToEnd: mockScrollToEnd, scrollTo: jest.fn() }));
      if (onLayout) mockScrollLayout = onLayout;
      return (
        <div {...props} aria-busy={accessibilityState?.busy} data-testid={testID} data-native-style={JSON.stringify(style)}>
          {children}
        </div>
      );
    }
  );
  MockScrollView.displayName = 'MockScrollView';

  const MockPressable = React.forwardRef(
    (
      {
        children,
        onPress,
        testID,
        accessibilityLabel,
        style: _style,
        ...props
      }: {
        children?: React.ReactNode;
        onPress?: () => void;
        testID?: string;
        accessibilityLabel?: string;
        [key: string]: unknown;
      },
      ref: React.ForwardedRef<HTMLButtonElement>
    ) =>
      React.createElement(
        'button',
        {
          ...props,
          'aria-label': accessibilityLabel,
          'data-testid': testID,
          onClick: onPress,
          ref,
          type: 'button',
        },
        children
      )
  );
  MockPressable.displayName = 'MockPressable';

  return {
    __esModule: true,
    // Render the native modal's children here; browser E2E covers its focus trap.
    Modal: ({ visible, children }: { visible?: boolean; children?: React.ReactNode }) =>
      visible ? <div role="dialog">{children}</div> : null,
    AccessibilityInfo: { setAccessibilityFocus: jest.fn() },
    findNodeHandle: () => 1,
    Alert: { alert: jest.fn() },
    BackHandler: { addEventListener: jest.fn(() => ({ remove: jest.fn() })) },
    AppState: {
      addEventListener: (_type: string, handler: (state: string) => void) => {
        mockAppStateHandlers.add(handler);
        mockAppStateHandler = handler;
        return {
          remove: () => {
            mockAppStateHandlers.delete(handler);
          },
        };
      },
    },
    Keyboard: {
      isVisible: () => false,
      // Every subscriber hears the event, as on a device.
      addListener: (event: string, listener: (event: MockKeyboardEvent) => void) => {
        const listeners = (mockKeyboardSubscribers[event] ??= new Set());
        listeners.add(listener);
        // iOS reports the keyboard's animation; none here. A 300 pt keyboard.
        mockKeyboardListeners[event] = () => {
          for (const subscriber of [...listeners]) {
            subscriber({ duration: 0, endCoordinates: { screenX: 0, screenY: 544, width: 390, height: 300 } });
          }
        };
        return { remove: () => { listeners.delete(listener); } };
      },
      dismiss: jest.fn(),
    },
    // The seal's journal and pen are decorative art; these journeys only need it to render.
    Image: () => null,
    KeyboardAvoidingView: createElement('div'),
    StatusBar: { currentHeight: 48 },
    Pressable: MockPressable,
    Platform: {
      get OS() {
        return mockPlatformOS;
      },
      select: (values: Record<string, any>) =>
        values?.[mockPlatformOS] ?? values?.default,
    },
    ScrollView: MockScrollView,
    StyleSheet: {
      absoluteFill: {},
      create: <T extends Record<string, any>>(styles: T) => styles,
      hairlineWidth: 1,
    },
    Text: createElement('span'),
    TextInput: createElement('textarea'),
    View: createElement('div'),
    useWindowDimensions: () => ({
      width: mockViewportWidth,
      height: mockViewportHeight,
      scale: 1,
      fontScale: mockFontScale,
    }),
  };
});

jest.doMock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: mockTopInset, bottom: mockBottomInset, left: 0, right: 0 }),
}));

jest.doMock('expo-linear-gradient', () => ({
  LinearGradient: ({ testID }: any) => <div data-testid={testID} />,
}));


jest.doMock('@/apps/dreamer/core/navigation/SideColumnTabBarContext', () => ({
  useTabBarInSideColumn: () => mockInSideColumn,
  useSideColumnTabBar: (_owner: string, bar: typeof mockSideColumnBar) => {
    mockSideColumnBar = bar;
    return mockInSideColumn;
  },
}));

jest.doMock('@/apps/dreamer/core/navigation/NoctaliaBottomNav', () => ({
  BOTTOM_NAV_HREFS: {
    home: '/(tabs)',
    journal: '/(tabs)/journal',
    addDream: '/recording',
    stats: '/(tabs)/statistics',
    explore: '/(tabs)/explore',
  },
  NoctaliaBottomNav: ({ onBarHeightChange, onCapturePress }: { onBarHeightChange?: (height: number) => void; onCapturePress?: () => void }) => {
    mockBottomNavHeight = onBarHeightChange;
    return <div data-testid="recording-bottom-nav" onClick={onCapturePress} />;
  },
}));

jest.doMock('@/shared/ui/DreamerBackground', () => ({
  DreamerArtworkWindow: () => null, DreamerBackground: () => null,
}));


jest.doMock('@/apps/dreamer/features/capture/ui/RecordingInputModeSelect', () => ({
  RecordingInputModeSelect: ({
    onChange,
    value,
  }: {
    onChange: (value: 'text' | 'voice') => void;
    value: 'text' | 'voice';
  }) => (
    <div data-testid="recording-mode" data-value={value}>
      <button data-testid="recording-mode-text" onClick={() => onChange('text')}>
        Text
      </button>
      <button data-testid="recording-mode-voice" onClick={() => onChange('voice')}>
        Voice
      </button>
    </div>
  ),
}));

jest.doMock('@/apps/dreamer/features/capture/ui/RecordingTextInput', () => {
  const React = require('react');
  const RecordingTextInput = React.forwardRef(
    (
      {
        disabled,
        layout,
        room,
        onChange,
        onSelectionChange,
        onSwitchToVoice,
        onOpenDetails,
        onClear,
        showVoiceHint,
        voiceStatus,
        listeningLabel,
        placeholder,
        inputAccessibilityLabel,
        value,
        inputTestID = TID.Input.DreamTranscript,
      }: {
        disabled?: boolean;
        layout: string;
        room?: number;
        onChange: (value: string) => void;
        onSelectionChange?: (event: { nativeEvent: { selection: { start: number; end: number } } }) => void;
        onSwitchToVoice: () => void;
        onOpenDetails?: () => void;
        onClear?: () => void;
        showVoiceHint?: boolean;
        voiceStatus?: string;
        listeningLabel?: string;
        placeholder?: string;
        inputAccessibilityLabel?: string;
        value: string;
        inputTestID?: string;
      },
      ref: React.ForwardedRef<HTMLTextAreaElement>
    ) => (
      <div data-layout={layout} data-room={room} data-testid="recording-composer">
        {onOpenDetails ? <button data-testid={TID.Button.RememberedDreamMetadataToggle} onClick={onOpenDetails}>Details</button> : null}
        {onClear && value ? <button data-testid={TID.Button.ClearDream} onClick={onClear}>Clear</button> : null}
        {showVoiceHint ? <span data-testid="recording-voice-hint">Voice hint</span> : null}
        <textarea
          ref={ref}
          data-testid={inputTestID}
          placeholder={placeholder}
          aria-label={inputAccessibilityLabel}
          disabled={disabled}
          onChange={(event) => onChange(event.currentTarget.value)}
          onSelect={(event) => onSelectionChange?.({ nativeEvent: { selection: {
            start: event.currentTarget.selectionStart,
            end: event.currentTarget.selectionEnd,
          } } })}
          value={value}
        />
        <button data-testid="recording-voice-control" data-status={voiceStatus} data-label={listeningLabel} onClick={onSwitchToVoice}>
          Voice
        </button>
      </div>
    )
  );
  RecordingTextInput.displayName = 'MockRecordingTextInput';
  return { RecordingTextInput };
});

jest.doMock('@/apps/dreamer/features/capture/conversation/api', () => ({ requestCaptureQuestion: mockRequestCaptureQuestion, formatCaptureNarrative: mockFormatCaptureNarrative }));

jest.doMock('@/apps/dreamer/features/capture/ui/RecordingConversation', () => ({
  RecordingConversation: (props: any) => {
    const Editor = jest.requireMock('@/apps/dreamer/features/capture/ui/RecordingTextInput').RecordingTextInput;
    return <>
      <Editor layout="voiceFirst" value={props.transcript} onChange={props.onAnswerChange}
        onSwitchToVoice={props.onVoice} voiceStatus={props.voiceStatus} listeningLabel={props.listeningLabel} disabled={props.disabled} />
      <textarea data-testid="conversation-answer" value={props.answer} onChange={(event) => props.onAnswerChange(event.currentTarget.value)} />
      <span data-testid="conversation-story">{props.storyTranscript}</span>
      <span data-testid="conversation-question">{props.question}</span>
      {props.needsDecision ? <button data-testid="conversation-continue-questions" onClick={props.onContinueQuestions}>Continue questions</button> : null}
      <button data-testid="conversation-finish" disabled={props.finishDisabled} onClick={props.onFinish}>Done</button>
      <button data-testid="conversation-restart" onClick={props.onRestart}>Restart</button>
      <button data-testid="conversation-mute" onClick={props.onMute}>Mute</button>
      <button data-testid="conversation-submit" onClick={props.onAnswerSubmit}>Send</button>
      <button data-testid="recording-review-transcript" onClick={props.onReview}>Review</button>
      {props.review ? <div data-testid="capture-review-card">
        <textarea data-testid="capture-review-text" value={props.review.text} onChange={(event) => props.onReviewChange(event.currentTarget.value)} />
        <button data-testid="capture-review-exit" onClick={props.onExitReview}>Exit</button>
        <button data-testid="recording-save" disabled={props.disabled || !!props.answer.trim()} onClick={props.onSave}>Save</button>
      </div> : null}
    </>;
  },
}));

jest.doMock('@/apps/dreamer/features/capture/ui/CaptureDraftEditor', () => ({
  CaptureDraftEditor: ({ draft, disabled, onChange, onClose }: any) => <div data-testid="capture-draft-editor">
    {draft.sections.map((section: any, index: number) => <div key={index}>
      <span>{section.question}</span>
      <textarea data-testid={`capture-adjust-section-${index}`} value={section.text} disabled={disabled}
        onChange={(event) => onChange(index, event.currentTarget.value)} />
    </div>)}
    <button data-testid="capture-adjust-close" disabled={disabled} onClick={onClose}>Close</button>
  </div>,
}));

jest.doMock('@/apps/dreamer/features/capture/ui/RecordingFooter', () => ({
  RecordingFooter: ({
    isSaveDisabled,
    saveButtonLabel,
    saveHint,
    onSave,
    onCompleteWithHelp,
  }: {
    isSaveDisabled: boolean;
    saveButtonLabel: string;
    saveHint?: string;
    onSave: () => void;
    onCompleteWithHelp?: () => void;
  }) => (
    <><button aria-description={saveHint} data-testid="recording-save" disabled={isSaveDisabled} onClick={onSave}>
      {saveButtonLabel}
    </button>
    {onCompleteWithHelp ? <button data-testid="recording-complete-with-help" disabled={isSaveDisabled} onClick={onCompleteWithHelp}>Help</button> : null}</>
  ),
}));

jest.doMock('@/apps/dreamer/features/capture/ui/RecordingSheets', () => ({
  MicPermissionRationaleSheet: ({
    onContinue,
    visible,
  }: {
    onContinue: () => void;
    visible: boolean;
  }) =>
    visible ? (
      <div data-testid="mic-rationale">
        <button data-testid="mic-rationale-continue" onClick={onContinue}>
          Continue
        </button>
      </div>
    ) : null,
  DictationOffSheet: ({
    onClose,
    onRetry,
    onUseText,
    visible,
  }: {
    onClose: () => void;
    onRetry: () => void;
    onUseText: () => void;
    visible: boolean;
  }) =>
    visible ? (
      <div data-testid="dictation-off">
        <button data-testid="dictation-off-retry" onClick={onRetry}>
          Retry
        </button>
        <button data-testid="dictation-off-text" onClick={onUseText}>
          Type
        </button>
        <button data-testid="dictation-off-close" onClick={onClose}>
          Close
        </button>
      </div>
    ) : null,
  QuotaLimitSheet: () => null,
}));

jest.doMock('@/apps/dreamer/features/capture/ui/RememberedDreamProfileChips', () => ({
  RememberedDreamProfileChips: ({ rememberedKind, approximatePeriod, strongestFragment, onApproximatePeriodChange }: any) =>
    <button data-testid="details-period" onClick={() => onApproximatePeriodChange(approximatePeriod ? undefined : 'childhood')}>
      {[rememberedKind, approximatePeriod, strongestFragment].filter(Boolean).join(' ')}
    </button>,
}));

jest.doMock('@/apps/dreamer/core/ui/Toast', () => ({
  Toast: ({ message, testID }: { message: string; testID?: string }) => (
    <div data-testid={testID}>{message}</div>
  ),
}));

jest.doMock('@/shared/ui/StandardBottomSheet', () => ({
  StandardBottomSheet: ({ visible, title, subtitle, actions, onClose, testID, children }: any) => visible ? <div data-testid={testID}>
    {children}
    <span>{title}</span><span>{subtitle}</span>
    <button data-testid={actions.primaryTestID} disabled={actions.primaryDisabled || actions.primaryLoading} onClick={actions.onPrimary}>{actions.primaryLabel}</button>
    {actions.secondaryLabel ? <button data-testid={actions.secondaryTestID} disabled={actions.secondaryDisabled} onClick={actions.onSecondary}>{actions.secondaryLabel}</button> : null}
    {actions.linkLabel ? <button data-testid={actions.linkTestID} onClick={actions.onLink}>{actions.linkLabel}</button> : null}
    <button data-testid={`${testID}-close`} onClick={onClose}>Close sheet</button>
  </div> : null,
}));

jest.doMock('@/shared/ui/icon-symbol', () => ({
  IconSymbol: ({ name }: { name: string }) => <span data-testid={`icon-${name}`} />,
}));

jest.doMock('@/shared/auth/AuthContext', () => ({
  useAuth: () => ({ user: mockCurrentUser, loading: mockAuthLoading }),
}));

jest.doMock('@/apps/dreamer/features/journal/DreamsContext', () => ({
  useDreamsData: () => ({
    addDream: mockAddDream,
    analyzeDream: mockAnalyzeDream,
    applyDreamCategorization: mockApplyDreamCategorization,
    dreams: mockDreams,
    reloadDreams: jest.fn(),
    updateDream: jest.fn(),
  }),
  useDreamsActions: () => ({
    addDream: mockAddDream,
    analyzeDream: mockAnalyzeDream,
    applyDreamCategorization: mockApplyDreamCategorization,
    dreams: mockDreams,
    reloadDreams: jest.fn(),
    updateDream: jest.fn(),
  }),
}));

jest.doMock('@/apps/dreamer/features/quota/providers/GuestDreamCounter', () => ({
  getGuestRecordedDreamCount: mockGetGuestRecordedDreamCount,
  subscribeGuestDreamRecordingCount: mockSubscribeGuestDreamRecordingCount,
}));

jest.doMock('@/shared/i18n/LanguageContext', () => ({
  useLanguage: () => ({ language: 'fr' }),
}));

jest.doMock('@/apps/dreamer/features/onboarding/OnboardingContext', () => ({
  useOnboarding: () => ({
    scope: 'guest',
    state: {
      status: 'in_progress',
      step: 'intro',
      selectedPath: null,
      completionReason: null,
      pendingRecordingIntent: mockPendingRecordingIntent,
      completedAt: null,
    },
    transition: mockTransitionOnboarding,
  }),
}));

jest.doMock('@/shared/design/ThemeContext', () => ({
  useTheme: () => ({
    mode: 'dark',
    colors: {
      accent: '#6f62b5',
      accentText: '#55479c',
      accentDark: '#55479c',
      accentLight: '#988de0',
      backgroundCard: '#221b3b',
      backgroundSecondary: '#2f274f',
      backgroundDark: '#0b0a12',
      divider: '#3a3357',
      overlay: 'rgba(0,0,0,.4)',
      textPrimary: '#fff',
      textSecondary: '#c7c2d7',
      textTertiary: '#9a93b4',
      textOnAccentSurface: '#fff',
      navbarBg: '#0b0a12',
      navbarBorder: '#3a3357',
      navbarTextActive: '#fff',
      navbarTextInactive: '#9a93b4',
    },
  }),
}));

jest.doMock('@/apps/dreamer/features/quota/useQuota', () => ({
  useQuota: () => ({
    canAnalyzeNow: true,
    quotaStatus: { ...mockQuotaState, canAnalyze: mockQuotaState.tier === 'plus' || mockQuotaState.usage.analysis.remaining > 0 },
    ...mockQuotaState,
  }),
}));

jest.doMock('@/apps/dreamer/core/speech/useRecordingSession', () => ({
  useRecordingSession: ({
    onDictationOff,
    onListeningStart,
    onNativeEnd,
    onPartialTranscript,
  }: {
    onDictationOff?: () => void;
    onListeningStart?: () => void;
    onNativeEnd?: () => void;
    onPartialTranscript?: (text: string) => void;
  }) => {
    mockOnDictationOff = onDictationOff;
    mockOnListeningStart = onListeningStart;
    mockOnNativeEnd = onNativeEnd;
    mockOnPartialTranscript = onPartialTranscript;
    return {
      forceStopRecording: mockForceStopRecording,
      isRecording: mockIsRecording,
      isSpeechListening: mockIsRecording,
      speechInput: mockSpeechInput,
      isRecordingRef: mockIsRecordingRef,
      recordingPermissionState: mockRecordingPermissionState,
      startRecording: mockStartRecording,
      stopRecording: mockStopRecording,
    };
  },
}));

jest.doMock('@/shared/i18n/useTranslation', () => ({
  useTranslation: () => ({
    t: (key: string) => (key.startsWith('journal.persistence.') || key === 'recording.conversation.question_label' || key === 'recording.conversation.answer_label')
      ? require('@/shared/i18n/locales/fr').default[key]
      : key,
  }),
}));

jest.doMock('@/shared/platform/accessibility', () => ({
  blurActiveElement: jest.fn(),
}));

jest.doMock('@/shared/auth/auth', () => ({
  signOut: jest.fn(),
}));

jest.doMock('@/apps/dreamer/core/lib/activationAnalytics', () => ({
  buildFirstValueProperties: () => ({}),
}));

jest.doMock('@/apps/dreamer/features/analysis/request', () => ({
  isResumableAnalysisRequest: () => false,
}));

jest.doMock('@/shared/analytics/analytics', () => ({
  getRecordingDurationBucket: () => 'none',
  getTranscriptLengthBucket: () => 'short',
  getTranscriptLengthBucketFromLength: () => 'short',
  trackProductEvent: mockTrackProductEvent,
  trackProductAnalyticsCohort: mockTrackDreamSaveMilestone,
}));

jest.doMock('@/apps/dreamer/core/dream/utils', () => ({
  buildDraftDream: (transcript: string) => buildDream(transcript, 1),
  buildRememberedDream: (transcript: string, memory: unknown) => ({ ...buildDream(transcript, 1), memory }),
}));

jest.doMock('@/shared/platform/env', () => ({
  isPerformanceTracingEnabled: () => false,
  isMockModeEnabled: () => false,
}));

jest.doMock('@/apps/dreamer/core/lib/locale', () => ({
  getTranscriptionLocale: () => 'fr-FR',
  getFormattingLocale: () => 'fr-FR',
}));

jest.doMock('@/shared/platform/logger', () => ({
  createScopedLogger: () => ({
    debug: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
  }),
}));

jest.doMock('@/apps/dreamer/features/onboarding/state', () => ({
  parseRecordingRouteParams: jest.requireActual('@/apps/dreamer/features/onboarding/state').parseRecordingRouteParams,
  resolvePendingAnalysisRestart: () => 'none',
  resolveRecordingEntryIntent: (...args: unknown[]) => mockMemoryEntry ? {
    entryId: 'memory-entry', source: 'journal', origin: 'route', intent: 'remembered', mode: 'text',
  } : jest.requireActual('@/apps/dreamer/features/onboarding/state').resolveRecordingEntryIntent(...args),
}));

jest.doMock('@/apps/dreamer/features/capture/activation', () => ({
  resolveRememberedCaptureSource: () => 'journal',
}));

jest.doMock('@/apps/dreamer/features/capture/recall/transcriptMerge', () => ({
  combineTranscript: ({ addition, base }: { addition: string; base: string }) => ({
    text: [base, addition].filter(Boolean).join(' '),
    truncated: false,
  }),
}));

jest.doMock('@/apps/dreamer/features/analysis/ai', () => ({
  categorizeDream: mockCategorizeDream,
}));

jest.doMock('@/apps/dreamer/core/lib/aiConsent', () => ({
  hasAiConsent: (...args: unknown[]) => mockHasAiConsent(...args),
  requestAiConsent: jest.fn(async () => true),
}));

jest.doMock('@/apps/dreamer/core/speech/nativeRecognition', () => {
  const actual = jest.requireActual('@/apps/dreamer/core/speech/nativeRecognition') as typeof import('@/apps/dreamer/core/speech/nativeRecognition');
  return {
    resolveDeviceSpeechCapability: mockResolveDeviceSpeechCapability,
    shouldRestartHandsFreeSpeech: actual.shouldRestartHandsFreeSpeech,
  };
});

jest.doMock('@/apps/dreamer/core/preferences', () => ({
  getRecordingInputModePreference: mockGetInputModePreference,
  getRecordingVoiceHintCompleted: mockGetRecordingVoiceHintCompleted,
  saveRecordingInputModePreference: mockSaveInputModePreference,
  saveRecordingVoiceHintCompleted: jest.fn().mockResolvedValue(undefined),
}));
jest.doMock('@/apps/dreamer/features/capture/draftStorage', () => ({
  getSavedTranscript: mockGetSavedTranscript,
  getRecordingDraft: async (scope: string) => {
    const value = mockDraftStore ? mockDraftStore.get(scope) : await mockGetSavedTranscript();
    return value ? { status: 'loaded', value } : { status: 'absent' };
  },
  saveTranscript: async (value: string, scope: string) => {
    await mockSaveTranscript(value);
    mockDraftStore?.set(scope, value);
  },
}));

const { default: RecordingScreen } = require('@/app/recording');
const AsyncStorage = require('@react-native-async-storage/async-storage');
const { DreamPersistenceError } = require('@/apps/dreamer/features/journal/storage/storageRead');
const { Alert } = require('react-native');
const { default: frenchTranslations } = require('@/shared/i18n/locales/fr');
const { getBottomNavigationLayout } = require('@/shared/design/layout');
const { RECORDING_DRAFT_AUTOSAVE_DELAY_MS } = require('@/apps/dreamer/features/capture/draft/useRecordingDraftPersistence');

const pendingDraftReads = new Set<(value: string) => void>();

function deferredDraftRead() {
  let resolve!: (value: string) => void;
  const promise = new Promise<string>((complete) => { resolve = complete; });
  pendingDraftReads.add(resolve);
  return { promise, resolve };
}

async function awaitEditorReady() {
  await waitFor(() => {
    expect(
      (screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).disabled
    ).toBe(false);
    expect(screen.getByTestId(TID.Screen.Recording).getAttribute('aria-busy')).toBe('false');
  });
}

/**
 * A tap, then all it started: the handlers behind the microphone are asynchronous, and a
 * person's next gesture always lands after they have settled.
 */
async function tap(testID: string) {
  await act(async () => { fireEvent.click(screen.getByTestId(testID)); });
}

async function advancePastAutosaveWindow() {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(RECORDING_DRAFT_AUTOSAVE_DELAY_MS + 100);
  });
}

function getCaptureSaveAction() {
  return screen.queryByTestId('recording-save') ?? screen.getByTestId('conversation-finish');
}

describe('Recording screen', () => {
  it.each([[640, 320], [915, 412]])('keeps one Save action and the draft when rotating through compact %i by %i dp', async (width: number, height: number) => {
    mockPlatformOS = 'android';
    mockBottomInset = 24;
    for (const scale of [1, 1.5, 2]) {
      for (const footerHeight of [86, 128]) {
        mockFontScale = scale;
        mockViewportWidth = height;
        mockViewportHeight = width;
        const view = render(<RecordingScreen />);
        await awaitEditorReady();
        act(() => mockFooterLayout?.({ nativeEvent: { layout: { height: footerHeight } } }));
        const draft = 'A blue room with rain at the window.';
        fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), { target: { value: draft } });

        mockViewportWidth = width;
        mockViewportHeight = height;
        view.rerender(<RecordingScreen />);
        const navHeight = getBottomNavigationLayout(width, height, scale).barHeight;
        act(() => mockBottomNavHeight?.(navHeight + 24));
        const scroll = screen.getByTestId(TID.Screen.Recording);
        const save = getCaptureSaveAction() as HTMLButtonElement;
        expect(screen.getAllByTestId('recording-save')).toHaveLength(1);
        expect(scroll.contains(save)).toBe(true);
        expect(save.disabled).toBe(false);
        const styles = JSON.parse(scroll.getAttribute('data-native-style') ?? '[]');
        const style = Object.assign({}, ...styles.filter(Boolean));
        expect(style.marginBottom).toBe(navHeight + 24);
        expect(height - (style.marginBottom ?? 0)).toBeGreaterThanOrEqual(120);

        for (const event of ['keyboardDidShow', 'keyboardDidHide']) {
          act(() => mockKeyboardListeners[event]?.());
          expect(screen.getAllByTestId('recording-save')).toHaveLength(1);
          expect(screen.getByTestId(TID.Screen.Recording).contains(getCaptureSaveAction())).toBe(true);
          expect((screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).value).toBe(draft);
        }

        mockViewportWidth = height;
        mockViewportHeight = width;
        view.rerender(<RecordingScreen />);
        expect(screen.getAllByTestId('recording-save')).toHaveLength(1);
        expect(screen.getByTestId(TID.Screen.Recording).contains(getCaptureSaveAction())).toBe(false);
        expect((screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).value).toBe(draft);
        view.unmount();
      }
    }
  });

  it.each([568, 640])('preserves a positive scroll viewport on a 320 by %i dp phone at 200%% text', async (height: number) => {
    mockPlatformOS = 'android';
    mockFontScale = 2;
    mockViewportWidth = 320;
    mockViewportHeight = height;
    mockBottomInset = 24;
    const navHeight = getBottomNavigationLayout(320, height, 2).barHeight;
    render(<RecordingScreen />);
    await awaitEditorReady();
    act(() => {
      mockFooterLayout?.({ nativeEvent: { layout: { height: 128 } } });
      mockBottomNavHeight?.(navHeight + 24);
    });
    const styles = JSON.parse(screen.getByTestId(TID.Screen.Recording).getAttribute('data-native-style') ?? '[]');
    const style = Object.assign({}, ...styles.filter(Boolean));
    expect(style.marginBottom).toBe(navHeight + 24 + 128);
    expect(height - style.marginBottom).toBeGreaterThanOrEqual(100);
    expect(screen.getByTestId(TID.Input.DreamTranscript)).toBeTruthy();
  });

  // Larger text makes Save's footer and the navigation taller: on an 844 dp window the scroll
  // view stops above both, at the height each one measures at that scale.
  it.each([
    [1, 96, 84, 180],
    [1.5, 132, 100, 232],
    [2, 168, 116, 284],
  ])('keeps scrolling above the measured footer and navigation at scale %s', async (
    fontScale: number,
    footerHeight: number,
    navHeight: number,
    expectedMargin: number,
  ) => {
    mockPlatformOS = 'android';
    mockFontScale = fontScale;
    render(<RecordingScreen />);
    await awaitEditorReady();

    act(() => {
      mockFooterLayout?.({ nativeEvent: { layout: { height: footerHeight } } });
      mockBottomNavHeight?.(navHeight);
    });

    const styles = JSON.parse(screen.getByTestId(TID.Screen.Recording).getAttribute('data-native-style') ?? '[]');
    const style = Object.assign({}, ...styles.filter(Boolean));
    expect(style.marginBottom).toBe(expectedMargin);
    expect(screen.getByTestId(TID.Screen.Recording).contains(getCaptureSaveAction())).toBe(false);
  });

  // Below a top inset the editor's top also clears the status bar's veil: 28 points, not 12.
  it.each([
    [0, '248', '210'],
    [47, '232', '194'],
  ])('fits the editor above the keyboard and leaves no empty end for Save (top inset %i)', async (topInset: number, room: string, roomAfterTyping: string) => {
    mockPlatformOS = 'android';
    mockTopInset = topInset;
    mockBottomInset = 34;
    mockViewportWidth = 466;
    mockViewportHeight = 678;
    render(<RecordingScreen />);
    await awaitEditorReady();
    act(() => mockFooterLayout?.({ nativeEvent: { layout: { height: 64 } } }));
    act(() => mockKeyboardListeners.keyboardDidShow?.());
    act(() => { jest.advanceTimersByTime(32); });
    mockScrollToEnd.mockClear();

    // A short window above the keyboard: 278 points between the top of the view and Save.
    act(() => {
      mockScrollLayout?.({ nativeEvent: { layout: { height: 278 } } });
      mockProgressLayout?.({ nativeEvent: { layout: { height: 21 } } });
    });
    act(() => { jest.advanceTimersByTime(32); });

    const composer = screen.getByTestId('recording-composer');
    // 278, less 12 above the editor and its 2 of border, and the 16 padding: a short dream shows
    // no draft count, so its height does not count.
    expect(composer.getAttribute('data-room')).toBe(room);
    // The document is the editor's section and its padding: Save, after the scroll view, adds nothing.
    const documentStyles = JSON.parse(composer.parentElement?.parentElement?.getAttribute('data-native-style') ?? '[]');
    expect(Object.assign({}, ...documentStyles.flat().filter(Boolean)).paddingBottom).toBe(16);
    // Scrolled to the end again once the keyboard has shown (on iOS, after the view's animation).
    act(() => mockKeyboardListeners.keyboardDidShow?.());
    act(() => { jest.advanceTimersByTime(32); });
    expect(mockScrollToEnd).toHaveBeenCalledTimes(1);

    // Once the writer types, another keyboard leaves the scroll where the writer has it.
    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), { target: { value: 'A station full of clocks.' } });
    act(() => {
      mockKeyboardListeners.keyboardDidShow?.();
      mockScrollLayout?.({ nativeEvent: { layout: { height: 240 } } });
    });
    act(() => { jest.advanceTimersByTime(32); });
    expect(mockScrollToEnd).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('recording-composer').getAttribute('data-room')).toBe(roomAfterTyping);

    act(() => mockKeyboardListeners.keyboardDidHide?.());
    expect(screen.getByTestId('recording-composer').getAttribute('data-room')).toBeNull();
  });

  it.each([['ios', 'keyboardWillShow', 0], ['android', 'keyboardDidShow', 16 + 34]])('ends the folded iPhone Duo\'s document for the %s keyboard', async (os: string, showEvent: string, end: number) => {
    mockPlatformOS = os as typeof mockPlatformOS;
    mockBottomInset = 34;
    mockViewportWidth = 678;
    mockViewportHeight = 466;
    render(<RecordingScreen />);
    await awaitEditorReady();
    const documentEnd = () => {
      const styles = JSON.parse(screen.getByTestId('recording-composer').parentElement?.parentElement?.getAttribute('data-native-style') ?? '[]');
      return Object.assign({}, ...styles.flat().filter(Boolean)).paddingBottom;
    };
    // Save follows the editor in this short window.
    expect(screen.getByTestId(TID.Screen.Recording).contains(getCaptureSaveAction())).toBe(true);
    expect(documentEnd()).toBe(16);
    act(() => { jest.advanceTimersByTime(32); });
    mockScrollToEnd.mockClear();

    // On iOS Save keeps only its own 8 points above the keyboard, which covers the home indicator:
    // on the Duo the view above it is 220 points, and an end padded for the indicator took the
    // writing area's first line off the screen.
    act(() => mockKeyboardListeners[showEvent]?.());
    expect(screen.getByTestId(TID.Screen.Recording).contains(getCaptureSaveAction())).toBe(true);
    expect(documentEnd()).toBe(end);
    // Save comes into view above the keyboard, though no footer outside the document was ever
    // measured: Capture first shown folded.
    act(() => { jest.advanceTimersByTime(32); });
    expect(mockScrollToEnd).toHaveBeenCalled();
  });

  beforeEach(() => {
    // A question saved by one test must not reopen in the next.
    void AsyncStorage.clear();
    jest.useFakeTimers();
    mockCurrentUser = { id: 'user-1' };
    mockAuthLoading = false;
    mockDraftStore = null;
    mockGetGuestRecordedDreamCount.mockResolvedValue(0);
    mockQuotaState = { tier: 'free', loading: false, error: null, usage: { analysis: { used: 0, limit: 3, remaining: 3 } } };
    mockDreams = [];
    mockMemoryEntry = false;
    mockRecordingParams = {};
    mockFilmsAvailable = false;
    mockPendingRecordingIntent = null;
    mockTransitionOnboarding = jest.fn().mockResolvedValue(undefined);
    mockPlatformOS = 'web';
    mockRecordingPermissionState = 'unknown';
    mockViewportWidth = 390;
    mockViewportHeight = 844;
    mockBottomInset = 0;
    mockTopInset = 0;
    mockFontScale = 1;
    mockFooterLayout = undefined;
    mockBottomNavHeight = undefined;
    mockInSideColumn = false;
    mockSideColumnBar = null;
    mockDismissTo.mockClear();
    mockScrollLayout = undefined;
    mockProgressLayout = undefined;
    mockScrollToEnd.mockClear();
    mockKeyboardListeners = {};
    mockKeyboardSubscribers = {};
    mockOnPartialTranscript = undefined;
    mockOnNativeEnd = undefined;
    mockSpeechInput = 'waiting';
    mockOnDictationOff = undefined;
    mockOnListeningStart = undefined;
    mockAppStateHandler = undefined;
    mockAppStateHandlers.clear();
    mockIsRecording = false;
    mockIsRecordingRef.current = false;
    mockGetSavedTranscript.mockReset();
    mockSaveTranscript.mockReset();
    mockGetSavedTranscript.mockResolvedValue('');
    mockGetRecordingVoiceHintCompleted.mockResolvedValue(true);
    mockSaveTranscript.mockResolvedValue(undefined);
    mockAddDream.mockImplementation(async (dream: DreamAnalysis) => ({ ...dream, id: 42 }));
    mockAnalyzeDream.mockImplementation(async (id: number, transcript: string) => ({
      ...buildDream(transcript, id),
      isAnalyzed: true,
      analysisStatus: 'done',
    }));
    mockApplyDreamCategorization.mockResolvedValue(null);
    mockHasAiConsent.mockResolvedValue(true);
    mockCategorizeDream.mockResolvedValue({
      dreamType: 'Symbolic Dream',
      theme: 'calm',
      title: 'Dream',
    });
    mockForceStopRecording.mockResolvedValue(undefined);
    mockGetInputModePreference.mockResolvedValue('text');
    mockSaveInputModePreference.mockResolvedValue(undefined);
    mockStartRecording.mockImplementation(async () => {
      mockIsRecordingRef.current = true;
      return { success: true };
    });
    mockStopRecording.mockImplementation(async () => {
      mockIsRecordingRef.current = false;
      return { transcript: '' };
    });
    mockCanGoBack.mockReturnValue(false);
    mockResolveDeviceSpeechCapability.mockReset();
    mockResolveDeviceSpeechCapability.mockResolvedValue({
      tier: 'on_device',
      reason: 'locale_installed',
      requiresOnDeviceRecognition: true,
      localAlternatives: [],
    });
  });

  afterEach(async () => {
    try {
      cleanup();
    } finally {
      // A failed assertion must not strand a read on the shared storage queue.
      await act(async () => {
        pendingDraftReads.forEach((resolve) => resolve(''));
        pendingDraftReads.clear();
      });
      jest.clearAllMocks();
      jest.useRealTimers();
    }
  });

  it('reviews the narrative before saving, then seals it into its saved moment with the original answered questions', async () => {
    mockGetInputModePreference.mockResolvedValue('voice');
    render(<RecordingScreen />);
    await awaitEditorReady();
    expect(screen.queryByTestId('recording-complete-with-help')).toBeNull();
    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), { target: { value: 'A blue garden at dawn' } });
    fireEvent.click(screen.getByTestId('conversation-submit'));
    await waitFor(() => expect(screen.getByTestId('conversation-question').textContent).toBe('What else do you remember?'));
    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), { target: { value: 'A door was open.' } });
    fireEvent.click(screen.getByTestId('conversation-submit'));
    fireEvent.click(screen.queryByTestId('conversation-finish') ?? getCaptureSaveAction());
    await screen.findByTestId('capture-review-text');
    expect(mockAddDream).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId('capture-review-text'), { target: { value: 'My corrected account.' } });
    fireEvent.click(getCaptureSaveAction());
    // A told dream enters the story like a written one: the seal, then its saved moment.
    await screen.findByTestId(TID.Component.DreamCaptureSeal);
    await answerTheJournal();
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({ pathname: '/journal/[id]', params: { id: '42', saved: '1' } }));
    expect(mockAddDream).toHaveBeenCalledWith(expect.objectContaining({ transcript: 'My corrected account.', captureOriginalTranscript: answerPair('A blue garden at dawn', 'A door was open.') }));
    expect(mockAnalyzeDream).not.toHaveBeenCalled();
  });

  it('weaves the answers into one account after the third answer and saves it with the original exchanges', async () => {
    mockGetInputModePreference.mockResolvedValue('voice');
    render(<RecordingScreen />);
    await awaitEditorReady();
    fireEvent.change(screen.getByTestId('conversation-answer'), { target: { value: 'A garden.' } });
    await tap('conversation-submit');
    let expected = 'A garden.';
    for (const answer of ['Blue flowers.', 'A bird.', 'It was quiet.']) {
      expected = answerPair(expected, answer);
      fireEvent.change(screen.getByTestId('conversation-answer'), { target: { value: answer } });
      await tap('conversation-submit');
    }
    expect(mockRequestCaptureQuestion).toHaveBeenCalledTimes(3);
    await waitFor(() => expect((screen.getByTestId('capture-review-text') as HTMLTextAreaElement).value).toBe('A blue garden at dawn. A door was open.'));
    expect(mockFormatCaptureNarrative).toHaveBeenCalledTimes(1);
    expect(mockFormatCaptureNarrative).toHaveBeenCalledWith(expected, 'fr', expect.anything());
    expect(mockAddDream).not.toHaveBeenCalled();
    fireEvent.click(getCaptureSaveAction());
    await waitFor(() => expect(mockAddDream).toHaveBeenCalledWith(expect.objectContaining({ transcript: 'A blue garden at dawn. A door was open.', captureOriginalTranscript: expected })));
    expect(mockRequestCaptureQuestion).toHaveBeenCalledTimes(3);
    expect(mockFormatCaptureNarrative).toHaveBeenCalledTimes(1);
  });

  it('preserves the exact question for a one-word answer in the draft, restored editor and direct save', async () => {
    const question = 'De quelle couleur était la plage ?';
    const expected = answerPair('Une plage.', 'Noire.', question);
    mockGetInputModePreference.mockResolvedValue('voice');
    mockGetSavedTranscript.mockResolvedValueOnce('Une plage.');
    mockRequestCaptureQuestion.mockResolvedValueOnce({ question, done: false });
    const { unmount } = render(<RecordingScreen />);
    await awaitEditorReady();
    await waitFor(() => expect(screen.getByTestId('conversation-question').textContent).toBe(question));
    const calls = mockRequestCaptureQuestion.mock.calls.length;
    fireEvent.change(screen.getByTestId('conversation-answer'), { target: { value: 'Noire.' } });
    act(() => mockAppStateHandler?.('background'));
    await waitFor(() => expect(mockSaveTranscript).toHaveBeenLastCalledWith(expected));
    expect(screen.getByTestId('conversation-story').textContent).toBe('Une plage.');
    expect(mockRequestCaptureQuestion).toHaveBeenCalledTimes(calls);
    unmount();

    mockGetSavedTranscript.mockResolvedValueOnce(expected);
    mockGetInputModePreference.mockResolvedValueOnce('text');
    render(<RecordingScreen />);
    await awaitEditorReady();
    expect((screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).value).toBe(expected);
    fireEvent.click(getCaptureSaveAction());
    await waitFor(() => expect(mockAddDream).toHaveBeenCalledWith(expect.objectContaining({ transcript: expected })));
    expect(mockAnalyzeDream).not.toHaveBeenCalled();
  });

  it('confirms clearing, stops dictation, clears the durable draft and stays on Tell', async () => {
    mockPlatformOS = 'android';
    mockRecordingPermissionState = 'granted';
    mockGetInputModePreference.mockResolvedValue('voice');
    mockGetSavedTranscript.mockResolvedValueOnce('Ancien récit.');
    render(<RecordingScreen />);
    await awaitEditorReady();
    await waitFor(() => expect(screen.getByTestId('conversation-question').textContent).toBe('What else do you remember?'));
    const savedQuestions = async () => (await AsyncStorage.getAllKeys()).filter((key: string) => key.startsWith('noctalia.capture.question'));
    await waitFor(async () => expect(await savedQuestions()).toHaveLength(1));
    fireEvent.click(screen.getByTestId('recording-voice-control'));
    await waitFor(() => expect(mockStartRecording).toHaveBeenCalledTimes(1));
    act(() => mockOnPartialTranscript?.('Une réponse.'));
    const before = (screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).value;
    fireEvent.click(screen.getByTestId('conversation-restart'));
    expect((screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).value).toBe(before);
    expect(mockStopRecording).not.toHaveBeenCalled();
    const buttons = jest.mocked(Alert.alert).mock.calls.at(-1)?.[2] as AlertButton[] | undefined;
    expect(buttons?.find(button => button.style === 'cancel')).toBeTruthy();
    let resolveStop!: (value: { transcript: string }) => void;
    const stop = { promise: new Promise<{ transcript: string }>(resolve => { resolveStop = resolve; }) };
    mockStopRecording.mockReturnValueOnce(stop.promise);
    let pending: unknown;
    act(() => { pending = buttons?.find(button => button.style === 'destructive')?.onPress?.(); });
    expect(mockStopRecording).toHaveBeenCalledTimes(1);
    act(() => mockOnPartialTranscript?.('Derniers mots à ignorer.'));
    await act(async () => {
      mockIsRecordingRef.current = false;
      resolveStop({ transcript: 'Derniers mots à ignorer.' });
      await pending;
    });
    expect((screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).value).toBe('');
    // The cleared draft's question, which can quote it, is gone from the device too.
    await waitFor(async () => expect(await savedQuestions()).toEqual([]));
    act(() => mockOnPartialTranscript?.('Résultat reçu après effacement.'));
    expect((screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).value).toBe('');
    // Starting over keeps the dreamer in Tell, with an empty conversation.
    expect(screen.getByTestId('recording-mode').getAttribute('data-value')).toBe('voice');
    expect(screen.getByTestId('capture.separator.mode')).toBeTruthy();
    expect((screen.getByTestId('conversation-answer') as HTMLTextAreaElement).value).toBe('');
    expect(screen.getByTestId('conversation-question').textContent).toBe('');
    expect(mockSaveInputModePreference).not.toHaveBeenCalledWith('text', expect.anything());
    act(() => mockAppStateHandler?.('background'));
    await waitFor(() => expect(mockSaveTranscript).toHaveBeenLastCalledWith(''));
    expect(mockStartRecording).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByTestId('conversation-answer'), { target: { value: 'Nouveau rêve.' } });
    await tap('conversation-submit');
    expect(mockRequestCaptureQuestion).toHaveBeenLastCalledWith('Nouveau rêve.', expect.any(String), [], expect.anything());
    expect(mockAddDream).not.toHaveBeenCalled();
  });

  it('opens the Dictation sheet alone when iOS refuses before the first listening event', async () => {
    mockPlatformOS = 'ios';
    mockRecordingPermissionState = 'granted';
    mockStartRecording.mockImplementationOnce(async () => {
      mockOnDictationOff?.();
      return { success: false, error: 'dictation_off' };
    });
    render(<RecordingScreen />);
    await awaitEditorReady();
    fireEvent.click(screen.getByTestId('recording-voice-control'));
    await screen.findByTestId('dictation-off');
    await waitFor(() => expect(screen.getByTestId(TID.Text.RecordingFallbackNotice).textContent)
      .toContain('recording.status.fallback.stt_unavailable'));
    expect(Alert.alert).not.toHaveBeenCalled();
    expect(mockStartRecording).toHaveBeenCalledTimes(1);
  });

  it('keeps the draft and offers text when system speech recognition is unavailable', async () => {
    mockPlatformOS = 'android';
    mockRecordingPermissionState = 'granted';
    mockGetSavedTranscript.mockResolvedValueOnce('Brouillon précédent.');
    mockStartRecording.mockResolvedValue({ success: false, error: 'stt_unavailable' });
    render(<RecordingScreen />);
    await awaitEditorReady();
    fireEvent.click(screen.getByTestId('recording-voice-control'));
    await waitFor(() => expect(mockStartRecording).toHaveBeenCalledTimes(1));

    await waitFor(() => expect(screen.getByTestId(TID.Text.RecordingFallbackNotice).textContent)
      .toContain('recording.status.fallback.stt_unavailable'));
    expect(screen.getByTestId(TID.Screen.Recording).contains(screen.getByTestId(TID.Text.RecordingFallbackNotice))).toBe(true);
    expect((screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).value).toBe('Brouillon précédent.');
  });

  it.each(['voice', 'text'] as const)(
    'tells why iOS speech stopped when Dictation is off (%s mode), instead of staying silent',
    async (mode: 'voice' | 'text') => {
      mockPlatformOS = 'ios';
      mockRecordingPermissionState = 'granted';
      mockGetInputModePreference.mockResolvedValue(mode);
      render(<RecordingScreen />);
      await awaitEditorReady();
      fireEvent.click(screen.getByTestId('recording-voice-control'));
      await waitFor(() => expect(mockStartRecording).toHaveBeenCalledTimes(1));
      expect(screen.queryByTestId('dictation-off')).toBeNull();
      mockStopRecording.mockImplementationOnce(async () => {
        mockIsRecordingRef.current = false;
        mockOnDictationOff?.();
        return { transcript: '', error: 'dictation_off' };
      });

      await act(async () => {
        mockOnNativeEnd?.();
      });

      await waitFor(() => expect(screen.getByTestId('dictation-off')).toBeTruthy());
      await waitFor(() => expect(screen.getByTestId(TID.Text.RecordingFallbackNotice).textContent)
        .toContain('recording.status.fallback.stt_unavailable'));
      expect(mockStartRecording).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('recording-voice-control').textContent).not.toContain('recording.mic.resume');
      fireEvent.click(screen.getByTestId('dictation-off-close'));
      expect(screen.queryByTestId('dictation-off')).toBeNull();
    }
  );

  it('starts listening again from the Dictation sheet once Dictation is back on', async () => {
    mockPlatformOS = 'ios';
    mockRecordingPermissionState = 'granted';
    mockGetInputModePreference.mockResolvedValue('voice');
    render(<RecordingScreen />);
    await awaitEditorReady();
    fireEvent.click(screen.getByTestId('recording-voice-control'));
    await waitFor(() => expect(mockStartRecording).toHaveBeenCalledTimes(1));
    mockStopRecording.mockImplementationOnce(async () => {
      mockIsRecordingRef.current = false;
      mockOnDictationOff?.();
      return { transcript: '', error: 'dictation_off' };
    });
    await act(async () => {
      mockOnNativeEnd?.();
    });
    await waitFor(() => expect(screen.getByTestId('dictation-off')).toBeTruthy());

    // Still off: iOS accepts the start, then refuses; the sheet never leaves the screen.
    await act(async () => {
      fireEvent.click(screen.getByTestId('dictation-off-retry'));
    });
    await waitFor(() => expect(mockStartRecording).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId('dictation-off')).toBeTruthy();
    mockStopRecording.mockImplementationOnce(async () => {
      mockIsRecordingRef.current = false;
      mockOnDictationOff?.();
      return { transcript: '', error: 'dictation_off' };
    });
    await act(async () => {
      mockOnNativeEnd?.();
    });
    expect(screen.getByTestId('dictation-off')).toBeTruthy();

    // Turned on: listening begins and the sheet closes.
    mockStartRecording.mockImplementationOnce(async () => {
      mockIsRecordingRef.current = true;
      mockOnListeningStart?.();
      return { success: true };
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('dictation-off-retry'));
    });
    await waitFor(() => expect(mockStartRecording).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(screen.queryByTestId('dictation-off')).toBeNull());
  });

  it('stops inline dictation when clearing and ignores late speech until a new dictation starts', async () => {
    mockPlatformOS = 'android';
    mockRecordingPermissionState = 'granted';
    mockGetSavedTranscript.mockResolvedValueOnce('Brouillon précédent.');
    render(<RecordingScreen />);
    await awaitEditorReady();
    fireEvent.click(screen.getByTestId('recording-voice-control'));
    await waitFor(() => expect(mockStartRecording).toHaveBeenCalledTimes(1));
    await act(async () => { mockOnPartialTranscript?.('Ancien rêve.'); });
    await tap(TID.Button.ClearDream);
    expect(mockStopRecording).not.toHaveBeenCalled();
    await tap('capture-clear-confirm');
    expect(mockStopRecording).toHaveBeenCalledTimes(1);
    await act(async () => { mockOnPartialTranscript?.('Ancien rêve revenu.'); });
    expect((screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).value).toBe('');
    act(() => mockAppStateHandler?.('background'));
    await waitFor(() => expect(mockSaveTranscript).toHaveBeenLastCalledWith(''));
    fireEvent.click(screen.getByTestId('recording-voice-control'));
    await waitFor(() => expect(mockStartRecording).toHaveBeenCalledTimes(2));
    await act(async () => { mockOnPartialTranscript?.('Nouveau rêve.'); });
    expect((screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).value).toBe('Nouveau rêve.');
  });

  it('keeps the conversational draft and stays on capture if saving fails', async () => {
    mockGetInputModePreference.mockResolvedValue('voice');
    mockAddDream.mockRejectedValueOnce(new Error('storage unavailable'));
    render(<RecordingScreen />);
    await awaitEditorReady();
    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), { target: { value: 'A blue garden at dawn' } });
    fireEvent.click(screen.queryByTestId('conversation-finish') ?? getCaptureSaveAction());
    await screen.findByTestId('capture-review-text');
    fireEvent.click(getCaptureSaveAction());
    await waitFor(() => expect(Alert.alert).toHaveBeenCalled());
    expect(mockReplace).not.toHaveBeenCalled();
    expect((screen.getByTestId('capture-review-text') as HTMLTextAreaElement).value).toBe('A blue garden at dawn');
  });

  it('edits the narrative and answers while keeping their question context, then reports a weaving failure and lets the narrator retry without losing edits', async () => {
    const source = answerPair('Une plage.', 'Noir.', 'Quelle couleur ?');
    mockFormatCaptureNarrative.mockRejectedValueOnce(new Error('offline'));
    mockGetInputModePreference.mockResolvedValue('voice');
    mockGetSavedTranscript.mockResolvedValueOnce(source);
    render(<RecordingScreen />);
    await awaitEditorReady();
    await tap('recording-review-transcript');
    expect(screen.queryByTestId('recording-mode-text')).toBeNull();
    expect(screen.queryByTestId('capture.separator.mode')).toBeNull();
    expect(screen.getByText('Quelle couleur ?')).toBeTruthy();
    expect((screen.getByTestId('capture-adjust-section-1') as HTMLTextAreaElement).value).toBe('Noir.');
    fireEvent.change(screen.getByTestId('capture-adjust-section-1'), { target: { value: 'Gris, je crois.' } });
    fireEvent.change(screen.getByTestId('capture-adjust-section-0'), { target: { value: 'Je marchais sur une plage.' } });
    act(() => mockAppStateHandler?.('background'));
    const edited = answerPair('Je marchais sur une plage.', 'Gris, je crois.', 'Quelle couleur ?');
    await waitFor(() => expect(mockSaveTranscript).toHaveBeenLastCalledWith(edited));
    fireEvent.click(screen.getByTestId('capture-adjust-close'));
    expect(screen.getByTestId('conversation-story').textContent).toBe(edited);
    await tap('recording-review-transcript');
    expect((screen.getByTestId('capture-adjust-section-1') as HTMLTextAreaElement).value).toBe('Gris, je crois.');
    fireEvent.click(screen.queryByTestId('conversation-finish') ?? getCaptureSaveAction());
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith(
      'common.error_title', 'recording.review.error', expect.any(Array),
    ));
    expect(mockFormatCaptureNarrative).toHaveBeenCalledWith(edited, 'fr', expect.anything());
    expect(screen.queryByTestId('capture-review-text')).toBeNull();
    expect(mockAddDream).not.toHaveBeenCalled();
    // Retry uses the edited exchanges; a failure never becomes a successful proposal.
    fireEvent.click(screen.queryByTestId('conversation-finish') ?? getCaptureSaveAction());
    await screen.findByTestId('capture-review-text');
    expect((screen.getByTestId('capture-review-text') as HTMLTextAreaElement).value).toBe('A blue garden at dawn. A door was open.');
    expect(mockAddDream).not.toHaveBeenCalled();
  });

  it('removes a stale question after editing and offers explicit continuation or local review', async () => {
    mockGetInputModePreference.mockResolvedValue('voice');
    mockGetSavedTranscript.mockResolvedValueOnce('Je cherchais.');
    mockRequestCaptureQuestion.mockResolvedValueOnce({ question: 'Que cherchais-tu ?', done: false });
    render(<RecordingScreen />);
    await waitFor(() => expect(screen.getByTestId('conversation-question').textContent).toBe('Que cherchais-tu ?'));
    await tap('recording-review-transcript');
    fireEvent.change(screen.getByTestId('capture-adjust-section-0'), { target: { value: 'Je cherchais une valise rouge.' } });
    fireEvent.click(screen.getByTestId('capture-adjust-close'));
    expect(screen.getByTestId('conversation-question').textContent).toBe('');
    expect(screen.getByTestId('conversation-continue-questions')).toBeTruthy();
    expect(mockRequestCaptureQuestion).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('conversation-finish'));
    await screen.findByTestId('capture-review-text');
    expect((screen.getByTestId('capture-review-text') as HTMLTextAreaElement).value).toBe('Je cherchais une valise rouge.');
    expect(mockRequestCaptureQuestion).toHaveBeenCalledTimes(1);
    expect(mockFormatCaptureNarrative).not.toHaveBeenCalled();
  });

  it('does not validate empty narrator fields just because the source contains questions', async () => {
    mockGetInputModePreference.mockResolvedValue('voice');
    mockGetSavedTranscript.mockResolvedValueOnce(answerPair('Une plage.', 'Noir.', 'Quelle couleur ?'));
    render(<RecordingScreen />);
    await awaitEditorReady();
    await tap('recording-review-transcript');
    fireEvent.change(screen.getByTestId('capture-adjust-section-0'), { target: { value: '' } });
    fireEvent.change(screen.getByTestId('capture-adjust-section-1'), { target: { value: '' } });
    expect((getCaptureSaveAction() as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Quelle couleur ?')).toBeTruthy();
    fireEvent.click(screen.getByTestId('capture-adjust-close'));
    expect((getCaptureSaveAction() as HTMLButtonElement).disabled).toBe(true);
  });

  it('keeps the final dictated words when opening the answer editor during listening', async () => {
    mockPlatformOS = 'android';
    mockRecordingPermissionState = 'granted';
    mockGetInputModePreference.mockResolvedValue('voice');
    mockGetSavedTranscript.mockResolvedValueOnce('Une plage.');
    render(<RecordingScreen />);
    await awaitEditorReady();
    await waitFor(() => expect(screen.getByTestId('conversation-question').textContent).toBe('What else do you remember?'));
    await tap('recording-voice-control');
    expect(mockStartRecording).toHaveBeenCalledTimes(1);
    act(() => mockOnPartialTranscript?.('Noir'));
    mockStopRecording.mockImplementationOnce(async () => {
      mockIsRecordingRef.current = false;
      return { transcript: 'Noir, je crois.' };
    });
    await tap('recording-review-transcript');
    expect((screen.getByTestId('capture-adjust-section-1') as HTMLTextAreaElement).value).toBe('Noir, je crois.');
    expect(mockFormatCaptureNarrative).not.toHaveBeenCalled();
    expect(mockAddDream).not.toHaveBeenCalled();
  });

  it('waits for the edited review and original to persist before leaving without a journal save', async () => {
    const review = { source: 'Une plage.', text: 'Une plage noire.' };
    mockGetSavedTranscript.mockResolvedValueOnce(encodeCaptureReview(review));
    render(<RecordingScreen />);
    await screen.findByTestId('capture-review-text');
    fireEvent.change(screen.getByTestId('capture-review-text'), { target: { value: 'Une plage noire, je crois.' } });
    fireEvent.click(screen.getByTestId('capture-review-exit'));
    let resolveWrite!: () => void;
    const pending = { promise: new Promise<void>(resolve => { resolveWrite = resolve; }), resolve: () => resolveWrite() };
    mockSaveTranscript.mockReturnValueOnce(pending.promise);
    fireEvent.click(screen.getByTestId('capture-review-keep'));
    await waitFor(() => expect(mockSaveTranscript).toHaveBeenCalled());
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockAddDream).not.toHaveBeenCalled();
    await act(async () => { pending.resolve(); });
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/(tabs)'));
    expect(mockSaveTranscript).toHaveBeenLastCalledWith(encodeCaptureReview({ ...review, text: 'Une plage noire, je crois.' }));
    expect(mockAddDream).not.toHaveBeenCalled();
  });

  it('continues without leaving and only deletes both review and originals after explicit confirmation', async () => {
    mockGetSavedTranscript.mockResolvedValueOnce(encodeCaptureReview({ source: 'Original exchanges.', text: 'A reviewed account.' }));
    render(<RecordingScreen />);
    await screen.findByTestId('capture-review-text');
    fireEvent.click(screen.getByTestId('capture-review-exit'));
    fireEvent.click(screen.getByTestId('capture-review-continue'));
    expect(screen.queryByTestId('capture-review-exit-sheet')).toBeNull();
    expect(mockReplace).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('capture-review-exit'));
    fireEvent.click(screen.getByTestId('capture-review-discard'));
    expect(mockSaveTranscript).not.toHaveBeenCalledWith('');
    fireEvent.click(screen.getByTestId('capture-review-discard-cancel'));
    expect(screen.getByTestId('capture-review-keep')).toBeTruthy();
    fireEvent.click(screen.getByTestId('capture-review-discard'));
    fireEvent.click(screen.getByTestId('capture-review-discard-confirm'));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/(tabs)'));
    expect(mockSaveTranscript).toHaveBeenLastCalledWith('');
    expect(mockAddDream).not.toHaveBeenCalled();
  });

  it('keeps the review open if durable deletion fails', async () => {
    const saved = encodeCaptureReview({ source: 'Original exchanges.', text: 'A reviewed account.' });
    mockGetSavedTranscript.mockResolvedValueOnce(saved);
    render(<RecordingScreen />);
    await screen.findByTestId('capture-review-text');
    mockSaveTranscript.mockRejectedValueOnce(new Error('disk full')).mockRejectedValueOnce(new Error('disk full'));
    fireEvent.click(screen.getByTestId('capture-review-exit'));
    fireEvent.click(screen.getByTestId('capture-review-discard'));
    fireEvent.click(screen.getByTestId('capture-review-discard-confirm'));
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('common.error_title', 'recording.review.exit_error'));
    expect(mockReplace).not.toHaveBeenCalled();
    expect((screen.getByTestId('capture-review-text') as HTMLTextAreaElement).value).toBe('A reviewed account.');
    act(() => mockAppStateHandler?.('background'));
    await waitFor(() => expect(mockSaveTranscript).toHaveBeenLastCalledWith(saved));
  });

  it('opens the same exit options with Android Back and does not save the dream', async () => {
    mockGetSavedTranscript.mockResolvedValueOnce(encodeCaptureReview({ source: 'Original exchanges.', text: 'A reviewed account.' }));
    render(<RecordingScreen />);
    await screen.findByTestId('capture-review-text');
    const focus = mockUseFocusEffect.mock.calls.at(-1)?.[0] as (() => (() => void));
    const unfocus = focus();
    const backHandler = jest.requireMock('react-native').BackHandler.addEventListener.mock.calls.at(-1)[1] as () => boolean;
    act(() => { expect(backHandler()).toBe(true); });
    expect(screen.getByTestId('capture-review-keep')).toBeTruthy();
    expect(mockAddDream).not.toHaveBeenCalled();
    unfocus();
  });

  it('reviews and saves the raw account without depending on AI availability', async () => {
    mockGetInputModePreference.mockResolvedValue('voice');
    mockGetSavedTranscript.mockResolvedValueOnce('Une plage.');
    mockFormatCaptureNarrative.mockRejectedValueOnce(new Error('offline'));
    render(<RecordingScreen />);
    await awaitEditorReady();
    fireEvent.click(screen.queryByTestId('conversation-finish') ?? getCaptureSaveAction());
    await screen.findByTestId('capture-review-text');
    expect(mockFormatCaptureNarrative).not.toHaveBeenCalled();
    expect(mockAddDream).not.toHaveBeenCalled();
    expect((screen.getByTestId('capture-review-text') as HTMLTextAreaElement).value).toBe('Une plage.');
    await act(async () => { fireEvent.click(getCaptureSaveAction()); });
    expect(mockAddDream).toHaveBeenCalledWith(expect.objectContaining({ transcript: 'Une plage.' }));
  });

  it('restores edited review and original together after leaving capture without another AI request', async () => {
    const saved = encodeCaptureReview({ source: 'Une plage. Question : couleur ? Réponse : noire.', text: 'Une plage noire, je crois.' });
    mockGetSavedTranscript.mockResolvedValueOnce(saved);
    render(<RecordingScreen />);
    const editor = await screen.findByTestId('capture-review-text') as HTMLTextAreaElement;
    expect(editor.value).toBe('Une plage noire, je crois.');
    expect(mockFormatCaptureNarrative).not.toHaveBeenCalled();
    fireEvent.change(editor, { target: { value: 'Une plage noire, peut-être.' } });
    act(() => mockAppStateHandler?.('background'));
    await waitFor(() => expect(mockSaveTranscript).toHaveBeenLastCalledWith(encodeCaptureReview({
      source: 'Une plage. Question : couleur ? Réponse : noire.', text: 'Une plage noire, peut-être.',
    })));
    expect(screen.queryByText('recording.review.back')).toBeNull();
    expect(screen.queryByText('recording.review.original')).toBeNull();
    expect((screen.getByTestId('capture-review-text') as HTMLTextAreaElement).value).toBe('Une plage noire, peut-être.');
    expect(screen.queryByText('Une plage. Question : couleur ? Réponse : noire.')).toBeNull();
  });

  it('stops listening before local review, rejects duplicate validation, and includes the final words', async () => {
    mockPlatformOS = 'android';
    mockRecordingPermissionState = 'granted';
    mockGetInputModePreference.mockResolvedValue('voice');
    render(<RecordingScreen />);
    await awaitEditorReady();
    await tap('recording-voice-control');
    expect(mockStartRecording).toHaveBeenCalledTimes(1);
    act(() => mockOnPartialTranscript?.('Une plage'));
    let finishStopping!: (value: { transcript: string }) => void;
    mockStopRecording.mockImplementationOnce(() => new Promise(done => {
      finishStopping = (value) => {
        mockIsRecordingRef.current = false;
        done(value);
      };
    }));
    fireEvent.click(getCaptureSaveAction());
    expect(mockStopRecording).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('capture-review-text')).toBeNull();

    // While the microphone stops, a second validation is refused.
    const finish = screen.queryByTestId('conversation-finish') ?? getCaptureSaveAction();
    expect((finish as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(finish);
    await act(async () => finishStopping({ transcript: 'Une plage noire.' }));

    await screen.findByTestId('capture-review-text');
    expect(mockStopRecording).toHaveBeenCalledTimes(1);
    expect(screen.getAllByTestId('capture-review-text')).toHaveLength(1);
    expect(mockFormatCaptureNarrative).not.toHaveBeenCalled();
    expect((screen.getByTestId('capture-review-text') as HTMLTextAreaElement).value).toBe('Une plage noire.');
    expect(mockAddDream).not.toHaveBeenCalled();
  });

  it('does not open a review after unmounting while the microphone is stopping', async () => {
    mockPlatformOS = 'android';
    mockRecordingPermissionState = 'granted';
    mockGetInputModePreference.mockResolvedValue('voice');
    const view = render(<RecordingScreen />);
    await awaitEditorReady();
    await tap('recording-voice-control');
    expect(mockStartRecording).toHaveBeenCalledTimes(1);
    act(() => mockOnPartialTranscript?.('Une plage.'));
    let resolve!: (value: { transcript: string }) => void;
    mockStopRecording.mockReturnValueOnce(new Promise(done => { resolve = done; }));
    fireEvent.click(getCaptureSaveAction());
    await waitFor(() => expect(mockStopRecording).toHaveBeenCalled());
    view.unmount();
    await act(async () => resolve({ transcript: 'Une plage noire.' }));
    expect(mockFormatCaptureNarrative).not.toHaveBeenCalled();
    expect(mockAddDream).not.toHaveBeenCalled();
    expect(mockSaveTranscript.mock.calls.some(([value]: [string]) => value.includes('Une plage noire.'))).toBe(false);
  });

  it('starts voice capture only after the first permission rationale is accepted', async () => {
    render(<RecordingScreen />);
    await awaitEditorReady();

    fireEvent.click(screen.getByTestId('recording-voice-control'));

    expect(await screen.findByTestId('mic-rationale')).toBeTruthy();
    expect(mockStartRecording).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('mic-rationale-continue'));

    await waitFor(() => {
      expect(mockStartRecording).toHaveBeenCalledTimes(1);
      expect(mockStartRecording).toHaveBeenCalledWith('');
    });
  });

  it('shows active dictation only once recognition is listening, never during permission or startup', async () => {
    let finishStart: ((value: { success: boolean }) => void) | undefined;
    mockStartRecording.mockImplementationOnce(() => new Promise((resolve) => { finishStart = resolve; }));
    const view = render(<RecordingScreen />);
    await awaitEditorReady();
    const status = () => screen.getByTestId('recording-voice-control').getAttribute('data-status');

    fireEvent.click(screen.getByTestId('recording-voice-control'));
    await screen.findByTestId('mic-rationale');
    expect(status()).toBe('idle');
    fireEvent.click(screen.getByTestId('mic-rationale-continue'));
    await waitFor(() => expect(mockStartRecording).toHaveBeenCalledTimes(1));
    expect(status()).toBe('preparing');

    await act(async () => { finishStart?.({ success: true }); });
    expect(status()).not.toBe('recording');

    mockIsRecording = true;
    view.rerender(<RecordingScreen />);
    expect(status()).toBe('recording');
    mockIsRecording = false;
    view.rerender(<RecordingScreen />);
    expect(status()).not.toBe('recording');
  });

  it('focuses the write editor only after the first microphone permission and startup succeed', async () => {
    let finishStart!: (value: { success: boolean }) => void;
    mockStartRecording.mockImplementationOnce(() => new Promise((resolve) => { finishStart = resolve; }));
    render(<RecordingScreen />);
    await awaitEditorReady();
    const editor = screen.getByTestId(TID.Input.DreamTranscript);

    fireEvent.click(screen.getByTestId('recording-voice-control'));
    fireEvent.click(await screen.findByTestId('mic-rationale-continue'));
    await waitFor(() => expect(mockStartRecording).toHaveBeenCalledTimes(1));
    expect(document.activeElement).not.toBe(editor);

    await act(async () => { finishStart({ success: true }); });

    expect(document.activeElement).toBe(editor);
  });

  it('does not focus the write editor when microphone permission is denied', async () => {
    mockStartRecording.mockResolvedValueOnce({ success: false, error: 'permission_denied' });
    render(<RecordingScreen />);
    await awaitEditorReady();
    const editor = screen.getByTestId(TID.Input.DreamTranscript);

    fireEvent.click(screen.getByTestId('recording-voice-control'));
    fireEvent.click(await screen.findByTestId('mic-rationale-continue'));
    await screen.findByTestId(TID.Text.RecordingFallbackNotice);

    expect(document.activeElement).not.toBe(editor);
  });

  it('preserves the selected insertion range when refocusing the write editor for dictation', async () => {
    mockRecordingPermissionState = 'granted';
    render(<RecordingScreen />);
    await awaitEditorReady();
    const editor = screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement;
    fireEvent.change(editor, { target: { value: 'Le jardin fleuri' } });
    editor.setSelectionRange(3, 9);
    fireEvent.select(editor);
    act(() => editor.blur());

    fireEvent.click(screen.getByTestId('recording-voice-control'));
    await waitFor(() => expect(mockStartRecording).toHaveBeenCalledTimes(1));

    await waitFor(() => expect(document.activeElement).toBe(editor));
    expect(editor.selectionStart).toBe(3);
    expect(editor.selectionEnd).toBe(9);
    act(() => mockOnPartialTranscript?.('parc'));
    expect(editor.value).toBe('Le parc fleuri');
  });

  it('keeps capture navigation available on a wide Android window', () => {
    mockPlatformOS = 'android';
    mockViewportWidth = 1280;

    render(<RecordingScreen />);

    expect(screen.getByTestId('recording-bottom-nav')).toBeTruthy();
    expect(screen.queryByTestId(TID.Button.RecordingHome)).toBeNull();
  });

  it('leaves desktop Web navigation to the sidebar outside a capture review', () => {
    mockPlatformOS = 'web';
    mockViewportWidth = 1280;

    render(<RecordingScreen />);

    // The root desktop shell renders the sidebar; Capture adds no second exit.
    expect(screen.queryByTestId('recording-bottom-nav')).toBeNull();
    expect(screen.queryByTestId(TID.Button.RecordingHome)).toBeNull();
  });

  it('keeps a voice failure visible until the user explicitly switches to text', async () => {
    mockGetInputModePreference.mockResolvedValue('voice');
    mockStartRecording.mockResolvedValue({ success: false, error: 'permission_denied' });
    render(<RecordingScreen />);
    await awaitEditorReady();

    await waitFor(() => {
      expect(screen.getByTestId('recording-mode').getAttribute('data-value')).toBe('voice');
    });

    fireEvent.click(screen.getByTestId('recording-voice-control'));
    fireEvent.click(await screen.findByTestId('mic-rationale-continue'));

    expect(await screen.findByTestId(TID.Text.RecordingFallbackNotice)).toBeTruthy();
    expect(screen.getByTestId('recording-composer').getAttribute('data-layout')).toBe('voiceFirst');

    fireEvent.click(screen.getByTestId('recording-mode-text'));

    await waitFor(() => {
      expect(screen.getByTestId('recording-composer').getAttribute('data-layout')).toBe('textFirst');
      expect(mockSaveInputModePreference).toHaveBeenCalledWith('text', 'guest');
    });
  });

  it.each(['memory', 'patterns'])('shows a localized hint after the %s film without starting a draft', async (film: 'memory' | 'patterns') => {
    mockFilmsAvailable = true;
    mockRecordingParams = { film, mode: 'text', intent: 'fresh' };
    mockGetInputModePreference.mockResolvedValue('voice');
    render(<RecordingScreen />);
    await awaitEditorReady();
    const editor = screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement;
    const hint = getFilmCopy('fr').captureHints[film];
    expect(editor.placeholder).toBe(hint);
    expect(editor.getAttribute('aria-label')).toBe(hint);
    expect(editor.value).toBe('');
    expect((getCaptureSaveAction() as HTMLButtonElement).disabled).toBe(true);
    await advancePastAutosaveWindow();
    expect(mockSaveTranscript).not.toHaveBeenCalled();
    expect(mockSaveInputModePreference).not.toHaveBeenCalled();
  });

  it('keeps the film hint after consuming the route even with an older onboarding intent', async () => {
    mockFilmsAvailable = true;
    mockPendingRecordingIntent = {
      entryId: 'earlier', phase: 'capture', intent: 'remembered', source: 'onboarding', postSave: 'confirm_analysis',
    };
    mockRecordingParams = { film: 'memory', mode: 'text', intent: 'fresh' };
    const { rerender } = render(<RecordingScreen />);
    await awaitEditorReady();
    mockRecordingParams = {};
    rerender(<RecordingScreen />);
    const editor = screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement;
    expect(editor.placeholder).toBe(getFilmCopy('fr').captureHints.memory);
    expect(editor.value).toBe('');
    expect(mockTransitionOnboarding).not.toHaveBeenCalled();
  });

  it('restores a draft unchanged when arriving from a film', async () => {
    mockFilmsAvailable = true;
    mockRecordingParams = { film: 'memory', mode: 'text', intent: 'fresh' };
    mockGetSavedTranscript.mockResolvedValue('Une forêt bleue');
    render(<RecordingScreen />);
    await awaitEditorReady();
    const editor = screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement;
    expect(editor.value).toBe('Une forêt bleue');
    expect(editor.placeholder).toBe('recording.placeholder');
    await advancePastAutosaveWindow();
    expect(mockSaveTranscript).not.toHaveBeenCalled();
  });

  it.each([
    [false, { film: 'memory', mode: 'text', intent: 'fresh' }],
    [true, { film: 'meaning', mode: 'text', intent: 'fresh' }],
    [true, { film: ['memory', 'patterns'], mode: 'text', intent: 'fresh' }],
    [true, { film: 'patterns', intent: 'fresh' }],
    [true, {}],
  ])('keeps the normal hint with film eligibility %s and params %j', async (available: boolean, params: typeof mockRecordingParams) => {
    mockFilmsAvailable = available;
    mockRecordingParams = params;
    render(<RecordingScreen />);
    await awaitEditorReady();
    expect(screen.getByTestId(TID.Input.DreamTranscript).getAttribute('placeholder')).toBe('recording.placeholder');
  });

  it('keeps the save button visible and disabled for empty or whitespace drafts', async () => {
    render(<RecordingScreen />);
    await awaitEditorReady();

    const saveButton = getCaptureSaveAction() as HTMLButtonElement;
    expect(saveButton.disabled).toBe(true);

    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), {
      target: { value: '   ' },
    });

    expect(getCaptureSaveAction()).toBeTruthy();
    expect((getCaptureSaveAction() as HTMLButtonElement).disabled).toBe(true);
    expect(mockAddDream).not.toHaveBeenCalled();
  });

  it.each([601, 1200] as const)(
    'keeps a typed transcript of %s characters intact when saving',
    async (length: 601 | 1200) => {
      const longTranscript = 'a'.repeat(length);
      render(<RecordingScreen />);
      await awaitEditorReady();

      fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), {
        target: { value: longTranscript },
      });

      const saveButton = getCaptureSaveAction() as HTMLButtonElement;
      expect(saveButton.disabled).toBe(false);
      fireEvent.click(saveButton);

      await waitFor(() => {
        expect(mockAddDream).toHaveBeenCalledWith(
          expect.objectContaining({ transcript: longTranscript })
        );
      });
    }
  );

  it.each(['maman', 'Porte rouge', 'loup blanc'] as const)(
    'keeps the save button visible and enabled for the short fragment %s',
    async (fragment: 'maman' | 'Porte rouge' | 'loup blanc') => {
      render(<RecordingScreen />);
      await awaitEditorReady();

      expect(getCaptureSaveAction()).toBeTruthy();

      fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), {
        target: { value: fragment },
      });

      const saveButton = getCaptureSaveAction() as HTMLButtonElement;
      expect(saveButton.disabled).toBe(false);
      fireEvent.click(saveButton);

      await waitFor(() => {
        expect(mockAddDream).toHaveBeenCalledWith(
          expect.objectContaining({ transcript: fragment })
        );
      });
    }
  );

  it.each(['read', 'write'] as const)(
    'keeps the draft and capture identity after a queue %s failure with French recovery copy',
    async (operation: 'read' | 'write') => {
      mockAddDream.mockRejectedValueOnce(new DreamPersistenceError(operation, 'remote-cache'));
      render(<RecordingScreen />);
      await awaitEditorReady();
      const input = screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement;
      fireEvent.change(input, { target: { value: 'Un lac et une porte rouge' } });
      fireEvent.click(getCaptureSaveAction());

      await waitFor(() => {
        expect(Alert.alert).toHaveBeenCalledWith(
          'common.error_title',
          frenchTranslations[`journal.persistence.${operation}_cache`]
        );
        expect((getCaptureSaveAction() as HTMLButtonElement).disabled).toBe(false);
      });
      expect(input.value).toBe('Un lac et une porte rouge');
      expect(mockSaveTranscript).not.toHaveBeenCalledWith('');
      expect(mockReplace).not.toHaveBeenCalled();
      expect(mockCategorizeDream).not.toHaveBeenCalled();
      const firstCapture = mockAddDream.mock.calls[0][0];

      fireEvent.click(getCaptureSaveAction());
      await answerTheJournal();
      await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({
        pathname: '/journal/[id]',
        params: { id: '42', saved: '1' },
      }));
      expect(mockAddDream).toHaveBeenCalledTimes(2);
      expect(mockAddDream.mock.calls[1][0]).toBe(firstCapture);
    }
  );

  it('explains the guest recording limit while preserving the unsaved text', async () => {
    const { GuestDreamLimitError } = require('@/shared/network/errors');
    mockCurrentUser = null;
    mockGetGuestRecordedDreamCount.mockResolvedValue(5);
    mockAddDream.mockRejectedValueOnce(new GuestDreamLimitError());
    render(<RecordingScreen />);
    await awaitEditorReady();
    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), {
      target: { value: 'A dream I want to keep' },
    });
    await act(async () => { fireEvent.click(getCaptureSaveAction()); });
    expect(Alert.alert).toHaveBeenCalledWith(
      'recording.guest_recording.limit_title',
      'recording.guest_recording.limit_message',
      expect.arrayContaining([expect.objectContaining({ text: 'recording.guest_recording.keep_draft' })]),
    );
    expect((screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).value)
      .toBe('A dream I want to keep');
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockCategorizeDream).not.toHaveBeenCalled();
  });

  it('keeps a dream past the maximum length here instead of saving one the sync would refuse', async () => {
    render(<RecordingScreen />);
    await awaitEditorReady();
    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), {
      target: { value: 'r'.repeat(20001) },
    });
    await act(async () => { fireEvent.click(getCaptureSaveAction()); });
    expect(Alert.alert).toHaveBeenCalledWith('recording.alert.too_long.title', 'recording.alert.too_long.message');
    expect(mockAddDream).not.toHaveBeenCalled();
    expect((screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).value).toHaveLength(20001);

    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), {
      target: { value: 'r'.repeat(20000) },
    });
    await act(async () => { fireEvent.click(getCaptureSaveAction()); });
    expect(mockAddDream).toHaveBeenCalledTimes(1);
  });

  it('persists only once for rapid save presses before storage resolves', async () => {
    let finish!: (dream: DreamAnalysis) => void;
    mockAddDream.mockImplementationOnce(() => new Promise<DreamAnalysis>(resolve => { finish = resolve; }));
    render(<RecordingScreen />);
    await awaitEditorReady();
    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), {
      target: { value: 'A blue room under the rain' },
    });
    const save = getCaptureSaveAction();
    await act(async () => {
      fireEvent.click(save);
      fireEvent.click(save);
    });
    expect(mockAddDream).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockTrackDreamSaveMilestone).not.toHaveBeenCalled();
    await act(async () => { finish(buildDream('A blue room under the rain', 42)); });
    await waitFor(() => expect(mockTrackDreamSaveMilestone).toHaveBeenCalledWith(dreamSaveCohortShape, true));
    expect(mockTrackDreamSaveMilestone).toHaveBeenCalledTimes(1);
    // The detail opens once the capture seal (the story's prologue) has played.
    await answerTheJournal();
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({
      pathname: '/journal/[id]', params: { id: '42', saved: '1' },
    }));
  });

  it('marks a new save into an existing journal as a return candidate, never a first save', async () => {
    mockDreams = [buildDream('Existing dream', 99)];
    render(<RecordingScreen />);
    await awaitEditorReady();
    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), { target: { value: 'A blue room under the rain' } });
    fireEvent.click(getCaptureSaveAction());
    await waitFor(() => expect(mockTrackDreamSaveMilestone).toHaveBeenCalledWith(dreamSaveCohortShape, false));
  });

  it('saves a dream without launching analysis or illustration', async () => {
    let resolveCategorize: ((value: { title: string; theme: string; dreamType: string }) => void) | undefined;
    mockCategorizeDream.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveCategorize = resolve;
        })
    );
    render(<RecordingScreen />);
    await awaitEditorReady();

    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), {
      target: { value: 'A blue room under the rain' },
    });
    fireEvent.click(await screen.findByTestId('recording-save'));
    await answerTheJournal();

    await waitFor(() => {
      expect(mockAddDream).toHaveBeenCalledWith(
        expect.objectContaining({ transcript: 'A blue room under the rain' })
      );
      expect(mockReplace).toHaveBeenCalledWith({
        pathname: '/journal/[id]',
        params: { id: '42', saved: '1' },
      });
      expect(screen.queryByTestId(TID.Text.RecordingSaveConfirmation)).toBeNull();
    });

    expect(mockAnalyzeDream).not.toHaveBeenCalled();
    expect(mockPush).not.toHaveBeenCalled();
    expect(screen.queryByTestId('first-dream-sheet')).toBeNull();
    await waitFor(() => {
      expect(mockCategorizeDream).toHaveBeenCalledWith('A blue room under the rain', 'fr');
    });
    const savedIdentity = getDreamIdentityKey({ ...mockAddDream.mock.calls[0][0], id: 42 });
    expect(isInitialDreamCategorizationPending(savedIdentity)).toBe(true);
    await act(async () => { resolveCategorize?.({ title: 'Rain Room', theme: 'calm', dreamType: 'Symbolic Dream' }); });
    expect(isInitialDreamCategorizationPending(savedIdentity)).toBe(false);
  });

  it('reports failed automatic classification while keeping the saved account', async () => {
    mockCategorizeDream.mockRejectedValueOnce(new Error('Text AI unavailable'));
    render(<RecordingScreen />);
    await awaitEditorReady();
    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), { target: { value: 'A blue room under the rain' } });
    fireEvent.click(await screen.findByTestId('recording-save'));
    await answerTheJournal();
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith(
      'recording.analysis_offer.title', 'recording.categorization.error',
    ));
    expect(mockAddDream).toHaveBeenCalledTimes(1);
    expect(mockAddDream).toHaveBeenCalledWith(expect.objectContaining({ transcript: 'A blue room under the rain' }));
    expect(mockApplyDreamCategorization).not.toHaveBeenCalled();
  });

  it('holds Android Back during the seal so the saved dream still opens', async () => {
    render(<RecordingScreen />);
    await awaitEditorReady();
    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), { target: { value: 'A lantern in the snow' } });
    fireEvent.click(await screen.findByTestId('recording-save'));
    await screen.findByTestId(TID.Component.DreamCaptureSeal);
    expect(mockReplace).not.toHaveBeenCalled();

    // Focus the screen as rendered under the seal and press Back on whatever it registers.
    const addListener = jest.requireMock('react-native').BackHandler.addEventListener as jest.Mock;
    const registeredBefore = addListener.mock.calls.length;
    type FocusEffect = () => (() => void) | undefined;
    const focusEffects = mockUseFocusEffect.mock.calls.slice(-3).map((call: unknown[]) => call[0] as FocusEffect);
    const unfocus = focusEffects.map((effect: FocusEffect) => effect());
    const backHandlers = addListener.mock.calls.slice(registeredBefore).map(([, handler]) => handler as () => boolean);
    expect(backHandlers.some((handler) => handler())).toBe(true);
    expect(mockReplace).not.toHaveBeenCalled();
    unfocus.slice(1).forEach((cleanup: (() => void) | undefined) => cleanup?.());

    await answerTheJournal();
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({
      pathname: '/journal/[id]',
      params: { id: '42', saved: '1' },
    }));
  });

  it('saves without calling categorizeDream while AI consent is missing', async () => {
    mockHasAiConsent.mockResolvedValue(false);
    render(<RecordingScreen />);
    await awaitEditorReady();
    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), {
      target: { value: 'A blue room under the rain' },
    });
    fireEvent.click(await screen.findByTestId('recording-save'));
    await answerTheJournal();

    await waitFor(() => {
      expect(mockAddDream).toHaveBeenCalled();
      expect(mockReplace).toHaveBeenCalledWith({
        pathname: '/journal/[id]',
        params: { id: '42', saved: '1' },
      });
    });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(mockHasAiConsent).toHaveBeenCalled();
    expect(mockCategorizeDream).not.toHaveBeenCalled();
  });


  it('saves once then opens the saved dream even with exhausted analysis credits', async () => {
    mockQuotaState.usage.analysis = { used: 3, limit: 3, remaining: 0 };
    let finish!: (dream: DreamAnalysis) => void;
    mockAddDream.mockImplementationOnce(() => new Promise<DreamAnalysis>(resolve => { finish = resolve; }));
    render(<RecordingScreen />);
    await awaitEditorReady();
    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), { target: { value: 'A quiet lake' } });
    await act(async () => {
      fireEvent.click(getCaptureSaveAction());
      fireEvent.click(getCaptureSaveAction());
    });
    expect(mockAddDream).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();
    await act(async () => { finish({ ...buildDream('A quiet lake'), remoteId: 17, clientRequestId: 'capture-42' }); });
    await waitFor(() => expect(mockReplace).toHaveBeenCalledTimes(1));
    expect(mockReplace).toHaveBeenCalledWith({
      pathname: '/journal/[id]',
      params: { id: '42', remoteId: '17', clientRequestId: 'capture-42', saved: '1' },
    });
    expect(mockPush).not.toHaveBeenCalled();
    expect(mockAnalyzeDream).not.toHaveBeenCalled();
    expect(mockAnalyzeDream).not.toHaveBeenCalled();
  });

  it.each(['available', 'plus', 'guest', 'loading', 'offline'])(
    'opens only the detail when access is %s, without a late redirect', async (access: string) => {
      mockQuotaState.usage.analysis = { used: 3, limit: 3, remaining: access === 'available' ? 1 : 0 };
      if (access === 'plus') mockQuotaState.tier = 'plus';
      if (access === 'guest') { mockQuotaState.tier = 'guest'; mockCurrentUser = null; }
      if (access === 'loading') mockQuotaState.loading = true;
      if (access === 'offline') mockQuotaState.error = new Error('offline');
      const view = render(<RecordingScreen />);
      await awaitEditorReady();
      fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), { target: { value: 'A quiet lake' } });
      await act(async () => { fireEvent.click(getCaptureSaveAction()); });
      // The journal asks only when the dream can be analysed now.
      if (access === 'available' || access === 'plus') await answerTheJournal();
      else expect(screen.queryByTestId('btn.dreamCaptureSeal.readLater')).toBeNull();
      await waitFor(() => expect(mockReplace).toHaveBeenCalledTimes(1));
      expect(mockReplace).toHaveBeenCalledWith({ pathname: '/journal/[id]', params: { id: '42', saved: '1' } });
      mockQuotaState.loading = false;
      mockQuotaState.error = null;
      view.rerender(<RecordingScreen />);
      expect(mockReplace).toHaveBeenCalledTimes(1);
      expect(mockPush).not.toHaveBeenCalled();
      expect(mockAnalyzeDream).not.toHaveBeenCalled();
    }
  );

  it('uses the latest entitlement if it changes while the dream is being persisted', async () => {
    mockQuotaState.usage.analysis = { used: 3, limit: 3, remaining: 0 };
    let finish!: (dream: DreamAnalysis) => void;
    mockAddDream.mockImplementationOnce(() => new Promise<DreamAnalysis>(resolve => { finish = resolve; }));
    const view = render(<RecordingScreen />);
    await awaitEditorReady();
    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), { target: { value: 'A quiet lake' } });
    await act(async () => { fireEvent.click(getCaptureSaveAction()); });
    mockQuotaState.tier = 'plus';
    view.rerender(<RecordingScreen />);
    await act(async () => { finish(buildDream('A quiet lake')); });
    await answerTheJournal();
    await waitFor(() => expect(mockReplace).toHaveBeenCalledTimes(1));
    expect(mockReplace).toHaveBeenCalledWith({ pathname: '/journal/[id]', params: { id: '42', saved: '1' } });
  });

  it('keeps an existing plain draft fresh when a memory link opens before hydration', async () => {
    mockCurrentUser = null;
    mockMemoryEntry = true;
    mockDraftStore = new Map([['guest', 'A new dream']]);
    render(<RecordingScreen />);
    await awaitEditorReady();
    expect(screen.queryByTestId(TID.Button.RememberedDreamMetadataToggle)).toBeNull();
    const editor = screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement;
    expect(editor.value).toBe('A new dream');
    fireEvent.change(editor, { target: { value: 'A new dream beside the sea' } });
    await advancePastAutosaveWindow();
    expect(mockDraftStore.get('guest')).toBe('A new dream beside the sea');
  });

  it('restores memory details with edits across cancelled deletion, remount and journal save', async () => {
    mockCurrentUser = null;
    const memory = { createdFrom: 'journal', rememberedKind: 'nightmare', approximatePeriod: 'childhood', strongestFragment: 'color' } as const;
    mockDraftStore = new Map([['guest', encodeCaptureDraft('Une porte.', memory)]]);
    const view = render(<RecordingScreen />);
    await awaitEditorReady();
    expect(screen.queryByTestId('details-period')).toBeNull();
    await tap(TID.Button.RememberedDreamMetadataToggle);
    expect(screen.getByTestId('details-period').textContent).toBe('nightmare childhood color');
    await tap(TID.Button.RememberedDreamDetailsDone);
    const story = 'Une porte.\n\nUn lac bleu.';
    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), { target: { value: story } });
    await tap(TID.Button.ClearDream);
    await tap('capture-clear-cancel');
    expect(decodeCaptureDraft(mockDraftStore.get('guest')!)).toEqual({ transcript: story, review: null, memory });
    view.unmount();
    render(<RecordingScreen />);
    await awaitEditorReady();
    expect(screen.queryByTestId('details-period')).toBeNull();
    await tap(TID.Button.RememberedDreamMetadataToggle);
    expect(screen.getByTestId('details-period').textContent).toBe('nightmare childhood color');
    expect(getCaptureSaveAction().textContent).toBe('recording.remembered.save_button');
    await tap('details-period');
    await tap(TID.Button.RememberedDreamDetailsDone);
    await advancePastAutosaveWindow();
    expect(decodeCaptureDraft(mockDraftStore.get('guest')!).memory).toEqual({ ...memory, approximatePeriod: undefined });
    fireEvent.click(getCaptureSaveAction());
    await waitFor(() => expect(mockAddDream).toHaveBeenCalledWith(expect.objectContaining({
      transcript: story, memory: expect.objectContaining({ ...memory, approximatePeriod: undefined }),
    })));
    await waitFor(() => expect(mockDraftStore?.get('guest')).toBe(''));
  });

  it('does not bring the last detail back after removing it before typing any text', async () => {
    mockCurrentUser = null;
    mockDraftStore = new Map([['guest', encodeCaptureDraft('', { createdFrom: 'journal', approximatePeriod: 'childhood' })]]);
    const view = render(<RecordingScreen />);
    await awaitEditorReady();
    expect(screen.queryByTestId('details-period')).toBeNull();
    await tap(TID.Button.RememberedDreamMetadataToggle);
    expect(screen.getByTestId('details-period').textContent).toBe('childhood');
    await tap('details-period');
    await tap(TID.Button.RememberedDreamDetailsDone);
    await advancePastAutosaveWindow();
    expect(mockDraftStore.get('guest')).toBe('');
    view.unmount();
    render(<RecordingScreen />);
    await awaitEditorReady();
    expect(screen.queryByTestId(TID.Button.RememberedDreamMetadataToggle)).toBeNull();
    expect((screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).value).toBe('');
  });

  it('restores a saved draft into the editor after remount', async () => {
    let stored = 'a remembered dream';
    mockGetSavedTranscript.mockImplementation(async () => stored);
    mockSaveTranscript.mockImplementation(async (value: string) => {
      stored = value;
    });

    const { unmount } = render(<RecordingScreen />);
    await waitFor(() => {
      expect(
        (screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).value
      ).toBe('a remembered dream');
    });
    unmount();

    render(<RecordingScreen />);
    await waitFor(() => {
      expect(
        (screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).value
      ).toBe('a remembered dream');
    });
    expect(mockSaveTranscript).not.toHaveBeenCalledWith('');
  });

  it('keeps each account draft to itself when the account changes under Capture', async () => {
    mockDraftStore = new Map();
    const editorValue = () => (screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).value;
    const { rerender } = render(<RecordingScreen />);
    await awaitEditorReady();
    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), { target: { value: 'my private dream' } });
    await advancePastAutosaveWindow();
    expect(mockDraftStore.get('user:user-1')).toBe('my private dream');

    // Signing out from Settings leaves Capture mounted underneath.
    mockCurrentUser = null;
    rerender(<RecordingScreen />);
    await awaitEditorReady();
    expect(editorValue()).toBe('');
    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), { target: { value: 'a guest dream' } });
    await advancePastAutosaveWindow();
    expect(mockDraftStore.get('guest')).toBe('a guest dream');
    expect(mockDraftStore.get('user:user-1')).toBe('my private dream');

    mockCurrentUser = { id: 'user-2' };
    rerender(<RecordingScreen />);
    await awaitEditorReady();
    expect(editorValue()).not.toContain('my private dream');

    mockCurrentUser = { id: 'user-1' };
    rerender(<RecordingScreen />);
    await waitFor(() => expect(editorValue()).toBe('my private dream'));
  });

  it('reads no draft until the signed-in account is known', async () => {
    mockDraftStore = new Map([['guest', 'a guest dream'], ['user:user-1', 'my private dream']]);
    mockAuthLoading = true;
    mockCurrentUser = null;
    const { rerender } = render(<RecordingScreen />);
    await act(async () => { await jest.advanceTimersByTimeAsync(RECORDING_DRAFT_AUTOSAVE_DELAY_MS); });
    expect(screen.getByTestId(TID.Screen.Recording).getAttribute('aria-busy')).toBe('true');
    expect((screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).value).toBe('');

    mockAuthLoading = false;
    mockCurrentUser = { id: 'user-1' };
    rerender(<RecordingScreen />);
    await waitFor(() => {
      expect((screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).value).toBe('my private dream');
    });
  });

  it.each([601, 10_000] as const)(
    'autosaves a typed transcript of %s characters intact',
    async (length: 601 | 10_000) => {
      const longTranscript = 'a'.repeat(length);
      render(<RecordingScreen />);
      await awaitEditorReady();

      fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), {
        target: { value: longTranscript },
      });

      await waitFor(() => {
        expect(mockSaveTranscript).toHaveBeenCalledWith(longTranscript);
        expect(mockSaveTranscript.mock.calls.at(-1)?.[0]).toHaveLength(length);
      });
    }
  );

  it('autosaves a voice-updated transcript', async () => {
    render(<RecordingScreen />);
    await awaitEditorReady();

    await waitFor(() => {
      expect(mockOnPartialTranscript).toEqual(expect.any(Function));
    });

    act(() => {
      mockOnPartialTranscript?.('dictated scene beside the lake');
    });

    await waitFor(() => {
      expect(mockSaveTranscript).toHaveBeenCalledWith('dictated scene beside the lake');
      expect(
        (screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).value
      ).toBe('dictated scene beside the lake');
    });
  });

  it('keeps the durable draft when addDream fails', async () => {
    mockAddDream.mockRejectedValue(new Error('journal write failed'));
    render(<RecordingScreen />);
    await awaitEditorReady();

    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), {
      target: { value: 'keep this draft' },
    });

    await waitFor(() => {
      expect(mockSaveTranscript).toHaveBeenCalledWith('keep this draft');
    });

    fireEvent.click(await screen.findByTestId('recording-save'));

    await waitFor(() => {
      expect(mockAddDream).toHaveBeenCalled();
    });

    await advancePastAutosaveWindow();

    expect(mockSaveTranscript).not.toHaveBeenCalledWith('');
    expect(
      (screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).value
    ).toBe('keep this draft');
  });

  it('clears the durable draft exactly once after addDream succeeds', async () => {
    render(<RecordingScreen />);
    await awaitEditorReady();

    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), {
      target: { value: 'persist then clear' },
    });

    await waitFor(() => {
      expect(mockSaveTranscript).toHaveBeenCalledWith('persist then clear');
    });

    fireEvent.click(await screen.findByTestId('recording-save'));

    await waitFor(() => {
      expect(mockAddDream).toHaveBeenCalledWith(
        expect.objectContaining({ transcript: 'persist then clear' })
      );
      expect(mockSaveTranscript).toHaveBeenCalledWith('');
    });

    const callsAfterClear = mockSaveTranscript.mock.calls.length;
    await advancePastAutosaveWindow();

    expect(mockSaveTranscript.mock.calls.length).toBe(callsAfterClear);
    expect(mockSaveTranscript.mock.calls.filter((call: [string]) => call[0] === '').length).toBe(1);
    expect(mockSaveTranscript.mock.calls.at(-1)?.[0]).toBe('');
  });

  it('saves guest dreams without a journal recording limit or GuestLimitSheet', async () => {
    mockCurrentUser = null;
    mockDreams = [
      buildDream('already saved 1', 1),
      buildDream('already saved 2', 2),
      buildDream('already saved 3', 3),
    ];
    render(<RecordingScreen />);
    await awaitEditorReady();

    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), {
      target: { value: 'fourth guest dream' },
    });

    fireEvent.click(await screen.findByTestId('recording-save'));

    await waitFor(() => {
      expect(mockAddDream).toHaveBeenCalledWith(
        expect.objectContaining({ transcript: 'fourth guest dream' })
      );
    });

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({
        pathname: '/journal/[id]',
        params: { id: '42', saved: '1' },
      }));
    expect(mockAnalyzeDream).not.toHaveBeenCalled();
    expect(screen.queryByTestId('first-dream-sheet')).toBeNull();
    expect(screen.queryByTestId('btn.guestLimit.cta')).toBeNull();
    expect(screen.queryByTestId('btn.guestLimit.backToText')).toBeNull();
    expect(screen.queryByText(/limit reached|limite atteinte|límite alcanzado/i)).toBeNull();
  });

  it('resumes a pending saved dream on the journal detail screen', async () => {
    mockPendingRecordingIntent = {
      entryId: 'pending-entry',
      savedDreamId: 42,
      phase: 'analysis_confirmation',
    };
    mockDreams = [buildDream('already saved pending dream', 42)];
    const { rerender } = render(<RecordingScreen />);

    // Opened as it is: the arrival of a dream just saved belongs to the capture seal.
    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith({
        pathname: '/journal/[id]',
        params: { id: '42' },
      });
    });
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockTransitionOnboarding).not.toHaveBeenCalledWith({ type: 'CLEAR_PENDING_INTENT' });

    mockDreams = [buildDream('already saved pending dream', 42)];
    mockPendingRecordingIntent = {
      entryId: 'pending-entry',
      savedDreamId: 42,
      phase: 'analysis_confirmation',
    };
    rerender(<RecordingScreen />);

    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockTransitionOnboarding).not.toHaveBeenCalledWith({ type: 'CLEAR_PENDING_INTENT' });
    expect(screen.queryByTestId('first-dream-sheet')).toBeNull();
  });

  it('ends the pending step instead of reopening a dream already analysed', async () => {
    mockPendingRecordingIntent = { entryId: 'pending-entry', savedDreamId: 42, phase: 'analysis_confirmation' };
    mockDreams = [{ ...buildDream('already read pending dream', 42), isAnalyzed: true, analysisStatus: 'done' }];
    render(<RecordingScreen />);
    await waitFor(() => expect(mockTransitionOnboarding).toHaveBeenCalledWith({ type: 'CLEAR_PENDING_INTENT' }));
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it.each(['pending', 'failed'] as const)('reopens a dream whose analysis is %s so its page follows or retries it', async (status: 'pending' | 'failed') => {
    mockPendingRecordingIntent = { entryId: 'pending-entry', savedDreamId: 42, phase: 'analysis_requested' };
    mockDreams = [{
      ...buildDream('dream read in the background', 42),
      analysisStatus: status,
      analysisRequestId: '00000000-0000-4000-8000-000000000042',
    }];
    render(<RecordingScreen />);
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({ pathname: '/journal/[id]', params: { id: '42' } }));
    expect(mockTransitionOnboarding).not.toHaveBeenCalledWith({ type: 'CLEAR_PENDING_INTENT' });
  });

  it('asks in the journal whether to analyse the dream, and opens it to be analysed on yes', async () => {
    render(<RecordingScreen />);
    await awaitEditorReady();
    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), { target: { value: 'A bell under the sea' } });
    fireEvent.click(getCaptureSaveAction());
    await answerTheJournal('now');
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({
      pathname: '/journal/[id]', params: { id: '42', saved: '1', autoAnalyze: '1' },
    }));
    expect(mockAnalyzeDream).not.toHaveBeenCalled();
  });

  it("analyses a guest's first dream at once, without asking", async () => {
    mockQuotaState = { tier: 'guest', loading: false, error: null, usage: { analysis: { used: 0, limit: 2, remaining: 2 } } };
    mockCurrentUser = null;
    render(<RecordingScreen />);
    await awaitEditorReady();
    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), { target: { value: 'A first dream of a guest' } });
    expect(getCaptureSaveAction().textContent).toBe('recording.button.save_and_analyze');
    expect(getCaptureSaveAction().getAttribute('aria-description')).toBe('recording.button.first_reading');
    fireEvent.click(getCaptureSaveAction());
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({
      pathname: '/journal/[id]', params: { id: '42', saved: '1', autoAnalyze: 'firstGuest' },
    }));
    expect(screen.queryByTestId('btn.dreamCaptureSeal.readNow')).toBeNull();
  });

  it('preserves the first guest reading when the dream is saved before quota is ready', async () => {
    mockCurrentUser = null;
    mockQuotaState = { tier: 'guest', loading: true, error: null, usage: { analysis: { used: 0, limit: 2, remaining: 0 } } };
    render(<RecordingScreen />);
    await awaitEditorReady();
    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), {
      target: { value: 'A guest saves a dream while the allowance is loading' },
    });
    fireEvent.click(getCaptureSaveAction());
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({
      pathname: '/journal/[id]', params: { id: '42', saved: '1', autoAnalyze: 'firstGuest' },
    }));
    expect(screen.queryByTestId('btn.dreamCaptureSeal.readNow')).toBeNull();
  });

  it('asks before reading when a guest has fresh credits but deleted a previous dream', async () => {
    mockCurrentUser = null;
    mockGetGuestRecordedDreamCount.mockResolvedValue(1);
    mockQuotaState = { tier: 'guest', loading: false, error: null, usage: { analysis: { used: 0, limit: 2, remaining: 2 } } };
    render(<RecordingScreen />);
    await awaitEditorReady();
    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), {
      target: { value: 'A new capture after deleting an earlier dream' },
    });
    expect(getCaptureSaveAction().textContent).toBe('recording.button.save_dream');
    fireEvent.click(getCaptureSaveAction());
    await answerTheJournal('later');
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({
      pathname: '/journal/[id]', params: { id: '42', saved: '1' },
    }));
  });

  it('does not request a first guest reading for a later dream while allowance loads', async () => {
    mockCurrentUser = null;
    mockDreams = [buildDream('The previously saved first guest dream', 41)];
    mockQuotaState = { tier: 'guest', loading: true, error: null, usage: { analysis: { used: 0, limit: 2, remaining: 0 } } };
    render(<RecordingScreen />);
    await awaitEditorReady();
    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), {
      target: { value: 'Another dream after the first was saved without reading' },
    });
    fireEvent.click(getCaptureSaveAction());
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({
      pathname: '/journal/[id]', params: { id: '42', saved: '1' },
    }));
  });

  // With no reading left, the saved dream's page shows the offer: the capture opens that page as
  // it is (no reading asked, no arrival of a dream just saved) and only once.
  it('resumes an exhausted saved capture on its plain journal page only once', async () => {
    mockQuotaState.usage.analysis = { used: 3, limit: 3, remaining: 0 };
    mockPendingRecordingIntent = { entryId: 'pending-entry', savedDreamId: 42, phase: 'analysis_confirmation' };
    mockDreams = [buildDream('already saved pending dream')];
    const view = render(<RecordingScreen />);
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({
      pathname: '/journal/[id]',
      params: { id: '42' },
    }));
    view.rerender(<RecordingScreen />);
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockAddDream).not.toHaveBeenCalled();
    expect(mockAnalyzeDream).not.toHaveBeenCalled();
  });

  it('resumes an in-flight analysis request without reopening the confirmation route', async () => {
    mockPendingRecordingIntent = {
      entryId: 'pending-entry',
      savedDreamId: 42,
      phase: 'analysis_requested',
    };
    mockDreams = [buildDream('already saved pending dream', 42)];
    render(<RecordingScreen />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith({
        pathname: '/journal/[id]',
        params: { id: '42' },
      });
    });
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockTransitionOnboarding).not.toHaveBeenCalledWith({ type: 'CLEAR_PENDING_INTENT' });
  });

  it('preserves the stored draft and rejects early input before hydration completes', async () => {
    const read = deferredDraftRead();
    mockGetSavedTranscript.mockReturnValueOnce(read.promise);

    render(<RecordingScreen />);

    const input = screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement;
    expect(input.disabled).toBe(true);
    fireEvent.change(input, {
      target: { value: 'typed while loading' },
    });
    expect(input.value).toBe('');
    expect(mockSaveTranscript).not.toHaveBeenCalled();

    await waitFor(() => expect(mockGetSavedTranscript).toHaveBeenCalledTimes(1));
    await act(async () => {
      read.resolve('saved draft from disk');
    });

    await awaitEditorReady();
    expect(
      (screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).value
    ).toBe('saved draft from disk');

    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), {
      target: { value: 'saved draft from disk plus more' },
    });

    await waitFor(() => {
      expect(mockSaveTranscript).toHaveBeenCalledWith('saved draft from disk plus more');
    });
    expect(mockSaveTranscript).not.toHaveBeenCalledWith('typed while loading');
  });

  it('does not erase stored content during the initial empty render', async () => {
    const read = deferredDraftRead();
    mockGetSavedTranscript.mockReturnValueOnce(read.promise);

    render(<RecordingScreen />);

    await waitFor(() => expect(mockGetSavedTranscript).toHaveBeenCalledTimes(1));
    await advancePastAutosaveWindow();
    expect(mockSaveTranscript).not.toHaveBeenCalled();
    expect(
      (screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).value
    ).toBe('');

    await act(async () => {
      read.resolve('stored dream');
    });

    await waitFor(() => {
      expect(
        (screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).value
      ).toBe('stored dream');
    });
    expect(mockSaveTranscript).not.toHaveBeenCalled();
  });

  it('offers retry after a failed restore and restores the original before accepting edits', async () => {
    const read = deferredDraftRead();
    mockGetSavedTranscript
      .mockRejectedValueOnce(new Error('storage unavailable'))
      .mockReturnValueOnce(read.promise);
    mockGetInputModePreference.mockResolvedValue('voice');
    mockGetRecordingVoiceHintCompleted.mockResolvedValue(false);
    mockViewportWidth = 1280;

    render(<RecordingScreen />);
    expect(screen.getByText('recording.draft_restore.loading')).toBeTruthy();
    expect(screen.getByTestId(TID.Screen.Recording).getAttribute('aria-busy')).toBe('true');
    expect(screen.queryByTestId(TID.Component.RecordingDraftProgress)).toBeNull();
    expect(screen.queryByTestId('recording-voice-hint')).toBeNull();

    expect(await screen.findByText('recording.draft_restore.error')).toBeTruthy();
    expect(screen.getByTestId(TID.Screen.Recording).getAttribute('aria-busy')).toBe('false');
    const input = screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement;
    expect(input.disabled).toBe(true);
    expect((getCaptureSaveAction() as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByTestId(TID.Component.RecordingDraftProgress)).toBeNull();
    expect(screen.queryByTestId('recording-voice-hint')).toBeNull();
    fireEvent.click(screen.getByTestId('recording-mode-text'));
    fireEvent.click(screen.getByTestId('recording-voice-control'));
    fireEvent.change(input, { target: { value: 'unsafe early edit' } });
    expect(input.value).toBe('');
    expect(screen.getByTestId('recording-mode').getAttribute('data-value')).toBe('voice');
    expect(mockStartRecording).not.toHaveBeenCalled();
    expect(mockSaveInputModePreference).not.toHaveBeenCalled();
    // On desktop the root sidebar stays usable during a failed restore; Capture
    // itself renders no exit control outside a review.

    const retry = screen.getByRole('button', { name: 'recording.draft_restore.retry' });
    act(() => {
      fireEvent.click(retry);
      fireEvent.click(retry);
    });
    await waitFor(() => expect(mockGetSavedTranscript).toHaveBeenCalledTimes(2));
    expect(screen.getByText('recording.draft_restore.loading')).toBeTruthy();
    expect((retry as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId(TID.Screen.Recording).getAttribute('aria-busy')).toBe('true');
    expect(input.disabled).toBe(true);
    expect(screen.queryByTestId(TID.Component.RecordingDraftProgress)).toBeNull();
    expect(screen.queryByTestId('recording-voice-hint')).toBeNull();
    fireEvent.change(input, { target: { value: 'unsafe retry edit' } });
    act(() => mockAppStateHandler?.('background'));
    expect(mockSaveTranscript).not.toHaveBeenCalled();

    await act(async () => { read.resolve('original durable dream'); });
    await awaitEditorReady();
    expect(input.value).toBe('original durable dream');
    expect(screen.queryByText('recording.draft_restore.loading')).toBeNull();
    expect(screen.queryByText('recording.draft_restore.error')).toBeNull();
    expect(screen.queryByRole('button', { name: 'recording.draft_restore.retry' })).toBeNull();
    expect(input.disabled).toBe(false);
    await waitFor(() => expect(screen.getByTestId('conversation-question').textContent).toBe('What else do you remember?'));
    expect(mockSaveTranscript).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: 'continued' } });
    act(() => mockAppStateHandler?.('background'));
    await waitFor(() => expect(mockSaveTranscript).toHaveBeenCalledTimes(1));
    expect(mockSaveTranscript).toHaveBeenLastCalledWith(answerPair('original durable dream', 'continued'));
  });

  it('keeps a single shared draft when switching Write -> Tell -> Write', async () => {
    render(<RecordingScreen />);
    await awaitEditorReady();

    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), {
      target: { value: 'A blue room under the rain' },
    });

    fireEvent.click(screen.getByTestId('recording-mode-voice'));
    await waitFor(() => {
      expect(screen.getByTestId('recording-composer').getAttribute('data-layout')).toBe('voiceFirst');
    });
    expect(
      (screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).value
    ).toBe('A blue room under the rain');

    fireEvent.click(screen.getByTestId('recording-mode-text'));
    await waitFor(() => {
      expect(screen.getByTestId('recording-composer').getAttribute('data-layout')).toBe('textFirst');
    });
    expect(
      (screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).value
    ).toBe('A blue room under the rain');
    expect(screen.getAllByTestId(TID.Input.DreamTranscript)).toHaveLength(1);
  });

  it('keeps an unfinished typed answer when switching tabs and appends the next answer', async () => {
    mockGetInputModePreference.mockResolvedValue('voice');
    render(<RecordingScreen />);
    await awaitEditorReady();
    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), { target: { value: 'Un jardin.' } });
    fireEvent.click(screen.getByTestId('conversation-submit'));
    await waitFor(() => expect(screen.getByTestId('conversation-question').textContent).toBe('What else do you remember?'));
    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), { target: { value: 'Une porte.' } });
    fireEvent.click(screen.getByTestId('recording-mode-text'));
    fireEvent.click(screen.getByTestId('recording-mode-voice'));
    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), { target: { value: 'Du soleil.' } });
    expect((screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).value).toBe(answerPair(answerPair('Un jardin.', 'Une porte.'), 'Du soleil.', 'dream_recall.question.what_else'));
  });

  it('keeps the draft without announcing it: a short dream shows no hint or count in either mode', async () => {
    render(<RecordingScreen />);
    await awaitEditorReady();

    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), {
      target: { value: 'A blue room under the rain' },
    });

    await waitFor(() => expect(mockSaveTranscript).toHaveBeenCalledWith('A blue room under the rain'));
    expect(screen.queryByTestId(TID.Component.RecordingDraftProgress)).toBeNull();

    fireEvent.click(screen.getByTestId('recording-mode-voice'));
    await waitFor(() => {
      expect(screen.getByTestId('recording-composer').getAttribute('data-layout')).toBe('voiceFirst');
      expect(screen.getByTestId('conversation-question').textContent).toBe('What else do you remember?');
    });
    expect(screen.queryByTestId(TID.Component.RecordingDraftProgress)).toBeNull();

    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), {
      target: { value: 'and a red bicycle' },
    });

    fireEvent.click(screen.getByTestId('recording-mode-text'));
    await waitFor(() => {
      expect(screen.getByTestId('recording-composer').getAttribute('data-layout')).toBe('textFirst');
    });
    expect(
      (screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).value
    ).toBe(answerPair('A blue room under the rain', 'and a red bicycle'));
    expect(screen.queryByTestId(TID.Component.RecordingDraftProgress)).toBeNull();
  });

  it('inserts cumulative voice partials after the kept draft without duplicating them', async () => {
    render(<RecordingScreen />);
    await awaitEditorReady();

    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), {
      target: { value: 'typed prefix' },
    });

    await waitFor(() => {
      expect(mockOnPartialTranscript).toEqual(expect.any(Function));
    });

    act(() => {
      mockOnPartialTranscript?.('a lake at dusk');
    });
    act(() => {
      mockOnPartialTranscript?.('a lake at dusk and a red bicycle');
    });

    await waitFor(() => {
      expect(
        (screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).value
      ).toBe('typed prefix a lake at dusk and a red bicycle');
    });
    await waitFor(() => {
      expect(mockSaveTranscript).toHaveBeenCalledWith(
        'typed prefix a lake at dusk and a red bicycle'
      );
    });
  });

  it.each([
    [0, 0, 'grand Le jardin fleuri'],
    [3, 3, 'Le grand jardin fleuri'],
    [3, 9, 'Le grand fleuri'],
  ])('dictates at selection %i–%i and preserves surrounding text', async (start: number, end: number, expected: string) => {
    mockRecordingPermissionState = 'granted';
    render(<RecordingScreen />);
    await awaitEditorReady();
    const editor = screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement;
    fireEvent.change(editor, { target: { value: 'Le jardin fleuri' } });
    editor.setSelectionRange(start, end);
    fireEvent.select(editor);
    await tap('recording-voice-control');
    expect(mockStartRecording).toHaveBeenCalledTimes(1);
    act(() => mockOnPartialTranscript?.('gran'));
    act(() => mockOnPartialTranscript?.('grand'));
    expect(editor.value).toBe(expected);

    mockStopRecording.mockResolvedValueOnce({ transcript: 'grand' });
    await tap('recording-voice-control');
    expect(mockStopRecording).toHaveBeenCalledTimes(1);
    expect(editor.value).toBe(expected);
    await waitFor(() => expect(mockSaveTranscript).toHaveBeenCalledWith(expected));
  });

  it('uses the new cursor position when dictation is paused and resumed', async () => {
    mockRecordingPermissionState = 'granted';
    render(<RecordingScreen />);
    await awaitEditorReady();
    const editor = screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement;
    fireEvent.change(editor, { target: { value: 'Le jardin fleuri' } });
    editor.setSelectionRange(3, 3);
    fireEvent.select(editor);
    await tap('recording-voice-control');
    expect(mockStartRecording).toHaveBeenCalledTimes(1);
    act(() => mockOnPartialTranscript?.('grand'));
    mockStopRecording.mockImplementationOnce(async () => {
      mockIsRecordingRef.current = false;
      return { transcript: 'grand' };
    });
    await tap('recording-voice-control');
    expect(mockStopRecording).toHaveBeenCalledTimes(1);

    editor.setSelectionRange(0, 0);
    fireEvent.select(editor);
    await tap('recording-voice-control');
    expect(mockStartRecording).toHaveBeenCalledTimes(2);
    act(() => mockOnPartialTranscript?.('Hier'));
    expect(editor.value).toBe('Hier Le grand jardin fleuri');
  });

  it('writes dictated words once when the editor reports an earlier preview during dictation', async () => {
    mockRecordingPermissionState = 'granted';
    render(<RecordingScreen />);
    await awaitEditorReady();
    const editor = screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement;
    await tap('recording-voice-control');
    expect(mockStartRecording).toHaveBeenCalledTimes(1);
    act(() => mockOnPartialTranscript?.("J'ai rêvé"));
    act(() => mockOnPartialTranscript?.("J'ai rêvé que j'étais à la montagne"));
    // iOS multiline inputs can emit onChange for text the app set, possibly a stale preview.
    fireEvent.change(editor, { target: { value: "J'ai rêvé" } });
    act(() => mockOnPartialTranscript?.("J'ai rêvé que j'étais à la montagne avec mon chat"));
    expect(editor.value).toBe("J'ai rêvé que j'étais à la montagne avec mon chat");

    mockStopRecording.mockImplementationOnce(async () => {
      mockIsRecordingRef.current = false;
      return { transcript: "J'ai rêvé que j'étais à la montagne avec mon chat." };
    });
    fireEvent.click(screen.getByTestId('recording-voice-control'));
    await waitFor(() => expect(editor.value).toBe("J'ai rêvé que j'étais à la montagne avec mon chat."));
  });

  it('does not start another dictation while the ending one writes its final words', async () => {
    mockRecordingPermissionState = 'granted';
    render(<RecordingScreen />);
    await awaitEditorReady();
    const editor = screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement;
    await tap('recording-voice-control');
    expect(mockStartRecording).toHaveBeenCalledTimes(1);
    act(() => mockOnPartialTranscript?.('Un chat pixel'));

    let resolveStop!: (value: { transcript: string }) => void;
    mockStopRecording.mockImplementationOnce(() => {
      mockIsRecordingRef.current = false;
      return new Promise(resolve => { resolveStop = resolve; });
    });
    // The recognizer ends on silence just as the user taps the microphone to stop.
    act(() => { mockOnNativeEnd?.(); });
    expect(mockStopRecording).toHaveBeenCalledTimes(1);
    await tap('recording-voice-control');
    expect(mockStartRecording).toHaveBeenCalledTimes(1);

    await act(async () => { resolveStop({ transcript: 'Un chat pixel.' }); });
    expect(editor.value).toBe('Un chat pixel.');
    await tap('recording-voice-control');
    expect(mockStartRecording).toHaveBeenCalledTimes(2);
  });

  it('continues at the insertion point after Android restarts recognition', async () => {
    mockPlatformOS = 'android';
    mockRecordingPermissionState = 'granted';
    render(<RecordingScreen />);
    await awaitEditorReady();
    const editor = screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement;
    fireEvent.change(editor, { target: { value: 'Le jardin fleuri' } });
    editor.setSelectionRange(3, 3);
    fireEvent.select(editor);
    fireEvent.click(screen.getByTestId('recording-voice-control'));
    await waitFor(() => expect(mockStartRecording).toHaveBeenCalledTimes(1));
    act(() => mockOnPartialTranscript?.('grand'));
    act(() => editor.blur());
    mockStopRecording.mockResolvedValueOnce({ transcript: 'grand' });
    await act(async () => { mockOnNativeEnd?.(); });
    await waitFor(() => expect(mockStartRecording).toHaveBeenCalledTimes(2));
    act(() => mockOnPartialTranscript?.('et beau'));
    expect(editor.value).toBe('Le grand et beau jardin fleuri');
    expect(document.activeElement).not.toBe(editor);
  });

  it('keeps Tell available on Android when a local speech model is installed', async () => {
    mockPlatformOS = 'android';
    mockGetInputModePreference.mockResolvedValue('voice');

    render(<RecordingScreen />);

    await waitFor(() => {
      expect(mockResolveDeviceSpeechCapability).toHaveBeenCalled();
      expect(screen.getByTestId('recording-mode').getAttribute('data-value')).toBe('voice');
      expect(screen.getByTestId('recording-composer').getAttribute('data-layout')).toBe('voiceFirst');
    });
  });

  it('falls back to Write on Android only when speech capture is unavailable', async () => {
    mockPlatformOS = 'android';
    mockGetInputModePreference.mockResolvedValue('voice');
    mockResolveDeviceSpeechCapability.mockResolvedValue({
      tier: 'unavailable',
      reason: 'no_microphone',
      requiresOnDeviceRecognition: false,
      localAlternatives: [],
    });

    render(<RecordingScreen />);

    await waitFor(() => {
      expect(mockResolveDeviceSpeechCapability).toHaveBeenCalled();
      expect(screen.getByTestId('recording-mode').getAttribute('data-value')).toBe('text');
      expect(screen.getByTestId('recording-composer').getAttribute('data-layout')).toBe('textFirst');
    });
  });

  async function startAndroidHandsFree() {
    mockPlatformOS = 'android';
    mockRecordingPermissionState = 'granted';
    mockGetInputModePreference.mockResolvedValue('text');
    const view = render(<RecordingScreen />);
    await awaitEditorReady();
    await waitFor(() => {
      expect(screen.getByTestId('recording-voice-control')).toBeTruthy();
    });
    const listenersAtRest = mockAppStateHandlers.size;
    fireEvent.click(screen.getByTestId('recording-voice-control'));
    await waitFor(() => {
      expect(mockStartRecording).toHaveBeenCalledTimes(1);
      expect(mockAppStateHandlers.size).toBeGreaterThan(listenersAtRest);
    });
    return view;
  }

  it.each([
    ['text', 'no_speech'],
    ['voice', 'no_speech'],
    ['text', 'interrupted'],
    ['voice', 'interrupted'],
  ] as const)('keeps iPhone %s ready for another tap after %s', async (mode: 'text' | 'voice', error: 'no_speech' | 'interrupted') => {
    mockPlatformOS = 'ios';
    mockRecordingPermissionState = 'granted';
    mockGetInputModePreference.mockResolvedValue(mode);
    mockStopRecording.mockImplementationOnce(async () => {
      mockIsRecordingRef.current = false;
      return { transcript: '', error };
    });
    const view = render(<RecordingScreen />);
    await awaitEditorReady();
    await tap('recording-voice-control');
    mockIsRecording = true;
    view.rerender(<RecordingScreen />);
    expect(screen.getByTestId('recording-voice-control').getAttribute('data-status')).toBe('recording');
    mockIsRecording = false;
    await act(async () => { mockOnNativeEnd?.(); });
    expect(mockStopRecording).toHaveBeenCalledTimes(1);
    expect((await screen.findByTestId(TID.Text.RecordingFallbackNotice)).textContent)
      .toContain(`recording.status.fallback.${error}`);
    expect(mockStartRecording).toHaveBeenCalledTimes(1);
    await tap('recording-voice-control');
    expect(mockStartRecording).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId(TID.Text.RecordingFallbackNotice)).toBeNull();
    expect(mockAddDream).not.toHaveBeenCalled();
  });

  it.each(['text', 'voice'] as const)('keeps the iPhone %s words and says a call cut the dictation', async (mode: 'text' | 'voice') => {
    mockPlatformOS = 'ios';
    mockRecordingPermissionState = 'granted';
    mockGetInputModePreference.mockResolvedValue(mode);
    mockStopRecording.mockImplementationOnce(async () => {
      mockIsRecordingRef.current = false;
      return { transcript: 'Une femme me tendait une clé', interrupted: true };
    });
    const view = render(<RecordingScreen />);
    await awaitEditorReady();
    await tap('recording-voice-control');
    mockIsRecording = true;
    view.rerender(<RecordingScreen />);
    mockIsRecording = false;
    await act(async () => { mockOnNativeEnd?.(); });
    expect((await screen.findByTestId(TID.Text.RecordingFallbackNotice)).textContent)
      .toContain('recording.status.fallback.interrupted');
    expect(document.body.innerHTML).toContain('Une femme me tendait une clé');
  });

  it.each(['text', 'voice'] as const)('shows a silent iPhone input before pause and recovers in %s', async (mode: 'text' | 'voice') => {
    mockPlatformOS = 'ios';
    mockRecordingPermissionState = 'granted';
    mockGetInputModePreference.mockResolvedValue(mode);
    const view = render(<RecordingScreen />);
    await awaitEditorReady();
    await tap('recording-voice-control');
    mockIsRecording = true;
    const label = () => screen.getByTestId('recording-voice-control').getAttribute('data-label');
    view.rerender(<RecordingScreen />);
    if (mode === 'text') act(() => mockKeyboardListeners.keyboardWillShow?.());
    expect(label()).toBe('recording.mic.waiting');
    mockSpeechInput = 'silent';
    view.rerender(<RecordingScreen />);
    expect(label()).toBe('recording.mic.no_input');
    expect((await screen.findByTestId(TID.Text.RecordingFallbackNotice)).textContent)
      .toContain('recording.mic.input_help');
    mockSpeechInput = 'detected';
    view.rerender(<RecordingScreen />);
    expect(label()).toBe('recording.conversation.listening');
    expect(screen.queryByTestId(TID.Text.RecordingFallbackNotice)).toBeNull();
    expect(mockStopRecording).not.toHaveBeenCalled();
    expect(mockStartRecording).toHaveBeenCalledTimes(1);
  });

  it('explains an iPhone pause without words after sustained listening', async () => {
    mockPlatformOS = 'ios';
    mockRecordingPermissionState = 'granted';
    mockStopRecording.mockResolvedValueOnce({ transcript: '', error: 'no_speech' });
    render(<RecordingScreen />);
    await awaitEditorReady();
    await tap('recording-voice-control');
    const now = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 10_000);
    try {
      await tap('recording-voice-control');
    } finally {
      now.mockRestore();
    }
    expect((await screen.findByTestId(TID.Text.RecordingFallbackNotice)).textContent)
      .toContain('recording.status.fallback.no_speech');
    expect(mockAddDream).not.toHaveBeenCalled();
  });

  it('keeps an intentional iPhone microphone pause quiet', async () => {
    mockPlatformOS = 'ios';
    mockRecordingPermissionState = 'granted';
    mockStopRecording.mockResolvedValueOnce({ transcript: '', error: 'no_speech' });
    render(<RecordingScreen />);
    await awaitEditorReady();
    await tap('recording-voice-control');
    await tap('recording-voice-control');
    await act(async () => { mockOnNativeEnd?.(); });
    expect(mockStopRecording).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId(TID.Text.RecordingFallbackNotice)).toBeNull();
  });

  it('does not restart dictation after a native end on web', async () => {
    mockPlatformOS = 'web';
    mockRecordingPermissionState = 'granted';
    render(<RecordingScreen />);
    await awaitEditorReady();
    fireEvent.click(screen.getByTestId('recording-voice-control'));
    await waitFor(() => {
      expect(mockStartRecording).toHaveBeenCalledTimes(1);
    });

    await act(async () => {
      mockOnNativeEnd?.();
    });

    await waitFor(() => {
      expect(mockStopRecording).toHaveBeenCalledTimes(1);
    });
    expect(mockStartRecording).toHaveBeenCalledTimes(1);
  });

  it('restarts Android dictation after an unsolicited native end while listening', async () => {
    await startAndroidHandsFree();

    await act(async () => {
      mockOnNativeEnd?.();
    });

    await waitFor(() => {
      expect(mockStopRecording).toHaveBeenCalledTimes(1);
      expect(mockStartRecording).toHaveBeenCalledTimes(2);
    });
  });

  it('edits dictated words in the current answer without duplicating them or changing earlier answers', async () => {
    mockPlatformOS = 'android';
    mockRecordingPermissionState = 'granted';
    mockGetInputModePreference.mockResolvedValue('voice');
    mockGetSavedTranscript.mockResolvedValueOnce('Un jardin.');
    render(<RecordingScreen />);
    await awaitEditorReady();
    await waitFor(() => expect(screen.getByTestId('conversation-question').textContent).toBe('What else do you remember?'));
    await tap('recording-voice-control');
    expect(mockStartRecording).toHaveBeenCalledTimes(1);
    act(() => mockOnPartialTranscript?.('Une porte rouge.'));
    expect((screen.getByTestId('conversation-answer') as HTMLTextAreaElement).value).toBe('Une porte rouge.');
    expect(screen.getByTestId('conversation-story').textContent).toBe('Un jardin.');
    mockStopRecording.mockImplementationOnce(async () => {
      mockIsRecordingRef.current = false;
      return { transcript: 'Une porte rouge.' };
    });
    await tap('conversation-mute');
    fireEvent.change(screen.getByTestId('conversation-answer'), { target: { value: 'Une porte bleue.' } });
    expect((screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).value).toBe(answerPair('Un jardin.', 'Une porte bleue.'));
    act(() => mockAppStateHandler?.('background'));
    await waitFor(() => expect(mockSaveTranscript).toHaveBeenLastCalledWith(answerPair('Un jardin.', 'Une porte bleue.')));
    await tap('recording-voice-control');
    expect(mockStartRecording).toHaveBeenCalledTimes(2);
    act(() => mockOnPartialTranscript?.('Puis un oiseau.'));
    expect((screen.getByTestId('conversation-answer') as HTMLTextAreaElement).value).toBe('Une porte bleue. Puis un oiseau.');
    mockStopRecording.mockImplementationOnce(async () => {
      mockIsRecordingRef.current = false;
      return { transcript: 'Puis un oiseau.' };
    });
    await tap('conversation-submit');
    expect((screen.getByTestId('conversation-answer') as HTMLTextAreaElement).value).toBe('');
    expect(screen.getByTestId('conversation-story').textContent).toBe(answerPair('Un jardin.', 'Une porte bleue. Puis un oiseau.'));
    fireEvent.change(screen.getByTestId('conversation-answer'), { target: { value: 'Du soleil.' } });
    fireEvent.change(screen.getByTestId('conversation-answer'), { target: { value: '' } });
    expect((screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).value).toBe(answerPair('Un jardin.', 'Une porte bleue. Puis un oiseau.'));
  });

  it('mutes a Tell reply without requesting another question or restarting the microphone', async () => {
    mockPlatformOS = 'android';
    mockRecordingPermissionState = 'granted';
    mockGetInputModePreference.mockResolvedValue('voice');
    render(<RecordingScreen />);
    await awaitEditorReady();
    fireEvent.click(screen.getByTestId('recording-voice-control'));
    await waitFor(() => expect(mockStartRecording).toHaveBeenCalledTimes(1));
    act(() => mockOnPartialTranscript?.('Un jardin au soleil.'));
    const questionCount = mockRequestCaptureQuestion.mock.calls.length;
    await tap('conversation-mute');
    expect(mockStopRecording).toHaveBeenCalledTimes(1);
    expect(mockRequestCaptureQuestion).toHaveBeenCalledTimes(questionCount);
    await act(async () => { mockOnNativeEnd?.(); });
    expect(mockStartRecording).toHaveBeenCalledTimes(1);
    expect(mockRequestCaptureQuestion).toHaveBeenCalledTimes(questionCount);
    expect((screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).value).toContain('Un jardin au soleil.');
  });

  it('hands its navigation to the iPhone Duo side column and gives the bottom to Save', async () => {
    mockPlatformOS = 'ios';
    mockBottomInset = 34;
    // Open upright, the Duo keeps the bar at the bottom; folded, its page sits beside the
    // 84 pt status bar column.
    mockViewportWidth = 669;
    mockViewportHeight = 951;
    const view = render(<RecordingScreen />);
    await awaitEditorReady();
    act(() => {
      mockFooterLayout?.({ nativeEvent: { layout: { height: 96 } } });
      mockBottomNavHeight?.(120);
    });
    expect(screen.getByTestId('recording-bottom-nav')).toBeTruthy();
    mockInSideColumn = true;
    mockViewportWidth = 382;
    mockViewportHeight = 678;
    view.rerender(<RecordingScreen />);

    expect(screen.queryByTestId('recording-bottom-nav')).toBeNull();
    const styles = JSON.parse(screen.getByTestId(TID.Screen.Recording).getAttribute('data-native-style') ?? '[]');
    // Save and the bottom safe area only: no room kept for a bar at the bottom.
    expect(Object.assign({}, ...styles.filter(Boolean)).marginBottom).toBe(96 + 34);
    expect(mockSideColumnBar).toEqual(expect.objectContaining({
      captureIcon: 'pencil',
      capturePressHint: 'nav.capture_focus_hint',
    }));
    // Capture sits above the tabs: another destination returns to them, as the bottom bar does.
    act(() => mockSideColumnBar?.onSelect('journal'));
    expect(mockDismissTo).toHaveBeenCalledWith('/(tabs)/journal');

    // Keyboard up, the column shows no navigation, as the bottom bar hides.
    act(() => mockKeyboardListeners.keyboardWillShow?.());
    expect(mockSideColumnBar).toBeNull();
  });

  it.each([[0, 48], [48, 0], [52, 0]])('accounts for Android status bar space outside the window (inset %i)', async (inset: number, offset: number) => {
    mockPlatformOS = 'android';
    mockTopInset = inset;
    render(<RecordingScreen />);
    await awaitEditorReady();
    expect(screen.getByTestId(TID.Screen.Recording).parentElement?.getAttribute('keyboardVerticalOffset')).toBe(String(offset));
  });

  it.each([['ios', 'padding'], ['android', 'height']])('avoids the %s keyboard with the %s behavior', async (os: string, behavior: string) => {
    mockPlatformOS = os as typeof mockPlatformOS;
    render(<RecordingScreen />);
    await awaitEditorReady();
    // Resized to the keyboard, iOS's view adds each keyboard to its last height: folding the
    // iPhone Duo with the keyboard up pushed the writing area and Save above the screen.
    expect(screen.getByTestId(TID.Screen.Recording).parentElement?.getAttribute('behavior')).toBe(behavior);
  });

  it('lets the side column\'s Capture button start a Tell reply', async () => {
    mockPlatformOS = 'ios';
    mockInSideColumn = true;
    mockRecordingPermissionState = 'granted';
    mockGetInputModePreference.mockResolvedValue('voice');
    render(<RecordingScreen />);
    await awaitEditorReady();
    await waitFor(() => expect(mockSideColumnBar?.captureIcon).toBe('mic'));
    await act(async () => { mockSideColumnBar?.onCapturePress?.(); });
    await waitFor(() => expect(mockStartRecording).toHaveBeenCalledTimes(1));
  });

  it('lets the bar\'s Capture button start and mute a Tell reply like the conversation\'s microphone', async () => {
    mockPlatformOS = 'android';
    mockRecordingPermissionState = 'granted';
    mockGetInputModePreference.mockResolvedValue('voice');
    const view = render(<RecordingScreen />);
    await awaitEditorReady();
    await tap('recording-bottom-nav');
    await waitFor(() => expect(mockStartRecording).toHaveBeenCalledTimes(1));
    mockIsRecording = true;
    view.rerender(<RecordingScreen />);
    act(() => mockOnPartialTranscript?.('Un jardin au soleil.'));
    const questionCount = mockRequestCaptureQuestion.mock.calls.length;
    await tap('recording-bottom-nav');
    expect(mockStopRecording).toHaveBeenCalledTimes(1);
    await act(async () => { mockOnNativeEnd?.(); });
    // Muting from the bar keeps the reply for the dreamer to send; it asks nothing new.
    expect(mockStartRecording).toHaveBeenCalledTimes(1);
    expect(mockRequestCaptureQuestion).toHaveBeenCalledTimes(questionCount);
    expect((screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).value).toContain('Un jardin au soleil.');
  });

  it('finishes an active reply only after stopping dictation and preserving its final words', async () => {
    mockPlatformOS = 'android';
    mockRecordingPermissionState = 'granted';
    mockGetInputModePreference.mockResolvedValue('voice');
    render(<RecordingScreen />);
    await awaitEditorReady();
    await tap('recording-voice-control');
    expect(mockStartRecording).toHaveBeenCalledTimes(1);
    act(() => mockOnPartialTranscript?.('Un jardin'));
    mockStopRecording.mockResolvedValueOnce({ transcript: 'Un jardin au soleil.' });
    await tap('conversation-submit');
    expect(mockStopRecording).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(mockRequestCaptureQuestion).toHaveBeenCalledWith(
      'Un jardin au soleil.', expect.any(String), expect.any(Array), expect.anything()
    ));
    expect((screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).value).toContain('Un jardin au soleil.');
  });

  it('keeps a Tell answer editable after native speech ends without advancing or restarting', async () => {
    mockPlatformOS = 'android';
    mockRecordingPermissionState = 'granted';
    mockGetInputModePreference.mockResolvedValue('voice');
    render(<RecordingScreen />);
    await awaitEditorReady();
    fireEvent.click(screen.getByTestId('recording-voice-control'));
    await waitFor(() => expect(mockStartRecording).toHaveBeenCalledTimes(1));
    act(() => mockOnPartialTranscript?.('Un jardin au soleil.'));
    await act(async () => { mockOnNativeEnd?.(); });
    expect(mockRequestCaptureQuestion).not.toHaveBeenCalled();
    expect((screen.getByTestId('conversation-answer') as HTMLTextAreaElement).value).toBe('Un jardin au soleil.');
    expect(mockStopRecording).toHaveBeenCalledTimes(1);
    expect(mockStartRecording).toHaveBeenCalledTimes(1);
    await act(async () => { mockOnNativeEnd?.(); });
    expect(mockStopRecording).toHaveBeenCalledTimes(1);
  });

  it('does not restart Android dictation from a concurrent native-end while a restart is in flight', async () => {
    let releaseStop: ((value: { transcript: string }) => void) | undefined;
    mockStopRecording.mockImplementation(
      () =>
        new Promise((resolve) => {
          releaseStop = resolve;
        })
    );
    await startAndroidHandsFree();

    act(() => {
      mockOnNativeEnd?.();
      mockOnNativeEnd?.();
    });

    expect(mockStopRecording).toHaveBeenCalledTimes(1);

    await act(async () => {
      mockIsRecordingRef.current = false;
      releaseStop?.({ transcript: '' });
    });

    await waitFor(() => {
      expect(mockStartRecording).toHaveBeenCalledTimes(2);
    });
    expect(mockStopRecording).toHaveBeenCalledTimes(1);
  });

  it('stops the microphone a restart opened when a pause landed while it was starting', async () => {
    await startAndroidHandsFree();
    let finishStart!: (value: { success: boolean }) => void;
    mockStartRecording.mockImplementationOnce(() => new Promise((resolve) => { finishStart = resolve; }));

    await act(async () => { mockOnNativeEnd?.(); });
    await waitFor(() => expect(mockStartRecording).toHaveBeenCalledTimes(2));
    // The pause finds no session yet: the restart is still opening it.
    await tap('recording-voice-control');
    expect(mockStopRecording).toHaveBeenCalledTimes(2);

    await act(async () => {
      mockIsRecordingRef.current = true;
      finishStart({ success: true });
    });
    await waitFor(() => expect(mockStopRecording).toHaveBeenCalledTimes(3));
    expect(mockIsRecordingRef.current).toBe(false);
    expect(mockStartRecording).toHaveBeenCalledTimes(2);
    // Still paused: the next tap resumes rather than pausing again.
    await tap('recording-voice-control');
    expect(mockStartRecording).toHaveBeenCalledTimes(3);
  });

  it('does not restart after pause, then resumes only from an explicit tap', async () => {
    await startAndroidHandsFree();

    fireEvent.click(screen.getByTestId('recording-voice-control'));
    await waitFor(() => {
      expect(mockStopRecording).toHaveBeenCalledTimes(1);
    });
    expect(mockStartRecording).toHaveBeenCalledTimes(1);

    await act(async () => {
      mockOnNativeEnd?.();
    });
    expect(mockStartRecording).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('recording-voice-control'));
    await waitFor(() => {
      expect(mockStartRecording).toHaveBeenCalledTimes(2);
    });
    expect(mockStopRecording).toHaveBeenCalledTimes(1);
  });

  it('does not auto-restart after background, cleanup, or an unsolicited end once idle', async () => {
    const view = await startAndroidHandsFree();

    await waitFor(() => {
      expect(mockAppStateHandler).toEqual(expect.any(Function));
    });

    await act(async () => {
      mockAppStateHandler?.('background');
    });
    await waitFor(() => {
      expect(mockStopRecording).toHaveBeenCalledTimes(1);
    });
    expect(mockStartRecording).toHaveBeenCalledTimes(1);

    await act(async () => {
      mockOnNativeEnd?.();
    });
    expect(mockStartRecording).toHaveBeenCalledTimes(1);

    view.unmount();
    await act(async () => {
      mockOnNativeEnd?.();
    });
    expect(mockStartRecording).toHaveBeenCalledTimes(1);
    expect(mockForceStopRecording).toHaveBeenCalled();
  });

  it('keeps the shared draft across pause/resume and does not duplicate a native-end final', async () => {
    mockStopRecording.mockImplementation(async () => {
      mockIsRecordingRef.current = false;
      return { transcript: 'a lake at dusk' };
    });
    await startAndroidHandsFree();

    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), {
      target: { value: 'typed prefix' },
    });
    act(() => {
      mockOnPartialTranscript?.('a lake at dusk');
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).value
      ).toBe('typed prefix a lake at dusk');
    });

    fireEvent.click(screen.getByTestId('recording-voice-control'));
    await waitFor(() => {
      expect(mockStopRecording).toHaveBeenCalledTimes(1);
    });
    expect(
      (screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).value
    ).toBe('typed prefix a lake at dusk');

    fireEvent.click(screen.getByTestId('recording-mode-text'));
    await waitFor(() => {
      expect(screen.getByTestId('recording-composer').getAttribute('data-layout')).toBe('textFirst');
    });
    expect(
      (screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).value
    ).toBe('typed prefix a lake at dusk');
    expect(mockStartRecording).toHaveBeenCalledTimes(1);
  });
});

/* @jest-environment jsdom */
import React from 'react';
import { act, cleanup, fireEvent, render as renderTree, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import type { PendingRecordingIntent } from '@/apps/dreamer/features/onboarding/state';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';
import { PURCHASE_RETURN_TTL_MS, requestAnalysisReturnRoute } from '@/apps/dreamer/features/paywall/analysisOffer';
import { trackInitialDreamCategorization } from '@/apps/dreamer/features/capture/initialDreamCategorization';
import { TID } from '@/shared/platform/testIDs';
import { requestStoreReviewIfDue } from '@/apps/dreamer/core/lib/storeReview';

// Static hook fixtures need an actual context notification across a memo boundary.
const mockMarkPerformance = jest.fn();
jest.mock('@/apps/dreamer/core/lib/storeReview', () => ({
  STORE_REVIEW_RULES: { minJournalNights: 3 },
  canOpenStoreReviewPage: () => false,
  markStoreReviewPaywallSeen: jest.fn(),
  openStoreReviewPage: jest.fn(),
  recordStoreReviewAnalysisRead: jest.fn(async () => undefined),
  requestStoreReviewIfDue: jest.fn(async () => false),
}));
jest.mock('@/shared/platform/performanceTrace', () => ({
  markPerformance: (...args: unknown[]) => mockMarkPerformance(...args),
  performanceTraceId: () => 1,
  markPerformanceAfterFrames: () => () => undefined,
}));
const mockRenderContext = React.createContext({});
const render = (ui: React.ReactElement) => renderTree(ui, { wrapper: ({ children }) => (
  <mockRenderContext.Provider value={{}}>{children}</mockRenderContext.Provider>
) });

let mockPendingRecordingIntent: Partial<PendingRecordingIntent> | null = null;
const mockTransitionOnboarding = jest.fn(async () => undefined);
let mockMedia: any = null;
let mockQuotaUsage: any = { analysis: { used: 0, limit: 3, remaining: 3 } };
let mockQuotaStatus: { canAnalyze?: boolean; guestBootstrapStatus?: string } | null = null;
let mockCanAnalyzeNow = true;
let mockQuotaLoading = false;
let mockQuotaError: Error | null = null;
const mockCanAnalyze = jest.fn(async () => true);
const mockCheckPlus = jest.fn(async () => ({ tier: 'plus', isActive: true, serverConfirmed: true }));
let mockTier: 'guest' | 'free' | 'plus' = 'free';
let mockUser: { id: string } | null = { id: 'user-1' };
const mockUpdateDream = jest.fn();
const mockRetryDreamSync = jest.fn(async (): Promise<void> => undefined);
let mockCompositeLoads: boolean | null = true;
const mockCompositeEvents: {
  source: string;
  load: () => void;
  display: () => void;
  report: (source: string, ready: boolean) => void;
}[] = [];
const mockAnnounceForAccessibility = jest.fn();
type MockKeyboardEvent = { endCoordinates: { screenX: number; screenY: number; width: number; height: number } };
const mockKeyboardListeners = new Map<string, Set<(event: MockKeyboardEvent) => void>>();
let mockThemeMode: 'light' | 'dark' = 'dark';
const mockRetryMedia = jest.fn();
const mockShareComposite = jest.fn();
const mockShareImageRef: { current: HTMLDivElement | null } = { current: null };
const mockHasAiConsent = jest.fn(async () => true);
const mockRequestAiConsent = jest.fn(async () => true);
jest.mock('@/apps/dreamer/core/lib/aiConsent', () => ({
  hasAiConsent: (...args: unknown[]) => mockHasAiConsent(...args),
  requestAiConsent: (...args: unknown[]) => mockRequestAiConsent(...args),
}));

jest.mock('@/apps/dreamer/core/ui/MarkdownText', () => ({ MarkdownText: ({ children }: { children: string }) => <span>{children}</span> }));

jest.mock('@/apps/dreamer/features/journal/media/useDreamMedia', () => ({ useDreamMedia: (dream: any) => mockMedia ?? ({ imageUrl: dream?.imageUrl ?? '', thumbnailUrl: dream?.thumbnailUrl, loading: false, error: false, retry: mockRetryMedia }) }));

const mockToggleFavorite = jest.fn();
const mockAnalyzeDream = jest.fn();
const mockDeleteDream = jest.fn();
const mockSetParams = jest.fn();
const mockStoryScrollTo = jest.fn();
let mockStorySize: (width: number, height: number) => void;
let mockStoryDrag: () => void;
let mockScrollsToFocus: boolean | undefined;
let mockPageVisible = true;
let mockSpread: { spine: number; width: number } | null = null;
let mockReadingFocused = true;
let mockSearchParams: { id: string; fromSky?: string; storyY?: string; returnTo?: string; remoteId?: string; clientRequestId?: string; saved?: string | string[]; recall?: string | string[]; autoAnalyze?: string; analyzeAfterPurchase?: string; analysisOwnerId?: string; share?: string; edit?: string } = { id: '42', saved: '1' };
const mockCategorizeDream = jest.fn();
const mockApplyDreamCategorization = jest.fn(async (_dream: unknown, _result: unknown) => undefined);
let mockDreams: DreamAnalysis[] = [];

const scrollReadingTo = (y: number) => {
  fireEvent(screen.getByTestId('journal.detail.readingScroll'), Object.assign(new Event('scroll'), { contentOffset: { x: 0, y } }));
};

const buildDream = (overrides: Partial<DreamAnalysis> = {}): DreamAnalysis => ({
  id: 42,
  transcript: 'I flew over a quiet city with a blue door.',
  title: 'Blue Door',
  interpretation: '',
  shareableQuote: '',
  imageUrl: '',
  dreamType: 'Symbolic Dream',
  theme: 'calm',
  isAnalyzed: false,
  analysisStatus: 'none',
  chatHistory: [],
  clientRequestId: 'persisted-original-42',
  ...overrides,
});

jest.mock('react-native', () => {
  const React = require('react');
  const toDomProps = (props: Record<string, any>) => {
    const {
      testID,
      onPress,
      accessibilityRole,
      accessibilityLabel,
      accessibilityState: _accessibilityState,
      accessibilityHint: _accessibilityHint,
      hitSlop: _hitSlop,
      pointerEvents: _pointerEvents,
      onLayout: _onLayout,
      contentContainerStyle: _contentContainerStyle,
      keyboardShouldPersistTaps: _keyboardShouldPersistTaps,
      scrollEventThrottle: _scrollEventThrottle,
      scrollsChildToFocus: _scrollsChildToFocus,
      onScrollBeginDrag: _onScrollBeginDrag,
      onScrollEndDrag: _onScrollEndDrag,
      onMomentumScrollBegin: _onMomentumScrollBegin,
      onMomentumScrollEnd: _onMomentumScrollEnd,
      showsHorizontalScrollIndicator: _showsHorizontalScrollIndicator,
      showsVerticalScrollIndicator: _showsVerticalScrollIndicator,
      horizontal: _horizontal,
      numberOfLines: _numberOfLines,
      onChangeText,
      style,
      className,
      editable,
      ...rest
    } = props;
    return {
      ...rest,
      ...(editable === false ? { readOnly: true } : {}),
      ...(className ? { className } : {}),
      ...(style ? { style } : {}),
      ...(testID ? { 'data-testid': testID } : {}),
      ...(onPress ? { onClick: onPress } : {}),
      ...(onChangeText ? { onChange: (event: { target: { value: string } }) => onChangeText(event.target.value) } : {}),
      ...(accessibilityRole ? { role: accessibilityRole } : {}),
      ...(accessibilityLabel ? { 'aria-label': accessibilityLabel } : {}),
    };
  };
  const createElement = (tag: string) => {
    const MockNativeElement = React.forwardRef(
      (
        { children, ...props }: { children?: React.ReactNode; [key: string]: any },
        ref: React.ForwardedRef<HTMLElement>
      ) => React.createElement(tag, { ...toDomProps(props), ref }, children)
    );
    MockNativeElement.displayName = `MockNative${tag}`;
    return MockNativeElement;
  };

  return {
    __esModule: true,
    AccessibilityInfo: {
      announceForAccessibility: mockAnnounceForAccessibility,
      isScreenReaderEnabled: async () => false,
      addEventListener: () => ({ remove: () => {} }),
    },
    AppState: { currentState: 'active', addEventListener: jest.fn(() => ({ remove: jest.fn() })) },
    ActivityIndicator: () => <div role="progressbar" />,
    Alert: { alert: jest.fn() },
    BackHandler: { addEventListener: jest.fn(() => ({ remove: jest.fn() })) },
    Keyboard: {
      addListener: (event: string, listener: (event: MockKeyboardEvent) => void) => {
        const listeners = mockKeyboardListeners.get(event) ?? new Set();
        mockKeyboardListeners.set(event, listeners.add(listener));
        return { remove: () => { listeners.delete(listener); } };
      },
      dismiss: jest.fn(),
    },
    KeyboardAvoidingView: createElement('div'),
    Modal: ({ visible, children }: { visible?: boolean; children?: React.ReactNode }) =>
      visible ? <div>{children}</div> : null,
    Platform: {
      OS: 'web',
      select: (values: Record<string, any>) => values?.web ?? values?.default,
    },
    Pressable: createElement('button'),
    ScrollView: React.forwardRef(function MockScrollView(
      { children, onContentSizeChange, ...props }: Record<string, any>,
      ref: React.ForwardedRef<unknown>,
    ) {
      const reading = props.testID === 'journal.detail.readingScroll';
      React.useImperativeHandle(ref, () => ({ scrollTo: reading ? mockStoryScrollTo : jest.fn() }), [reading]);
      if (props.scrollsChildToFocus !== undefined) mockScrollsToFocus = props.scrollsChildToFocus;
      if (reading) {
        mockStorySize = onContentSizeChange;
        mockStoryDrag = props.onScrollBeginDrag;
      }
      return React.createElement('div', toDomProps(props), children);
    }),
    Share: { share: jest.fn() },
    StyleSheet: {
      absoluteFill: {},
      create: <T extends Record<string, any>>(styles: T) => styles,
      hairlineWidth: 1,
    },
    Image: createElement('img'),
    Text: createElement('span'),
    TextInput: createElement('input'),
    useWindowDimensions: () => ({ width: 390, height: 844, scale: 1, fontScale: 1 }),
    View: createElement('div'),
  };
});

jest.mock('expo-router', () => ({
  router: {
    back: jest.fn(),
    canGoBack: jest.fn(() => false),
    push: jest.fn(),
    replace: jest.fn(),
    dismissTo: jest.fn(),
    setParams: mockSetParams,
  },
  useLocalSearchParams: () => mockSearchParams,
  useIsFocused: () => mockReadingFocused,
}));

jest.mock('expo-haptics', () => ({
  notificationAsync: jest.fn(async () => undefined),
  NotificationFeedbackType: { Success: 'success', Error: 'error' },
}));

jest.mock('@/apps/dreamer/core/dream/images', () => require('@/tests/android-pictures-stub'));
// The pictures on the page, bottom first.
let mockImages: any[] = [];
jest.mock('expo-image', () => ({
  Image: (props: any) => {
    require('react').useLayoutEffect(() => {
      mockImages.push(props);
      return () => { mockImages = mockImages.filter((shown) => shown !== props); };
    }, [props]);
    return null;
  },
}));

jest.mock('expo-linear-gradient', () => ({
  LinearGradient: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

// This route fixture replaces React Native entirely; keep Expo's asset-native
// initialization outside the saved-dream interaction being exercised here.
jest.mock('expo-asset', () => ({ Asset: {
  fromModule: (source: unknown) => ({ uri: typeof source === 'string' ? source : 'file:///bundled-test-artwork.webp' }),
} }));

jest.mock('@/apps/dreamer/features/analysis/AnalysisReadingModal', () => ({
  AnalysisReadingModal: ({ onClose }: { onClose: () => void }) => (
    <div data-testid="analysis.reading.modal"><button onClick={onClose}>Close reading</button></div>
  ),
}));

jest.mock('@/apps/dreamer/core/ui/Toast', () => ({
  Toast: ({ message, testID }: { message: string; testID?: string }) => (
    <div data-testid={testID}>{message}</div>
  ),
}));

jest.mock('@/shared/ui/motion', () => ({
  PressableScale: ({
    accessibilityLabel,
    accessibilityRole,
    children,
    className,
    onPress,
    disabled,
    testID,
  }: {
    accessibilityLabel?: string;
    accessibilityRole?: string;
    children?: React.ReactNode;
    className?: string;
    onPress?: () => void;
    disabled?: boolean;
    testID?: string;
  }) => (
    <button
      aria-label={accessibilityLabel}
      className={className}
      data-testid={testID}
      onClick={onPress}
      disabled={disabled}
      role={accessibilityRole}
      type="button"
    >
      {children}
    </button>
  ),
  Reveal: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));

jest.mock('@/shared/ui/AtmosphericBackground', () => ({
  AtmosphericBackground: () => null,
}));

// The page's paper grain is decorative art; these journeys only need the page.
jest.mock('@/apps/dreamer/features/journal/ui/JournalPaper', () => ({ JournalPaper: () => null }));
// Keep the real preview in the page so its order relative to the seal is exercised.
jest.mock('@/apps/dreamer/features/analysis/preview', () => ({
  fetchAnalysisPreview: async () => ({ state: 'available', preview: null, preparedAt: null, retryAt: null }),
}));
jest.mock('@/apps/dreamer/features/journal/ui/useJournalSpread', () => ({ useJournalSpread: () => mockSpread }));
// Leafing through the journal is a gesture around the page; these journeys only need the page.
jest.mock('@/apps/dreamer/features/journal/ui/JournalPageTurner', () => ({
  JournalPageTurner: ({ children, newer, older, onTurn }: {
    children: React.ReactNode; newer: DreamAnalysis | null; older: DreamAnalysis | null;
    onTurn: (dream: DreamAnalysis) => void;
  }) => <>{children}
    {newer ? <button data-testid="test.page.newer" onClick={() => onTurn(newer)}>Newer</button> : null}
    {older ? <button data-testid="test.page.older" onClick={() => onTurn(older)}>Older</button> : null}
  </>,
  // A phone's single page: the reading's page is the whole screen.
  JournalSpreadLeaf: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useJournalPageTurnLock: () => {},
  useJournalPageLaidOut: () => () => {},
  useJournalPageOpening: () => false,
  useJournalPageTurnedTo: () => false,
  useJournalPageVisible: () => mockPageVisible,
}));

jest.mock('@/apps/dreamer/core/ui/GlassCard', () => ({
  FlatGlassCard: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));

jest.mock('@/apps/dreamer/features/journal/share/DreamShareImage', () => ({
  DreamShareImage: require('react').forwardRef(function MockDreamShareImage(
    { resolvedMedia, onMediaReady, options }: any,
    ref: React.ForwardedRef<HTMLDivElement>
  ) {
    require('react').useEffect(() => {
      // A card without a picture is ready as soon as it is drawn.
      if (!resolvedMedia?.imageUrl) { onMediaReady('', false); return; }
      const source = resolvedMedia.imageUrl;
      mockCompositeEvents.push({
        source,
        load: () => undefined,
        display: () => onMediaReady(source, true),
        report: onMediaReady,
      });
      if (mockCompositeLoads !== null) onMediaReady(resolvedMedia.imageUrl, mockCompositeLoads);
    }, [resolvedMedia?.imageUrl, onMediaReady]);
    return <div ref={ref} data-testid="share-composite" data-text={options?.text} data-painting={String(options?.painting)} />;
  }),
}));

// A closed native sheet is invisible to UI queries even when the route has mounted its host.
const mockMountedSheets = new Set<string>();
function mockSheet(name: string, renderSheet: (props: any) => React.ReactNode) {
  return function MockSheet(props: any) {
    React.useEffect(() => {
      mockMountedSheets.add(name);
      return () => { mockMountedSheets.delete(name); };
    }, []);
    return renderSheet(props);
  };
}

// The composer as the screen drives it: what it offers and what the dreamer picks.
jest.mock('@/apps/dreamer/features/journal/share/DreamShareSheet', () => ({
  DreamShareSheet: mockSheet('share', ({ visible, onShare, onClose, painting, paintingCacheKey, paintingPending, capturing }) => visible ? (
    <div data-testid="sheet.dreamShare" data-painting={painting} data-painting-entry={paintingCacheKey} data-painting-pending={String(paintingPending)}
      data-capturing={String(capturing)}>
      <button data-testid="btn.dream.shareCard" onClick={() => onShare({ painting: true, title: true, date: true, text: 'quote' })}>Share the card</button>
      <button onClick={() => onShare({ painting: false, title: true, date: false, text: 'story' })}>Share my story without the illustration</button>
      <button onClick={onClose}>Close the composer</button>
    </div>
  ) : null),
}));

jest.mock('@/apps/dreamer/features/journal/ui/ImageRetry', () => ({
  ImageRetry: ({ onRetry }: { onRetry: () => void }) => <button onClick={onRetry}>Retry illustration</button>,
}));

jest.mock('@/apps/dreamer/features/journal/ui/JournalDetailSheets', () => ({
  SavedDreamAnalysisSheet: ({ visible, onClose, onPrimary, action }: any) => visible ? (
    <div data-testid="sheet.savedDreamAnalysis">
      <button disabled={action === 'checking'} onClick={onPrimary}>{action === 'upgrade' ? 'Discover Plus' : action === 'signup' ? 'Create account' : action === 'login' ? 'Sign in' : 'Analyze saved dream'}</button>
      <button onClick={onClose}>Later</button>
      <button onClick={onClose}>Dismiss offer</button>
    </div>
  ) : null,
  AnalysisNoticeSheet: mockSheet('notice', ({ visible, notice, onRetry }) => visible ? <div role="alert">{notice.message}{notice.retryable && <button onClick={onRetry}>Notice retry</button>}</div> : null),
  DeleteConfirmSheet: mockSheet('delete', ({ visible, onConfirm }) => visible ? <button onClick={onConfirm}>Confirm delete</button> : null),
  ImageErrorSheet: mockSheet('imageError', () => null),
  QuotaLimitSheet: mockSheet('quota', ({ visible }) => visible ? <div data-testid="quota-limit" /> : null),
  ReanalyzeSheet: mockSheet('reanalyze', ({ visible }) => visible ? <div>journal.detail.reanalyze_prompt.title</div> : null),
  ReplaceImageSheet: mockSheet('replace', () => null),
}));

jest.mock('@/apps/dreamer/features/capture/recall/DreamRecallAssistantCard', () => ({
  DreamRecallAssistantCard: ({
    dreamId,
    offerEligible,
    startRequested,
  }: {
    dreamId?: string;
    offerEligible?: boolean;
    startRequested?: boolean;
  }) =>
    offerEligible ? (
      <div data-testid="component.dreamRecall.offer" data-dream-id={dreamId} data-start-requested={String(Boolean(startRequested))}>
        <button data-testid="btn.dreamRecall.start" type="button">
          Continuer
        </button>
      </div>
    ) : null,
}));

jest.mock('@/shared/ui/icon-symbol', () => ({
  IconSymbol: () => null,
}));

jest.mock('@/shared/auth/AuthContext', () => ({
  useAuth: () => ({ user: mockUser }),
}));

jest.mock('@/apps/dreamer/features/journal/DreamsContext', () => ({
  useDreamsData: () => ({
    dreams: mockDreams,
    toggleFavorite: mockToggleFavorite,
    updateDream: mockUpdateDream,
    deleteDream: mockDeleteDream,
    retryDreamSync: mockRetryDreamSync,
    resolveDreamConflict: jest.fn(),
    generateDreamImage: jest.fn(),
    analyzeDream: mockAnalyzeDream,
  }),
  useDreamsActions: () => ({
    applyDreamCategorization: mockApplyDreamCategorization,
    dreams: mockDreams,
    toggleFavorite: mockToggleFavorite,
    updateDream: mockUpdateDream,
    deleteDream: mockDeleteDream,
    retryDreamSync: mockRetryDreamSync,
    resolveDreamConflict: jest.fn(),
    generateDreamImage: jest.fn(),
    analyzeDream: mockAnalyzeDream,
  }),
}));

jest.mock('@/shared/i18n/LanguageContext', () => ({
  useLanguage: () => ({ language: 'fr' }),
}));

jest.mock('@/apps/dreamer/features/onboarding/OnboardingContext', () => ({
  useOnboarding: () => ({
    state: {
      pendingRecordingIntent: mockPendingRecordingIntent,
      completionReason: null,
    },
    transition: mockTransitionOnboarding,
  }),
}));

jest.mock('@/shared/design/ThemeContext', () => ({
  useTheme: () => ({
    mode: mockThemeMode,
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
    shadows: { xl: {}, lg: {}, md: {}, sm: {} },
  }),
}));

jest.mock('@/apps/dreamer/core/hooks/useClearWebFocus', () => ({
  useClearWebFocus: () => {},
}));

jest.mock('@/apps/dreamer/features/journal/share/useDreamShareComposite', () => ({
  useDreamShareComposite: () => ({
    shareImageRef: mockShareImageRef,
    shareComposite: mockShareComposite,
    isGenerating: false,
  }),
}));

jest.mock('@/apps/dreamer/core/hooks/useLocaleFormatting', () => ({
  useLocaleFormatting: () => ({
    formatDreamDate: () => '3 sept.',
    formatDreamTime: () => '07:12',
    formatDreamStamp: () => '3 septembre 2026 · 07:12',
    formatNumber: (value: number) => value.toLocaleString('en-US'),
  }),
}));

jest.mock('@/apps/dreamer/features/quota/useQuota', () => ({
  useQuota: () => {
    require('react').useContext(mockRenderContext);
    return ({
    canAnalyzeNow: mockCanAnalyzeNow,
    canAnalyze: mockCanAnalyze,
    refreshSubscription: mockCheckPlus,
    canGenerateImageNow: true,
    tier: mockTier,
    usage: mockQuotaUsage,
    loading: mockQuotaLoading,
    error: mockQuotaError,
    quotaStatus: mockQuotaStatus ? { tier: mockTier, usage: mockQuotaUsage, canAnalyze: (mockQuotaUsage?.analysis.remaining ?? 1) > 0, ...mockQuotaStatus }
      : mockCanAnalyzeNow && mockQuotaUsage ? { tier: mockTier, usage: mockQuotaUsage, canAnalyze: true } : null,
  }); },
}));

jest.mock('@/apps/dreamer/core/ui/useScrollIdle', () => ({
  useScrollIdle: () => ({
    isScrolling: false,
    onScrollBeginDrag: () => {},
    onScrollEndDrag: () => {},
    onMomentumScrollBegin: () => {},
    onMomentumScrollEnd: () => {},
  }),
}));

jest.mock('@/shared/i18n/useTranslation', () => ({
  useTranslation: () => ({
    t: (key: string, params?: { text?: string }) => (key === 'common.quoted' ? `« ${params?.text} »` : key),
  }),
}));

jest.mock('@/shared/platform/env', () => ({
  isAnalysisJobsEnabled: () => false,
  isMockModeEnabled: () => false,
}));

const mockTrackProductEvent = jest.fn();
jest.mock('@/shared/analytics/analytics', () => ({
  trackProductEvent: (...args: unknown[]) => mockTrackProductEvent(...args),
}));

jest.mock('@/apps/dreamer/features/analysis/ai', () => ({
  categorizeDream: (...args: unknown[]) => mockCategorizeDream(...args),
}));

const mockOpenContactMail = jest.fn(async (_options: { subject?: string; body?: string }) => undefined);
jest.mock('@/apps/dreamer/core/lib/contact', () => ({
  CONTACT_EMAIL: 'contact@noctalia.app',
  openContactMail: (options: { subject?: string; body?: string }) => mockOpenContactMail(options),
}));

const { default: JournalDetailScreen } = require('@/app/journal/[id]');

describe('journal detail saved confirmation route', () => {
  beforeEach(() => {
    mockAnnounceForAccessibility.mockClear();
    mockReadingFocused = true;
    mockPageVisible = true;
    mockSpread = null;
    require('react-native').BackHandler.addEventListener.mockClear();
    mockThemeMode = 'dark';
    mockCategorizeDream.mockReset();
    mockHasAiConsent.mockReset();
    mockHasAiConsent.mockResolvedValue(true);
    mockRequestAiConsent.mockReset();
    mockRequestAiConsent.mockResolvedValue(true);
    mockApplyDreamCategorization.mockClear();
    mockSetParams.mockReset();
    mockStoryScrollTo.mockClear();
    mockAnalyzeDream.mockReset();
    mockCheckPlus.mockClear();
    mockTrackProductEvent.mockReset();
    mockCanAnalyzeNow = true;
    mockQuotaLoading = false;
    mockQuotaError = null;
    require('expo-router').router.push.mockClear();
    require('expo-router').router.back.mockClear();
    require('expo-router').router.canGoBack.mockReset().mockReturnValue(false);
    require('expo-router').router.dismissTo.mockClear();
    mockCanAnalyze.mockReset().mockResolvedValue(true);
    mockUser = { id: 'user-1' };
    mockQuotaStatus = null;
    mockPendingRecordingIntent = null;
    mockTransitionOnboarding.mockClear();
    mockMedia = null;
    mockQuotaUsage = { analysis: { used: 0, limit: 3, remaining: 3 } };
    mockTier = 'free';
    mockUpdateDream.mockClear();
    mockRetryDreamSync.mockReset();
    mockRetryMedia.mockReset();
    mockShareComposite.mockReset();
    mockShareImageRef.current = null;
    mockCompositeEvents.length = 0;
    mockCompositeLoads = true;
    require('react-native').Platform.OS = 'web';
    require('react-native').Share.share.mockClear();
    mockSearchParams = { id: '42', saved: '1' };
    mockDreams = [buildDream()];
  });

  afterEach(() => {
    cleanup();
  });

  it('shows the progress on the existing cover while the regenerating seal is below it', () => {
    mockSearchParams = { id: '42' };
    mockDreams = [buildDream({
      imageUrl: 'https://cdn/image', isAnalyzed: true, analysisStatus: 'done', imageJobStatus: 'running',
    })];
    render(<JournalDetailScreen />);

    expect(screen.getByTestId(TID.Component.CoverPainting)).toBeTruthy();
  });

  it('starts one analysis and image for a newly saved guest dream with both credits', async () => {
    mockUser = null;
    mockTier = 'guest';
    mockQuotaUsage = {
      analysis: { used: 0, limit: 2, remaining: 2 },
      image: { used: 0, limit: 2, remaining: 2 },
    };
    mockSearchParams = { id: '42', saved: '1', autoAnalyze: '1' };
    mockPendingRecordingIntent = { savedDreamId: 42, phase: 'analysis_confirmation' };
    const view = render(<JournalDetailScreen />);
    await waitFor(() => expect(mockAnalyzeDream).toHaveBeenCalledWith(mockDreams[0], mockDreams[0].transcript, {
      replaceExistingImage: true, lang: 'fr', analyticsSource: 'journal_detail',
    }));
    expect(mockTransitionOnboarding).toHaveBeenCalledWith({
      type: 'SET_PENDING_PHASE', phase: 'analysis_requested', savedDreamId: 42,
    });
    view.rerender(<JournalDetailScreen />);
    expect(mockAnalyzeDream).toHaveBeenCalledTimes(1);
  });

  it('waits for guest quota recovery before starting the saved dream demo', async () => {
    mockUser = null;
    mockTier = 'guest';
    mockQuotaUsage = {
      analysis: { used: 0, limit: 2, remaining: 2 },
      image: { used: 0, limit: 2, remaining: 2 },
    };
    mockQuotaStatus = { canAnalyze: false, guestBootstrapStatus: 'degraded' };
    mockQuotaLoading = true;
    mockSearchParams = { id: '42', saved: '1', autoAnalyze: 'firstGuest' };
    const view = render(<JournalDetailScreen />);
    expect(mockAnalyzeDream).not.toHaveBeenCalled();

    mockQuotaLoading = false;
    mockQuotaStatus = { canAnalyze: true, guestBootstrapStatus: 'ready' };
    view.rerender(<JournalDetailScreen />);
    await waitFor(() => expect(mockAnalyzeDream).toHaveBeenCalledTimes(1));
    expect(mockAnalyzeDream).toHaveBeenCalledWith(mockDreams[0], mockDreams[0].transcript, {
      replaceExistingImage: true, lang: 'fr', analyticsSource: 'journal_detail',
    });
  });

  it('keeps reading manual when the recovered quota has already counted a guest analysis', async () => {
    mockUser = null;
    mockTier = 'guest';
    mockQuotaLoading = true;
    mockSearchParams = { id: '42', saved: '1', autoAnalyze: 'firstGuest' };
    const view = render(<JournalDetailScreen />);

    mockQuotaLoading = false;
    mockQuotaUsage = {
      analysis: { used: 1, limit: 2, remaining: 1 },
      image: { used: 0, limit: 2, remaining: 2 },
    };
    await act(async () => { view.rerender(<JournalDetailScreen />); });
    expect(mockSetParams).toHaveBeenCalledWith({ autoAnalyze: undefined });
    expect(mockAnalyzeDream).not.toHaveBeenCalled();

    await act(async () => { fireEvent.click(screen.getByTestId(TID.Button.DreamDetailPrimaryCta)); });
    expect(mockAnalyzeDream).toHaveBeenCalledTimes(1);
  });

  it.each([
    { label: 'signed in', setup: () => { mockUser = { id: 'user-1' }; mockTier = 'free'; } },
    { label: 'a guest without illustration credits', setup: () => { mockQuotaUsage.image = { used: 2, limit: 2, remaining: 0 }; } },
  ])('analyses on arrival, without illustration, when the reader said yes in the journal: $label', async ({ setup }: { setup: () => void }) => {
    mockUser = null;
    mockTier = 'guest';
    mockQuotaUsage = {
      analysis: { used: 1, limit: 2, remaining: 1 },
      image: { used: 0, limit: 2, remaining: 2 },
    };
    mockSearchParams = { id: '42', saved: '1', autoAnalyze: '1' };
    setup();
    await act(async () => { render(<JournalDetailScreen />); });
    await waitFor(() => expect(mockAnalyzeDream).toHaveBeenCalledTimes(1));
    expect(mockAnalyzeDream).toHaveBeenCalledWith(mockDreams[0], mockDreams[0].transcript, {
      replaceExistingImage: false, lang: 'fr', analyticsSource: 'journal_detail',
    });
  });

  it.each([
    { label: 'analysis credits exhausted', setup: () => { mockQuotaStatus = { canAnalyze: false }; } },
    { label: 'already pending', setup: () => { mockDreams = [buildDream({ analysisStatus: 'pending' })]; } },
    { label: 'recall requested', setup: () => { mockSearchParams.recall = '1'; } },
  ])('does not start the analysis asked for in the journal when $label', async ({ setup }: { setup: () => void }) => {
    mockUser = null;
    mockTier = 'guest';
    mockQuotaUsage = {
      analysis: { used: 0, limit: 2, remaining: 2 },
      image: { used: 0, limit: 2, remaining: 2 },
    };
    mockSearchParams = { id: '42', saved: '1', autoAnalyze: '1' };
    setup();
    await act(async () => { render(<JournalDetailScreen />); });
    expect(mockAnalyzeDream).not.toHaveBeenCalled();
  });

  it.each(['home', undefined])('pops a reading to its opener, including Today (%s)', (returnTo?: string) => {
    const { router } = require('expo-router');
    router.canGoBack.mockReturnValue(true);
    mockSearchParams = { id: '42', returnTo };
    render(<JournalDetailScreen />);
    fireEvent.click(screen.getByTestId(TID.Button.NavigateJournal));
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(router.dismissTo).not.toHaveBeenCalled();
  });

  it.each([
    { params: { returnTo: 'home' }, destination: '/(tabs)' },
    { params: {}, destination: '/(tabs)/journal' },
  ])('uses the safe fallback $destination with no history or after visiting the sky', ({ params, destination }: { params: Partial<typeof mockSearchParams>; destination: string }) => {
    const { router } = require('expo-router');
    mockSearchParams = { id: '42', ...params };
    const view = render(<JournalDetailScreen />);
    fireEvent.click(screen.getByTestId(TID.Button.NavigateJournal));
    expect(router.dismissTo).toHaveBeenCalledWith(destination);
    router.dismissTo.mockClear();
    router.canGoBack.mockReturnValue(true);
    mockSearchParams = { ...mockSearchParams, fromSky: '1' };
    view.rerender(<JournalDetailScreen />);
    fireEvent.click(screen.getByTestId(TID.Button.NavigateJournal));
    expect(router.dismissTo).toHaveBeenCalledWith(destination);
    expect(router.back).not.toHaveBeenCalled();
  });

  it.each([
    { returnTo: 'home', destination: '/(tabs)' },
    { returnTo: undefined, destination: '/(tabs)/journal' },
  ])('routes Android Back from a star to $destination only while the reading is focused', ({ returnTo, destination }: { returnTo?: string; destination: string }) => {
    const { router } = require('expo-router');
    const { BackHandler, Platform } = require('react-native');
    Platform.OS = 'android';
    router.canGoBack.mockReturnValue(true);
    mockSearchParams = { id: '42', returnTo };
    const view = render(<JournalDetailScreen />);
    const listen = BackHandler.addEventListener;
    expect(listen).not.toHaveBeenCalled();
    mockSearchParams = { ...mockSearchParams, fromSky: '1' };
    view.rerender(<JournalDetailScreen />);
    expect(listen).toHaveBeenCalledWith('hardwareBackPress', expect.any(Function));
    mockReadingFocused = false;
    view.rerender(<JournalDetailScreen />);
    expect(listen.mock.results[0].value.remove).toHaveBeenCalledTimes(1);
    expect(listen).toHaveBeenCalledTimes(1);
    mockReadingFocused = true;
    view.rerender(<JournalDetailScreen />);
    expect(listen).toHaveBeenCalledTimes(2);
    expect(listen.mock.calls[1][1]()).toBe(true);
    expect(router.dismissTo).toHaveBeenCalledWith(destination);
    expect(router.back).not.toHaveBeenCalled();
    view.unmount();
    expect(listen.mock.results[1].value.remove).toHaveBeenCalledTimes(1);
  });

  it('returns to Today when a pending analysis prompt reappears during a reading', async () => {
    const { router } = require('expo-router');
    router.canGoBack.mockReturnValue(true);
    mockSearchParams = { id: '42', returnTo: 'home' };
    mockPendingRecordingIntent = { savedDreamId: 42, phase: 'analysis_confirmation' };
    render(<JournalDetailScreen />);
    await act(async () => { fireEvent.click(screen.getByTestId(TID.Button.NavigateJournal)); });
    expect(mockTransitionOnboarding).toHaveBeenCalledWith({ type: 'CLEAR_PENDING_INTENT' });
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(router.dismissTo).not.toHaveBeenCalled();
  });

  it('keeps the Journal as the destination after capture even if a previous screen exists', () => {
    const { router } = require('expo-router');
    router.canGoBack.mockReturnValue(true);
    mockSearchParams = { id: '42', saved: '1' };
    mockDreams = [buildDream({ imageUrl: 'https://example.test/painting.webp' })];
    render(<JournalDetailScreen />);
    fireEvent.click(screen.getByTestId(TID.Button.NavigateJournal));
    expect(router.dismissTo).toHaveBeenCalledWith('/(tabs)/journal');
    expect(router.back).not.toHaveBeenCalled();
  });

  it('carries Today through the visit to the star even at the top of the reading', () => {
    mockSearchParams = { id: '42', returnTo: 'home' };
    render(<JournalDetailScreen />);
    fireEvent.click(screen.getByTestId(TID.Button.SavedDreamStar));
    expect(require('expo-router').router.dismissTo).toHaveBeenCalledWith({
      pathname: '/(tabs)/statistics', params: expect.objectContaining({ star: '42', storySource: 'home' }),
    });
  });

  it('pops a detail opened in Trends without sending a new star or changing tabs', () => {
    const { router } = require('expo-router');
    router.canGoBack.mockReturnValueOnce(true);
    mockSearchParams = { id: '42', returnTo: 'trends' };
    render(<JournalDetailScreen />);
    fireEvent.click(screen.getByTestId(TID.Button.NavigateJournal));
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(router.dismissTo).not.toHaveBeenCalled();
  });

  it('falls back to Trends when a detail is opened without a previous screen', () => {
    mockSearchParams = { id: '42', returnTo: 'trends' };
    render(<JournalDetailScreen />);
    fireEvent.click(screen.getByTestId(TID.Button.NavigateJournal));
    expect(require('expo-router').router.dismissTo).toHaveBeenCalledWith('/(tabs)/statistics');
  });

  it('visits the exact star of a saved dream without a theme, a reading or a prompt', async () => {
    mockDreams = [buildDream({ theme: undefined, remoteId: 31 })];
    mockPendingRecordingIntent = { savedDreamId: 42, phase: 'analysis_confirmation' };
    render(<JournalDetailScreen />);
    const star = screen.getByTestId(TID.Button.SavedDreamStar);
    const seal = screen.getByTestId(TID.Component.SavedDreamMoment);
    expect(seal.contains(star)).toBe(false);
    expect(seal.contains(screen.getByTestId('component.savedDream.sealDate'))).toBe(true);
    expect(screen.getByTestId(TID.Button.DreamShareSeal).compareDocumentPosition(star) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(star.contains(screen.getByTestId(TID.Button.DreamDetailPrimaryCta))).toBe(false);
    await act(async () => { fireEvent.click(star); });
    expect(mockTransitionOnboarding).toHaveBeenCalledWith({ type: 'CLEAR_PENDING_INTENT' });
    expect(require('expo-router').router.dismissTo).toHaveBeenCalledWith({
      pathname: '/(tabs)/statistics', params: { star: '42', remoteId: '31', clientRequestId: 'persisted-original-42' },
    });
    expect(mockAnalyzeDream).not.toHaveBeenCalled();
    expect(mockRequestAiConsent).not.toHaveBeenCalled();
  });

  it.each([
    { dreamType: 'Unknown', theme: 'mystical', label: 'dream.theme.mystical' },
    { dreamType: 'Lucid Dream', theme: undefined, label: 'dream.type.lucid' },
    { dreamType: 'Symbolic Dream', theme: undefined, label: '' },
  ] as const)('uses the dated seal and share action for an unread $dreamType story', ({ dreamType, theme, label }: Pick<DreamAnalysis, 'dreamType' | 'theme'> & { label: string }) => {
    mockSearchParams = { id: '42' };
    mockDreams = [buildDream({ dreamType, theme })];
    render(<JournalDetailScreen />);
    const seal = screen.getByTestId(TID.Component.SavedDreamMoment);
    const share = screen.getByTestId(TID.Button.DreamShareSeal);
    const star = screen.getByTestId(TID.Button.SavedDreamStar);
    expect(screen.getByTestId(TID.Component.TranscriptCard).compareDocumentPosition(seal) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(seal.compareDocumentPosition(share) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(share.compareDocumentPosition(star) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(star.compareDocumentPosition(screen.getByTestId('dream.personal-notes')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(seal.querySelector('[aria-label]')?.getAttribute('aria-label')).toBe([label, '3 septembre 2026 · 07:12'].filter(Boolean).join(', '));
    expect(screen.queryByText('journal.badge.unanalyzed')).toBeNull();
    expect(screen.queryByText('dream.type.unknown')).toBeNull();
    expect(screen.queryByTestId(TID.Component.DreamDetailReadingZone)).toBeNull();
    expect(screen.queryByTestId(TID.Component.DreamDetailReflectionZone)).toBeNull();
    expect(screen.queryByTestId(TID.Component.DreamSymbolConstellation)).toBeNull();
    expect(mockAnalyzeDream).not.toHaveBeenCalled();
  });

  it('keeps the path to the sky on a reopened page without replaying the arrival', () => {
    mockSearchParams = { id: '42' };
    render(<JournalDetailScreen />);
    expect(screen.getByTestId(TID.Component.SavedDreamMoment)).toBeTruthy();
    expect(mockAnnounceForAccessibility).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId(TID.Button.SavedDreamStar));
    expect(require('expo-router').router.dismissTo).toHaveBeenCalledTimes(1);
    expect(mockAnalyzeDream).not.toHaveBeenCalled();
  });

  it('sends the reading position with the exact star on a reopened page', () => {
    mockSearchParams = { id: '42' };
    mockDreams = [buildDream({ remoteId: 31 })];
    render(<JournalDetailScreen />);
    // Pass the threshold that reveals the action dock, then stop beside the star.
    for (const y of [100, 725.2]) {
      scrollReadingTo(y);
    }
    fireEvent.click(screen.getByTestId(TID.Button.SavedDreamStar));
    expect(require('expo-router').router.dismissTo).toHaveBeenCalledWith({
      pathname: '/(tabs)/statistics', params: { star: '42', remoteId: '31', clientRequestId: 'persisted-original-42', storyY: '725' },
    });
  });

  it('restores the reading position once after returning from the sky, without replaying the save', () => {
    mockSearchParams = { id: '42', storyY: '725', fromSky: '1' };
    render(<JournalDetailScreen />);
    expect(screen.getByTestId(TID.Component.SavedDreamMoment)).toBeTruthy();
    expect(mockAnnounceForAccessibility).not.toHaveBeenCalled();
    act(() => { mockStorySize(390, 2400); mockStorySize(390, 2500); });
    expect(mockStoryScrollTo).toHaveBeenCalledTimes(1);
    expect(mockStoryScrollTo).toHaveBeenCalledWith({ y: 725, animated: false });
    expect(mockAnalyzeDream).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId(TID.Button.NavigateJournal));
    expect(require('expo-router').router.dismissTo).toHaveBeenCalledWith('/(tabs)/journal');
  });

  describe('with a story that fills the page', () => {
    beforeEach(() => {
      mockSearchParams = { id: '42' };
      mockPageVisible = false;
      // The paper kept under the story, the only bare view measured, starts below the screen.
      jest.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
        return this.childElementCount === 0 ? 5000 : 0;
      });
    });
    afterEach(() => { jest.restoreAllMocks(); });

    it('opens on the story alone, then lays out what follows it once the page is in front', () => {
      const view = render(<JournalDetailScreen />);
      expect(screen.getByTestId(TID.Component.TranscriptCard)).toBeTruthy();
      expect(screen.queryByTestId(TID.Component.SavedDreamMoment)).toBeNull();
      expect(screen.queryByTestId(TID.Button.DreamDelete)).toBeNull();

      mockPageVisible = true;
      mockDreams = [{ ...mockDreams[0] }];
      view.rerender(<JournalDetailScreen />);
      expect(screen.getByTestId(TID.Component.SavedDreamMoment)).toBeTruthy();
      expect(screen.getByTestId(TID.Button.DreamDelete)).toBeTruthy();
    });

    it.each([
      ['back from the sky', 'storyY', '725'], ['just saved', 'saved', '1'], ['to recall', 'recall', '1'],
      ['to share', 'share', '1'], ['to analyze', 'autoAnalyze', '1'],
    ])('lays the whole page out at once %s', (_arrival: string, param: string, value: string) => {
      mockSearchParams = { id: '42', [param]: value };
      render(<JournalDetailScreen />);
      expect(screen.getByTestId(TID.Button.DreamDelete)).toBeTruthy();
    });

    it('lays the whole page out at once while its reading is under way', () => {
      mockDreams = [buildDream({ analysisStatus: 'pending', updatedAt: Date.now() })];
      render(<JournalDetailScreen />);
      expect(screen.getByTestId(TID.Button.DreamDelete)).toBeTruthy();
    });

    it.each([
      ['on the web', () => scrollReadingTo(10)], ['by hand', () => act(() => mockStoryDrag())],
    ])('lays out what follows it as soon as the page is scrolled %s', (_way: string, scroll: () => void) => {
      render(<JournalDetailScreen />);
      expect(screen.queryByTestId(TID.Button.DreamDelete)).toBeNull();
      scroll();
      expect(screen.getByTestId(TID.Button.DreamDelete)).toBeTruthy();
    });

    it('shows no second offer on two facing pages before the weekly preview that holds it is laid out', () => {
      mockSpread = { spine: 512, width: 1024 };
      mockDreams = [buildDream({ remoteId: 31, syncState: 'clean' })];
      mockQuotaStatus = {};
      mockQuotaUsage = { analysis: { used: 3, limit: 3, remaining: 0 } };
      render(<JournalDetailScreen />);
      expect(screen.queryByTestId(TID.Button.DreamDelete)).toBeNull();
      expect(screen.queryByTestId(TID.Button.DreamDetailPrimaryCta)).toBeNull();
    });
  });

  it.each(['saved', 'reopened'])('keeps the star of a %s dream when the weekly preview holds the Plus offer', async (visit: string) => {
    mockDreams = [buildDream({ remoteId: 31, syncState: 'clean' })];
    if (visit === 'reopened') mockSearchParams = { id: '42' };
    mockQuotaStatus = {};
    mockQuotaUsage = { analysis: { used: 3, limit: 3, remaining: 0 } };
    render(<JournalDetailScreen />);
    const invite = await screen.findByTestId(TID.Button.AnalysisPreviewPrepare);
    const star = screen.getByTestId(TID.Button.SavedDreamStar);
    const ordered = [screen.getByTestId(TID.Component.TranscriptCard), invite,
      screen.getByTestId(TID.Component.SavedDreamMoment), screen.getByTestId(TID.Button.DreamShareSeal),
      star, screen.getByTestId('dream.personal-notes')];
    for (let i = 1; i < ordered.length; i++) {
      expect(ordered[i - 1].compareDocumentPosition(ordered[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(mockAnnounceForAccessibility).toHaveBeenCalledTimes(visit === 'saved' ? 1 : 0);
    await act(async () => { fireEvent.click(star); });
    expect(require('expo-router').router.dismissTo).toHaveBeenCalledWith(
      expect.objectContaining({ pathname: '/(tabs)/statistics', params: expect.objectContaining({ star: '42' }) }),
    );
    expect(mockAnalyzeDream).not.toHaveBeenCalled();
    expect(mockRequestAiConsent).not.toHaveBeenCalled();
  });

  it('offers analysis after save without launching it until accepted', async () => {
    render(<JournalDetailScreen />);
    expect(screen.queryByTestId(TID.Sheet.SavedDreamAnalysis)).toBeNull();
    expect(screen.getByTestId('btn.savedDream.returnToJournal')).toBeTruthy();
    expect(mockAnalyzeDream).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByTestId(TID.Button.DreamDetailPrimaryCta)); });
    expect(mockAnalyzeDream).toHaveBeenCalledTimes(1);
    expect(mockAnalyzeDream).toHaveBeenCalledWith(mockDreams[0], mockDreams[0].transcript, {
      replaceExistingImage: false, lang: 'fr', analyticsSource: 'journal_detail',
    });
    expect(screen.queryByTestId(TID.Sheet.SavedDreamAnalysis)).toBeNull();
    expect(mockTransitionOnboarding).not.toHaveBeenCalled();
  });

  it('keeps the next step through a fold of the iPhone Duo, which reports a keyboard of no height', () => {
    const showKeyboard = (height: number) => act(() => {
      const keyboard = { endCoordinates: { screenX: 0, screenY: 678 - height, width: 466, height } };
      mockKeyboardListeners.get('keyboardDidShow')?.forEach((listener) => listener(keyboard));
    });
    const dock = () => screen.queryByTestId('component.dreamDetail.actionDock');
    render(<JournalDetailScreen />);
    expect(dock()).not.toBeNull();

    showKeyboard(0);
    expect(dock()).not.toBeNull();
    // A real keyboard still gives the page its room.
    showKeyboard(300);
    expect(dock()).toBeNull();
  });

  // Web E2E cannot observe this: the browser's confirm() blocks the page while it is open.
  it('shows no analysis in progress while AI consent is still being asked', async () => {
    let answer: (granted: boolean) => void = () => {};
    mockRequestAiConsent.mockImplementationOnce(() => new Promise<boolean>((resolve) => { answer = resolve; }));
    render(<JournalDetailScreen />);
    await act(async () => { fireEvent.click(screen.getByTestId(TID.Button.DreamDetailPrimaryCta)); });
    expect(mockRequestAiConsent).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId(TID.Component.DreamReadingWait)).toBeNull();
    await act(async () => { answer(false); });
    expect(mockAnalyzeDream).not.toHaveBeenCalled();
    expect(screen.queryByTestId(TID.Component.DreamReadingWait)).toBeNull();
    expect(screen.getByTestId(TID.Button.DreamDetailPrimaryCta)).toBeTruthy();
  });

  it('keeps the analysis offer in place while allowances load', () => {
    mockQuotaLoading = true;
    mockQuotaUsage = undefined;
    const view = render(<JournalDetailScreen />);
    // The saved moment may omit the default message, so absence must stay absence too.
    const actionMessage = () => screen.queryByTestId(TID.Text.DreamDetailActionMessage)?.textContent ?? null;
    const primaryCta = () => screen.getByTestId(TID.Button.DreamDetailPrimaryCta).textContent;
    const loadingMessage = actionMessage();
    const loadingCta = primaryCta();
    expect(loadingCta).not.toContain('journal.detail.check_analysis');
    mockQuotaLoading = false;
    mockQuotaUsage = { analysis: { used: 1, limit: 3, remaining: 2 } };
    view.rerender(<JournalDetailScreen />);
    expect(actionMessage()).toBe(loadingMessage);
    expect(primaryCta()).toBe(loadingCta);
  });

  it('does not start a second categorization for a saved guest dream', async () => {
    mockUser = null;
    mockTier = 'guest';
    const transcript = 'A blue door above the sea.';
    mockDreams = [buildDream({ transcript, title: transcript, theme: undefined, hasPerson: undefined, hasAnimal: undefined })];
    let finish!: () => void;
    const pendingResult = new Promise<void>((resolve) => { finish = resolve; });
    const initial = trackInitialDreamCategorization('client:persisted-original-42', () => pendingResult);
    render(<JournalDetailScreen />);

    // The capture's categorization is still running: editing the page offers no second one.
    fireEvent.click(screen.getByTestId(TID.Button.EditDream));
    expect(screen.queryByTestId('dream-metadata-retry')).toBeNull();
    expect(mockCategorizeDream).not.toHaveBeenCalled();

    // Once it has ended without naming the dream, recovery is offered, and only on request.
    await act(async () => { finish(); await initial; });
    expect(screen.getByTestId('dream-metadata-retry')).toBeTruthy();
    expect(mockCategorizeDream).not.toHaveBeenCalled();
  });

  it('waits for the first categorization before offering metadata recovery', async () => {
    const transcript = 'A blue door above the sea.';
    mockDreams = [buildDream({ transcript, title: transcript, theme: undefined })];
    let finish!: () => void;
    const pendingResult = new Promise<void>((resolve) => { finish = resolve; });
    const initial = trackInitialDreamCategorization('client:persisted-original-42',
      () => pendingResult);
    render(<JournalDetailScreen />);
    expect(screen.getByText('journal.detail.metadata.loading')).toBeTruthy();
    expect(screen.queryByTestId('dream-metadata-retry')).toBeNull();
    expect(mockCategorizeDream).not.toHaveBeenCalled();

    await act(async () => { finish(); await initial; });
    // Offered while editing the page, not on the page as read, which keeps its lines.
    expect(screen.queryByTestId('dream-metadata-retry')).toBeNull();
    fireEvent.click(screen.getByTestId(TID.Button.EditDream));
    expect(screen.getByTestId('dream-metadata-retry')).toBeTruthy();
  });

  it('recovers generated metadata on request without spending an analysis or opening quota sheets', async () => {
    mockUser = null;
    mockTier = 'guest';
    mockQuotaStatus = { canAnalyze: false };
    mockQuotaUsage = { analysis: { used: 2, limit: 2, remaining: 0 } };
    const transcript = 'A blue door above the sea.';
    mockDreams = [buildDream({ transcript, title: transcript, theme: undefined })];
    const metadata = { title: 'The blue doorway', theme: 'calm', dreamType: 'Symbolic Dream', hasPerson: false, hasAnimal: false };
    mockCategorizeDream.mockImplementationOnce(async () => metadata);
    mockApplyDreamCategorization.mockImplementationOnce(async (named: any) => ({ ...named, ...metadata }));
    render(<JournalDetailScreen />);
    fireEvent.click(screen.getByTestId(TID.Button.EditDream));

    await act(async () => { fireEvent.click(screen.getByTestId('dream-metadata-retry')); });

    expect(mockCategorizeDream).toHaveBeenCalledWith(transcript, 'fr');
    expect(mockApplyDreamCategorization).toHaveBeenCalledWith(mockDreams[0], metadata);
    // The fields being edited take the new name, so saving keeps it.
    expect((screen.getByTestId(TID.Input.DreamTitle) as HTMLInputElement).value).toBe('The blue doorway');
    expect(mockAnalyzeDream).not.toHaveBeenCalled();
    expect(screen.queryByTestId('quota-limit')).toBeNull();
    expect(require('expo-router').router.push).not.toHaveBeenCalled();
  });

  it('keeps a failed metadata retry recoverable without changing the saved story', async () => {
    const transcript = 'A blue door above the sea.';
    mockDreams = [buildDream({ transcript, title: transcript, theme: undefined })];
    mockCategorizeDream.mockImplementationOnce(async () => { throw new Error('offline'); });
    render(<JournalDetailScreen />);
    fireEvent.click(screen.getByTestId(TID.Button.EditDream));

    await act(async () => { fireEvent.click(screen.getByTestId('dream-metadata-retry')); });

    expect(screen.getByRole('alert').textContent).toBe('journal.detail.metadata.error');
    expect(mockApplyDreamCategorization).not.toHaveBeenCalled();
    expect(mockUpdateDream).not.toHaveBeenCalled();
    expect((screen.getByTestId('dream-metadata-retry') as HTMLButtonElement).disabled).toBe(false);
  });

  it('does not replace a title edited while metadata recovery is pending', async () => {
    const transcript = 'A blue door above the sea.';
    mockDreams = [buildDream({ transcript, title: transcript, theme: undefined })];
    let finish!: (value: unknown) => void;
    mockCategorizeDream.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    const view = render(<JournalDetailScreen />);
    fireEvent.click(screen.getByTestId(TID.Button.EditDream));
    fireEvent.click(screen.getByTestId('dream-metadata-retry'));
    mockDreams = [buildDream({ transcript, title: 'My chosen title', theme: undefined })];
    view.rerender(<JournalDetailScreen />);

    await act(async () => { finish({ title: 'Generated title', theme: 'calm', dreamType: 'Symbolic Dream' }); });

    expect(mockApplyDreamCategorization).not.toHaveBeenCalled();
    expect((screen.getByTestId(TID.Input.DreamTitle) as HTMLInputElement).value).not.toBe('Generated title');
  });

  
  it('keeps a title typed in the editor while its name is being found', async () => {
    const transcript = 'A blue door above the sea.';
    mockDreams = [buildDream({ transcript, title: transcript, theme: undefined })];
    const metadata = { title: 'Generated title', theme: 'calm', dreamType: 'Symbolic Dream', hasPerson: false, hasAnimal: false };
    let finish!: (value: unknown) => void;
    mockCategorizeDream.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    mockApplyDreamCategorization.mockImplementationOnce(async (named: any) => ({ ...named, ...metadata }));
    render(<JournalDetailScreen />);
    fireEvent.click(screen.getByTestId(TID.Button.EditDream));
    await act(async () => { fireEvent.click(screen.getByTestId('dream-metadata-retry')); });
    fireEvent.change(screen.getByTestId(TID.Input.DreamTitle), { target: { value: 'My own name' } });

    await act(async () => { finish(metadata); });

    expect(mockApplyDreamCategorization).toHaveBeenCalled();
    expect((screen.getByTestId(TID.Input.DreamTitle) as HTMLInputElement).value).toBe('My own name');
  });

  it('does not recover metadata when the user declines AI consent', async () => {
    mockRequestAiConsent.mockResolvedValue(false);
    const transcript = 'A blue door above the sea.';
    mockDreams = [buildDream({ transcript, title: transcript, theme: undefined })];
    render(<JournalDetailScreen />);
    fireEvent.click(screen.getByTestId(TID.Button.EditDream));
    await act(async () => { fireEvent.click(screen.getByTestId('dream-metadata-retry')); });
    expect(mockRequestAiConsent).toHaveBeenCalled();
    expect(mockCategorizeDream).not.toHaveBeenCalled();
    expect(mockApplyDreamCategorization).not.toHaveBeenCalled();
  });

  it('never redirects from the detail when an exhausted quota becomes known', async () => {
    mockQuotaLoading = true;
    mockQuotaUsage = undefined;
    const view = render(<JournalDetailScreen />);
    expect(screen.queryByTestId(TID.Sheet.SavedDreamAnalysis)).toBeNull();
    mockQuotaLoading = false;
    mockCanAnalyzeNow = false;
    mockQuotaUsage = { analysis: { used: 3, limit: 3, remaining: 0 } };
    mockQuotaStatus = { canAnalyze: false };
    view.rerender(<JournalDetailScreen />);
    expect(require('expo-router').router.push).not.toHaveBeenCalled();
    expect(screen.getByTestId(TID.Button.DreamDetailPrimaryCta)).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByTestId(TID.Button.DreamDetailPrimaryCta)); });
    expect(require('expo-router').router.push).toHaveBeenCalledTimes(1);
    expect(mockAnalyzeDream).not.toHaveBeenCalled();
    expect(mockUpdateDream).not.toHaveBeenCalled();
  });

  it('does not advertise analysis or sell an upgrade for degraded guest access with remaining credits', async () => {
    mockTier = 'guest';
    mockUser = null;
    mockCanAnalyzeNow = false;
    mockQuotaStatus = { canAnalyze: false, guestBootstrapStatus: 'degraded' };
    mockCanAnalyze.mockRejectedValue(new Error('guest_session_unavailable'));
    render(<JournalDetailScreen />);
    expect(screen.queryByText('Create account')).toBeNull();
    expect(screen.queryByText('Discover Plus')).toBeNull();
    await act(async () => { fireEvent.click(screen.getByTestId(TID.Button.DreamDetailPrimaryCta)); });
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.queryByTestId('quota-limit')).toBeNull();
    expect(mockAnalyzeDream).not.toHaveBeenCalled();
  });

  it('offers Plus when permission is denied and the remaining metric is negative', async () => {
    mockQuotaStatus = { canAnalyze: false };
    mockCanAnalyzeNow = false;
    mockQuotaUsage = { analysis: { used: 4, limit: 3, remaining: -1 } };
    render(<JournalDetailScreen />);
    const cta = screen.getByTestId(TID.Button.DreamDetailPrimaryCta);
    expect(cta.textContent).toContain('journal.detail.analyze_with_plus');
    await act(async () => { fireEvent.click(cta); });
    expect(require('expo-router').router.push).toHaveBeenCalledWith({
      pathname: '/paywall',
      params: expect.objectContaining({ trigger: 'analysis_cta', dreamId: '42' }),
    });
    expect(mockAnalyzeDream).not.toHaveBeenCalled();
  });

  it('offers analysis to Plus even while an old free quota is still cached', async () => {
    mockTier = 'plus';
    mockQuotaUsage = { analysis: { used: 3, limit: 3, remaining: 0 } };
    mockCanAnalyzeNow = false;
    render(<JournalDetailScreen />);
    await act(async () => { fireEvent.click(screen.getByTestId(TID.Button.DreamDetailPrimaryCta)); });
    expect(mockAnalyzeDream).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Discover Plus')).toBeNull();
  });

  it.each(['guest', 'free'] as const)('resumes a failed %s analysis without another quota or account route', async (tier: 'guest' | 'free') => {
    mockTier = tier;
    mockUser = tier === 'guest' ? null : { id: 'user-1' };
    mockQuotaStatus = { canAnalyze: false };
    mockQuotaUsage = { analysis: { used: 2, limit: 2, remaining: 0 } };
    mockCanAnalyzeNow = false;
    mockCanAnalyze.mockResolvedValue(false);
    mockDreams = [buildDream({
      analysisStatus: 'failed',
      analysisRequestId: '11111111-1111-4111-8111-111111111111',
    })];

    render(<JournalDetailScreen />);
    const action = screen.getByTestId(TID.Button.DreamDetailPrimaryCta);
    expect(action.textContent).toContain('journal.detail.analyze_button.retry');
    await act(async () => { fireEvent.click(action); });

    expect(mockAnalyzeDream).toHaveBeenCalledWith(mockDreams[0], mockDreams[0].transcript, {
      replaceExistingImage: false, lang: 'fr', analyticsSource: 'journal_detail',
    });
    expect(mockCanAnalyze).not.toHaveBeenCalled();
    expect(require('expo-router').router.push).not.toHaveBeenCalled();
  });

  it('sends a guest out of interpretations to create an account', async () => {
    mockTier = 'guest';
    mockUser = null;
    mockQuotaStatus = {};
    mockQuotaUsage = { analysis: { used: 2, limit: 2, remaining: 0 } };
    render(<JournalDetailScreen />);
    expect(screen.queryByTestId(TID.Sheet.SavedDreamAnalysis)).toBeNull();
    expect(require('expo-router').router.push).not.toHaveBeenCalled();
    const action = screen.getByTestId(TID.Button.DreamDetailPrimaryCta);
    expect(action.textContent).toContain('journal.detail.quota_limit.cta_guest');
    await act(async () => { fireEvent.click(action); });
    expect(require('expo-router').router.push).toHaveBeenCalledWith('/settings?section=account&auth=signup');
    expect(require('expo-router').router.push).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('quota-limit')).toBeNull();
    expect(mockCanAnalyze).not.toHaveBeenCalled();
    expect(mockAnalyzeDream).not.toHaveBeenCalled();
  });

  it('preserves the saved guest choice when exhausted access arrives without opening another sheet', () => {
    mockTier = 'guest';
    mockUser = null;
    mockQuotaLoading = true;
    mockPendingRecordingIntent = { savedDreamId: 42, phase: 'analysis_confirmation' };
    const view = render(<JournalDetailScreen />);
    expect(mockTransitionOnboarding).not.toHaveBeenCalled();
    mockQuotaLoading = false;
    mockQuotaStatus = { canAnalyze: false };
    mockQuotaUsage = { analysis: { used: 2, limit: 2, remaining: 0 } };
    view.rerender(<JournalDetailScreen />);
    expect(mockTransitionOnboarding).not.toHaveBeenCalled();
    expect(screen.queryByTestId(TID.Sheet.SavedDreamAnalysis)).toBeNull();
    expect(screen.queryByTestId('quota-limit')).toBeNull();
    expect(require('expo-router').router.push).not.toHaveBeenCalled();
    expect(mockAnalyzeDream).not.toHaveBeenCalled();
    expect(mockUpdateDream).not.toHaveBeenCalled();
  });

  it('verifies unknown access instead of trusting the optimistic canAnalyzeNow default', async () => {
    mockQuotaUsage = undefined;
    mockCanAnalyze.mockRejectedValueOnce(new Error('offline'));
    render(<JournalDetailScreen />);
    await act(async () => { fireEvent.click(screen.getByTestId(TID.Button.DreamDetailPrimaryCta)); });
    expect(mockCanAnalyze).toHaveBeenCalledTimes(1);
    expect(mockAnalyzeDream).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toBeTruthy();
  });

  it.each(['', '   ', 'https://example.com/existing.webp'])('resumes once with the correct illustration policy for %j', async (imageUrl: string) => {
    mockDreams = [buildDream({ imageUrl })];
    requestAnalysisReturnRoute({ dreamId: '42', dreamClientRequestId: 'persisted-original-42', dreamOwnerId: 'user-1' }, 'user-1');
    mockSearchParams = { id: '42', analyzeAfterPurchase: '1', analysisOwnerId: 'user-1' };
    const view = render(<JournalDetailScreen />);
    expect(mockAnalyzeDream).not.toHaveBeenCalled();
    mockTier = 'plus';
    await act(async () => { view.rerender(<JournalDetailScreen />); });
    expect(mockAnalyzeDream).toHaveBeenCalledTimes(1);
    expect(mockAnalyzeDream).toHaveBeenCalledWith(mockDreams[0], mockDreams[0].transcript, {
      replaceExistingImage: !imageUrl.trim(), lang: 'fr', analyticsSource: 'journal_detail',
    });
    expect(mockSetParams).toHaveBeenCalledWith({ analyzeAfterPurchase: undefined, analysisOwnerId: undefined });
    await act(async () => { view.rerender(<JournalDetailScreen />); });
    expect(mockAnalyzeDream).toHaveBeenCalledTimes(1);
  });

  it('checks activation before retrying when free quotas reject a purchase return shown as Plus', async () => {
    const { QuotaError, QuotaErrorCode } = require('@/apps/dreamer/features/quota/errors');
    mockTier = 'plus';
    requestAnalysisReturnRoute({ dreamId: '42', dreamClientRequestId: 'persisted-original-42', dreamOwnerId: 'user-1' }, 'user-1');
    mockSearchParams = { id: '42', analyzeAfterPurchase: '1', analysisOwnerId: 'user-1' };
    mockAnalyzeDream.mockImplementationOnce(async () => {
      throw new QuotaError(QuotaErrorCode.ANALYSIS_LIMIT_REACHED, 'free');
    });
    render(<JournalDetailScreen />);
    expect((await screen.findByRole('alert')).textContent).toContain('journal.detail.verify_plus');
    expect(mockAnalyzeDream).toHaveBeenCalledTimes(1);
    expect(mockCheckPlus).not.toHaveBeenCalled();
    mockCheckPlus
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ tier: 'plus', isActive: true, serverConfirmed: false })
      .mockResolvedValueOnce({ tier: 'free', isActive: false, serverConfirmed: true });
    for (let attempt = 1; attempt <= 3; attempt++) {
      await act(async () => { fireEvent.click(screen.getByText('Notice retry')); });
      expect(mockCheckPlus).toHaveBeenCalledTimes(attempt);
      expect(mockAnalyzeDream).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('alert').textContent).toContain('journal.detail.verify_plus');
    }
    await act(async () => { fireEvent.click(screen.getByText('Notice retry')); });
    expect(mockCheckPlus).toHaveBeenCalledTimes(4);
    expect(mockAnalyzeDream).toHaveBeenCalledTimes(2);
    expect(require('expo-router').router.push).not.toHaveBeenCalled();
    expect(mockUpdateDream).not.toHaveBeenCalled();
  });

  it('shows analysis in progress on the detail while the purchased analysis is running', async () => {
    mockTier = 'plus';
    requestAnalysisReturnRoute({ dreamId: '42', dreamClientRequestId: 'persisted-original-42', dreamOwnerId: 'user-1' }, 'user-1');
    mockSearchParams = { id: '42', analyzeAfterPurchase: '1', analysisOwnerId: 'user-1' };
    let finish!: () => void;
    mockAnalyzeDream.mockReturnValueOnce(new Promise<void>(resolve => { finish = resolve; }));
    await act(async () => { render(<JournalDetailScreen />); });
    expect(mockAnalyzeDream).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId(TID.Component.DreamReadingWait)).toBeTruthy();
    expect(screen.queryByTestId(TID.Text.DreamDetailActionMessage)).toBeNull();
    expect(screen.queryByTestId(TID.Button.DreamDetailPrimaryCta)).toBeNull();
    expect(screen.queryByTestId(TID.Text.DreamDetailQuotaHint)).toBeNull();
    expect(screen.queryByText('Analyze saved dream')).toBeNull();
    await act(async () => { finish(); });
  });

  it.each(['free', 'plus'] as const)('routes a stale %s reading to its eligible action', async (tier: 'free' | 'plus') => {
    mockTier = tier;
    mockSearchParams = { id: '42' };
    mockDreams = [buildDream({ isAnalyzed: true, analysisStatus: 'done',
      interpretation: 'Previous reading', analyzedAt: 1_700_000_000_000, analysisTranscriptHash: 'v1:00000000' })];
    await act(async () => { render(<JournalDetailScreen />); });
    // On a reopened dream, the action appears once the reader scrolls past the cover.
    expect(screen.queryByTestId(TID.Button.AnalysisStaleCta)).toBeNull();
    scrollReadingTo(725);
    const action = screen.getByTestId(TID.Button.AnalysisStaleCta);
    expect(action.textContent).toContain(tier === 'plus' ? 'journal.detail.stale.cta' : 'journal.detail.analyze_with_plus');
    // The banner says the previous analysis stays; the card only names what updating needs (2026-10-29).
    if (tier === 'free') expect(screen.getByText('journal.detail.stale.action_message_plus')).toBeTruthy();
    await act(async () => { fireEvent.click(action); });
    const { router } = require('expo-router');
    if (tier === 'free') {
      expect(router.push).toHaveBeenCalledWith({ pathname: '/paywall', params: { trigger: 'analysis_limit' } });
      expect(screen.queryByText('journal.detail.reanalyze_prompt.title')).toBeNull();
    } else {
      expect(screen.getByText('journal.detail.reanalyze_prompt.title')).toBeTruthy();
      expect(router.push).not.toHaveBeenCalled();
    }
    expect(mockAnalyzeDream).not.toHaveBeenCalled();
  });

  it('closes the outdated-analysis banner for good and keeps the update action', async () => {
    const staleDream = buildDream({
      isAnalyzed: true,
      analysisStatus: 'done',
      interpretation: 'A quiet city.',
      analyzedAt: 1_700_000_000_000,
      analysisTranscriptHash: 'v1:00000000',
    });
    mockDreams = [staleDream];
    mockSearchParams = { id: '42' };
    await act(async () => { render(<JournalDetailScreen />); });
    scrollReadingTo(725);
    expect(await screen.findByTestId(TID.Component.AnalysisStaleBanner)).toBeTruthy();

    await act(async () => { fireEvent.click(screen.getByTestId(TID.Button.AnalysisStaleDismiss)); });
    expect(screen.queryByTestId(TID.Component.AnalysisStaleBanner)).toBeNull();
    expect(screen.getByTestId(TID.Button.AnalysisStaleCta)).toBeTruthy();

    cleanup();
    await act(async () => { render(<JournalDetailScreen />); });
    scrollReadingTo(725);
    await waitFor(() => expect(screen.getByTestId(TID.Button.AnalysisStaleCta)).toBeTruthy());
    expect(screen.queryByTestId(TID.Component.AnalysisStaleBanner)).toBeNull();
  });

  it('does not launch an analysis from a stale or fabricated purchase URL', async () => {
    mockTier = 'free';
    mockSearchParams = { id: '42', analyzeAfterPurchase: '1', analysisOwnerId: 'user-1' };
    await act(async () => { render(<JournalDetailScreen />); });
    expect(mockAnalyzeDream).not.toHaveBeenCalled();
    expect(mockSetParams).toHaveBeenCalledWith({ analyzeAfterPurchase: undefined, analysisOwnerId: undefined });
    expect(screen.queryByTestId(TID.Component.DreamReadingWait)).toBeNull();
    expect((screen.getByTestId(TID.Button.EditDream) as HTMLButtonElement).disabled).toBe(false);
  });

  it('offers a report of generated content only once the dream has some', async () => {
    mockDreams = [buildDream({ remoteId: 9042 })];
    const view = render(<JournalDetailScreen />);
    expect(screen.queryByTestId(TID.Button.DreamReport)).toBeNull();

    mockDreams = [buildDream({ remoteId: 9042, isAnalyzed: true, analysisStatus: 'done', interpretation: 'A reading.', analyzedAt: 1_700_000_000_000 })];
    view.rerender(<JournalDetailScreen />);
    await act(async () => { fireEvent.click(screen.getByTestId(TID.Button.DreamReport)); });

    expect(mockOpenContactMail).toHaveBeenCalledTimes(1);
    expect(mockOpenContactMail.mock.calls[0][0]).toMatchObject({
      subject: 'journal.detail.report.subject',
      body: 'journal.detail.report.body',
    });
  });

  it('locks edits and deletion while valid purchased access is propagating', async () => {
    requestAnalysisReturnRoute({ dreamId: '42', dreamClientRequestId: 'persisted-original-42', dreamOwnerId: 'user-1' }, 'user-1');
    mockSearchParams = { id: '42', analyzeAfterPurchase: '1', analysisOwnerId: 'user-1' };
    render(<JournalDetailScreen />);

    expect(mockAnalyzeDream).not.toHaveBeenCalled();
    expect((screen.getByTestId(TID.Button.EditDream) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId(TID.Button.DreamDelete) as HTMLButtonElement).disabled).toBe(true);
  });

  it('stops waiting and unlocks the page when the purchase never reaches it', async () => {
    jest.useFakeTimers();
    try {
      requestAnalysisReturnRoute({ dreamId: '42', dreamClientRequestId: 'persisted-original-42', dreamOwnerId: 'user-1' }, 'user-1');
      mockSearchParams = { id: '42', analyzeAfterPurchase: '1', analysisOwnerId: 'user-1' };
      render(<JournalDetailScreen />);
      expect((screen.getByTestId(TID.Button.EditDream) as HTMLButtonElement).disabled).toBe(true);
      expect(mockSetParams).not.toHaveBeenCalled();

      await act(async () => { jest.advanceTimersByTime(PURCHASE_RETURN_TTL_MS); });
      expect(mockSetParams).toHaveBeenCalledWith({ analyzeAfterPurchase: undefined, analysisOwnerId: undefined });
      expect(mockAnalyzeDream).not.toHaveBeenCalled();
      expect((screen.getByTestId(TID.Button.EditDream) as HTMLButtonElement).disabled).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  it.each(['another-account', 'done', 'pending'])('does not resume an analysis for %s', async (state: string) => {
    mockTier = 'plus';
    mockSearchParams = { id: '42', analyzeAfterPurchase: '1', analysisOwnerId: state === 'another-account' ? 'other' : 'user-1' };
    requestAnalysisReturnRoute({ dreamId: '42', dreamClientRequestId: 'persisted-original-42', dreamOwnerId: 'user-1' }, 'user-1');
    if (state === 'done') mockDreams = [buildDream({ isAnalyzed: true, analysisStatus: 'done' })];
    if (state === 'pending') mockDreams = [buildDream({ analysisStatus: 'pending' })];
    await act(async () => { render(<JournalDetailScreen />); });
    expect(mockAnalyzeDream).not.toHaveBeenCalled();
  });

  it('restores the saved-analysis offer from a persisted confirmation without saved=1', () => {
    mockSearchParams = { id: '42' };
    mockPendingRecordingIntent = { savedDreamId: 42, phase: 'analysis_confirmation' };
    render(<JournalDetailScreen />);
    expect(screen.queryByTestId(TID.Sheet.SavedDreamAnalysis)).toBeNull();
    expect(screen.getByTestId('btn.savedDream.returnToJournal')).toBeTruthy();
    expect(mockAnalyzeDream).not.toHaveBeenCalled();
    expect(mockTransitionOnboarding).not.toHaveBeenCalled();
  });

  it('advances a matching confirmation to analysis_requested on accept', async () => {
    mockPendingRecordingIntent = { savedDreamId: 42, phase: 'analysis_confirmation' };
    render(<JournalDetailScreen />);
    await act(async () => { fireEvent.click(screen.getByTestId(TID.Button.DreamDetailPrimaryCta)); });
    expect(mockAnalyzeDream).toHaveBeenCalledTimes(1);
    expect(mockTransitionOnboarding).toHaveBeenCalledWith({
      type: 'SET_PENDING_PHASE',
      phase: 'analysis_requested',
      savedDreamId: 42,
    });
    expect(mockTransitionOnboarding).not.toHaveBeenCalledWith({ type: 'CLEAR_PENDING_INTENT' });
    expect(screen.queryByTestId(TID.Sheet.SavedDreamAnalysis)).toBeNull();
  });

  it('waits for the durable analysis intent before starting analysis', async () => {
    mockPendingRecordingIntent = { savedDreamId: 42, phase: 'analysis_confirmation' };
    let finish!: () => void;
    mockTransitionOnboarding.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
    render(<JournalDetailScreen />);
    await act(async () => { fireEvent.click(screen.getByTestId(TID.Button.DreamDetailPrimaryCta)); });
    expect(mockAnalyzeDream).not.toHaveBeenCalled();
    await act(async () => { finish(); });
    expect(mockAnalyzeDream).toHaveBeenCalledTimes(1);
  });

  it('does not analyze when the durable intent cannot be written', async () => {
    mockPendingRecordingIntent = { savedDreamId: 42, phase: 'analysis_confirmation' };
    mockTransitionOnboarding.mockRejectedValueOnce(new Error('storage unavailable'));
    render(<JournalDetailScreen />);
    await act(async () => { fireEvent.click(screen.getByTestId(TID.Button.DreamDetailPrimaryCta)); });
    expect(mockAnalyzeDream).not.toHaveBeenCalled();
    expect(mockTransitionOnboarding).not.toHaveBeenCalledWith({ type: 'CLEAR_PENDING_INTENT' });
  });

  it('persists analysis_requested only after the allowance check succeeds', async () => {
    mockPendingRecordingIntent = { savedDreamId: 42, phase: 'analysis_confirmation' };
    mockCanAnalyzeNow = false;
    let allow!: (value: boolean) => void;
    mockCanAnalyze.mockReturnValueOnce(new Promise<boolean>(resolve => { allow = resolve; }));
    render(<JournalDetailScreen />);
    await act(async () => { fireEvent.click(screen.getByTestId(TID.Button.DreamDetailPrimaryCta)); });
    expect(mockAnalyzeDream).not.toHaveBeenCalled();
    expect(mockTransitionOnboarding).not.toHaveBeenCalled();
    await act(async () => { allow(true); });
    expect(mockAnalyzeDream).toHaveBeenCalledTimes(1);
    expect(mockTransitionOnboarding).toHaveBeenCalledWith({
      type: 'SET_PENDING_PHASE',
      phase: 'analysis_requested',
      savedDreamId: 42,
    });
  });

  it.each([
    {
      label: 'quota',
      setup: () => {
        mockCanAnalyzeNow = false;
        mockCanAnalyze.mockResolvedValueOnce(false);
      },
    },
    {
      label: 'auth',
      setup: () => {
        mockUser = null;
        mockQuotaStatus = {};
        mockCanAnalyzeNow = false;
        mockCanAnalyze.mockResolvedValueOnce(false);
      },
    },
  ])('does not persist analysis_requested when accept is rejected by $label', async ({
    setup, label,
  }: {
    label: string;
    setup: () => void;
  }) => {
    mockPendingRecordingIntent = { savedDreamId: 42, phase: 'analysis_confirmation' };
    setup();
    render(<JournalDetailScreen />);
    await act(async () => { fireEvent.click(screen.getByTestId(TID.Button.DreamDetailPrimaryCta)); });
    if (label === 'auth') expect(require('expo-router').router.push).toHaveBeenCalledWith('/settings?section=account&auth=signup');
    else expect(require('expo-router').router.push).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/paywall' }));
    expect(mockAnalyzeDream).not.toHaveBeenCalled();
    expect(mockTransitionOnboarding).not.toHaveBeenCalledWith({ type: 'CLEAR_PENDING_INTENT' });
  });

  it('clears the pending intent once the onboarding analysis result is visible', () => {
    mockSearchParams = { id: '42' };
    mockPendingRecordingIntent = { savedDreamId: 42, phase: 'analysis_requested' };
    mockDreams = [buildDream({ analysisStatus: 'pending' })];
    const view = render(<JournalDetailScreen />);
    expect(mockTransitionOnboarding).not.toHaveBeenCalled();
    mockDreams = [buildDream({
      analysisStatus: 'done',
      isAnalyzed: true,
      analyzedAt: Date.now(),
      interpretation: 'Reflection',
    })];
    view.rerender(<JournalDetailScreen />);
    expect(mockTransitionOnboarding).toHaveBeenCalledWith({ type: 'CLEAR_PENDING_INTENT' });
    expect(mockTrackProductEvent).toHaveBeenCalledWith(
      'analysis_result_viewed',
      { source: 'recording_flow' }
    );
  });

  it('returns to the journal without changing the saved dream or opening an offer', async () => {
    mockPendingRecordingIntent = { savedDreamId: 42, phase: 'analysis_confirmation' };
    render(<JournalDetailScreen />);
    await act(async () => { fireEvent.click(screen.getByTestId('btn.savedDream.returnToJournal')); });
    expect(mockTransitionOnboarding).toHaveBeenCalledWith({ type: 'CLEAR_PENDING_INTENT' });
    expect(mockAnalyzeDream).not.toHaveBeenCalled();
    expect(mockUpdateDream).not.toHaveBeenCalled();
    expect(screen.queryByTestId(TID.Sheet.SavedDreamAnalysis)).toBeNull();
  });

  it('deduplicates acceptance while quota and analysis are pending', async () => {
    mockCanAnalyzeNow = false;
    let allow!: (value: boolean) => void;
    let finish!: () => void;
    mockCanAnalyze.mockReturnValueOnce(new Promise<boolean>(resolve => { allow = resolve; }));
    mockAnalyzeDream.mockReturnValueOnce(new Promise<void>(resolve => { finish = resolve; }));
    render(<JournalDetailScreen />);
    const accept = screen.getByTestId(TID.Button.DreamDetailPrimaryCta);
    await act(async () => {
      fireEvent.click(accept);
      fireEvent.click(accept);
    });
    expect(mockCanAnalyze).toHaveBeenCalledTimes(1);
    expect(mockAnalyzeDream).not.toHaveBeenCalled();
    await act(async () => { allow(true); });
    expect(mockAnalyzeDream).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId(TID.Button.DreamDetailPrimaryCta)).toBeNull();
    expect(screen.getByTestId(TID.Component.DreamReadingWait)).toBeTruthy();
    await act(async () => { finish(); });
  });

  it.each([
    ['after a capture', { id: '42', saved: '1' }, {}],
    ['on a reopened page', { id: '42' }, { analysisStatus: 'failed' as const }],
  ])('answers the tap at once while the allowance is checked, without showing a reading (%s)', async (_case: string, params: typeof mockSearchParams, dream: Partial<DreamAnalysis>) => {
    mockSearchParams = params;
    mockDreams = [buildDream(dream)];
    mockQuotaUsage = undefined;
    let allow!: (value: boolean) => void;
    let consent!: (granted: boolean) => void;
    mockCanAnalyze.mockReturnValueOnce(new Promise<boolean>(resolve => { allow = resolve; }));
    mockRequestAiConsent.mockImplementationOnce(() => new Promise<boolean>((resolve) => { consent = resolve; }));
    render(<JournalDetailScreen />);
    const cta = () => screen.getByTestId(TID.Button.DreamDetailPrimaryCta) as HTMLButtonElement;
    const offer = cta().textContent;

    await act(async () => { fireEvent.click(cta()); });

    expect(cta().disabled).toBe(true);
    expect(cta().textContent).toContain('journal.detail.quota_hint.loading');
    expect(screen.queryByTestId(TID.Component.DreamReadingWait)).toBeNull();

    await act(async () => { allow(true); });
    expect(mockRequestAiConsent).toHaveBeenCalledTimes(1);
    expect(cta().disabled).toBe(false);
    expect(cta().textContent).toBe(offer);
    await act(async () => { consent(false); });
    expect(mockAnalyzeDream).not.toHaveBeenCalled();
  });

  it('gives the button back after a check that could not be made, and never opens the Plus offer', async () => {
    mockQuotaUsage = undefined;
    mockCanAnalyze.mockRejectedValueOnce(new Error('TypeError: Network request failed'));
    render(<JournalDetailScreen />);
    const cta = () => screen.getByTestId(TID.Button.DreamDetailPrimaryCta) as HTMLButtonElement;

    await act(async () => { fireEvent.click(cta()); });

    expect(screen.getByRole('alert').textContent).toContain('journal.detail.quota_check_error');
    expect(require('expo-router').router.push).not.toHaveBeenCalled();
    expect(cta().disabled).toBe(false);

    await act(async () => { fireEvent.click(cta()); });
    expect(mockAnalyzeDream).toHaveBeenCalledTimes(1);
  });

  it('believes a fresh refusal over the read that failed when the page opened', async () => {
    mockQuotaError = new Error('Quota request timeout');
    mockQuotaUsage = undefined;
    mockCanAnalyze.mockResolvedValueOnce(false);
    render(<JournalDetailScreen />);
    await act(async () => { fireEvent.click(screen.getByTestId(TID.Button.DreamDetailPrimaryCta)); });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(require('expo-router').router.push).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/paywall' }));
  });

  it('asks nothing more of the server when the allowance is already known', async () => {
    const view = render(<JournalDetailScreen />);
    await act(async () => { fireEvent.click(screen.getByTestId(TID.Button.DreamDetailPrimaryCta)); });
    expect(mockAnalyzeDream).toHaveBeenCalledTimes(1);
    view.unmount();

    mockCanAnalyzeNow = false;
    mockQuotaUsage = { analysis: { used: 3, limit: 3, remaining: 0 } };
    mockQuotaStatus = { canAnalyze: false };
    render(<JournalDetailScreen />);
    await act(async () => { fireEvent.click(screen.getByTestId(TID.Button.DreamDetailPrimaryCta)); });
    expect(require('expo-router').router.push).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/paywall' }));
    expect(mockAnalyzeDream).toHaveBeenCalledTimes(1);
    expect(mockCanAnalyze).not.toHaveBeenCalled();
  });

  it('opens the offer directly when a recheck finds the quota exhausted', async () => {
    mockCanAnalyzeNow = false;
    mockCanAnalyze.mockResolvedValueOnce(false);
    render(<JournalDetailScreen />);
    await act(async () => { fireEvent.click(screen.getByTestId(TID.Button.DreamDetailPrimaryCta)); });
    expect(screen.queryByTestId('quota-limit')).toBeNull();
    expect(require('expo-router').router.push).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/paywall' }));
    expect(mockAnalyzeDream).not.toHaveBeenCalled();
    expect(mockUpdateDream).not.toHaveBeenCalled();
  });

  it('resumes the same pending request from Retry after an ambiguous transport failure', async () => {
    const requestId = 'aabbccdd-0000-4000-8000-000000000001';
    mockAnalyzeDream.mockImplementationOnce(async () => {
      mockDreams = [{ ...mockDreams[0], analysisStatus: 'pending', analysisRequestId: requestId,
        clientUpdatedAt: Date.now() }];
      throw new Error('Network request failed');
    });
    const view = render(<JournalDetailScreen />);
    await act(async () => { fireEvent.click(screen.getByTestId(TID.Button.DreamDetailPrimaryCta)); });
    view.rerender(<JournalDetailScreen />);
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(mockAnalyzeDream).toHaveBeenCalledTimes(1);
    await act(async () => { fireEvent.click(screen.getByText('Notice retry')); });
    expect(mockAnalyzeDream).toHaveBeenCalledTimes(2);
    expect(mockAnalyzeDream.mock.calls[1][0].analysisRequestId).toBe(requestId);
  });

  it('shows an analysis failure and leaves the saved transcript available for retry', async () => {
    mockAnalyzeDream.mockImplementationOnce(async () => { throw new Error('Network request failed'); });
    render(<JournalDetailScreen />);
    await act(async () => { fireEvent.click(screen.getByTestId(TID.Button.DreamDetailPrimaryCta)); });
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(mockDreams[0].transcript).toBe('I flew over a quiet city with a blue door.');
    expect((screen.getByTestId(TID.Button.DreamDetailPrimaryCta) as HTMLButtonElement).disabled).toBe(false);
    expect(mockUpdateDream).not.toHaveBeenCalled();
  });

  it('shows pending sync without a perpetual spinner and exposes a failed manual retry', async () => {
    mockDreams = [buildDream({ syncState: 'pending' })];
    let rejectRetry!: (error: Error) => void;
    mockRetryDreamSync.mockReturnValueOnce(new Promise<void>((_resolve, reject) => { rejectRetry = reject; }));
    render(<JournalDetailScreen />);
    expect(screen.getByText('journal.detail.sync.pending_title')).toBeTruthy();
    expect(screen.queryByRole('progressbar')).toBeNull();
    await act(async () => { fireEvent.click(screen.getByText('journal.detail.sync.retry')); });
    expect(mockRetryDreamSync).toHaveBeenCalledWith(mockDreams[0]);
    expect(screen.getByRole('progressbar')).toBeTruthy();
    await act(async () => { rejectRetry(new Error('offline')); });
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.getByRole('alert').textContent).toContain('journal.detail.sync.retry_error');
  });

  it('explains the anti-abuse sync refusals instead of showing their codes', () => {
    mockDreams = [buildDream({ syncState: 'failed', lastSyncError: 'DAILY_DREAM_LIMIT' })];
    const view = render(<JournalDetailScreen />);
    expect(screen.getByText('journal.detail.sync.daily_limit_message')).toBeTruthy();
    expect(screen.queryByText('DAILY_DREAM_LIMIT')).toBeNull();
    view.unmount();

    mockDreams = [buildDream({ syncState: 'failed', lastSyncError: 'DREAM_TRANSCRIPT_TOO_LONG' })];
    render(<JournalDetailScreen />);
    expect(screen.getByText('journal.detail.sync.too_long_message')).toBeTruthy();
    expect(screen.queryByText('DREAM_TRANSCRIPT_TOO_LONG')).toBeNull();
  });

  it('says why a sync stopped in its own words, never with the recorded error', () => {
    const raw = 'Error: fetch failed: java.io.IOException: unexpected end of stream on http://127.0.0.1:31283/';
    mockDreams = [buildDream({ syncState: 'failed', lastSyncError: raw })];
    const failed = render(<JournalDetailScreen />);
    expect(screen.getByText('journal.detail.sync.failed_message')).toBeTruthy();
    expect(screen.queryByText(raw)).toBeNull();
    failed.unmount();

    mockDreams = [buildDream({ syncState: 'conflict', lastSyncError: 'A newer server revision exists for this dream.' })];
    const conflict = render(<JournalDetailScreen />);
    expect(screen.getByText('journal.detail.sync.conflict_message')).toBeTruthy();
    expect(screen.queryByText('A newer server revision exists for this dream.')).toBeNull();
    conflict.unmount();

    // A conflict that could not be settled offline asks for the connection, in the reader's language.
    mockDreams = [buildDream({ syncState: 'conflict', lastSyncError: 'An internet connection is required to resolve this sync conflict.' })];
    render(<JournalDetailScreen />);
    expect(screen.getByText('journal.detail.sync.retry_error')).toBeTruthy();
    expect(screen.queryByText('An internet connection is required to resolve this sync conflict.')).toBeNull();
  });

  it('closes the reading with the seal and share action even without a question or symbols', () => {
    mockDreams = [buildDream()];
    const view = render(<JournalDetailScreen />);
    expect(screen.getByTestId(TID.Button.DreamShareSeal)).toBeTruthy();

    mockDreams = [buildDream({ analysisStatus: 'done', isAnalyzed: true, interpretation: 'Reflection' })];
    view.rerender(<JournalDetailScreen />);
    const share = screen.getByTestId(TID.Button.DreamShareSeal);
    const reading = screen.getByTestId(TID.Component.DreamDetailReadingZone);
    const seal = screen.getByTestId(TID.Component.SavedDreamMoment);
    expect(reading.contains(seal)).toBe(true);
    expect(reading.contains(share)).toBe(true);
    expect(screen.getByTestId('component.dreamDetail.interpretation').compareDocumentPosition(seal) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(seal.compareDocumentPosition(share) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(mockAnnounceForAccessibility).toHaveBeenCalledTimes(1);
    expect(reading.compareDocumentPosition(screen.getByTestId(TID.Button.SavedDreamStar)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect((share as HTMLButtonElement).disabled).toBe(
      (screen.getByTestId(TID.Button.DreamShare) as HTMLButtonElement).disabled);
  });

  it('shows the whole long story at once and keeps its copied opening out of the heading', () => {
    mockSearchParams = { id: '42' };
    const title = 'The lake behind the red gate';
    const transcript = title + ' was blue.'.repeat(45) + ' We went home.';
    mockDreams = [buildDream({ title, transcript, analysisStatus: 'done', isAnalyzed: true, interpretation: 'Reflection' })];
    render(<JournalDetailScreen />);
    const heading = screen.getByTestId(TID.Component.MetadataCard);
    expect(heading.textContent).not.toContain(title);
    expect(heading.textContent?.match(/3 sept\./g)).toHaveLength(1);
    expect(heading.textContent).toContain('07:12');
    const story = screen.getByTestId(TID.Component.TranscriptCard);
    expect(story.textContent).toContain(title);
    expect(story.textContent).toContain('We went home.');
    expect(screen.queryByTestId('btn.dreamDetail.story.readMore')).toBeNull();
    fireEvent.click(screen.getByTestId(TID.Button.EditDream));
    expect((screen.getByTestId(TID.Input.DreamTitle) as HTMLInputElement).value).toBe(title);
    expect((screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).value).toBe(transcript);
  });

  it('keeps the dream above its single progress message when reopening during analysis', () => {
    mockSearchParams = { id: '42' };
    mockDreams = [buildDream({ analysisStatus: 'pending', updatedAt: Date.now() })];
    render(<JournalDetailScreen />);
    const narrative = screen.getByTestId(TID.Component.TranscriptCard);
    const wait = screen.getByTestId(TID.Component.DreamReadingWait);
    expect(narrative.compareDocumentPosition(wait) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(wait.textContent).toBe('journal.detail.reading.wait.title');
    expect(screen.queryByTestId(TID.Text.DreamDetailReadingZone)).toBeNull();
    expect(screen.getAllByTestId(TID.Text.DreamDetailActionTitle)).toHaveLength(1);
  });

  it('keeps a completed analysis inline on revisit and handles a failed retry', () => {
    mockDreams = [buildDream({ analysisStatus: 'pending' })];
    const view = render(<JournalDetailScreen />);
    expect(screen.queryByTestId('analysis.reading.modal')).toBeNull();
    mockDreams = [buildDream({ analysisStatus: 'done', isAnalyzed: true, interpretation: 'Reflection' })];
    view.rerender(<JournalDetailScreen />);
    expect(screen.getByTestId(TID.Component.DreamDetailReadingZone).textContent).toContain('Reflection');
    expect(screen.queryByTestId('analysis.reading.modal')).toBeNull();
    view.unmount();
    const revisit = render(<JournalDetailScreen />);
    expect(screen.getByTestId(TID.Component.DreamDetailReadingZone).textContent).toContain('Reflection');
    mockDreams = [buildDream({ analysisStatus: 'failed', isAnalyzed: true, interpretation: 'Old reflection' })];
    revisit.rerender(<JournalDetailScreen />);
    expect(screen.queryByTestId(TID.Component.DreamDetailReadingZone)).toBeNull();
    expect(screen.queryByTestId('analysis.reading.modal')).toBeNull();
  });

  it('places the completed reading before optional recall', () => {
    mockDreams = [buildDream({ analysisStatus: 'done', isAnalyzed: true, interpretation: 'Reflection' })];
    render(<JournalDetailScreen />);
    const reading = screen.getByTestId(TID.Component.DreamDetailReadingZone);
    const recall = screen.getByTestId(TID.Component.DreamRecallOffer);
    expect(reading.compareDocumentPosition(recall) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('attributes an original poetic quote and omits the section when absent', () => {
    const caption = 'On a red bird above a forest.';
    mockDreams = [buildDream({ isAnalyzed: true, analysisStatus: 'done', interpretation: 'Reflection', shareableQuote: caption, promptVersion: 'analysis-2026-09-17.poetic1' })];
    const view = render(<JournalDetailScreen />);
    const quote = screen.getByTestId(TID.Text.DreamDetailQuote);
    expect(quote.textContent).toContain(caption);
    expect(screen.getByTestId(TID.Component.MetadataCard).compareDocumentPosition(quote) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(quote.compareDocumentPosition(screen.getByTestId(TID.Component.SavedDreamMoment)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText('journal.detail.quote_attribution')).toBeTruthy();
    view.unmount();
    mockDreams = [buildDream({ isAnalyzed: true, analysisStatus: 'done', interpretation: 'Reflection', shareableQuote: '  ' })];
    render(<JournalDetailScreen />);
    expect(screen.queryByTestId(TID.Text.DreamDetailQuote)).toBeNull();
    expect(screen.queryByText('journal.detail.quote_attribution')).toBeNull();
  });

  it('keeps a legacy excerpt without falsely attributing it to Noctalia', () => {
    mockDreams = [buildDream({ isAnalyzed: true, analysisStatus: 'done', interpretation: 'Reflection', shareableQuote: 'I flew over a quiet city' })];
    render(<JournalDetailScreen />);
    expect(screen.getByTestId(TID.Text.DreamDetailQuote).textContent).toContain('I flew over a quiet city');
    expect(screen.getByTestId(TID.Component.DreamDetailReadingZone).textContent).not.toContain('I flew over a quiet city');
    expect(screen.queryByText('journal.detail.quote_attribution')).toBeNull();
  });

  it.each(['light', 'dark'] as const)('keeps the illustrated title/date and image/edit actions in %s mode', async (theme: 'light' | 'dark') => {
    mockThemeMode = theme;
    const title = 'The lake beneath a golden moon, beyond the mountains and the quiet sleeping village';
    mockDreams = [buildDream({ title, imageUrl: 'https://example.com/dream.webp' })];
    render(<JournalDetailScreen />);

    expect(screen.getAllByText(title)).toHaveLength(1);
    const date = screen.getByText('3 sept. · 07:12');
    expect(date.compareDocumentPosition(screen.getByText(title)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await act(async () => { fireEvent.click(screen.getByTestId(TID.Button.JournalIllustrationExpand)); });
    expect(screen.getByTestId(TID.Modal.JournalIllustrationFullscreen)).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByTestId(TID.Button.JournalIllustrationClose)); });
    expect(screen.queryByTestId(TID.Modal.JournalIllustrationFullscreen)).toBeNull();
    await act(async () => { fireEvent.click(screen.getByTestId(TID.Button.EditDream)); });
    expect((screen.getByTestId(TID.Input.DreamTitle) as HTMLInputElement).value).toBe(title);
    expect(mockUpdateDream).not.toHaveBeenCalled();
  });

  it.each([false, true])('keeps the narrative and complete analysis in reading order with image=%s', (withImage: boolean) => {
    mockSearchParams = { id: '42' };
    mockDreams = [buildDream({
      isAnalyzed: true,
      analysisStatus: 'done',
      interpretation: 'A quiet reflection',
      imageGenerationFailed: !withImage,
      shareableQuote: 'The water remembered the stars.',
      emotions: [{ name: 'Calm', insight: 'The lake was peaceful.' }],
      reflectionQuestions: ['What did the water reflect?'],
      symbols: [{ name: 'Lake', meaning: 'Stillness' }],
      imageUrl: withImage ? 'https://example.com/dream.webp' : undefined,
    })];
    render(<JournalDetailScreen />);
    const narrative = screen.getByTestId(TID.Component.TranscriptCard);
    const reading = screen.getByTestId(TID.Component.DreamDetailReadingZone);
    const illustration = screen.getByTestId(TID.Component.JournalIllustration);
    const before = (first: Element, second: Element) => {
      expect(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    };
    const quote = screen.getByTestId(TID.Text.DreamDetailQuote);
    before(screen.getByTestId(TID.Component.MetadataCard), quote);
    before(quote, narrative);
    const seal = screen.getByTestId(TID.Component.SavedDreamMoment);
    const share = screen.getByTestId(TID.Button.DreamShareSeal);
    expect(seal.contains(screen.getByTestId('component.savedDream.sealDate'))).toBe(true);
    expect(seal.contains(screen.getByTestId('component.savedDream.sealLegend'))).toBe(true);
    before(narrative, reading);
    const reflection = screen.getByTestId(TID.Component.DreamDetailReflectionZone);
    const constellation = screen.getByTestId(TID.Component.DreamSymbolConstellation);
    const list = screen.getByTestId('btn.dreamDetail.symbolList');
    const emotion = screen.getByText('The lake was peaceful.');
    before(screen.getByTestId('component.dreamDetail.interpretation'), emotion);
    before(emotion, seal);
    before(seal, share);
    before(share, reflection);
    before(reflection, constellation);
    before(constellation, list);
    fireEvent.click(list);
    expect(reading.textContent).toContain('Stillness');
    const star = screen.getByTestId(TID.Button.SavedDreamStar);
    before(screen.getByText('Stillness'), star);
    before(star, screen.getByTestId('dream.personal-notes'));
    if (withImage) before(illustration, reading);
    else {
      before(narrative, illustration);
    }
  });

  it.each([[], ['Why the lake?', 'What came next?']].map(questions => ({ questions })))(
    'keeps symbols after the reading when the list replaces the constellation ($questions)', ({ questions }: { questions: string[] }) => {
      mockSearchParams = { id: '42' };
      mockDreams = [buildDream({
        isAnalyzed: true, analysisStatus: 'done', interpretation: 'A quiet reflection',
        reflectionQuestions: questions,
        symbols: ['Lake', 'Forest', 'Train', 'Castle', 'Bird', 'Key'].map(name => ({ name, meaning: name + ' meaning' })),
      })];
      render(<JournalDetailScreen />);
      expect(screen.queryByTestId(TID.Component.DreamSymbolConstellation)).toBeNull();
      const share = screen.getByTestId(TID.Button.DreamShareSeal);
      const lastLine = questions.length ? screen.getByTestId(TID.Component.DreamDetailReflectionZone) : share;
      if (questions.length) expect(share.compareDocumentPosition(lastLine) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(lastLine.compareDocumentPosition(screen.getByText('Lake meaning')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      const star = screen.getByTestId(TID.Button.SavedDreamStar);
      expect(screen.getByText('Key meaning').compareDocumentPosition(star) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    },
  );

  it('keeps illustration retry available after a Plus illustration fails', () => {
    mockTier = 'plus';
    mockDreams = [buildDream({
      isAnalyzed: true,
      analysisStatus: 'done',
      imageGenerationFailed: true,
      imageJobErrorCode: 'IMAGE_JOB_SUBMISSION_FAILED',
    })];
    render(<JournalDetailScreen />);
    expect(screen.getByRole('button', { name: 'Retry illustration' })).toBeTruthy();
  });

  // The seal offers only a first illustration: a failed one keeps its own card and step (PR #367 review).
  it('keeps a single upgrade step on the failure card when a free illustration failed', () => {
    mockTier = 'free';
    mockUser = { id: 'user-1' };
    mockSearchParams = { id: '42' };
    mockDreams = [buildDream({
      isAnalyzed: true,
      analysisStatus: 'done',
      interpretation: 'A quiet reflection',
      imageGenerationFailed: true,
    })];
    render(<JournalDetailScreen />);
    const upgrades = screen.getAllByTestId(TID.Button.ImageUpgrade);
    expect(upgrades).toHaveLength(1);
    expect(screen.getByTestId(TID.Component.SavedDreamMoment).contains(upgrades[0])).toBe(false);
  });

  it.each(['analysis_confirmation', 'analysis_requested'] as const)('only dismisses optional onboarding analysis on return: %s', (phase: 'analysis_confirmation' | 'analysis_requested') => {
    mockPendingRecordingIntent = { savedDreamId: 42, phase };
    render(<JournalDetailScreen />);
    fireEvent.click(screen.getByTestId(TID.Button.NavigateJournal));
    expect(mockTransitionOnboarding).toHaveBeenCalledTimes(phase === 'analysis_confirmation' ? 1 : 0);
    if (phase === 'analysis_confirmation') {
      expect(mockTransitionOnboarding).toHaveBeenCalledWith({ type: 'CLEAR_PENDING_INTENT' });
    }
  });

  it('does not present the default draft type as a classification and offers a missing theme while editing', () => {
    mockDreams = [buildDream({ theme: undefined })];
    render(<JournalDetailScreen />);
    expect(screen.getByTestId(TID.Component.MetadataCard).textContent).not.toContain('Symbolic Dream');
    expect(screen.queryByTestId('chip.theme.calm')).toBeNull();
    fireEvent.click(screen.getByTestId(TID.Button.EditDream));
    fireEvent.click(screen.getByTestId('chip.theme.calm'));
    expect(screen.queryByTestId('chip.theme.calm')).toBeNull();
    fireEvent.click(screen.getByTestId('btn.dreamDetail.theme'));
    expect(screen.getByTestId('chip.theme.calm')).toBeTruthy();
  });

  it('never scrolls by itself to a text taking the focus, only to a field being written in', () => {
    render(<JournalDetailScreen />);
    expect(mockScrollsToFocus).toBe(false);
    fireEvent.click(screen.getByTestId(TID.Button.EditDream));
    expect(mockScrollsToFocus).toBe(true);
    fireEvent.click(screen.getByTestId(TID.Button.CancelDreamEdit));
    expect(mockScrollsToFocus).toBe(false);
  });

  it('edits the name and the story from one control and cancels without writing the dream', () => {
    render(<JournalDetailScreen />);
    fireEvent.click(screen.getByTestId(TID.Button.EditDream));
    expect(screen.getByTestId(TID.Input.DreamTitle)).toBeTruthy();
    expect(screen.getByTestId(TID.Input.DreamTranscript).getAttribute('aria-label')).toBe('recording.placeholder.accessibility');
    fireEvent.click(screen.getByTestId(TID.Button.CancelDreamEdit));
    expect(screen.queryByTestId(TID.Input.DreamTranscript)).toBeNull();
    expect(mockUpdateDream).not.toHaveBeenCalled();
  });

  it.each(['', '     ', '\u00a0\t '])('keeps a blank story edit open until corrected (%j)', async (blank: string) => {
    render(<JournalDetailScreen />);
    fireEvent.click(screen.getByTestId(TID.Button.EditDream));
    const story = screen.getByTestId(TID.Input.DreamTranscript);
    const save = screen.getByTestId(TID.Button.SaveDreamEdit);
    fireEvent.change(screen.getByTestId(TID.Input.DreamTitle), { target: { value: 'Harbour' } });
    fireEvent.change(story, { target: { value: blank } });
    expect(screen.getByText('journal.detail.story_required').getAttribute('role')).toBe('alert');
    expect(save.hasAttribute('disabled')).toBe(true);
    fireEvent.click(save);
    expect(mockUpdateDream).not.toHaveBeenCalled();
    expect(screen.getByTestId(TID.Input.DreamTranscript)).toBe(story);

    const correction = '  The lighthouse  ';
    fireEvent.change(story, { target: { value: correction } });
    expect(screen.queryByText('journal.detail.story_required')).toBeNull();
    expect(save.hasAttribute('disabled')).toBe(false);
    await act(async () => { fireEvent.click(save); });
    expect(mockUpdateDream).toHaveBeenCalledTimes(1);
    expect(mockUpdateDream).toHaveBeenCalledWith(expect.objectContaining({ title: 'Harbour', transcript: correction }));
  });

  it('still allows a title change for an older entry without a story', async () => {
    mockDreams = [buildDream({ transcript: '' })];
    render(<JournalDetailScreen />);
    fireEvent.click(screen.getByTestId(TID.Button.EditDream));
    fireEvent.change(screen.getByTestId(TID.Input.DreamTitle), { target: { value: 'Harbour' } });
    expect(screen.queryByText('journal.detail.story_required')).toBeNull();
    await act(async () => { fireEvent.click(screen.getByTestId(TID.Button.SaveDreamEdit)); });
    expect(mockUpdateDream).toHaveBeenCalledWith(expect.objectContaining({ title: 'Harbour', transcript: '' }));
  });

  it('saves the name and the story together in one write', async () => {
    render(<JournalDetailScreen />);
    fireEvent.click(screen.getByTestId(TID.Button.EditDream));
    fireEvent.change(screen.getByTestId(TID.Input.DreamTitle), { target: { value: 'A new name' } });
    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), { target: { value: 'A new story' } });
    await act(async () => { fireEvent.click(screen.getByTestId(TID.Button.SaveDreamEdit)); });
    expect(mockUpdateDream).toHaveBeenCalledTimes(1);
    expect(mockUpdateDream).toHaveBeenCalledWith(expect.objectContaining({ title: 'A new name', transcript: 'A new story' }));
    expect(screen.queryByTestId(TID.Component.DreamEditor)).toBeNull();
  });

  it('says it is saving, takes one press, and gives the editor back with its text after a failure', async () => {
    const { Alert } = jest.requireMock('react-native') as { Alert: { alert: jest.Mock } };
    Alert.alert.mockClear();
    let fail!: (error: Error) => void;
    mockUpdateDream.mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject; }));
    render(<JournalDetailScreen />);
    fireEvent.click(screen.getByTestId(TID.Button.EditDream));
    const story = () => screen.getByTestId(TID.Input.DreamTranscript) as HTMLInputElement;
    const save = () => screen.getByTestId(TID.Button.SaveDreamEdit) as HTMLButtonElement;
    const cancel = () => screen.getByTestId(TID.Button.CancelDreamEdit) as HTMLButtonElement;
    fireEvent.change(story(), { target: { value: 'A new story' } });

    fireEvent.click(save());
    fireEvent.click(save());
    expect(save().textContent).toBe('notes.saving');
    expect([save().disabled, cancel().disabled]).toEqual([true, true]);
    expect([story().readOnly, (screen.getByTestId(TID.Input.DreamTitle) as HTMLInputElement).readOnly]).toEqual([true, true]);
    expect((screen.getByTestId('btn.dreamDetail.type') as HTMLButtonElement).disabled).toBe(true);
    expect(mockUpdateDream).toHaveBeenCalledTimes(1);

    await act(async () => { fail(new Error('Network request failed')); });
    expect(Alert.alert).toHaveBeenCalledTimes(1);
    expect(save().textContent).toBe('journal.detail.save_edit');
    expect([save().disabled, cancel().disabled, story().readOnly]).toEqual([false, false, false]);
    expect(story().value).toBe('A new story');

    await act(async () => { fireEvent.click(save()); });
    expect(mockUpdateDream).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId(TID.Component.DreamEditor)).toBeNull();
  });

  it('stops the story at the maximum length, and lets an older longer story shrink without growing', () => {
    const view = render(<JournalDetailScreen />);
    fireEvent.click(screen.getByTestId(TID.Button.EditDream));
    expect(screen.getByTestId(TID.Input.DreamTranscript).getAttribute('maxlength')).toBe('20000');
    expect(screen.queryByTestId('dream-length-counter')).toBeNull();
    view.unmount();

    mockDreams = [buildDream({ transcript: 'r'.repeat(25000) })];
    render(<JournalDetailScreen />);
    fireEvent.click(screen.getByTestId(TID.Button.EditDream));
    expect(screen.getByTestId(TID.Input.DreamTranscript).getAttribute('maxlength')).toBe('25000');
    expect(screen.getByTestId('dream-length-counter')).toBeTruthy();
  });

  it('keeps a story the server would refuse in the editor and says to shorten it', async () => {
    const { Alert } = jest.requireMock('react-native') as { Alert: { alert: jest.Mock } };
    Alert.alert.mockClear();
    // Not synced yet: the server has no longer story to allow.
    mockDreams = [buildDream({ transcript: 'r'.repeat(25000) })];
    const view = render(<JournalDetailScreen />);
    fireEvent.click(screen.getByTestId(TID.Button.EditDream));
    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), { target: { value: 'r'.repeat(24000) } });
    await act(async () => { fireEvent.click(screen.getByTestId(TID.Button.SaveDreamEdit)); });
    expect(Alert.alert).toHaveBeenCalledWith('recording.alert.too_long.title', 'recording.alert.too_long.message');
    expect(mockUpdateDream).not.toHaveBeenCalled();
    expect(screen.getByTestId(TID.Input.DreamTranscript)).toBeTruthy();
    view.unmount();

    // Stored before the limit: it may shrink and keep a length over the maximum.
    Alert.alert.mockClear();
    mockDreams = [buildDream({ remoteId: 7, transcript: 'r'.repeat(25000) })];
    render(<JournalDetailScreen />);
    fireEvent.click(screen.getByTestId(TID.Button.EditDream));
    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), { target: { value: 'r'.repeat(24000) } });
    await act(async () => { fireEvent.click(screen.getByTestId(TID.Button.SaveDreamEdit)); });
    expect(Alert.alert).not.toHaveBeenCalled();
    expect(mockUpdateDream).toHaveBeenCalledWith(expect.objectContaining({ transcript: 'r'.repeat(24000) }));
  });

  it('keeps edit and delete together in reading mode and shows cancel and save while editing', async () => {
    render(<JournalDetailScreen />);
    const edit = screen.getByTestId(TID.Button.EditDream);
    expect(edit.parentElement).toBe(screen.getByTestId(TID.Button.DreamDelete).parentElement);

    await act(async () => { fireEvent.click(edit); });
    expect(screen.queryByTestId(TID.Button.EditDream)).toBeNull();
    expect(screen.queryByTestId(TID.Button.DreamDelete)).toBeNull();
    fireEvent.click(screen.getByTestId(TID.Button.CancelDreamEdit));
    expect(screen.getByTestId(TID.Button.DreamDelete)).toBeTruthy();
  });

  it('opens the editor once after a dream selected for editing finishes loading', async () => {
    mockSearchParams = { id: '42', edit: '1' };
    mockDreams = [];
    const view = render(<JournalDetailScreen />);
    mockDreams = [buildDream()];
    view.rerender(<JournalDetailScreen />);

    const title = await screen.findByTestId(TID.Input.DreamTitle);
    expect(screen.getByTestId(TID.Component.MetadataCard).contains(title)).toBe(true);
    const story = screen.getByTestId(TID.Input.DreamTranscript);
    expect(screen.getByTestId(TID.Component.TranscriptCard).contains(story)).toBe(true);
    fireEvent.click(screen.getByTestId(TID.Button.CancelDreamEdit));
    expect(mockSetParams).toHaveBeenCalledWith({ edit: undefined });
    expect(screen.queryByTestId(TID.Input.DreamTitle)).toBeNull();
    expect(mockUpdateDream).not.toHaveBeenCalled();
  });

  it('makes unknown analysis access explicit before the click', () => {
    mockQuotaUsage = undefined;
    render(<JournalDetailScreen />);
    expect(screen.getByTestId(TID.Button.DreamDetailPrimaryCta).textContent).toContain('journal.detail.check_analysis');
    expect(mockAnalyzeDream).not.toHaveBeenCalled();
  });

  it('shows exhausted credits without claiming the dream is lost', () => {
    mockQuotaUsage = { analysis: { used: 3, limit: 3, remaining: 0 } };
    render(<JournalDetailScreen />);
    expect(screen.getByTestId(TID.Text.DreamDetailQuotaHint).textContent).toBe('journal.detail.quota_hint.empty');
    expect(screen.getByTestId(TID.Button.DreamDetailPrimaryCta).textContent).toContain('journal.detail.analysis_options');
  });

  it('announces the save when the mounted detail has saved=1, the seal itself showing it', () => {
    render(<JournalDetailScreen />);

    expect(mockAnnounceForAccessibility).toHaveBeenCalledWith('recording.save.confirmation');
    expect(screen.queryByTestId(TID.Text.RecordingSaveConfirmation)).toBeNull();
    expect(mockSetParams).toHaveBeenCalledWith({ saved: undefined });
  });

  it('does not show the confirmation without saved=1', () => {
    mockSearchParams = { id: '42' };
    render(<JournalDetailScreen />);

    expect(screen.queryByTestId(TID.Text.RecordingSaveConfirmation)).toBeNull();
  });

  it('keeps the recall offer once saved=1 is cleared from the route', () => {
    const view = render(<JournalDetailScreen />);
    expect(screen.getByTestId(TID.Component.DreamRecallOffer)).toBeTruthy();

    mockSearchParams = { id: '42' };
    view.rerender(<JournalDetailScreen />);
    expect(screen.getByTestId(TID.Component.DreamRecallOffer)).toBeTruthy();
  });

  it('prioritizes the requested recall assistant once while preserving the saved dream', () => {
    mockSearchParams = { id: '42', saved: '1', recall: '1' };
    render(<JournalDetailScreen />);
    const recall = screen.getByTestId(TID.Component.DreamRecallOffer);
    expect(recall.getAttribute('data-start-requested')).toBe('true');
    expect(screen.getAllByTestId(TID.Component.DreamRecallOffer)).toHaveLength(1);
    const transcript = screen.getByTestId(TID.Component.TranscriptCard);
    expect(recall.compareDocumentPosition(transcript) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('keeps analysis as the unique primary CTA alongside the optional recall offer', () => {
    render(<JournalDetailScreen />);

    const analysis = screen.getByTestId(TID.Button.DreamDetailPrimaryCta);
    const recall = screen.getByTestId(TID.Component.DreamRecallOffer);
    expect(screen.getAllByTestId(TID.Button.DreamDetailPrimaryCta)).toHaveLength(1);
    expect(analysis).toBeTruthy();
    expect(recall).toBeTruthy();
    expect(screen.getByTestId(TID.Button.DreamRecallStart)).toBeTruthy();
  });

  // A few frames between the store dropping the dream and router.replace landing: no
  // journey sees them reliably, and the page under the turner remounts in between.
  it('never shows the not-found page while its own dream is being deleted', async () => {
    mockSearchParams = { id: '42' };
    const replace = require('expo-router').router.replace;
    replace.mockClear();
    let settleDelete!: () => void;
    mockDeleteDream.mockImplementationOnce(() => new Promise<void>((resolve) => { settleDelete = resolve; }));
    const view = render(<JournalDetailScreen />);

    fireEvent.click(screen.getByTestId(TID.Button.DreamDelete));
    fireEvent.click(screen.getByText('Confirm delete'));
    mockDreams = [];
    view.rerender(<JournalDetailScreen />);
    expect(screen.queryByText('journal.detail.not_found.title')).toBeNull();

    await act(async () => { settleDelete(); });
    expect(replace).toHaveBeenCalledWith('/(tabs)/journal');
    expect(screen.queryByText('journal.detail.not_found.title')).toBeNull();
  });

  it('does not leave a blank page when a deletion fails after its dream has left', async () => {
    mockSearchParams = { id: '42' };
    const alert = require('react-native').Alert.alert;
    alert.mockClear();
    let failDelete!: (error: Error) => void;
    mockDeleteDream.mockImplementationOnce(() => new Promise<void>((_resolve, reject) => { failDelete = reject; }));
    const view = render(<JournalDetailScreen />);

    fireEvent.click(screen.getByTestId(TID.Button.DreamDelete));
    fireEvent.click(screen.getByText('Confirm delete'));
    mockDreams = [];
    view.rerender(<JournalDetailScreen />);
    await act(async () => { failDelete(new Error('write failed')); });

    expect(alert).toHaveBeenCalledWith('common.error_title', 'common.unknown_error');
    expect(screen.getByText('journal.detail.not_found.title')).toBeTruthy();
  });

  it('still shows the not-found page for a dream that is not there', () => {
    mockDreams = [];
    render(<JournalDetailScreen />);

    expect(screen.getByText('journal.detail.not_found.title')).toBeTruthy();
  });

  it('exposes delete as a 44 dp button', () => {
    render(<JournalDetailScreen />);

    const deleteButton = screen.getByTestId(TID.Button.DreamDelete);
    expect(deleteButton.getAttribute('role')).toBe('button');
    expect(deleteButton.className).toContain('min-h-[44px]');
    expect(deleteButton.className).toContain('min-w-[44px]');
  });
});

describe('native share card', () => {
  const shareCardButton = () => screen.getByTestId(TID.Button.DreamShareCard);
  beforeEach(() => { mockCompositeLoads = true; mockCompositeEvents.length = 0; mockShareComposite.mockClear(); mockRetryMedia.mockClear(); require('react-native').Share.share.mockClear(); require('react-native').Alert.alert.mockClear(); });
  afterEach(() => { cleanup(); require('react-native').Platform.OS = 'web'; mockMedia = null; });
  it('opens the composer at once, then mounts the card only on share and captures after its image shows', async () => {
    require('react-native').Platform.OS = 'android';
    mockDreams = [buildDream({ imageUrl: 'supabase-storage://dream-images/A/image', isAnalyzed: true, analysisStatus: 'done' })];
    mockMedia = { imageUrl: '', loading: true, error: false, retry: mockRetryMedia };
    mockCompositeLoads = null;
    const { rerender } = render(<JournalDetailScreen />);
    expect((screen.getByTestId(TID.Button.DreamShare) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByTestId(TID.Button.DreamShare));
    expect(screen.getByTestId(TID.Sheet.DreamShare).getAttribute('data-painting-pending')).toBe('true');
    // The illustration is still being signed: a card asking for it waits.
    fireEvent.click(shareCardButton());
    expect(screen.queryByTestId('share-composite')).toBeNull();
    mockMedia = { imageUrl: 'https://signed/image', loading: false, error: false, retry: mockRetryMedia };
    rerender(<JournalDetailScreen />);
    expect(screen.getByTestId(TID.Sheet.DreamShare).getAttribute('data-painting')).toBe('https://signed/image?v=42');
    expect(screen.queryByTestId('share-composite')).toBeNull();
    fireEvent.click(shareCardButton());
    expect(screen.getByTestId('share-composite').getAttribute('data-text')).toBe('quote');
    expect(mockShareImageRef.current).not.toBeNull();
    await act(async () => { mockCompositeEvents[0].load(); });
    expect(mockShareComposite).not.toHaveBeenCalled();
    await act(async () => { mockCompositeEvents[0].display(); });
    expect(mockShareComposite).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('share-composite')).toBeNull();
    expect(screen.queryByTestId(TID.Sheet.DreamShare)).toBeNull();
    expect(require('react-native').Share.share).not.toHaveBeenCalled();
  });
  it('shares the chosen card without the illustration at once, even while it is still being signed', async () => {
    require('react-native').Platform.OS = 'android';
    mockDreams = [buildDream({ imageUrl: 'supabase-storage://dream-images/A/image', isAnalyzed: true, analysisStatus: 'done' })];
    mockMedia = { imageUrl: '', loading: true, error: false, retry: mockRetryMedia };
    render(<JournalDetailScreen />);
    fireEvent.click(screen.getByTestId(TID.Button.DreamShare));
    await act(async () => { fireEvent.click(screen.getByText('Share my story without the illustration')); });
    expect(mockCompositeEvents).toHaveLength(0);
    expect(mockShareComposite).toHaveBeenCalledTimes(1);
    expect(require('react-native').Alert.alert).not.toHaveBeenCalled();
    expect(screen.queryByTestId(TID.Sheet.DreamShare)).toBeNull();
  });
  it('cancels the share when the dreamer leaves while the card is still being drawn', async () => {
    require('react-native').Platform.OS = 'android';
    mockDreams = [buildDream({ imageUrl: 'https://cdn/image', isAnalyzed: true, analysisStatus: 'done' })];
    mockMedia = { imageUrl: 'https://cdn/image', loading: false, error: false, retry: mockRetryMedia };
    mockCompositeLoads = null;
    render(<JournalDetailScreen />);
    fireEvent.click(screen.getByTestId(TID.Button.DreamShare));
    fireEvent.click(shareCardButton());
    expect(screen.getByTestId('share-composite')).toBeTruthy();
    expect(screen.getByTestId(TID.Sheet.DreamShare).getAttribute('data-capturing')).toBe('false');
    await act(async () => { fireEvent.click(screen.getByText('Close the composer')); });
    expect(screen.queryByTestId(TID.Sheet.DreamShare)).toBeNull();
    expect(screen.queryByTestId('share-composite')).toBeNull();
    await act(async () => { mockCompositeEvents[0].report(mockCompositeEvents[0].source, true); });
    expect(mockShareComposite).not.toHaveBeenCalled();
    expect(require('react-native').Alert.alert).not.toHaveBeenCalled();
    expect((screen.getByTestId(TID.Button.DreamShare) as HTMLButtonElement).disabled).toBe(false);
  });
  it('mounts only the requested sheet, keeps it for dismissal and reopens with current media', () => {
    require('react-native').Platform.OS = 'android';
    mockDreams = [buildDream({ imageUrl: 'https://cdn/image', isAnalyzed: true, analysisStatus: 'done' })];
    mockMedia = { imageUrl: 'https://cdn/image', loading: false, error: false, retry: mockRetryMedia };
    const { rerender } = render(<JournalDetailScreen />);
    expect([...mockMountedSheets]).toEqual([]);
    fireEvent.click(screen.getByTestId(TID.Button.DreamShare));
    expect([...mockMountedSheets]).toEqual(['share']);
    expect(screen.getByTestId(TID.Sheet.DreamShare).getAttribute('data-painting')).toBe('https://cdn/image?v=42');
    fireEvent.click(screen.getByText('Close the composer'));
    expect(screen.queryByTestId(TID.Sheet.DreamShare)).toBeNull();
    expect([...mockMountedSheets]).toEqual(['share']);
    expect(screen.queryByTestId('share-composite')).toBeNull();
    expect(mockShareComposite).not.toHaveBeenCalled();
    mockMedia = { ...mockMedia, imageUrl: 'https://cdn/replacement' };
    rerender(<JournalDetailScreen />);
    fireEvent.click(screen.getByTestId(TID.Button.DreamShare));
    expect(screen.getByTestId(TID.Sheet.DreamShare).getAttribute('data-painting')).toBe('https://cdn/replacement?v=42');
    expect(mockShareComposite).not.toHaveBeenCalled();
  });
  // An illustration that cannot be shown no longer blocks sharing: the card goes without it
  // (a dream whose painting failed to load could never be shared before).
  it('shares the card without the illustration it could not show, and ignores old callbacks', async () => {
    require('react-native').Platform.OS = 'android';
    mockDreams = [buildDream({ imageUrl: 'https://cdn/image', isAnalyzed: true, analysisStatus: 'done' })];
    mockMedia = { imageUrl: 'https://cdn/image', loading: false, error: false, retry: mockRetryMedia };
    mockCompositeLoads = false;
    render(<JournalDetailScreen />);
    expect(screen.queryByTestId('share-composite')).toBeNull();
    fireEvent.click(screen.getByTestId(TID.Button.DreamShare));
    await act(async () => { fireEvent.click(shareCardButton()); });
    expect(mockShareComposite).toHaveBeenCalledTimes(1);
    expect(require('react-native').Alert.alert).not.toHaveBeenCalled();
    expect(screen.queryByTestId('share-composite')).toBeNull();
    expect((screen.getByTestId(TID.Button.DreamShare) as HTMLButtonElement).disabled).toBe(false);
    mockCompositeLoads = null;
    fireEvent.click(screen.getByTestId(TID.Button.DreamShare));
    fireEvent.click(shareCardButton());
    expect(mockCompositeEvents).toHaveLength(2);
    await act(async () => { mockCompositeEvents[0].report(mockCompositeEvents[0].source, true); });
    expect(mockShareComposite).toHaveBeenCalledTimes(1);
    await act(async () => { mockCompositeEvents[1].report(mockCompositeEvents[1].source, true); });
    expect(mockShareComposite).toHaveBeenCalledTimes(2);
    expect(require('react-native').Share.share).not.toHaveBeenCalled();
  });
  it('ignores an image callback after the resolved source changes', async () => {
    require('react-native').Platform.OS = 'android';
    mockDreams = [buildDream({ imageUrl: 'https://cdn/image', isAnalyzed: true, analysisStatus: 'done' })];
    mockMedia = { imageUrl: 'https://signed/old', loading: false, error: false, retry: mockRetryMedia };
    mockCompositeLoads = null;
    const { rerender } = render(<JournalDetailScreen />);
    fireEvent.click(screen.getByTestId(TID.Button.DreamShare));
    fireEvent.click(shareCardButton());
    expect(mockCompositeEvents[0].source).toBe('https://signed/old?v=42');
    await act(async () => {
      mockMedia = { imageUrl: 'https://signed/new', loading: false, error: false, retry: mockRetryMedia };
      rerender(<JournalDetailScreen />);
    });
    await act(async () => { mockCompositeEvents[0].report(mockCompositeEvents[0].source, true); });
    expect(mockShareComposite).not.toHaveBeenCalled();
    expect(require('react-native').Alert.alert).not.toHaveBeenCalled();
    expect(screen.queryByTestId('share-composite')).toBeNull();
    fireEvent.click(shareCardButton());
    expect(mockCompositeEvents[1].source).toBe('https://signed/new?v=42');
    await act(async () => { mockCompositeEvents[1].report(mockCompositeEvents[1].source, true); });
    expect(mockShareComposite).toHaveBeenCalledTimes(1);
  });
  it('shares the card without an illustration that cannot be had, never silently as text', async () => {
    require('react-native').Platform.OS = 'android';
    mockDreams = [buildDream({ imageUrl: 'supabase-storage://dream-images/A/image', isAnalyzed: true, analysisStatus: 'done' })];
    mockMedia = { imageUrl: '', loading: false, error: true, retry: mockRetryMedia };
    render(<JournalDetailScreen />);
    fireEvent.click(screen.getByTestId(TID.Button.DreamShare));
    await act(async () => { fireEvent.click(shareCardButton()); });
    expect(mockShareComposite).toHaveBeenCalledTimes(1);
    expect(require('react-native').Alert.alert).not.toHaveBeenCalled();
    expect(require('react-native').Share.share).not.toHaveBeenCalled();
  });
  it('shares a card, not text, for a dream that was never illustrated', async () => {
    require('react-native').Platform.OS = 'android';
    mockDreams = [buildDream({ isAnalyzed: true, analysisStatus: 'done' })];
    mockMedia = { imageUrl: '', loading: false, error: false, retry: mockRetryMedia };
    render(<JournalDetailScreen />);
    fireEvent.click(screen.getByTestId(TID.Button.DreamShare));
    expect(screen.getByTestId(TID.Sheet.DreamShare).getAttribute('data-painting')).toBe('');
    await act(async () => { fireEvent.click(shareCardButton()); });
    expect(mockShareComposite).toHaveBeenCalledTimes(1);
    expect(require('react-native').Share.share).not.toHaveBeenCalled();
  });
  it('opens the composer from a journal card share request', () => {
    require('react-native').Platform.OS = 'android';
    mockSetParams.mockClear();
    mockDreams = [buildDream({ isAnalyzed: true, analysisStatus: 'done' })];
    mockSearchParams = { id: '42', share: '1' };
    try {
      render(<JournalDetailScreen />);
      expect(screen.getByTestId(TID.Sheet.DreamShare)).toBeTruthy();
      expect(mockSetParams).toHaveBeenCalledWith({ share: undefined });
      expect(mockShareComposite).not.toHaveBeenCalled();
    } finally { mockSearchParams = { id: '42', saved: '1' }; }
  });
  it('neither opens the composer nor mounts the card for web sharing', () => {
    require('react-native').Platform.OS = 'web';
    mockDreams = [buildDream({ imageUrl: 'https://cdn/image', isAnalyzed: true, analysisStatus: 'done' })];
    mockMedia = { imageUrl: 'https://cdn/image', loading: false, error: false, retry: mockRetryMedia };
    render(<JournalDetailScreen />);
    fireEvent.click(screen.getByTestId(TID.Button.DreamShare));
    expect(screen.queryByTestId(TID.Sheet.DreamShare)).toBeNull();
    expect(screen.queryByTestId('share-composite')).toBeNull();
  });
});

describe('asking for a review on leaving the journal', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.mocked(requestStoreReviewIfDue).mockClear();
    require('react-native').Platform.OS = 'android';
    mockSearchParams = { id: '42' };
    mockDreams = [buildDream(), buildDream({ id: 43, clientRequestId: 'second' }),
      buildDream({ id: 86400042, clientRequestId: 'another-night' }),
      buildDream({ id: 172800042, clientRequestId: 'memory', memory: { origin: 'remembered' } })];
  });
  afterEach(() => {
    cleanup();
    jest.useRealTimers();
    require('react-native').Platform.OS = 'web';
    mockSearchParams = { id: '42' };
  });

  it('counts distinct recorded nights after a reread, once on exit even across page turns', () => {
    const view = render(<JournalDetailScreen />);
    act(() => { jest.advanceTimersByTime(8100); });
    mockSearchParams = { id: '43' };
    view.rerender(<JournalDetailScreen />);
    expect(requestStoreReviewIfDue).not.toHaveBeenCalled();
    view.unmount();
    expect(requestStoreReviewIfDue).toHaveBeenCalledTimes(1);
    expect(requestStoreReviewIfDue).toHaveBeenCalledWith({ kind: 'journal_read', nights: 2, readAnalysis: false });
  });

  it.each([{ saved: '1' }, { edit: '1' }, { share: '1' }])('skips action arrivals such as %o', (params: Partial<typeof mockSearchParams>) => {
    mockSearchParams = { id: '42', ...params };
    const view = render(<JournalDetailScreen />);
    act(() => { jest.advanceTimersByTime(8100); });
    view.unmount();
    expect(requestStoreReviewIfDue).not.toHaveBeenCalled();
  });

  it('skips quick visits', () => {
    const view = render(<JournalDetailScreen />);
    view.unmount();
    expect(requestStoreReviewIfDue).not.toHaveBeenCalled();
  });

  it('does not count the time spent outside the app', () => {
    const view = render(<JournalDetailScreen />);
    const { AppState } = require('react-native');
    const change = AppState.addEventListener.mock.calls.at(-1)[1];
    act(() => { change('background'); jest.advanceTimersByTime(9000); change('active'); });
    view.unmount();
    expect(requestStoreReviewIfDue).not.toHaveBeenCalled();
  });
});

// A generated painting is one file for its journal card and its page. The page then has nothing
// to download, but still decodes it at its own size: what it opens on must stay beneath.
describe('a painting stored once', () => {
  const entry = 'painting|7';
  const signed = 'https://signed/painting';
  const pictures = () => mockImages.map(({ source }) => source);
  beforeEach(() => {
    mockImages = [];
    mockRetryMedia.mockClear();
    mockSearchParams = { id: '42' };
    mockDreams = [buildDream({ imageUrl: 'supabase-storage://dream-images/A/painting', thumbnailUrl: 'supabase-storage://dream-images/A/painting',
      imageUpdatedAt: 7, isAnalyzed: true, analysisStatus: 'done' })];
    mockMedia = { accessScope: null, imageUrl: signed, thumbnailUrl: signed, imageCacheKey: entry, thumbnailCacheKey: entry,
      loading: false, error: false, retry: mockRetryMedia };
  });
  afterEach(() => { cleanup(); require('react-native').Platform.OS = 'web'; mockMedia = null; });

  it('keeps the card\'s painting beneath the original before and after it is displayed', () => {
    render(<JournalDetailScreen />);
    const source = { uri: `${signed}?v=7`, cacheKey: entry };
    expect(pictures()).toEqual([source, source]);
    const [beneath, original] = mockImages;
    // Only the original says that the cover is shown.
    expect(beneath.onDisplay).toBeUndefined();
    expect(beneath.transition).toBe(0);
    act(() => original.onDisplay());
    expect(pictures()).toEqual([source, source]);
  });

  it('gives the share card the same entry', () => {
    require('react-native').Platform.OS = 'android';
    render(<JournalDetailScreen />);
    fireEvent.click(screen.getByTestId(TID.Button.DreamShare));
    const sheet = screen.getByTestId(TID.Sheet.DreamShare);
    expect(sheet.getAttribute('data-painting')).toBe(`${signed}?v=7`);
    expect(sheet.getAttribute('data-painting-entry')).toBe(entry);
  });

  it('reads the file on Android without saving it again or fading it in, and asks for it anew if it is damaged', () => {
    mockMedia = { ...mockMedia, imageUrl: 'file:///cache/painting', thumbnailUrl: 'file:///cache/painting' };
    render(<JournalDetailScreen />);
    const [beneath, original] = mockImages;
    expect([beneath.cachePolicy, original.cachePolicy]).toEqual(['memory', 'memory']);
    expect(original.transition).toMatchObject({ duration: 0 });
    act(() => original.onError());
    fireEvent.click(within(screen.getByTestId('journal.detail.image.unavailable')).getByRole('button'));
    expect(mockRetryMedia).toHaveBeenCalledTimes(1);
  });
});

describe('stable dream route identity', () => {
  afterEach(() => { cleanup(); mockSearchParams = { id: '42' }; });
  it.each([17, 2501])('opens and favorites remote dream %i among identical timestamps', (remoteId: number) => {
    mockMedia = null;
    mockQuotaUsage = { analysis: { used: 0, limit: 3, remaining: 3 } };
    mockUpdateDream.mockClear();
    mockRetryDreamSync.mockReset();
    mockToggleFavorite.mockClear();
    mockDreams = [buildDream({ remoteId: 17, clientRequestId: 'request-17', title: 'Seventeen' }), buildDream({ remoteId: 2501, clientRequestId: 'request-2501', title: 'Last dream' })];
    mockSearchParams = { id: '42', remoteId: String(remoteId) };
    render(<JournalDetailScreen />);
    const selected = mockDreams.find(dream => dream.remoteId === remoteId)!;
    expect(screen.getAllByText(selected.title).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByTestId(TID.Button.DreamFavorite));
    expect(mockToggleFavorite).toHaveBeenCalledWith(selected);
  });
  // A real capture cannot reliably produce timestamp collisions; isolate the route
  // boundary so equal-date sync records cannot navigate back to the same dream.
  it('turns to the other equal-date record and never offers itself as a neighbour', () => {
    mockSetParams.mockClear();
    mockDreams = [buildDream({ remoteId: 17, clientRequestId: 'request-17' }),
      buildDream({ remoteId: 2501, clientRequestId: 'request-2501' })];
    mockSearchParams = { id: '42', remoteId: '2501' };
    render(<JournalDetailScreen />);
    const turns = screen.queryAllByTestId(/^test\.page\.(newer|older)$/);
    expect(turns).toHaveLength(1);
    fireEvent.click(turns[0]);
    expect(mockSetParams).toHaveBeenCalledWith(expect.objectContaining({
      id: '42', remoteId: '17', clientRequestId: 'request-17',
    }));
  });
  it('does not pick the first dream for an ambiguous legacy date-only route', () => {
    mockDreams = [buildDream({ remoteId: 17 }), buildDream({ remoteId: 2501 })];
    mockSearchParams = { id: '42' };
    render(<JournalDetailScreen />);
    expect(screen.queryByTestId(TID.Button.DreamFavorite)).toBeNull();
  });
});

it('keeps the recall draft key when another page adds or removes an equal-date dream', () => {
  mockMedia = null;
  const selected = buildDream({ remoteId: 17, clientRequestId: 'request-17' });
  mockDreams = [selected];
  mockSearchParams = { id: '42', remoteId: '17', saved: '1' };
  const { rerender, unmount } = render(<JournalDetailScreen />);
  const key = () => screen.getByTestId(TID.Component.DreamRecallOffer).getAttribute('data-dream-id');
  expect(key()).toBe('user-1:client:request-17');
  mockDreams = [selected, buildDream({ remoteId: 2501, clientRequestId: 'request-2501' })];
  rerender(<JournalDetailScreen />);
  expect(key()).toBe('user-1:client:request-17');
  mockDreams = [selected];
  rerender(<JournalDetailScreen />);
  expect(key()).toBe('user-1:client:request-17');
  unmount();
  mockSearchParams = { id: '42' };
});

it('renders a sparse unclassified reflection without empty insight sections', () => {
  mockDreams = [buildDream({
    interpretation: 'Votre récit décrit une porte.',
    dreamType: 'Unknown',
    isAnalyzed: true,
    analysisStatus: 'done',
    symbols: [],
    emotions: [],
    reflectionQuestions: [],
  })];
  render(<JournalDetailScreen />);
  expect(screen.getByText('Votre récit décrit une porte.')).toBeTruthy();
  expect(screen.queryByText('journal.detail.symbols_header')).toBeNull();
  expect(screen.queryByText('journal.detail.emotions_header')).toBeNull();
});

// An invisible preview's performance marker has no visual E2E assertion; retain
// this isolated counterexample so latency evidence describes only live content.
it('does not report a decorative analysis as committed but reports the live reading', () => {
  const { DecorativeCopy } = require('@/apps/dreamer/features/journal/ui/DecorativeCopy');
  const { DreamAnalysisContent } = require('@/apps/dreamer/features/journal/ui/DreamAnalysisContent');
  const dream = buildDream({ analysisRequestId: 'reading-42', isAnalyzed: true,
    analysisStatus: 'done', interpretation: 'A quiet city.' });
  mockMarkPerformance.mockClear();
  const view = render(<DecorativeCopy><DreamAnalysisContent dream={dream} pending={false} /></DecorativeCopy>);
  expect(mockMarkPerformance).not.toHaveBeenCalledWith('analysis.text_committed', expect.anything());
  view.rerender(<DreamAnalysisContent dream={dream} pending={false} />);
  expect(mockMarkPerformance).toHaveBeenCalledWith('analysis.text_committed', { trace: 1, reveal_delay_ms: 0 });
  cleanup();
});

it('opens an editable answer from the live reading with only the invitation index in the link', () => {
  const { DecorativeCopy } = require('@/apps/dreamer/features/journal/ui/DecorativeCopy');
  const { DreamAnalysisContent } = require('@/apps/dreamer/features/journal/ui/DreamAnalysisContent');
  const { router } = require('expo-router');
  const dream = buildDream({ id: 123, remoteId: 456, clientRequestId: 'reflected', isAnalyzed: true,
    analysisStatus: 'done', reflectionQuestions: ['What did you see?', 'What stayed with you?'] });
  router.push.mockClear();
  const view = render(<DecorativeCopy><DreamAnalysisContent dream={dream} pending={false} /></DecorativeCopy>);
  expect(screen.queryByTestId('btn.dreamDetail.reflect.1')).toBeNull();
  view.rerender(<DreamAnalysisContent dream={dream} pending={false} />);
  fireEvent.click(screen.getByTestId('btn.dreamDetail.reflect.1'));
  expect(router.push).toHaveBeenCalledTimes(1);
  expect(router.push).toHaveBeenCalledWith({ pathname: '/dream-chat/[id]',
    params: { id: '123', remoteId: '456', clientRequestId: 'reflected', mode: 'reflection-1' } });
  cleanup();
});

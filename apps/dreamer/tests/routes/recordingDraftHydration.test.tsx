/* @jest-environment jsdom */
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { TID } from '@/shared/platform/testIDs';

// Decorative artwork; expo-image needs a native view the test runtime does not provide.
jest.mock('@/apps/dreamer/core/ui/NightSkyBand', () => ({ NightSkyBand: () => null }));
// The seal's legend asks whether its face has loaded; expo-font needs native assets the test runtime lacks.
jest.mock('expo-font', () => ({ isLoaded: () => true }));
// The capture conversation keeps its last question in AsyncStorage; the native module is absent here.
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

let mockHydrated = false;
let mockRestore: (value: string) => void;
let mockPartial: (value: string) => void;
const mockNoteInput = jest.fn((_value: string) => mockHydrated);
const mockClear = jest.fn();
const mockRetryHydration = jest.fn();
const mockStart = jest.fn(async () => ({ success: true }));
const mockAddDream = jest.fn(async (dream: object) => ({ ...dream, id: 42 }));
const mockBack = jest.fn();
const mockRecordingRef = { current: false };

jest.mock('@/shared/auth/AuthContext', () => ({ useAuth: () => ({ user: null }) }));
jest.mock('@/apps/dreamer/features/quota/useQuota', () => ({ useQuota: () => ({ tier: 'guest', loading: false }) }));
jest.mock('@/apps/dreamer/features/quota/providers/GuestDreamCounter', () => ({
  getGuestRecordedDreamCount: jest.fn(async () => 0),
  subscribeGuestDreamRecordingCount: jest.fn(() => () => undefined),
}));

jest.mock('react-native', () => {
  const React = require('react');
  const Box = React.forwardRef(({ children, testID, accessibilityState }: any, ref: any) => (
    <div ref={ref} data-testid={testID} aria-busy={accessibilityState?.busy}>{children}</div>
  ));
  const Input = React.forwardRef(({ value, onChangeText, editable, testID }: any, ref: any) => (
    <textarea ref={ref} value={value} disabled={!editable} data-testid={testID}
      onChange={(event) => onChangeText(event.target.value)} />
  ));
  Box.displayName = 'MockNativeContainer';
  Input.displayName = 'MockNativeTextInput';
  return {
    Platform: { OS: 'web', select: (values: any) => values.web ?? values.default },
    StyleSheet: { create: (styles: any) => styles, flatten: (style: any) => style, absoluteFill: {} },
    // Render the native modal's children here; browser E2E covers its focus trap.
    Modal: ({ visible, children }: { visible?: boolean; children?: React.ReactNode }) =>
      visible ? <div role="dialog">{children}</div> : null,
    AccessibilityInfo: { setAccessibilityFocus: jest.fn() },
    findNodeHandle: () => 1,
    Alert: { alert: jest.fn() },
    AppState: { addEventListener: () => ({ remove: jest.fn() }) },
    Keyboard: { isVisible: () => false, addListener: () => ({ remove: jest.fn() }), dismiss: jest.fn() },
    Text: ({ children }: any) => <span>{children}</span>,
    View: Box,
    ScrollView: Box,
    // The save seal's journal and pen are decorative art; this journey only needs it to render.
    Image: () => null,
    KeyboardAvoidingView: Box,
    TextInput: Input,
    ActivityIndicator: () => <span role="progressbar" />,
    Pressable: ({ children, onPress, disabled, testID, accessibilityLabel }: any) => (
      <button type="button" onClick={onPress} disabled={disabled} data-testid={testID}
        aria-label={accessibilityLabel}>
        {typeof children === 'function' ? children({ pressed: false }) : children}
      </button>
    ),
    useWindowDimensions: () => ({ width: 1024, height: 844, scale: 1, fontScale: 1 }),
  };
});
// The rail of a tablet on its side has its own test.
jest.mock('@/apps/dreamer/core/navigation/NavigationRail', () => ({ withNavigationRail: (Screen: unknown) => Screen }));
jest.mock('expo-router', () => ({
  router: { canGoBack: () => true, back: mockBack, replace: jest.fn(), setParams: jest.fn() },
  useLocalSearchParams: () => ({ mode: 'text' }),
  useFocusEffect: () => {},
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/apps/dreamer/features/capture/draft/useRecordingDraftPersistence', () => ({
  useRecordingDraftPersistence: ({ onRestore }: { onRestore: (value: string) => void }) => {
    mockRestore = onRestore;
    return { isHydrated: mockHydrated, hydrationStatus: mockHydrated ? 'ready' : 'loading',
      retryHydration: mockRetryHydration, noteInput: mockNoteInput,
      flushPending: jest.fn(), persistBeforeExit: async (value: string) => mockNoteInput(value),
      clearAfterSuccessfulSave: mockClear, lastPersistedValue: '' };
  },
}));
jest.mock('@/apps/dreamer/core/speech/useRecordingSession', () => ({
  useRecordingSession: ({ onPartialTranscript }: { onPartialTranscript: (value: string) => void }) => {
    mockPartial = onPartialTranscript;
    return { isRecording: false, isRecordingRef: mockRecordingRef,
      recordingPermissionState: 'unknown', startRecording: mockStart,
      stopRecording: jest.fn(async () => ({ transcript: '' })), forceStopRecording: jest.fn() };
  },
}));
jest.mock('@/apps/dreamer/features/journal/DreamsContext', () => ({
  useDreamsData: () => ({ addDream: mockAddDream, applyDreamCategorization: jest.fn(), dreams: [] }),
  useDreamsActions: () => ({ addDream: mockAddDream, applyDreamCategorization: jest.fn(), dreams: [] }),
}));
jest.mock('@/shared/i18n/LanguageContext', () => ({ useLanguage: () => ({ language: 'fr' }) }));
jest.mock('@/apps/dreamer/features/onboarding/OnboardingContext', () => ({
  useOnboarding: () => ({ scope: 'guest', state: { pendingRecordingIntent: null }, transition: jest.fn() }),
}));
jest.mock('@/shared/design/ThemeContext', () => ({
  useTheme: () => ({ mode: 'dark', shadows: { xl: {} }, colors: {
    backgroundCard: '#221b3b', backgroundDark: '#0b0a12', backgroundSecondary: '#2f274f',
    textPrimary: '#fff', textSecondary: '#ccc', textTertiary: '#aaa', accent: '#6f62b5',
  } }),
}));
jest.mock('@/shared/i18n/useTranslation', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/shared/design/usePrefersReducedMotion', () => ({ usePrefersReducedMotion: () => true }));
jest.mock('@/apps/dreamer/core/ui/moti', () => ({ MotiView: ({ children }: { children?: React.ReactNode }) => <div>{children}</div> }));
jest.mock('@/shared/platform/env', () => ({ isMockModeEnabled: () => false, isPerformanceTracingEnabled: () => false }));
jest.mock('@/shared/analytics/analytics', () => ({
  trackProductEvent: jest.fn(async () => {}), getRecordingDurationBucket: () => 'none',
  trackProductAnalyticsCohort: jest.fn(async () => {}),
  getTranscriptLengthBucket: () => 'short',
}));
jest.mock('@/shared/platform/logger', () => ({ createScopedLogger: () => ({ debug: jest.fn(), error: jest.fn(), warn: jest.fn() }) }));
jest.mock('@/apps/dreamer/features/analysis/ai', () => ({ categorizeDream: jest.fn(async () => ({})) }));
jest.mock('@/apps/dreamer/core/lib/aiConsent', () => ({
  hasAiConsent: jest.fn(async () => true),
  requestAiConsent: jest.fn(async () => true),
}));
jest.mock('@/apps/dreamer/features/capture/conversation/api', () => ({
  requestCaptureQuestion: jest.fn(async () => ({ question: 'De quoi te souviens-tu ?', done: false })),
}));
jest.mock('expo-audio', () => ({
  AudioModule: { getRecordingPermissionsAsync: jest.fn(async () => ({ granted: true })) },
  setAudioModeAsync: jest.fn(async () => {}),
}));
jest.mock('@/apps/dreamer/features/capture/ui/ListeningHalo', () => ({
  ListeningHalo: ({ testID }: { testID: string }) => <span data-testid={testID} />,
}));
jest.mock('@/apps/dreamer/core/speech/nativeRecognition', () => ({
  startNativeSpeechSession: jest.fn(),
  supportsCaptureSessionIOS: jest.fn(async () => false),
  resolveDeviceSpeechCapability: jest.fn(async () => ({ tier: 'on_device' })),
  shouldRestartHandsFreeSpeech: () => false,
}));
jest.mock('@/apps/dreamer/core/preferences', () => ({
  getRecordingInputModePreference: jest.fn(async () => 'text'),
  getRecordingVoiceHintCompleted: jest.fn(async () => true),
  saveRecordingInputModePreference: jest.fn(async () => {}),
  saveRecordingVoiceHintCompleted: jest.fn(async () => {}),
}));
jest.mock('@/apps/dreamer/core/navigation/NoctaliaBottomNav', () => ({ NoctaliaBottomNav: () => null }));
jest.mock('@/shared/ui/icon-symbol', () => ({ IconSymbol: () => null }));
jest.mock('@/shared/ui/DreamerBackground', () => ({ DreamerArtworkWindow: () => null, DreamerBackground: () => null }));
jest.mock('@/apps/dreamer/features/capture/ui/RememberedDreamProfileChips', () => ({ RememberedDreamProfileChips: () => null }));
jest.mock('@/apps/dreamer/features/capture/ui/RecordingDraftProgress', () => ({ RecordingDraftProgress: () => null }));
jest.mock('@/apps/dreamer/core/ui/Toast', () => ({ Toast: () => null }));
jest.mock('@/shared/ui/StandardBottomSheet', () => ({
  StandardBottomSheet: ({ visible, actions }: any) => visible ?
    <button data-testid={actions.primaryTestID} onClick={actions.onPrimary}>Confirm</button> : null,
}));
jest.mock('@/apps/dreamer/features/capture/ui/RecordingSheets', () => ({
  DictationOffSheet: () => null,
  MicPermissionRationaleSheet: ({ visible, onContinue }: { visible: boolean; onContinue: () => void }) =>
    visible ? <button data-testid="allow-microphone" onClick={onContinue}>Continue</button> : null,
}));

const { default: RecordingScreen } = require('@/app/recording');
const AsyncStorage = require('@react-native-async-storage/async-storage');

describe('Recording draft hydration boundary', () => {
  beforeEach(() => {
    // A question saved by one test must not reopen in the next.
    void AsyncStorage.clear();
    mockHydrated = false;
    mockRecordingRef.current = false;
    jest.clearAllMocks();
    mockNoteInput.mockImplementation(() => mockHydrated);
  });
  afterEach(cleanup);

  it('keeps the actual capture microphone busy between the iOS handle and its first listening event', async () => {
    const { Platform } = require('react-native');
    const speech = require('@/apps/dreamer/core/speech/useRecordingSession');
    const real = jest.requireActual('@/apps/dreamer/core/speech/useRecordingSession') as typeof import('@/apps/dreamer/core/speech/useRecordingSession');
    const native = require('@/apps/dreamer/core/speech/nativeRecognition') as typeof import('@/apps/dreamer/core/speech/nativeRecognition');
    const start = jest.mocked(native.startNativeSpeechSession);
    const stop = jest.fn(async () => ({ transcript: 'Un lac.' }));
    start.mockResolvedValueOnce({ stop, abort: jest.fn() });
    const os = jest.replaceProperty(Platform, 'OS', 'ios');
    const hook = jest.spyOn(speech, 'useRecordingSession').mockImplementation(real.useRecordingSession);
    try {
      mockHydrated = true;
      render(<RecordingScreen />);
      await act(async () => {});
      const tapMic = () => fireEvent.click(screen.getByTestId(TID.Button.RecordToggle));
      await act(async () => { tapMic(); });
      expect(start).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('progressbar')).toBeTruthy();
      expect(screen.queryByTestId('recording-write-listening-status')).toBeNull();
      tapMic();
      expect(stop).not.toHaveBeenCalled();
      const session = start.mock.calls[0][1];
      await act(async () => { session?.onListeningChange?.(true); });
      expect(screen.getByTestId('recording-write-listening-status')).toBeTruthy();
      expect(screen.queryByRole('progressbar')).toBeNull();
      act(() => session?.onPartial?.('Un lac.'));
      await act(async () => { tapMic(); });
      expect(stop).toHaveBeenCalledTimes(1);
      expect((screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).value).toBe('Un lac.');
    } finally {
      cleanup();
      hook.mockRestore();
      os.restore();
    }
  });

  it('disables real editor, mode, microphone and save controls until restore completes', async () => {
    const view = render(<RecordingScreen />);
    await act(async () => {});
    expect(screen.getByTestId(TID.Screen.Recording).getAttribute('aria-busy')).toBe('true');
    expect((screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement).disabled).toBe(true);
    expect((screen.getByTestId(TID.Button.SaveDream) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId(TID.Button.InputModeText) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId(TID.Button.InputModeVoice) as HTMLButtonElement).disabled).toBe(true);
    const voice = screen.getByRole('button', { name: 'recording.mode.switch_to_voice' });
    expect((voice as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(voice);
    fireEvent.click(screen.getByTestId(TID.Button.SaveDream));
    act(() => mockPartial('early voice must not replace the stored draft'));
    expect(mockStart).not.toHaveBeenCalled();
    expect(screen.queryByTestId('allow-microphone')).toBeNull();
    expect(mockAddDream).not.toHaveBeenCalled();
    expect(mockNoteInput).not.toHaveBeenCalled();
    // Exit stays available through the desktop sidebar, which the root shell renders.

    act(() => {
      mockRestore('My durable dream');
      mockHydrated = true;
      view.rerender(<RecordingScreen />);
    });
    const input = screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement;
    expect(input.value).toBe('My durable dream');
    expect(input.disabled).toBe(false);
    expect(screen.getByTestId(TID.Screen.Recording).getAttribute('aria-busy')).toBe('false');
    fireEvent.change(input, { target: { value: 'My durable dream with a new detail' } });
    expect(input.value).toBe('My durable dream with a new detail');
    expect(mockNoteInput).toHaveBeenLastCalledWith('My durable dream with a new detail');
    expect(mockStart).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId(TID.Button.RecordToggle));
    expect(screen.getByTestId('allow-microphone')).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByTestId('allow-microphone')));
    expect(mockStart).toHaveBeenCalledWith('My durable dream with a new detail');
  });

  it('keeps restored text when a mutation is refused, and only clears after readiness', async () => {
    const view = render(<RecordingScreen />);
    await act(async () => {});
    act(() => mockRestore('Restored before hydration completes'));
    const input = screen.getByTestId(TID.Input.DreamTranscript) as HTMLTextAreaElement;
    const clear = screen.getByTestId(TID.Button.ClearDream);
    expect((clear as HTMLButtonElement).disabled).toBe(true);
    await act(async () => { fireEvent.click(clear); });
    expect(input.value).toBe('Restored before hydration completes');
    expect(mockNoteInput).not.toHaveBeenCalled();
    act(() => { mockHydrated = true; view.rerender(<RecordingScreen />); });
    mockNoteInput.mockReturnValue(false);
    fireEvent.change(input, { target: { value: 'refused input' } });
    await act(async () => { fireEvent.click(clear); });
    await act(async () => { fireEvent.click(screen.getByTestId('capture-clear-confirm')); });
    act(() => mockPartial('refused speech'));
    expect(input.value).toBe('Restored before hydration completes');
    mockNoteInput.mockReturnValue(true);
    await act(async () => { fireEvent.click(clear); });
    expect(input.value).toBe('Restored before hydration completes');
    await act(async () => { fireEvent.click(screen.getByTestId('capture-clear-confirm')); });
    expect(input.value).toBe('');
    expect(mockNoteInput).toHaveBeenLastCalledWith('');
    expect(mockClear).not.toHaveBeenCalled();
  });

  it('saves the restored and subsequently edited dream only after hydration', async () => {
    const view = render(<RecordingScreen />);
    await act(async () => {});
    act(() => mockRestore('The original persisted dream'));
    fireEvent.click(screen.getByTestId(TID.Button.SaveDream));
    expect(mockAddDream).not.toHaveBeenCalled();
    act(() => { mockHydrated = true; view.rerender(<RecordingScreen />); });
    fireEvent.change(screen.getByTestId(TID.Input.DreamTranscript), {
      target: { value: 'The original persisted dream and the remembered ending' },
    });
    await act(async () => fireEvent.click(screen.getByTestId(TID.Button.SaveDream)));
    expect(mockAddDream).toHaveBeenCalledWith(expect.objectContaining({
      transcript: 'The original persisted dream and the remembered ending',
    }));
    expect(mockClear).toHaveBeenCalledTimes(1);
  });
});

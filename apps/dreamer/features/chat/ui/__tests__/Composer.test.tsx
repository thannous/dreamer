/* @jest-environment jsdom */

import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { Composer } from '@/apps/dreamer/features/chat/ui/Composer';

const mockAlert = jest.fn();
const mockStartRecording = jest.fn();
const mockStopRecording = jest.fn();
const mockSetupAppStateListener = jest.fn();
const mockForceStopRecording = jest.fn();
const mockAppStateCleanup = jest.fn();
const mockResolveDeviceSpeechCapability = jest.fn();
const mockBaseTranscriptRef = { current: '' };
let mockIsRecording = false;

jest.mock('react-native', () => {
  const React = require('react');
  const MockTextInput = React.forwardRef(
    (
      {
        editable = true,
        onChangeText,
        placeholder,
        testID,
        value,
      }: {
        editable?: boolean;
        onChangeText?: (value: string) => void;
        placeholder?: string;
        testID?: string;
        value?: string;
      },
      ref: React.Ref<HTMLInputElement>
    ) => (
      <input
        ref={ref}
        data-testid={testID}
        disabled={!editable}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChangeText?.(event.currentTarget.value)}
      />
    )
  );
  MockTextInput.displayName = 'MockTextInput';

  return {
    Alert: { alert: (...args: unknown[]) => mockAlert(...args) },
    NativeModules: {},
    Platform: {
      OS: 'android',
      select: (options: Record<string, unknown>) => options.android ?? options.default,
    },
    StyleSheet: {
      absoluteFill: { position: 'absolute' },
      create: (styles: Record<string, unknown>) => styles,
    },
    TextInput: MockTextInput,
    View: React.forwardRef(function MockView(
      { children }: { children?: React.ReactNode },
      ref: React.ForwardedRef<HTMLDivElement>
    ) {
      return <div ref={ref}>{children}</div>;
    }),
  };
});

jest.mock('react-native-gesture-handler', () => {
  const React = require('react');
  return {
    Pressable: ({
      accessibilityLabel,
      accessibilityState,
      children,
      disabled,
      onPress,
      testID,
    }: {
      accessibilityLabel?: string;
      accessibilityState?: { disabled?: boolean };
      children?: React.ReactNode | ((state: { pressed: boolean }) => React.ReactNode);
      disabled?: boolean;
      onPress?: () => void;
      testID?: string;
    }) => (
      <button
        aria-label={accessibilityLabel}
        aria-disabled={accessibilityState?.disabled}
        data-testid={testID}
        disabled={disabled}
        onClick={onPress}
      >
        {typeof children === 'function' ? children({ pressed: false }) : children}
      </button>
    ),
  };
});

jest.mock('expo-blur', () => ({
  BlurView: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ bottom: 0, left: 0, right: 0, top: 0 }),
}));

jest.mock('@/apps/dreamer/core/speech/ui/LanguagePackMissingSheet', () => ({
  LanguagePackMissingSheet: () => null,
}));


jest.mock('@/shared/ui/icon-symbol', () => ({
  IconSymbol: ({ name }: { name: string }) => <span data-testid={`icon.${name}`} />,
}));

jest.mock('@/shared/design/noctaliaDesign', () => ({
  getNoctaliaDesignTokens: () => ({
    action: {
      disabled: '#333',
      disabledBorder: '#444',
      primary: '#765',
      primaryBorder: '#876',
      primaryText: '#fff',
    },
    surface: {
      border: '#333',
      raised: '#111',
      soft: '#222',
    },
    text: {
      primary: '#fff',
      secondary: '#aaa',
    },
  }),
}));

jest.mock('@/apps/dreamer/features/chat/ChatContext', () => ({
  useComposerHeightContext: () => ({
    composerHeight: { get: () => 0, set: jest.fn() },
  }),
  useKeyboardStateContext: () => ({
    keyboardHeight: { get: () => 0, set: jest.fn() },
    isKeyboardVisible: { get: () => false, set: jest.fn() },
  }),
}));

jest.mock('@/apps/dreamer/core/ui/ScrollPerfContext', () => ({
  useScrollPerf: () => false,
}));

jest.mock('@/shared/design/ThemeContext', () => ({
  useTheme: () => ({
    colors: { backgroundCard: '#111' },
    mode: 'dark',
  }),
}));

jest.mock('@/shared/design/usePrefersReducedMotion', () => ({
  usePrefersReducedMotion: () => false,
}));

jest.mock('@/apps/dreamer/core/speech/useRecordingSession', () => {
  const React = require('react');
  return {
    useRecordingSession: ({ onLanguagePackMissing }: { onLanguagePackMissing: unknown }) => ({
      isRecording: mockIsRecording,
      baseTranscriptRef: mockBaseTranscriptRef,
      startRecording: mockStartRecording,
      stopRecording: mockStopRecording,
      // In the real hook, this listener depends on stopRecording, which depends
      // on onLanguagePackMissing. Keep that identity chain in this test double.
      setupAppStateListener: React.useMemo(() => {
        if (typeof onLanguagePackMissing !== 'function') {
          throw new Error('Expected a language-pack callback');
        }
        return () => mockSetupAppStateListener();
      }, [onLanguagePackMissing]),
      forceStopRecording: mockForceStopRecording,
    }),
  };
});

jest.mock('@/shared/i18n/useTranslation', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

jest.mock('@/apps/dreamer/core/speech/nativeRecognition', () => ({
  resolveDeviceSpeechCapability: (locale: string) => mockResolveDeviceSpeechCapability(locale),
}));

jest.mock('@/apps/dreamer/core/speech/recognitionSettings', () => ({
  openGoogleVoiceSettingsBestEffort: jest.fn(),
  openSpeechRecognitionLanguageSettings: jest.fn(),
}));

/** Voice tier that still dictates — the mic stays visible. */
const DICTATING_CAPABILITY = {
  tier: 'network',
  reason: 'locale_not_installed',
  requiresOnDeviceRecognition: false,
  localAlternatives: [],
};

/** No usable microphone: the only tier that blocks dictation entirely. */
const UNAVAILABLE_CAPABILITY = {
  tier: 'unavailable',
  reason: 'no_microphone',
  requiresOnDeviceRecognition: false,
  localAlternatives: [],
};

async function renderComposer({
  isDisabled = false,
  isLoading = false,
  onChangeText = jest.fn(),
  onSend = jest.fn(),
  value = 'A blue room',
}: {
  isDisabled?: boolean;
  isLoading?: boolean;
  onChangeText?: jest.Mock;
  onSend?: jest.Mock;
  value?: string;
} = {}) {
  render(
    <Composer.Root
      value={value}
      onChangeText={onChangeText}
      onSend={onSend}
      isDisabled={isDisabled}
      isLoading={isLoading}
      testID="composer-input"
      micTestID="composer-mic"
      sendTestID="composer-send"
    >
      <Composer.Body>
        <Composer.Input />
        <Composer.MicButton />
        <Composer.SendButton />
      </Composer.Body>
    </Composer.Root>
  );

  // Let the mount-time speech capability probe settle before asserting.
  await act(async () => {});

  return { onChangeText, onSend };
}

describe('Composer', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsRecording = false;
    mockBaseTranscriptRef.current = '';
    mockStartRecording.mockResolvedValue({ success: true });
    mockStopRecording.mockResolvedValue({});
    mockSetupAppStateListener.mockReturnValue(mockAppStateCleanup);
    mockResolveDeviceSpeechCapability.mockResolvedValue(DICTATING_CAPABILITY);
  });

  afterEach(cleanup);

  it('disables editing, voice, and sending when the composer is disabled', async () => {
    const { onChangeText, onSend } = await renderComposer({ isDisabled: true });

    expect((screen.getByTestId('composer-input') as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByTestId('composer-mic') as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId('composer-send') as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByTestId('composer-mic'));
    fireEvent.click(screen.getByTestId('composer-send'));

    expect(onChangeText).not.toHaveBeenCalled();
    expect(mockStartRecording).not.toHaveBeenCalled();
    expect(onSend).not.toHaveBeenCalled();
  });

  it('forwards text edits and invokes send for a non-empty draft', async () => {
    const { onChangeText, onSend } = await renderComposer();

    fireEvent.change(screen.getByTestId('composer-input'), {
      target: { value: 'A blue room with rain' },
    });
    fireEvent.click(screen.getByTestId('composer-send'));

    expect(onChangeText).toHaveBeenCalledWith('A blue room with rain');
    expect(onSend).toHaveBeenCalledWith(undefined);
  });

  it('keeps the active recording session through a composer rerender', async () => {
    const onChangeText = jest.fn();
    const onSend = jest.fn();
    const composer = (value: string) => (
      <Composer.Root value={value} onChangeText={onChangeText} onSend={onSend}>
        <Composer.Body>
          <Composer.Input />
          <Composer.MicButton />
          <Composer.SendButton />
        </Composer.Body>
      </Composer.Root>
    );
    const { rerender, unmount } = render(composer('Un rêve'));
    await act(async () => {});
    expect(mockSetupAppStateListener).toHaveBeenCalledTimes(1);

    mockIsRecording = true;
    rerender(composer('Un rêve de pluie'));

    expect(mockAppStateCleanup).not.toHaveBeenCalled();
    expect(mockForceStopRecording).not.toHaveBeenCalled();
    expect(mockSetupAppStateListener).toHaveBeenCalledTimes(1);

    unmount();
    expect(mockAppStateCleanup).toHaveBeenCalledTimes(1);
    expect(mockForceStopRecording).toHaveBeenCalledWith('unmount');
  });

  it('stops recording and sends the merged transcript only after stop resolves', async () => {
    mockIsRecording = true;
    mockBaseTranscriptRef.current = 'A blue room';
    let resolveStop: (() => void) | undefined;
    mockStopRecording.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveStop = () => resolve({ transcript: 'with rain' });
        })
    );
    const { onChangeText, onSend } = await renderComposer();

    fireEvent.click(screen.getByTestId('composer-send'));

    await waitFor(() => expect(mockStopRecording).toHaveBeenCalledTimes(1));
    expect(onSend).not.toHaveBeenCalled();

    await act(async () => {
      resolveStop?.();
    });

    await waitFor(() => {
      expect(onChangeText).toHaveBeenCalledWith('A blue room with rain');
      expect(onSend).toHaveBeenCalledWith('A blue room with rain');
    });
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it('does not replace the permission recovery alert owned by the recording hook', async () => {
    mockStartRecording.mockResolvedValue({ success: false, error: 'permission_denied' });
    await renderComposer();
    await act(async () => { fireEvent.click(screen.getByTestId('composer-mic')); });
    expect(mockStartRecording).toHaveBeenCalled();
    expect(mockAlert).not.toHaveBeenCalled();
  });

  it('does not show a stale error when startup is cancelled after unmount', async () => {
    let finish!: (value: { success: boolean; error: string }) => void;
    mockStartRecording.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    await renderComposer();
    await act(async () => { fireEvent.click(screen.getByTestId('composer-mic')); });
    cleanup();
    await act(async () => { finish({ success: false, error: 'cancelled' }); });
    expect(mockForceStopRecording).toHaveBeenCalledWith('unmount');
    expect(mockAlert).not.toHaveBeenCalled();
  });

  it('alerts when voice recording cannot start', async () => {
    mockStartRecording.mockResolvedValue({ success: false, error: 'start_failed' });
    await renderComposer();

    fireEvent.click(screen.getByTestId('composer-mic'));

    await waitFor(() => {
      expect(mockStartRecording).toHaveBeenCalledWith('A blue room');
      expect(mockAlert).toHaveBeenCalledWith(
        'common.error_title',
        'recording.alert.start_failed'
      );
    });
  });

  it('keeps the typed message for review without sending when the recognizer hears no speech', async () => {
    mockIsRecording = true;
    mockBaseTranscriptRef.current = 'A blue room';
    mockStopRecording.mockResolvedValueOnce({ transcript: '', error: 'no_speech' });
    const { onSend, onChangeText } = await renderComposer();

    fireEvent.click(screen.getByTestId('composer-send'));

    await waitFor(() => {
      expect(mockAlert).toHaveBeenCalledWith('recording.alert.no_speech.title', 'recording.alert.no_speech.message');
    });
    expect(onSend).not.toHaveBeenCalled();
    expect(onChangeText).not.toHaveBeenCalled();
  });

  it.each(['language_pack_missing', 'rate_limited', 'stop_failed', undefined])(
    'does not fall back to the partial or base text after an empty dictation (%s)', async (error: string | undefined) => {
      mockIsRecording = true;
      mockBaseTranscriptRef.current = '“Which image?”';
      mockStopRecording.mockResolvedValueOnce({ transcript: ' ', error });
      const { onSend } = await renderComposer({ value: '“Which image?” The sea' });
      await act(async () => { fireEvent.click(screen.getByTestId('composer-send')); });
      expect(mockStopRecording).toHaveBeenCalledTimes(1);
      expect(onSend).not.toHaveBeenCalled();
    }
  );

  it('ignores a second tap while waiting for the final transcript', async () => {
    mockIsRecording = true;
    mockStopRecording.mockResolvedValue({ transcript: 'The sea.' });
    const { onSend } = await renderComposer();
    await act(async () => {
      fireEvent.click(screen.getByTestId('composer-send'));
      fireEvent.click(screen.getByTestId('composer-send'));
    });
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(mockStopRecording).toHaveBeenCalledTimes(1);
  });

  it('hides the mic when the device cannot capture speech at all', async () => {
    mockResolveDeviceSpeechCapability.mockResolvedValue(UNAVAILABLE_CAPABILITY);

    await renderComposer();

    expect(screen.queryByTestId('composer-mic')).toBeNull();
    // Typing and sending stay available: only dictation is gone.
    expect((screen.getByTestId('composer-input') as HTMLInputElement).disabled).toBe(false);
    expect((screen.getByTestId('composer-send') as HTMLButtonElement).disabled).toBe(false);
  });

  it('keeps the mic for tiers that can still dictate', async () => {
    await renderComposer();

    expect(screen.getByTestId('composer-mic')).not.toBeNull();
  });

  it('keeps the mic when the capability probe fails', async () => {
    mockResolveDeviceSpeechCapability.mockRejectedValue(new Error('probe failed'));

    await renderComposer();

    expect(screen.getByTestId('composer-mic')).not.toBeNull();
  });
});

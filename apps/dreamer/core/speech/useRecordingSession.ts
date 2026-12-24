import {
    AudioModule,
    setAudioModeAsync,
} from 'expo-audio';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Linking, Platform } from 'react-native';

import { createScopedLogger } from '@/shared/platform/logger';
import { waitForPermissionActivityToSettle } from '@/apps/dreamer/core/speech/permissionActivity';
import { holdMicrophone } from '@/apps/dreamer/core/speech/microphoneHold';
import {
  getSpeechLocaleAvailability,
  isWebSpeechRecognitionAvailable,
  startNativeSpeechSession,
  supportsCaptureSessionIOS,
  type NativeSpeechSession,
} from '@/apps/dreamer/core/speech/nativeRecognition';

const log = createScopedLogger('[useRecordingSession]');

// On iOS start() schedules work on the native actor. A handle can come back before
// the microphone opens or after a refusal. Only time the handoff, never a permission prompt.
const LISTENING_TIMEOUT_MS = 8_000;
function iosListeningGate(controller: AbortController) {
  let listening = false;
  let ended = false;
  let wake: (() => void) | undefined;
  return {
    listen() { listening = true; wake?.(); },
    end() { ended = true; wake?.(); },
    state() { return ended ? 'ended' : listening ? 'listening' : 'timeout'; },
    async wait() {
      if (!listening && !ended && !controller.signal.aborted) {
        await new Promise<void>((resolve) => {
          const finish = () => {
            clearTimeout(timer);
            controller.signal.removeEventListener('abort', finish);
            subscription.remove();
            wake = undefined;
            resolve();
          };
          const timer = setTimeout(finish, LISTENING_TIMEOUT_MS);
          const subscription = AppState.addEventListener('change', state => {
            if (state === 'inactive' || state === 'background') controller.abort();
          });
          controller.signal.addEventListener('abort', finish, { once: true });
          wake = finish;
        });
      }
    },
  };
}

type RecordingPermissionResult = {
  granted: boolean;
  prompted: boolean;
};

async function getOrRequestRecordingPermission(): Promise<RecordingPermissionResult> {
  try {
    const current = await AudioModule.getRecordingPermissionsAsync();
    if (current.granted) {
      return { granted: true, prompted: false };
    }
  } catch (error) {
    log.warn('Failed to read recording permission before requesting it', error);
  }

  const requested = await AudioModule.requestRecordingPermissionsAsync();
  return { granted: requested.granted, prompted: true };
}

/**
 * Errors that mean something else than iOS refusing to listen: the user stopped,
 * nothing was said, the language or the authorization is the problem.
 */
const IOS_ERRORS_NOT_DICTATION_OFF = new Set([
  'aborted',
  'no-speech',
  'speech-timeout',
  'not-allowed',
  'language-not-supported',
  'too-many-requests',
  'client',
]);

/**
 * With Dictation off, a real iPhone accepts the start, then ends the session before
 * it ever listens. Apple's error varies (201 maps to service-not-allowed, 1101/1107 to
 * network), so any other error before listening began is treated the same way.
 */
function isIosDictationRefusal(result: { errorCode?: string; startedListening?: boolean }): boolean {
  if (result.errorCode === 'service-not-allowed') return true;
  if (!result.errorCode || result.startedListening !== false) return false;
  return !IOS_ERRORS_NOT_DICTATION_OFF.has(result.errorCode);
}

function showSpeechPermissionAlert(t: UseRecordingSessionOptions['t']): void {
  Alert.alert(
    t('recording.alert.permission_required.title'),
    t('recording.alert.speech_permission_required.message'),
    [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('recording.alert.open_settings'), onPress: () => {
        void Linking.openSettings().catch((error) => log.warn('Failed to open settings', error));
      } },
    ],
  );
}

export type RecordingPermissionState = 'unknown' | 'granted' | 'denied';

export interface RecordingSessionResult {
  transcript: string;
  error?: string;
  /** iOS cut the session (call, Siri, alarm) after these words: they are safe, listening is not. */
  interrupted?: true;
}

export interface UseRecordingSessionOptions {
  /** Locale for speech recognition (e.g., 'en-US', 'fr-FR') */
  transcriptionLocale: string;
  /** Translation function for error messages */
  t: (key: string, replacements?: Record<string, string | number>) => string;
  /** Callback when partial transcript is received */
  onPartialTranscript?: (text: string, context: { baseTranscript: string }) => void;
  /** Optional callback for language pack missing UI */
  onLanguagePackMissing?: (info: { locale: string; installedLocales: string[] }) => void;
  /** Called when native recognition ends without an explicit stop/abort. */
  onNativeEnd?: () => void;
  /** Shows how to turn iOS Dictation back on; an alert is used when absent. */
  onDictationOff?: () => void;
  /** Called when the recognizer reports it is listening. */
  onListeningStart?: () => void;
  /** Keep Capture in its preparing state while iOS opens the audio input. */
  waitForListening?: boolean;
}

export function useRecordingSession({
  transcriptionLocale,
  t,
  onPartialTranscript,
  onLanguagePackMissing,
  onNativeEnd,
  onDictationOff,
  onListeningStart,
  waitForListening = false,
}: UseRecordingSessionOptions) {
  const [isRecording, setIsRecording] = useState(false);
  // Held from a start's first audio mode change to its stop's last, with or without a
  // dictation session: the app's cues leave the audio session alone meanwhile.
  const microphoneRef = useRef<(() => void) | null>(null);
  const [isSpeechListening, setIsSpeechListening] = useState(false);
  const [speechInput, setSpeechInput] = useState<'waiting' | 'silent' | 'detected'>('waiting');
  // iOS can announce start while it delivers silence. Keep the pause button
  // active, and let late speech recover without opening another microphone.
  useEffect(() => {
    if (!waitForListening || Platform.OS !== 'ios' || !isSpeechListening || speechInput !== 'waiting') return;
    const timeout = setTimeout(() => setSpeechInput('silent'), 4_000);
    return () => clearTimeout(timeout);
  }, [isSpeechListening, speechInput, waitForListening]);
  const [recordingPermissionState, setRecordingPermissionState] =
    useState<RecordingPermissionState>('unknown');
  const nativeSessionRef = useRef<NativeSpeechSession | null>(null);
  const isRecordingRef = useRef(false);
  // At unmount, a live recording hands the microphone back through the screen's forced
  // stop, once its teardown is over. A hold that nothing takes over goes back a turn later.
  useEffect(() => () => {
    const left = microphoneRef.current;
    if (!left) return;
    setTimeout(() => {
      if (microphoneRef.current !== left) return;
      microphoneRef.current = null;
      left();
    }, 0);
  }, []);
  const recordingTransitionRef = useRef(false);
  const stopPromiseRef = useRef<Promise<RecordingSessionResult> | null>(null);
  const hasAutoStoppedRecordingRef = useRef(false);
  const baseTranscriptRef = useRef('');
  const pendingStartRef = useRef<AbortController | null>(null);
  useEffect(() => {
    if (Platform.OS === 'web') {
      return;
    }

    let isMounted = true;
    AudioModule.getRecordingPermissionsAsync()
      .then((permission) => {
        if (!isMounted || !permission.granted) {
          return;
        }
        setRecordingPermissionState('granted');
      })
      .catch((error) => {
        log.warn('Failed to read recording permission status', error);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const forceStopRecording = useCallback(
    async (reason: 'blur' | 'unmount') => {
      pendingStartRef.current?.abort();
      const hasNativeSession = Boolean(nativeSessionRef.current);

      if (!hasNativeSession && !isRecordingRef.current) {
        return;
      }

      setIsRecording(false);
      setIsSpeechListening(false);
      isRecordingRef.current = false;
      const microphone = microphoneRef.current;
      microphoneRef.current = null;

      const nativeSession = nativeSessionRef.current;
      nativeSessionRef.current = null;

      try {
        nativeSession?.abort();
      } catch (error) {
        log.warn('failed to abort native session during', reason, error);
      }

      try {
        if (!nativeSession?.usesCaptureSession) await setAudioModeAsync({ allowsRecording: false });
      } catch (error) {
        log.warn('failed to reset audio mode during', reason, error);
      } finally {
        microphone?.();
        hasAutoStoppedRecordingRef.current = false;
      }
    },
    []
  );

  const stopRecording = useCallback(async (): Promise<RecordingSessionResult> => {
    // A user pause also cancels a hands-free restart still awaiting native startup.
    pendingStartRef.current?.abort();
    if (stopPromiseRef.current) {
      return stopPromiseRef.current;
    }

    const promise = (async (): Promise<RecordingSessionResult> => {
      let nativeSession: NativeSpeechSession | null = null;
      const microphone = microphoneRef.current;
      microphoneRef.current = null;

      try {
        setIsRecording(false);
        setIsSpeechListening(false);
        isRecordingRef.current = false;
        nativeSession = nativeSessionRef.current;
        nativeSessionRef.current = null;
        if (!nativeSession) return { transcript: '', error: 'stt_unavailable' };

        const nativeResult = await nativeSession.stop();
        const transcriptText = nativeResult.transcript?.trim() ?? '';
        const normalizedNativeError = nativeResult.error?.toLowerCase();
        const isLanguagePackMissing =
          normalizedNativeError?.includes('language-not-supported') ||
          normalizedNativeError?.includes('not yet downloaded') ||
          false;
        const isRateLimited =
          nativeResult.errorCode === 'too-many-requests' ||
          normalizedNativeError?.includes('too many requests') ||
          false;

        const inputLost = Platform.OS === 'ios'
          && (nativeResult.errorCode === 'audio-capture' || nativeResult.errorCode === 'interrupted');

        // iOS can announce a start and then lose the input before the first sample.
        // Leave any words already received intact when that happens mid-dictation.
        if (nativeSession.usesCaptureSession && !transcriptText && inputLost) {
          return { transcript: '', error: nativeResult.startedListening ? 'interrupted' : 'start_failed' };
        }
        // iOS ends the session at once when Dictation is turned off in Settings
        // (kLSRErrorDomain 201 -> service-not-allowed) or speech recognition was
        // revoked (not-allowed). Without words the user would otherwise see nothing.
        if (!transcriptText && Platform.OS === 'ios' && isIosDictationRefusal(nativeResult)) {
          if (onDictationOff) {
            onDictationOff();
          } else {
            Alert.alert(t('recording.dictation_off.title'), t('recording.dictation_off.intro'));
          }
          return { transcript: '', error: 'dictation_off' };
        }
        if (!transcriptText && Platform.OS === 'ios' && nativeResult.errorCode === 'not-allowed') {
          showSpeechPermissionAlert(t);
          return { transcript: '', error: 'permission_denied' };
        }

        if (!transcriptText && isLanguagePackMissing) {
          const availability = await getSpeechLocaleAvailability(transcriptionLocale);
          const installedLocales = availability?.installedLocales ?? [];
          if (onLanguagePackMissing) {
            onLanguagePackMissing({ locale: transcriptionLocale, installedLocales });
          } else {
            const installedText = installedLocales.length
              ? installedLocales.join(', ')
              : t('recording.alert.language_pack_missing.none');
            Alert.alert(
              t('recording.alert.language_pack_missing.title'),
              t('recording.alert.language_pack_missing.message', {
                locale: transcriptionLocale,
                installed: installedText,
              })
            );
          }
          return { transcript: '', error: 'language_pack_missing' };
        }

        return {
          transcript: transcriptText,
          error: !transcriptText
            ? isRateLimited
              ? 'rate_limited'
              : 'no_speech'
            : undefined,
          ...(transcriptText && inputLost ? { interrupted: true as const } : {}),
        };
      } catch (err) {
        nativeSession?.abort();
        log.error('Failed to stop recording', err);
        return { transcript: '', error: err instanceof Error ? err.message : 'stop_failed' };
      } finally {
        try {
          if (!nativeSession?.usesCaptureSession) await setAudioModeAsync({ allowsRecording: false });
        } catch (err) {
          log.warn('Failed to reset audio mode after recording', err);
        }
        microphone?.();
        hasAutoStoppedRecordingRef.current = false;
      }
    })();

    stopPromiseRef.current = promise;
    try {
      return await promise;
    } finally {
      if (stopPromiseRef.current === promise) {
        stopPromiseRef.current = null;
      }
    }
  }, [onDictationOff, onLanguagePackMissing, transcriptionLocale, t]);

  const startRecording = useCallback(
    async (currentTranscript: string): Promise<{ success: boolean; error?: string }> => {
      if (pendingStartRef.current) return { success: false, error: 'transition_in_progress' };
      const controller = new AbortController();
      pendingStartRef.current = controller;
      const checkCancelled = () => {
        if (controller.signal.aborted) throw new Error('cancelled');
      };
      let audioModeEnabled = false;
      let started = false;
      let microphone: (() => void) | null = null;
      setIsSpeechListening(false);
      setSpeechInput('waiting');

      try {
        if (Platform.OS === 'web') {
          const hasSecureContext = typeof window !== 'undefined' ? window.isSecureContext : false;
          if (!hasSecureContext) {
            Alert.alert(
              t('recording.alert.permission_required.title'),
              t('recording.alert.insecure_context')
            );
            return { success: false, error: 'insecure_context' };
          }
          if (!isWebSpeechRecognitionAvailable()) {
            Alert.alert(
              t('recording.alert.stt_unavailable.title'),
              t('recording.alert.stt_unavailable.message')
            );
            return { success: false, error: 'stt_unavailable' };
          }
        } else {
          const { granted, prompted } = await getOrRequestRecordingPermission();
          checkCancelled();
          setRecordingPermissionState(granted ? 'granted' : 'denied');
          if (!granted) {
            Alert.alert(
              t('recording.alert.permission_required.title'),
              t('recording.alert.permission_required.message')
            );
            return { success: false, error: 'permission_denied' };
          }
          if (prompted) {
            await waitForPermissionActivityToSettle(controller.signal);
          }
        }

        checkCancelled();
        microphone = holdMicrophone();
        const iosUseCaptureSession = waitForListening && Platform.OS === 'ios'
          && await supportsCaptureSessionIOS();
        checkCancelled();
        if (!iosUseCaptureSession) {
          await setAudioModeAsync({
            allowsRecording: true,
            playsInSilentMode: true,
          });
          audioModeEnabled = true;
          checkCancelled();
        }

        nativeSessionRef.current?.abort();
        baseTranscriptRef.current = currentTranscript;

        const gate = waitForListening && Platform.OS === 'ios' ? iosListeningGate(controller) : null;
        const nativeSession = await startNativeSpeechSession(transcriptionLocale, {
          signal: controller.signal,
          onListeningChange: (listening) => {
            if (controller.signal.aborted) return;
            setIsSpeechListening(listening);
            if (listening) {
              gate?.listen();
              onListeningStart?.();
            }
          },
          permissionAlreadyGranted: Platform.OS !== 'web',
          ...(iosUseCaptureSession ? { iosUseCaptureSession } : {}),
          ...(gate ? {
            onInputDetected: () => {
              if (!controller.signal.aborted) setSpeechInput('detected');
            },
          } : {}),
          onEnd: () => {
            // Before the screen owns the session it cannot drain an early native end.
            if (gate && !started) gate.end();
            else onNativeEnd?.();
          },
          onPartial: (text) => {
            if (controller.signal.aborted) return;
            onPartialTranscript?.(text, { baseTranscript: baseTranscriptRef.current });
          },
        });

        if (nativeSession && gate) await gate.wait();
        if (controller.signal.aborted) nativeSession?.abort();
        checkCancelled();
        nativeSessionRef.current = nativeSession;

        if (!nativeSessionRef.current) {
          if (Platform.OS === 'web') {
            Alert.alert(
              t('recording.alert.stt_unavailable.title'),
              t('recording.alert.stt_unavailable.message')
            );
          }
          if (audioModeEnabled) await setAudioModeAsync({ allowsRecording: false });
          audioModeEnabled = false;
          return { success: false, error: 'stt_unavailable' };
        }

        if (gate?.state() === 'ended') {
          // Reuse the stop path to surface denied access or disabled Dictation exactly once.
          const result = await stopRecording();
          return { success: false, error: result.error ?? 'start_failed' };
        }
        if (gate?.state() === 'timeout') throw new Error('start_failed');

        if (__DEV__) {
          log.debug('native session', {
            hasSession: Boolean(nativeSessionRef.current),
            locale: transcriptionLocale,
          });
        }

        hasAutoStoppedRecordingRef.current = false;
        setIsRecording(true);
        isRecordingRef.current = true;
        microphoneRef.current?.();
        microphoneRef.current = microphone;
        started = true;
        return { success: true };
      } catch (err) {
        setIsSpeechListening(false);
        try {
          nativeSessionRef.current?.abort();
        } catch (abortError) {
          log.warn('Failed to abort native session after start failure', abortError);
        }
        nativeSessionRef.current = null;
        isRecordingRef.current = false;
        if (audioModeEnabled) {
          try {
            await setAudioModeAsync({ allowsRecording: false });
          } catch (resetError) {
            log.warn('Failed to reset audio mode after start failure', resetError);
          }
        }
        if (controller.signal.aborted) return { success: false, error: 'cancelled' };
        if (err instanceof Error && err.message === 'speech_permission_denied') {
          showSpeechPermissionAlert(t);
          return { success: false, error: 'permission_denied' };
        }
        log.error('Failed to start recording', err);
        return { success: false, error: err instanceof Error ? err.message : 'start_failed' };
      } finally {
        if (!started) microphone?.();
        pendingStartRef.current = null;
      }
    },
    [t, transcriptionLocale, onNativeEnd, onPartialTranscript, onListeningStart, waitForListening, stopRecording]
  );

  const toggleRecording = useCallback(
    async (currentTranscript: string): Promise<RecordingSessionResult | { success: boolean; error?: string }> => {
      if (recordingTransitionRef.current) {
        return { success: false, error: 'transition_in_progress' };
      }
      recordingTransitionRef.current = true;
      try {
        if (isRecordingRef.current) {
          return await stopRecording();
        } else {
          return await startRecording(currentTranscript);
        }
      } finally {
        recordingTransitionRef.current = false;
      }
    },
    [startRecording, stopRecording]
  );

  // Request microphone permissions on mount
  const requestPermissions = useCallback(async () => {
    const permission = await getOrRequestRecordingPermission();
    setRecordingPermissionState(permission.granted ? 'granted' : 'denied');
    if (!permission.granted) {
      Alert.alert(
        t('recording.alert.permission_required.title'),
        t('recording.alert.permission_required.message')
      );
    }
  }, [t]);

  // Handle app state changes (background/inactive)
  const setupAppStateListener = useCallback(() => {
    hasAutoStoppedRecordingRef.current = false;

    const subscription = AppState.addEventListener('change', (state) => {
      try {
        if ((state === 'background' || state === 'inactive') && isRecordingRef.current && !hasAutoStoppedRecordingRef.current) {
          hasAutoStoppedRecordingRef.current = true;
          void stopRecording();
        }
      } catch (error) {
        log.warn('Failed to stop speech on app state change', error);
      }
    });

    return () => {
      subscription.remove();
      try {
        if (isRecordingRef.current && !hasAutoStoppedRecordingRef.current) {
          hasAutoStoppedRecordingRef.current = true;
          void stopRecording();
        }
      } catch (error) {
        log.warn('Failed to stop speech during app state cleanup', error);
      }
    };
  }, [stopRecording]);

  return {
    isSpeechListening,
    speechInput,
    isRecording,
    recordingPermissionState,
    isRecordingRef,
    baseTranscriptRef,
    startRecording,
    stopRecording,
    toggleRecording,
    forceStopRecording,
    requestPermissions,
    setupAppStateListener,
  };
}

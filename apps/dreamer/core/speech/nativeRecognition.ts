import { Platform } from 'react-native';

import type {
  ExpoSpeechRecognitionModuleType,
  ExpoSpeechRecognitionNativeEventMap,
  ExpoSpeechRecognitionNativeEvents,
} from 'expo-speech-recognition/build/ExpoSpeechRecognitionModule.types';

import { getNativeQaSpeechAudioSource } from '@/apps/dreamer/core/speech/nativeQaAudio';

import { APP_TRANSCRIPTION_LOCALES } from '@/apps/dreamer/core/lib/locale';
import { waitForPermissionActivityToSettle } from '@/apps/dreamer/core/speech/permissionActivity';
import { publishVoiceLevel, VOICE_LEVEL_SILENT } from '@/apps/dreamer/core/speech/voiceLevel';
import {
  LOCALE_INTROSPECTION_MIN_API,
  resolveSpeechCapability,
  supportsHandsFreeSpeechRestart,
  type SpeechCapability,
} from '@/apps/dreamer/core/speech/capability';

type NativeSpeechOptions = {
  /** Cancels authorization/foreground startup when the recording route is left. */
  signal?: AbortSignal;
  /** True only after the recognizer reports that it is ready to listen. */
  onListeningChange?: (listening: boolean) => void;
  onPartial?: (text: string) => void;
  /** Recognition ended without the caller requesting stop/abort. */
  onEnd?: () => void;
  /** Microphone access only; iOS network recognition still needs speech authorization. */
  permissionAlreadyGranted?: boolean;
  /** First non-silent input or recognized words, independent of the iOS start event. */
  onInputDetected?: () => void;
  /** Available only with the native iOS capture-session implementation. */
  iosUseCaptureSession?: boolean;
};

export type NativeSpeechSession = {
  /** A private AVCaptureSession must not change the app's playback session. */
  usesCaptureSession?: boolean;
  stop: () => Promise<{
    transcript: string;
    error?: string;
    errorCode?: string;
    /** True once the recognizer reported it was listening ('start' event). */
    startedListening?: boolean;
  }>;
  abort: () => void;
};

export const END_TIMEOUT_MS = 4000;
export const HANDS_FREE_EMPTY_RESTART_LIMIT = 6;

export type HandsFreeDictationIntent = 'idle' | 'listening' | 'paused';

export type HandsFreeRestartDecisionInput = {
  platform: 'android' | 'ios' | 'web';
  dictationIntent: HandsFreeDictationIntent;
  stopRequested: boolean;
  restartInFlight: boolean;
  consecutiveEmptyRestarts?: number;
};

/**
 * Android silence-end is not a user pause. Restart only while the user still
 * wants hands-free listening, never after an explicit stop/pause/background
 * harvest, and never while another restart is already in flight.
 */
export function shouldRestartHandsFreeSpeech(
  input: HandsFreeRestartDecisionInput
): boolean {
  if (!supportsHandsFreeSpeechRestart(input.platform)) return false;
  if (input.stopRequested || input.restartInFlight) return false;
  if (input.dictationIntent !== 'listening') return false;
  if (
    typeof input.consecutiveEmptyRestarts === 'number' &&
    input.consecutiveEmptyRestarts >= HANDS_FREE_EMPTY_RESTART_LIMIT
  ) {
    return false;
  }
  return true;
}

const normalizeLocale = (locale: string) => locale.replace('_', '-').toLowerCase();
const CHATGPT_RECOGNITION_SERVICE = 'com.openai.chatgpt';

const hasWebSpeechAPI = (): boolean => {
  return typeof window !== 'undefined' &&
    (typeof (window as typeof globalThis & { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition !== 'undefined' ||
      typeof (window as typeof globalThis & { SpeechRecognition?: unknown }).SpeechRecognition !== 'undefined');
};

export const isWebSpeechRecognitionAvailable = (): boolean => hasWebSpeechAPI();

let cachedSpeechModule: ExpoSpeechRecognitionModuleType | null | undefined;

// Session token to prevent events from old sessions being processed
let globalSessionCounter = 0;

const normalizeChunk = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * Calculate token-based similarity ratio between two normalized strings.
 * Returns a value between 0 and 1, where 1.0 means perfect match.
 * Used to detect when STT is replaying the entire transcript with corrections.
 */
const calculateSimilarity = (str1: string, str2: string): number => {
  const tokens1 = str1.split(' ');
  const tokens2 = str2.split(' ');
  const maxLen = Math.max(tokens1.length, tokens2.length);
  if (maxLen === 0) return 1.0;

  let matches = 0;
  const minLen = Math.min(tokens1.length, tokens2.length);
  for (let i = 0; i < minLen; i++) {
    if (tokens1[i] === tokens2[i]) matches++;
  }
  return matches / maxLen;
};

export type SpeechLocaleAvailability = {
  isInstalled: boolean;
  installedLocales: string[];
  androidRecognitionServicePackage?: string;
};

function resolveAndroidRecognitionServiceOverride(
  speechModule: ExpoSpeechRecognitionModuleType
): string | undefined {
  if (Platform.OS !== 'android') return undefined;

  try {
    const defaultService = speechModule.getDefaultRecognitionService?.()?.packageName ?? '';
    const isChatGptDefault = Boolean(defaultService) && defaultService === CHATGPT_RECOGNITION_SERVICE;

    const available = speechModule.getSpeechRecognitionServices?.() ?? [];
    const candidates = available.filter((pkg) => pkg && pkg !== CHATGPT_RECOGNITION_SERVICE);

    const preferred =
      candidates.find((pkg) => pkg === 'com.google.android.as') ??
      candidates.find((pkg) => pkg === 'com.google.android.googlequicksearchbox') ??
      candidates[0];

    // Only force a service when Android is configured to route recognition to ChatGPT,
    // which can rate-limit aggressively and break language switching.
    if (isChatGptDefault) {
      if (__DEV__) {
        console.log('[nativeSpeech] overriding Android recognition service', {
          defaultService,
          preferred,
          available,
        });
      }
      return preferred;
    }

    return undefined;
  } catch (error) {
    if (__DEV__) {
      console.warn('[nativeSpeech] failed to resolve Android recognition service override', error);
    }
    return undefined;
  }
}

async function ensureSpeechModuleInactive(speechModule: ExpoSpeechRecognitionModuleType): Promise<void> {
  if (!speechModule.getStateAsync) return;

  try {
    const state = await speechModule.getStateAsync();
    if (state === 'inactive') return;

    try {
      speechModule.abort();
    } catch {
      /* no-op */
    }

    const startTime = Date.now();
    while (Date.now() - startTime < 600) {
      const next = await speechModule.getStateAsync();
      if (next === 'inactive') return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  } catch {
    /* no-op */
  }
}

/**
 * Merge the latest final transcript chunk while avoiding duplicate concatenation.
 * - If the new chunk extends the last chunk (common STT behavior), replace it.
 * - If the new chunk is contained in the last chunk, keep the existing one.
 * - Otherwise, append the new chunk.
 */
export const mergeFinalChunk = (finalChunks: string[], newChunk: string): string[] => {
  const normalizedNew = normalizeChunk(newChunk);
  if (!normalizedNew) return finalChunks;

  const last = finalChunks[finalChunks.length - 1];
  if (!last) return [newChunk];

  const normalizedLast = normalizeChunk(last);

  // If identical, keep the existing chunk to avoid bouncing case/spacing.
  if (normalizedNew === normalizedLast) {
    return finalChunks;
  }

  // STT often replays the full transcript with new words appended.
  if (normalizedNew.startsWith(normalizedLast)) {
    const next = [...finalChunks];
    next[next.length - 1] = newChunk;
    return next;
  }

  // If the new chunk is shorter, keep the existing one to prevent duplication.
  if (normalizedLast.startsWith(normalizedNew)) {
    return finalChunks;
  }

  return [...finalChunks, newChunk];
};

/**
 * Build the preview string from final chunks and current partial, avoiding duplication.
 * STT engines often replay the entire transcript in partials with corrections.
 * This function uses fuzzy matching to detect replays and prefers the newer partial.
 *
 * Strategy:
 * 1. If partial is >80% similar to all finals → prefer partial (likely a replay with corrections)
 * 2. If partial clearly extends all finals → use partial alone
 * 3. If partial extends just the last final → replace last final with partial
 * 4. Otherwise → concatenate (fallback, may create duplicates but preserves content)
 */
export const buildPreview = (finalChunks: string[], lastPartial: string): string => {
  if (!lastPartial) {
    return finalChunks.join(' ').trim();
  }

  if (finalChunks.length === 0) {
    return lastPartial.trim();
  }

  const allFinalsJoined = finalChunks.join(' ');
  const normalizedAllFinals = normalizeChunk(allFinalsJoined);
  const normalizedPartial = normalizeChunk(lastPartial);

  // Case 1: Partial is very similar to finals (>80% tokens match)
  // This indicates STT is replaying the entire transcript with possible corrections
  const similarity = calculateSimilarity(normalizedAllFinals, normalizedPartial);
  if (similarity > 0.8) {
    if (__DEV__) {
      console.log('[buildPreview] case 1: prefer partial (replay detected)', {
        finalsCount: finalChunks.length,
        partialLength: lastPartial.length,
        similarity: similarity.toFixed(2),
      });
    }
    // Prefer partial (newer = more accurate)
    return lastPartial.trim();
  }

  // Case 2: Partial clearly extends all finals (starts with finals + more)
  if (normalizedPartial.length > normalizedAllFinals.length &&
      normalizedPartial.startsWith(normalizedAllFinals)) {
    if (__DEV__) {
      console.log('[buildPreview] case 2: partial extends all finals', {
        finalsCount: finalChunks.length,
        partialLength: lastPartial.length,
      });
    }
    return lastPartial.trim();
  }

  // Case 3: Partial extends just the last final chunk
  const lastFinal = finalChunks[finalChunks.length - 1] ?? '';
  const normalizedLastFinal = normalizeChunk(lastFinal);

  if (normalizedPartial.length > normalizedLastFinal.length &&
      normalizedPartial.startsWith(normalizedLastFinal)) {
    if (__DEV__) {
      console.log('[buildPreview] case 3: partial extends last final', {
        finalsCount: finalChunks.length,
        partialLength: lastPartial.length,
      });
    }
    const prefix = finalChunks.slice(0, -1).join(' ');
    return prefix ? `${prefix} ${lastPartial}`.trim() : lastPartial;
  }

  // Case 4: No clear relationship - concatenate
  // This might create duplicates, but at least we don't lose content
  if (__DEV__) {
    console.log('[buildPreview] case 4: no overlap, concatenating', {
      finalsCount: finalChunks.length,
      partialLength: lastPartial.length,
      similarity: similarity.toFixed(2),
    });
  }
  return `${allFinalsJoined} ${lastPartial}`.trim();
};

const loadSpeechRecognitionModule = async (): Promise<ExpoSpeechRecognitionModuleType | null> => {
  if (cachedSpeechModule !== undefined) {
    return cachedSpeechModule;
  }

  try {
    // Use dynamic import for ES6 compatibility
    const speechModule = await import('expo-speech-recognition');
    
    if (!speechModule.ExpoSpeechRecognitionModule) {
      throw new Error('ExpoSpeechRecognitionModule export missing');
    }

    cachedSpeechModule = speechModule.ExpoSpeechRecognitionModule;

    if (__DEV__ && Platform.OS === 'web') {
      console.log('[nativeSpeech] resolved ExpoSpeechRecognitionModule', {
        hasSpeechAPI: hasWebSpeechAPI(),
        hasStart: typeof speechModule.ExpoSpeechRecognitionModule.start === 'function',
      });
    }

    return cachedSpeechModule;
  } catch (error) {
    if (__DEV__) {
      console.warn('[nativeSpeech] ExpoSpeechRecognition native module unavailable', {
        error,
        platform: Platform.OS,
        hasSpeechAPI: hasWebSpeechAPI(),
      });
      if (Platform.OS === 'web' && !hasWebSpeechAPI()) {
        console.warn('[nativeSpeech] Web Speech API not available in this browser/context');
      }
    }
    cachedSpeechModule = null;
    return null;
  }
};

// Old development clients and QA fixture builds must keep their original audio path.
export async function supportsCaptureSessionIOS(): Promise<boolean> {
  if (Platform.OS !== 'ios' || process.env.EXPO_PUBLIC_NATIVE_QA_AUDIO === 'true') return false;
  const speech = await loadSpeechRecognitionModule() as
    (ExpoSpeechRecognitionModuleType & { supportsCaptureSessionIOS?: () => boolean }) | null;
  return speech?.supportsCaptureSessionIOS?.() === true;
}

export function __setCachedSpeechModuleForTests(
  module: ExpoSpeechRecognitionModuleType | null | undefined
) {
  cachedSpeechModule = module;
}

/**
 * Whether no dictation holds the microphone. A module never loaded has run no session;
 * a state that cannot be read counts as busy, so nothing reconfigures audio under it.
 */
export async function isSpeechRecognitionIdle(): Promise<boolean> {
  if (!cachedSpeechModule) return true;
  try {
    return (await cachedSpeechModule.getStateAsync()) === 'inactive';
  } catch {
    return false;
  }
}

export async function getSpeechLocaleAvailability(languageCode: string): Promise<SpeechLocaleAvailability | null> {
  const speechModule = await loadSpeechRecognitionModule();
  if (!speechModule) return null;

  const androidRecognitionServicePackage = resolveAndroidRecognitionServiceOverride(speechModule);

  try {
    const supportedLocales = await speechModule.getSupportedLocales?.({ androidRecognitionServicePackage });
    const installedLocales = supportedLocales?.installedLocales ?? [];
    const normalizedLanguage = normalizeLocale(languageCode);
    const isInstalled = installedLocales.some((locale) => normalizeLocale(locale) === normalizedLanguage);

    return {
      isInstalled,
      installedLocales,
      androidRecognitionServicePackage,
    };
  } catch (error) {
    if (__DEV__) {
      console.warn('[nativeSpeech] failed to read supported locales', error);
    }
    return {
      isInstalled: false,
      installedLocales: [],
      androidRecognitionServicePackage,
    };
  }
}

/**
 * Ensure offline STT model is available and trigger download if needed (Android 13+).
 * Returns true if the model is already installed or download was successful.
 * Returns false if offline recognition is not supported or download was cancelled.
 */
export async function ensureOfflineSttModel(
  locale: string,
  showDownloadPrompt?: (locale: string) => Promise<void>
): Promise<boolean> {
  // iOS and web don't support offline packs
  if (Platform.OS !== 'android') {
    if (__DEV__) {
      console.log('[nativeSpeech] offline model not available on this platform', { platform: Platform.OS });
    }
    return false;
  }

  // triggerModelDownload/checkRecognitionSupport are Android 13+ (API 33) only.
  // Below that the app still dictates, just without offline model management.
  const androidApi = Number(Platform.Version);
  if (androidApi < LOCALE_INTROSPECTION_MIN_API) {
    if (__DEV__) {
      console.log('[nativeSpeech] offline models require Android 13+', { androidApi });
    }
    return false;
  }

  const speechModule = await loadSpeechRecognitionModule();
  if (!speechModule) return false;

  try {
    // Check if model is already installed
    const supported = await speechModule.getSupportedLocales?.({
      androidRecognitionServicePackage: 'com.google.android.as',
    });
    const installedLocales = supported?.installedLocales ?? [];

    if (installedLocales.includes(locale)) {
      if (__DEV__) {
        console.log('[nativeSpeech] offline model already installed', { locale });
      }
      return true;
    }

    if (showDownloadPrompt) {
      await showDownloadPrompt(locale);
      const supported2 = await speechModule.getSupportedLocales?.({
        androidRecognitionServicePackage: 'com.google.android.as',
      });
      const installedLocales2 = supported2?.installedLocales ?? [];
      return installedLocales2.includes(locale);
    }

    if (__DEV__) {
      console.warn('[nativeSpeech] no offline model prompt available');
    }
    return false;
  } catch (error) {
    if (__DEV__) {
      console.warn('[nativeSpeech] failed to ensure offline model', { locale, error });
    }
    return false;
  }
}

const getCapabilityPlatform = (): 'android' | 'ios' | 'web' => {
  if (Platform.OS === 'android') return 'android';
  if (Platform.OS === 'web') return 'web';
  return 'ios';
};

const getAndroidApiLevel = (): number | null =>
  Platform.OS === 'android' ? Number(Platform.Version) : null;

export type DeviceSpeechCapability = SpeechCapability & {
  androidRecognitionServicePackage?: string;
};

async function computeSpeechCapability(
  speechModule: ExpoSpeechRecognitionModuleType | null,
  languageCode: string,
  canRecordAudio: boolean
): Promise<DeviceSpeechCapability> {
  if (!speechModule) {
    // No native module means there is no system recognizer to use.
    return resolveSpeechCapability({
      platform: getCapabilityPlatform(),
      androidApiLevel: getAndroidApiLevel(),
      recognitionAvailable: false,
      onDeviceRecognitionSupported: false,
      installedLocales: [],
      requestedLocale: languageCode,
      appLocales: APP_TRANSCRIPTION_LOCALES,
      canRecordAudio,
    });
  }

  const androidRecognitionServicePackage = resolveAndroidRecognitionServiceOverride(speechModule);

  let recognitionAvailable = false;
  try {
    recognitionAvailable = speechModule.isRecognitionAvailable();
  } catch {
    /* treated as unavailable */
  }

  let onDeviceRecognitionSupported = false;
  try {
    onDeviceRecognitionSupported = speechModule.supportsOnDeviceRecognition?.() ?? false;
  } catch {
    /* treated as unsupported */
  }

  // Resolves to an empty list below API 33; the capability ladder treats that
  // as "unknown", never as "nothing installed".
  let installedLocales: string[] = [];
  try {
    const supported = await speechModule.getSupportedLocales?.({ androidRecognitionServicePackage });
    installedLocales = supported?.installedLocales ?? [];
  } catch (error) {
    if (__DEV__) {
      console.warn('[nativeSpeech] failed to read supported locales for capability', error);
    }
  }

  const capability = resolveSpeechCapability({
    platform: getCapabilityPlatform(),
    androidApiLevel: getAndroidApiLevel(),
    recognitionAvailable,
    onDeviceRecognitionSupported,
    installedLocales,
    requestedLocale: languageCode,
    appLocales: APP_TRANSCRIPTION_LOCALES,
    canRecordAudio,
  });

  if (__DEV__) {
    console.log('[nativeSpeech] capability', {
      languageCode,
      tier: capability.tier,
      reason: capability.reason,
      androidApiLevel: getAndroidApiLevel(),
      installedLocales: installedLocales.length,
      localAlternatives: capability.localAlternatives,
    });
  }

  return { ...capability, androidRecognitionServicePackage };
}

/**
 * Resolves what dictation this device can deliver for `languageCode`.
 *
 * Pass `microphoneAvailable: false` once the device is known to have no usable
 * microphone. A missing recognizer also makes voice unavailable.
 */
export async function resolveDeviceSpeechCapability(
  languageCode: string,
  options?: { microphoneAvailable?: boolean }
): Promise<DeviceSpeechCapability> {
  const speechModule = await loadSpeechRecognitionModule();
  return computeSpeechCapability(speechModule, languageCode, options?.microphoneAvailable ?? true);
}

export async function startNativeSpeechSession(
  languageCode: string,
  options?: NativeSpeechOptions
): Promise<NativeSpeechSession | null> {
  // Increment session counter to uniquely identify this session
  const sessionId = ++globalSessionCounter;

  if (__DEV__) {
    console.log('[nativeSpeech] session starting', { sessionId });
  }

  // Ensure the module is loaded asynchronously
  const speechModule = await loadSpeechRecognitionModule();
  if (options?.signal?.aborted) return null;
  if (!speechModule) {
    if (__DEV__) {
      console.warn('[nativeSpeech] no module, cannot start session', { sessionId });
    }
    return null;
  }

  try {
    const available = speechModule.isRecognitionAvailable();
    if (!available) {
      if (__DEV__) {
        console.warn('[nativeSpeech] recognition unavailable', { platform: Platform.OS });
      }
      return null;
    }

    const capability = await computeSpeechCapability(speechModule, languageCode, true);
    if (options?.signal?.aborted) return null;
    const { androidRecognitionServicePackage, requiresOnDeviceRecognition } = capability;
    // Microphone access also authorizes Android and on-device iOS recognition.
    // Network-capable iOS recognition requires a separate speech authorization.
    // Resolve it before start() can trigger an asynchronous system prompt after
    // the caller has enabled its inactive/background cleanup and restored focus.
    let permissionsAlreadySatisfied = Boolean(options?.permissionAlreadyGranted && (
      Platform.OS === 'android' || (Platform.OS === 'ios' && requiresOnDeviceRecognition)
    ));
    if (Platform.OS === 'ios' && !permissionsAlreadySatisfied) {
      const currentPermissions = await speechModule.getPermissionsAsync?.();
      permissionsAlreadySatisfied = currentPermissions?.granted === true;
    }

    if (options?.signal?.aborted) return null;

    // Web doesn't need (or support) permission requests; avoid noisy warnings
    const permissions = Platform.OS === 'web'
      ? { granted: hasWebSpeechAPI() }
      : permissionsAlreadySatisfied
        ? { granted: true }
        : await speechModule.requestPermissionsAsync();
    if (options?.signal?.aborted) return null;
    if (!permissions.granted) {
      if (__DEV__) {
        console.warn('[nativeSpeech] permissions not granted', permissions);
      }
      if (Platform.OS === 'ios') throw new Error('speech_permission_denied');
      return null;
    }

    if (Platform.OS === 'ios' && !permissionsAlreadySatisfied) {
      await waitForPermissionActivityToSettle(options?.signal);
    }

    if (options?.signal?.aborted) return null;

    const qaAudioSource = await getNativeQaSpeechAudioSource();
    const usesCaptureSession = Platform.OS === 'ios' && !!options?.iosUseCaptureSession && !qaAudioSource;
    if (options?.signal?.aborted) return null;
    if (__DEV__) {
      const service = speechModule.getDefaultRecognitionService?.();
      const supportsOnDevice = speechModule.supportsOnDeviceRecognition?.();
      console.log('[nativeSpeech] start', {
        languageCode,
        usesCaptureSession,
        service,
        androidRecognitionServicePackage,
        supportsOnDevice,
        requiresOnDeviceRecognition,
        tier: capability.tier,
      });
    }

    await ensureSpeechModuleInactive(speechModule);
    if (options?.signal?.aborted) return null;

    let ended = false;
    let stopRequested = false;
    let unexpectedEndNotified = false;
    let lastPartial = '';
    let lastPublishedPreview = '';
    let lastError: { code?: string; message?: string } | null = null;
    let startedListening = false;
    let inputDetected = false;
    let sawVolume = false;
    const reportInput = () => {
      if (inputDetected || ended || stopRequested) return;
      inputDetected = true;
      options?.onInputDetected?.();
    };
    let finalChunks: string[] = [];

    let resolveEnd: (() => void) | null = null;
    const endPromise = new Promise<void>((resolve) => {
      resolveEnd = () => {
        ended = true;
        options?.onListeningChange?.(false);
        resolve();
      };
    });
    const notifyUnexpectedEnd = () => {
      if (stopRequested || unexpectedEndNotified) return;
      unexpectedEndNotified = true;
      options?.onEnd?.();
    };

    const subscriptions: ReturnType<typeof speechModule.addListener>[] = [];
    let released = false;
    const listen = <K extends keyof ExpoSpeechRecognitionNativeEventMap>(
      name: K,
      onEvent: (event: ExpoSpeechRecognitionNativeEventMap[K]) => void,
    ) => {
      const handleEvent = (event: ExpoSpeechRecognitionNativeEventMap[K]) => {
        if (!released && sessionId === globalSessionCounter) onEvent(event);
      };
      subscriptions.push(speechModule.addListener(name, handleEvent as ExpoSpeechRecognitionNativeEvents[K]));
    };

    const cleanup = () => {
      if (released) return;
      released = true;
      resolveEnd = null;
      for (const subscription of subscriptions.splice(0)) {
        try {
          subscription.remove();
        } catch {
          // The native emitter may already be torn down when the app loses its audio session.
        }
      }
      options?.onListeningChange?.(false);
      publishVoiceLevel(VOICE_LEVEL_SILENT);

      if (__DEV__) {
        console.log('[nativeSpeech] cleanup complete', { sessionId });
      }
    };

    try {
      listen('start', () => {
        if (ended || stopRequested) return;
        startedListening = true;
        options?.onListeningChange?.(true);
      });

      listen('result', (event) => {
        const transcript = event.results?.[0]?.transcript?.trim();
        if (!transcript) {
          return;
        }

        reportInput();
        if (event.isFinal) {
          if (__DEV__) {
            console.log('[nativeSpeech] result', {
              sessionId,
              isFinal: event.isFinal,
              textLength: transcript.length,
            });
          }
          finalChunks = mergeFinalChunk(finalChunks, transcript);
          lastPartial = '';
        } else {
          if (transcript === lastPartial) return;
          lastPartial = transcript;
        }

        const preview = buildPreview(finalChunks, lastPartial);
        if (preview && preview !== lastPublishedPreview && options?.onPartial) {
          lastPublishedPreview = preview;
          options.onPartial(preview);
        }
      });

      listen('end', () => {
        if (__DEV__) {
          console.log('[nativeSpeech] end', { sessionId });
        }
        resolveEnd?.();
        notifyUnexpectedEnd();
      });

      listen('audioend', () => {
        if (__DEV__) {
          console.log('[nativeSpeech] audioend', { sessionId });
        }
        options?.onListeningChange?.(false);
      });

      // The level and the first-input indicator carry no audio or text.
      listen('volumechange', (event: { value: number }) => {
        if (ended || stopRequested) return;
        if (!Number.isFinite(event.value)) return;
        sawVolume = true;
        if (event.value > VOICE_LEVEL_SILENT) reportInput();
        publishVoiceLevel(event.value);
      });

      listen('error', (event) => {
        const isBenignClientError = event?.error === 'client';

        // Android can emit ERROR_CLIENT when we stop/abort; treat it as noise unless debugging.
        if (isBenignClientError) {
          if (__DEV__) {
            console.log('[nativeSpeech] client error ignored after stop/abort', { sessionId });
          }
          resolveEnd?.();
          notifyUnexpectedEnd();
          return;
        }

        console.warn('[nativeSpeech] error', { sessionId, code: event?.error });
        lastError = { code: event.error, message: event.message };
        resolveEnd?.();
        notifyUnexpectedEnd();
      });

      speechModule.start({
        lang: languageCode,
        interimResults: true,
        addsPunctuation: true,
        // Web and iOS keep listening through pauses until the user stops. Non-continuous
        // iOS 18+ ends the session at the first pause-final result (about 2 s of silence).
        // Android stays non-continuous and restarts hands-free (shouldRestartHandsFreeSpeech).
        continuous: Platform.OS === 'web' || Platform.OS === 'ios',
        requiresOnDeviceRecognition,
        androidRecognitionServicePackage,
        ...(usesCaptureSession ? { iosUseCaptureSession: true } : {}),
        ...(qaAudioSource ? { audioSource: qaAudioSource } : {}),
        volumeChangeEventOptions: { enabled: true, intervalMillis: 80 },
      });
    } catch (error) {
      cleanup();
      throw error;
    }

    const stop = async () => {
      stopRequested = true;
      options?.onListeningChange?.(false);
      if (!ended) {
        try {
          speechModule.stop();
        } catch {
          /* no-op */
        }
        let endTimeout: ReturnType<typeof setTimeout> | undefined;
        try {
          await Promise.race([
            endPromise,
            new Promise<void>((resolve) => {
              endTimeout = setTimeout(resolve, END_TIMEOUT_MS);
            }),
          ]);
        } finally {
          if (endTimeout) {
            clearTimeout(endTimeout);
          }
        }
      }

      cleanup();

      // Exactly what onPartial last showed: an interruption or a slow recognizer
      // ends the session without turning the phrase in progress into a final result.
      const transcript = buildPreview(finalChunks, lastPartial).trim();
      // The recognizer stops its engine but leaves the shared AVAudioSession
      // active. Release a silent input before the next user-initiated retry.
      if (
        Platform.OS === 'ios' && options?.onInputDetected && !qaAudioSource && !usesCaptureSession
        && sessionId === globalSessionCounter && startedListening && ended
        && sawVolume && !inputDetected && !transcript
      ) {
        try {
          speechModule.setAudioSessionActiveIOS?.(false, { notifyOthersOnDeactivation: true });
        } catch {
          // A route change or interruption may already have released it.
        }
      }
      if (__DEV__) {
        console.log('[nativeSpeech] stop result', {
          startedListening,
          hasText: Boolean(transcript),
          inputDetected,
          errorCode: lastError?.code,
        });
      }
      return {
        transcript,
        error: lastError?.message,
        errorCode: lastError?.code,
        startedListening,
      };
    };

    const abort = () => {
      stopRequested = true;
      if (!ended) {
        try {
          speechModule.abort();
        } catch {
          /* no-op */
        }
        resolveEnd?.();
      }
      cleanup();
    };

    return { stop, abort, usesCaptureSession };
  } catch (error) {
    if (error instanceof Error && error.message === 'speech_permission_denied') throw error;
    if (__DEV__) {
      console.warn('[nativeSpeech] failed to start', error);
    }
    return null;
  }
}

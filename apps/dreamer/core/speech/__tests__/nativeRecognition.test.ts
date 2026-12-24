import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import {
  __setCachedSpeechModuleForTests,
  buildPreview,
  ensureOfflineSttModel,
  getSpeechLocaleAvailability,
  HANDS_FREE_EMPTY_RESTART_LIMIT,
  mergeFinalChunk,
  resolveDeviceSpeechCapability,
  shouldRestartHandsFreeSpeech,
  startNativeSpeechSession,
  supportsCaptureSessionIOS,
} from '../nativeRecognition';


describe('shouldRestartHandsFreeSpeech', () => {
  const listening = {
    platform: 'android' as const,
    dictationIntent: 'listening' as const,
    stopRequested: false,
    restartInFlight: false,
  };

  it('restarts after an unsolicited Android native end while listening', () => {
    expect(shouldRestartHandsFreeSpeech(listening)).toBe(true);
  });

  it('does not restart while paused, stopped, or already restarting', () => {
    expect(shouldRestartHandsFreeSpeech({ ...listening, dictationIntent: 'paused' })).toBe(false);
    expect(shouldRestartHandsFreeSpeech({ ...listening, dictationIntent: 'idle' })).toBe(false);
    expect(shouldRestartHandsFreeSpeech({ ...listening, stopRequested: true })).toBe(false);
    expect(shouldRestartHandsFreeSpeech({ ...listening, restartInFlight: true })).toBe(false);
  });

  it('does not restart on iOS or web, where native end is not a hands-free seam', () => {
    expect(shouldRestartHandsFreeSpeech({ ...listening, platform: 'ios' })).toBe(false);
    expect(shouldRestartHandsFreeSpeech({ ...listening, platform: 'web' })).toBe(false);
  });

  it('stops empty-end restart loops without blocking a later user resume', () => {
    expect(
      shouldRestartHandsFreeSpeech({
        ...listening,
        consecutiveEmptyRestarts: HANDS_FREE_EMPTY_RESTART_LIMIT,
      })
    ).toBe(false);
    expect(
      shouldRestartHandsFreeSpeech({
        ...listening,
        consecutiveEmptyRestarts: HANDS_FREE_EMPTY_RESTART_LIMIT - 1,
      })
    ).toBe(true);
  });
});

describe('mergeFinalChunk', () => {
  it('replaces the last chunk when the new chunk extends it', () => {
    const result = mergeFinalChunk(['je dors'], 'je dors dans mon lit');

    expect(result).toEqual(['je dors dans mon lit']);
  });

  it('ignores a shorter duplicate chunk', () => {
    const result = mergeFinalChunk(['hello world'], 'hello');

    expect(result).toEqual(['hello world']);
  });

  it('keeps existing when chunk is identical', () => {
    const result = mergeFinalChunk(['bonjour'], 'Bonjour   ');

    expect(result).toEqual(['bonjour']);
  });

  it('appends unrelated chunks', () => {
    const result = mergeFinalChunk(['first chunk'], 'second part');

    expect(result).toEqual(['first chunk', 'second part']);
  });

  it('returns original list for empty input', () => {
    const result = mergeFinalChunk(['kept'], '   ');

    expect(result).toEqual(['kept']);
  });
});

describe('buildPreview', () => {
  it('avoids duplication when partial extends last final chunk', () => {
    // Scenario: user says "J'ai fait un rêve", it becomes final,
    // then continues with "étrange" but STT sends full sentence as partial
    const finalChunks = ["J'ai fait un rêve"];
    const lastPartial = "J'ai fait un rêve étrange";

    const result = buildPreview(finalChunks, lastPartial);

    // Should NOT be "J'ai fait un rêve J'ai fait un rêve étrange"
    expect(result).toBe("J'ai fait un rêve étrange");
  });

  it('concatenates when partial is unrelated to final chunks', () => {
    const finalChunks = ['première phrase'];
    const lastPartial = 'deuxième phrase';

    const result = buildPreview(finalChunks, lastPartial);

    expect(result).toBe('première phrase deuxième phrase');
  });

  it('preserves earlier chunks when partial extends only the last one', () => {
    const finalChunks = ['début du rêve', 'ensuite il y avait'];
    const lastPartial = 'ensuite il y avait un chat';

    const result = buildPreview(finalChunks, lastPartial);

    expect(result).toBe('début du rêve ensuite il y avait un chat');
  });

  it('returns only partial when no final chunks and partial exists', () => {
    const result = buildPreview([], 'just a partial');

    expect(result).toBe('just a partial');
  });

  it('returns final chunks when partial is empty', () => {
    const result = buildPreview(['chunk one', 'chunk two'], '');

    expect(result).toBe('chunk one chunk two');
  });

  it('handles case and spacing differences', () => {
    const finalChunks = ['Hello world'];
    const lastPartial = 'hello world how are you';

    const result = buildPreview(finalChunks, lastPartial);

    expect(result).toBe('hello world how are you');
  });

  it('returns empty string when both inputs are empty', () => {
    const result = buildPreview([], '');

    expect(result).toBe('');
  });

  it('prefers a corrected partial when most token positions still match', () => {
    const finalChunks = ['one two three four five six seven eight nine ten'];
    const lastPartial = 'one two three four five six seven eight nine eleven';

    const result = buildPreview(finalChunks, lastPartial);

    expect(result).toBe(lastPartial);
  });
});

describe('native speech module integration', () => {
  beforeEach(() => {
    const { AppState } = require('react-native');
    AppState.currentState = 'active';
  });

  afterEach(async () => {
    const { Platform } = require('react-native');
    Platform.OS = 'web';
    delete (Platform as any).Version;
    __setCachedSpeechModuleForTests(undefined);
    jest.restoreAllMocks();
  });

  it('returns null locale availability when module is missing', async () => {
    __setCachedSpeechModuleForTests(null);

    const availability = await getSpeechLocaleAvailability('en-US');

    expect(availability).toBeNull();
  });

  it('detects installed locales and Android override', async () => {
    const { Platform } = require('react-native');
    Platform.OS = 'android';
    (Platform as any).Version = 34;

    const speechModule = {
      getDefaultRecognitionService: () => ({ packageName: 'com.openai.chatgpt' }),
      getSpeechRecognitionServices: () => ['com.google.android.as', 'com.other'],
      getSupportedLocales: jest.fn().mockResolvedValue({ installedLocales: ['en-US', 'fr-FR'] }),
    } as any;

    __setCachedSpeechModuleForTests(speechModule);

    const availability = await getSpeechLocaleAvailability('fr-FR');

    expect(availability?.isInstalled).toBe(true);
    expect(availability?.androidRecognitionServicePackage).toBe('com.google.android.as');
  });

  it('returns default locale availability when lookup fails', async () => {
    const { Platform } = require('react-native');
    Platform.OS = 'android';
    (Platform as any).Version = 34;

    const speechModule = {
      getDefaultRecognitionService: () => ({ packageName: 'com.openai.chatgpt' }),
      getSpeechRecognitionServices: () => ['com.google.android.as'],
      getSupportedLocales: jest.fn().mockRejectedValue(new Error('nope')),
    } as any;

    __setCachedSpeechModuleForTests(speechModule);

    const availability = await getSpeechLocaleAvailability('en-US');

    expect(availability?.isInstalled).toBe(false);
    expect(availability?.installedLocales).toEqual([]);
  });

  it('ensures offline model only on supported Android versions', async () => {
    const { Platform } = require('react-native');
    Platform.OS = 'ios';
    (Platform as any).Version = 16;

    const unsupported = await ensureOfflineSttModel('en-US');
    expect(unsupported).toBe(false);

    Platform.OS = 'android';
    (Platform as any).Version = 30;

    const tooOld = await ensureOfflineSttModel('en-US');
    expect(tooOld).toBe(false);
  });

  it('returns false when offline model is missing and no handler exists', async () => {
    const { Platform } = require('react-native');
    Platform.OS = 'android';
    (Platform as any).Version = 34;

    const speechModule = {
      getSupportedLocales: jest.fn().mockResolvedValue({ installedLocales: [] }),
    } as any;

    __setCachedSpeechModuleForTests(speechModule);

    const result = await ensureOfflineSttModel('en-US');

    expect(result).toBe(false);
  });

  it('awaits the offline model prompt before checking installation again', async () => {
    const { Platform } = require('react-native');
    Platform.OS = 'android';
    (Platform as any).Version = 34;

    const getSupportedLocales = jest.fn()
      .mockResolvedValueOnce({ installedLocales: [] })
      .mockResolvedValueOnce({ installedLocales: ['en-US'] });

    const speechModule = {
      getSupportedLocales,
    } as any;

    __setCachedSpeechModuleForTests(speechModule);

    let started!: () => void;
    const opened = new Promise<void>((resolve) => { started = resolve; });
    let close!: () => void;
    const dismissed = new Promise<void>((resolve) => { close = resolve; });
    const show = jest.fn(() => {
      started();
      return dismissed;
    });
    const resultPromise = ensureOfflineSttModel('en-US', show);
    await opened;

    expect(show).toHaveBeenCalledWith('en-US');
    expect(getSupportedLocales).toHaveBeenCalledTimes(1);
    close();

    await expect(resultPromise).resolves.toBe(true);
    expect(getSupportedLocales).toHaveBeenCalledTimes(2);
  });

  it('returns null when recognition is unavailable', async () => {
    const { Platform } = require('react-native');
    Platform.OS = 'ios';

    const speechModule = {
      isRecognitionAvailable: () => false,
      requestPermissionsAsync: async () => ({ granted: true }),
      addListener: jest.fn(),
    } as any;

    __setCachedSpeechModuleForTests(speechModule);

    const session = await startNativeSpeechSession('en-US');

    expect(session).toBeNull();
  });

  it('reports denied iOS permissions separately from unavailable recognition', async () => {
    const { Platform } = require('react-native');
    Platform.OS = 'ios';

    const speechModule = {
      isRecognitionAvailable: () => true,
      requestPermissionsAsync: async () => ({ granted: false }),
      addListener: jest.fn(),
    } as any;

    __setCachedSpeechModuleForTests(speechModule);

    await expect(startNativeSpeechSession('en-US')).rejects.toThrow('speech_permission_denied');
  });

  it('does not reopen Android permissions when the caller already granted microphone access', async () => {
    const { Platform } = require('react-native');
    Platform.OS = 'android';
    (Platform as any).Version = 36;

    const requestPermissionsAsync = jest.fn(async () => ({ granted: true }));
    const speechModule = {
      isRecognitionAvailable: () => true,
      requestPermissionsAsync,
      supportsOnDeviceRecognition: () => false,
      supportsRecording: () => true,
      getStateAsync: async () => 'inactive',
      start: jest.fn(),
      abort: jest.fn(),
      addListener: jest.fn(() => ({ remove: jest.fn() })),
    } as any;

    __setCachedSpeechModuleForTests(speechModule);

    const session = await startNativeSpeechSession('fr-FR', {
      permissionAlreadyGranted: true,
    });

    expect(session).not.toBeNull();
    expect(speechModule.start).toHaveBeenCalledWith(expect.not.objectContaining({
      recordingOptions: expect.anything(),
    }));
    expect(requestPermissionsAsync).not.toHaveBeenCalled();
    expect(speechModule.start).toHaveBeenCalledTimes(1);
    session?.abort();
  });

  it('passes guarded QA audio to the actual native start boundary on iOS and Android', async () => {
    // Regression: resolving a valid fixture alone is insufficient if start()
    // silently omits it and listens to the microphone instead. Native runs must
    // prove actual recognition; this check isolates that wiring failure.
    const qaAudio = require('../nativeQaAudio');
    const source = { uri: 'file:///fixture.wav', audioChannels: 1, audioEncoding: 2, sampleRate: 16000 };
    jest.spyOn(qaAudio, 'getNativeQaSpeechAudioSource').mockResolvedValue(source);
    const { Platform } = require('react-native');
    for (const platform of ['ios', 'android']) {
      Platform.OS = platform;
      (Platform as any).Version = platform === 'ios' ? 18 : 36;
      const nativeStart = jest.fn();
      const speechModule = {
        isRecognitionAvailable: () => true,
        supportsOnDeviceRecognition: () => true,
        getSupportedLocales: async () => ({ installedLocales: ['en-US'] }),
        supportsRecording: () => true,
        getStateAsync: async () => 'inactive',
        start: nativeStart,
        abort: jest.fn(),
        addListener: jest.fn(() => ({ remove: jest.fn() })),
      } as any;
      __setCachedSpeechModuleForTests(speechModule);
      const session = await startNativeSpeechSession('en-US', { permissionAlreadyGranted: true });
      expect(session).not.toBeNull();
      expect(nativeStart).toHaveBeenCalledWith(expect.objectContaining({
        audioSource: source, lang: 'en-US', interimResults: true,
      }));
      session?.abort();
    }
  });

  it.each(['subscribe', 'start'] as const)('releases partial subscriptions and allows retry after native %s failure', async (failure: 'subscribe' | 'start') => {
    const { Platform } = require('react-native');
    Platform.OS = 'android';
    Platform.Version = 34;
    let failing = true;
    const active = new Map<string, (event?: any) => void>();
    const attemptedRemovals: string[] = [];
    const speechModule = {
      isRecognitionAvailable: () => true,
      requestPermissionsAsync: async () => ({ granted: true }),
      getStateAsync: async () => 'inactive',
      start: jest.fn(() => {
        if (failing && failure === 'start') throw new Error('Cannot start recognition');
      }),
      abort: jest.fn(),
      addListener(event: string, cb: (payload?: any) => void) {
        if (failing && failure === 'subscribe' && event === 'audioend') throw new Error('Cannot subscribe');
        active.set(event, cb);
        return { remove() {
          attemptedRemovals.push(event);
          if (failing && event === 'result') throw new Error('Cannot detach from emitter');
          active.delete(event);
        } };
      },
    };
    __setCachedSpeechModuleForTests(speechModule as any);

    const onPartial = jest.fn();
    await expect(startNativeSpeechSession('en-US', { onPartial })).resolves.toBeNull();
    expect(speechModule.start).toHaveBeenCalledTimes(failure === 'start' ? 1 : 0);
    expect(attemptedRemovals).toContain('result');
    expect([...active.keys()]).toEqual(['result']);
    active.get('result')?.({ results: [{ transcript: 'late result' }], isFinal: false });
    expect(onPartial).not.toHaveBeenCalled();

    failing = false;
    const next = await startNativeSpeechSession('en-US', { onPartial });
    expect(next).not.toBeNull();
    active.get('result')?.({ results: [{ transcript: 'next recording' }], isFinal: false });
    expect(onPartial).toHaveBeenCalledWith('next recording');
    next!.abort();
    expect(active.size).toBe(0);
  });

  it('publishes only changed previews while preserving final results across sessions', async () => {
    const { Platform } = require('react-native');
    Platform.OS = 'ios';
    (Platform as any).Version = 17;

    const listeners = new Map<string, (event?: any) => void>();
    const speechModule = {
      isRecognitionAvailable: () => true,
      requestPermissionsAsync: async () => ({ granted: true }),
      supportsOnDeviceRecognition: () => false,
      supportsRecording: () => true,
      getDefaultRecognitionService: () => ({ packageName: 'com.google.android.as' }),
      getSpeechRecognitionServices: () => [],
      getSupportedLocales: async () => ({ installedLocales: ['en-US'] }),
      getStateAsync: async () => 'inactive',
      start: jest.fn(),
      stop: jest.fn(() => {
        listeners.get('end')?.();
      }),
      abort: jest.fn(),
      addListener: jest.fn((event: string, cb: (payload?: any) => void) => {
        listeners.set(event, cb);
        return { remove: jest.fn() };
      }),
    } as any;

    __setCachedSpeechModuleForTests(speechModule);

    const clearTimeoutSpy = jest.spyOn(global, 'clearTimeout');
    const onPartial = jest.fn();
    const session = await startNativeSpeechSession('en-US', { onPartial });

    expect(session).not.toBeNull();

    for (let i = 0; i < 100; i++) {
      listeners.get('result')?.({ results: [{ transcript: 'hello' }], isFinal: false });
    }
    listeners.get('result')?.({ results: [{ transcript: 'hello wurld' }], isFinal: false });
    listeners.get('result')?.({ results: [{ transcript: 'hello world' }], isFinal: false });
    listeners.get('result')?.({ results: [{ transcript: 'hello world' }], isFinal: true });
    listeners.get('result')?.({ results: [{ transcript: 'hello world' }], isFinal: true });
    listeners.get('audioend')?.({ uri: 'file://audio.pcm' });

    const result = await session!.stop();

    expect(onPartial.mock.calls).toEqual([
      ['hello'],
      ['hello wurld'],
      ['hello world'],
    ]);
    expect(result.transcript).toBe('hello world');
    expect(result).not.toHaveProperty('recordedUri');
    expect(clearTimeoutSpy).toHaveBeenCalled();

    const nextSession = await startNativeSpeechSession('en-US', { onPartial });
    listeners.get('result')?.({ results: [{ transcript: 'hello' }], isFinal: true });
    expect(onPartial).toHaveBeenLastCalledWith('hello');
    expect(onPartial).toHaveBeenCalledTimes(4);
    await expect(nextSession!.stop()).resolves.toMatchObject({ transcript: 'hello' });
  });

  const androidTerminalEvents = [
    { event: 'end', payload: undefined },
    { event: 'error', payload: { error: 'client', message: 'Other client side errors.' } },
  ] as const;

  it.each(androidTerminalEvents)('preserves partial speech and notifies the caller once after Android $event', async ({ event, payload }: typeof androidTerminalEvents[number]) => {
    const { Platform } = require('react-native');
    Platform.OS = 'android';
    (Platform as any).Version = 36;

    const listeners = new Map<string, (event?: any) => void>();
    const speechModule = {
      isRecognitionAvailable: () => true,
      requestPermissionsAsync: async () => ({ granted: true }),
      supportsOnDeviceRecognition: () => false,
      supportsRecording: () => true,
      getStateAsync: async () => 'inactive',
      start: jest.fn(),
      stop: jest.fn(() => {
        listeners.get('end')?.();
      }),
      abort: jest.fn(),
      addListener: jest.fn((event: string, cb: (payload?: any) => void) => {
        listeners.set(event, cb);
        return { remove: jest.fn() };
      }),
    } as any;

    __setCachedSpeechModuleForTests(speechModule);

    const onEnd = jest.fn();
    const onListeningChange = jest.fn();
    const session = await startNativeSpeechSession('en-US', { onEnd, onListeningChange });
    expect(onListeningChange).not.toHaveBeenCalled();
    listeners.get('start')?.();
    expect(onListeningChange).toHaveBeenLastCalledWith(true);

    listeners.get('result')?.({ results: [{ transcript: 'remember the garden' }], isFinal: false });
    listeners.get(event)?.(payload);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onListeningChange).toHaveBeenLastCalledWith(false);
    listeners.get('start')?.();
    expect(onListeningChange).toHaveBeenLastCalledWith(false);

    listeners.get('end')?.();
    const result = await session!.stop();
    expect(result.transcript).toBe('remember the garden');
    expect(result.errorCode).toBeUndefined();
    expect(result.error).toBeUndefined();
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it.each(androidTerminalEvents)('preserves final speech without triggering a restart when explicit stop emits Android $event', async ({ event, payload }: typeof androidTerminalEvents[number]) => {
    const { Platform } = require('react-native');
    Platform.OS = 'android';
    (Platform as any).Version = 36;

    const listeners = new Map<string, (event?: any) => void>();
    const speechModule = {
      isRecognitionAvailable: () => true,
      requestPermissionsAsync: async () => ({ granted: true }),
      supportsOnDeviceRecognition: () => false,
      supportsRecording: () => true,
      getStateAsync: async () => 'inactive',
      start: jest.fn(),
      stop: jest.fn(() => {
        listeners.get(event)?.(payload);
      }),
      abort: jest.fn(),
      addListener: jest.fn((event: string, cb: (payload?: any) => void) => {
        listeners.set(event, cb);
        return { remove: jest.fn() };
      }),
    } as any;

    __setCachedSpeechModuleForTests(speechModule);

    const onEnd = jest.fn();
    const session = await startNativeSpeechSession('en-US', { onEnd });

    listeners.get('result')?.({ results: [{ transcript: 'beside the lake' }], isFinal: true });
    const result = await session!.stop();

    expect(result.transcript).toBe('beside the lake');
    expect(result.errorCode).toBeUndefined();
    expect(result.error).toBeUndefined();
    expect(onEnd).not.toHaveBeenCalled();
  });

  it('captures error events during a session', async () => {
    const { Platform } = require('react-native');
    Platform.OS = 'ios';
    (Platform as any).Version = 17;

    const listeners = new Map<string, (event?: any) => void>();
    const speechModule = {
      isRecognitionAvailable: () => true,
      requestPermissionsAsync: async () => ({ granted: true }),
      supportsOnDeviceRecognition: () => false,
      supportsRecording: () => false,
      getStateAsync: async () => 'inactive',
      start: jest.fn(),
      stop: jest.fn(() => {
        listeners.get('end')?.();
      }),
      abort: jest.fn(),
      addListener: jest.fn((event: string, cb: (payload?: any) => void) => {
        listeners.set(event, cb);
        return { remove: jest.fn() };
      }),
    } as any;

    __setCachedSpeechModuleForTests(speechModule);

    const session = await startNativeSpeechSession('en-US');
    listeners.get('error')?.({ error: 'network', message: 'lost' });

    const result = await session!.stop();

    expect(result.error).toBe('lost');
    expect(result.errorCode).toBe('network');
    expect(result.startedListening).toBe(false);
  });

  it('reports a session that reached listening before its error', async () => {
    const { Platform } = require('react-native');
    Platform.OS = 'ios';
    (Platform as any).Version = 17;

    const listeners = new Map<string, (event?: any) => void>();
    const speechModule = {
      isRecognitionAvailable: () => true,
      requestPermissionsAsync: async () => ({ granted: true }),
      supportsOnDeviceRecognition: () => false,
      supportsRecording: () => false,
      getStateAsync: async () => 'inactive',
      start: jest.fn(),
      stop: jest.fn(() => {
        listeners.get('end')?.();
      }),
      abort: jest.fn(),
      addListener: jest.fn((event: string, cb: (payload?: any) => void) => {
        listeners.set(event, cb);
        return { remove: jest.fn() };
      }),
    } as any;

    __setCachedSpeechModuleForTests(speechModule);

    const session = await startNativeSpeechSession('en-US');
    listeners.get('start')?.();
    listeners.get('error')?.({ error: 'network', message: 'lost' });

    const result = await session!.stop();

    expect(result.errorCode).toBe('network');
    expect(result.startedListening).toBe(true);
  });
});

describe('resolveDeviceSpeechCapability — Android API levels down to minSdk 28', () => {
  afterEach(() => {
    const { Platform } = require('react-native');
    Platform.OS = 'web';
    delete (Platform as any).Version;
    __setCachedSpeechModuleForTests(undefined);
    jest.restoreAllMocks();
  });

  const androidModule = (overrides: Record<string, unknown> = {}) =>
    ({
      isRecognitionAvailable: jest.fn().mockReturnValue(true),
      supportsOnDeviceRecognition: jest.fn().mockReturnValue(false),
      getSupportedLocales: jest.fn().mockResolvedValue({ installedLocales: [] }),
      getDefaultRecognitionService: jest.fn().mockReturnValue({ packageName: 'com.google.android.as' }),
      getSpeechRecognitionServices: jest.fn().mockReturnValue(['com.google.android.as']),
      ...overrides,
    }) as any;

  // The whole point of lowering minSdk: dictation must still resolve on API 28.
  it.each([28, 29, 30])('keeps dictation available on API %i', async (version: number) => {
    const { Platform } = require('react-native');
    Platform.OS = 'android';
    (Platform as any).Version = version;
    __setCachedSpeechModuleForTests(androidModule());

    const capability = await resolveDeviceSpeechCapability('fr-FR');

    expect(capability.tier).toBe('network');
    expect(capability.requiresOnDeviceRecognition).toBe(false);
  });

  it('does not throw when getSupportedLocales is absent below API 33', async () => {
    const { Platform } = require('react-native');
    Platform.OS = 'android';
    (Platform as any).Version = 28;
    __setCachedSpeechModuleForTests(androidModule({ getSupportedLocales: undefined }));

    const capability = await resolveDeviceSpeechCapability('fr-FR');

    expect(capability.tier).toBe('network');
  });

  it('does not force on-device on API 31 where locales cannot be introspected', async () => {
    const { Platform } = require('react-native');
    Platform.OS = 'android';
    (Platform as any).Version = 31;
    __setCachedSpeechModuleForTests(
      androidModule({ supportsOnDeviceRecognition: jest.fn().mockReturnValue(true) })
    );

    const capability = await resolveDeviceSpeechCapability('fr-FR');

    expect(capability.tier).toBe('network');
    expect(capability.reason).toBe('locale_introspection_unavailable');
  });

  it('prefers on-device on API 33 when the locale is installed', async () => {
    const { Platform } = require('react-native');
    Platform.OS = 'android';
    (Platform as any).Version = 33;
    __setCachedSpeechModuleForTests(
      androidModule({
        supportsOnDeviceRecognition: jest.fn().mockReturnValue(true),
        getSupportedLocales: jest.fn().mockResolvedValue({ installedLocales: ['fr-FR', 'de-DE'] }),
      })
    );

    const capability = await resolveDeviceSpeechCapability('fr-FR');

    expect(capability.tier).toBe('on_device');
    expect(capability.requiresOnDeviceRecognition).toBe(true);
    expect(capability.localAlternatives).toEqual(['de-DE']);
  });

  it('reports unavailable when no recognition service exists', async () => {
    const { Platform } = require('react-native');
    Platform.OS = 'android';
    (Platform as any).Version = 28;
    __setCachedSpeechModuleForTests(
      androidModule({ isRecognitionAvailable: jest.fn().mockReturnValue(false) })
    );

    const capability = await resolveDeviceSpeechCapability('fr-FR');

    expect(capability.tier).toBe('unavailable');
  });

  it('reports unavailable when the native module is missing', async () => {
    const { Platform } = require('react-native');
    Platform.OS = 'android';
    (Platform as any).Version = 28;
    __setCachedSpeechModuleForTests(null);

    const capability = await resolveDeviceSpeechCapability('fr-FR');

    expect(capability.tier).toBe('unavailable');
  });

  it('blocks voice when the microphone is unusable', async () => {
    const { Platform } = require('react-native');
    Platform.OS = 'android';
    (Platform as any).Version = 34;
    __setCachedSpeechModuleForTests(androidModule());

    const capability = await resolveDeviceSpeechCapability('fr-FR', {
      microphoneAvailable: false,
    });

    expect(capability.tier).toBe('unavailable');
  });

  it('survives a native module that throws on availability probes', async () => {
    const { Platform } = require('react-native');
    Platform.OS = 'android';
    (Platform as any).Version = 29;
    __setCachedSpeechModuleForTests(
      androidModule({
        isRecognitionAvailable: jest.fn(() => {
          throw new Error('binder died');
        }),
      })
    );

    const capability = await resolveDeviceSpeechCapability('fr-FR');

    expect(capability.tier).toBe('unavailable');
  });
});

describe('iOS first-use speech authorization', () => {
  const { AppState, Platform } = require('react-native');

  const createSpeechModule = (onDevice = false) => {
    const listeners = new Map<string, (event?: any) => void>();
    const speechModule = {
      isRecognitionAvailable: () => true,
      supportsOnDeviceRecognition: () => onDevice,
      getSupportedLocales: async () => ({ installedLocales: onDevice ? ['fr-FR'] : [] }),
      supportsRecording: () => true,
      getStateAsync: async () => 'inactive',
      getPermissionsAsync: jest.fn(async (): Promise<{ granted: boolean }> => ({ granted: false })),
      requestPermissionsAsync: jest.fn(async (): Promise<{ granted: boolean }> => ({ granted: true })),
      setAudioSessionActiveIOS: jest.fn(),
      start: jest.fn(() => listeners.get('start')?.()),
      stop: jest.fn(() => listeners.get('end')?.()),
      abort: jest.fn(),
      addListener: jest.fn((event: string, callback: (payload?: any) => void) => {
        listeners.set(event, callback);
        return { remove: () => listeners.delete(event) };
      }),
    };
    __setCachedSpeechModuleForTests(speechModule as any);
    return { speechModule, listeners };
  };

  afterEach(() => {
    AppState.currentState = 'active';
    Platform.OS = 'web';
    __setCachedSpeechModuleForTests(undefined);
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('waits for speech authorization and foreground restoration before listening and delivering text', async () => {
    jest.useFakeTimers();
    Platform.OS = 'ios';
    AppState.currentState = 'inactive';
    let onAppStateChange: ((state: string) => void) | undefined;
    const remove = jest.fn();
    jest.spyOn(AppState, 'addEventListener').mockImplementation((...args: any[]) => {
      onAppStateChange = args[1];
      return { remove };
    });
    const { speechModule, listeners } = createSpeechModule();
    let grantSpeech!: (permission: { granted: boolean }) => void;
    speechModule.requestPermissionsAsync.mockImplementation(() => new Promise((resolve) => {
      grantSpeech = resolve;
    }));
    const onListeningChange = jest.fn();
    const onPartial = jest.fn();
    let returned = false;
    const pendingSession = startNativeSpeechSession('fr-FR', {
      permissionAlreadyGranted: true,
      onListeningChange,
      onPartial,
    }).then((session) => { returned = true; return session; });

    await jest.advanceTimersByTimeAsync(0);
    expect(speechModule.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(speechModule.start).not.toHaveBeenCalled();
    expect(returned).toBe(false);
    expect(onListeningChange).not.toHaveBeenCalled();

    grantSpeech({ granted: true });
    await jest.advanceTimersByTimeAsync(1000);
    expect(speechModule.start).not.toHaveBeenCalled();
    expect(returned).toBe(false);

    AppState.currentState = 'active';
    onAppStateChange?.('active');
    await jest.advanceTimersByTimeAsync(299);
    expect(speechModule.start).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1);
    const session = await pendingSession;
    expect(speechModule.start).toHaveBeenCalledTimes(1);
    expect(onListeningChange).toHaveBeenLastCalledWith(true);
    expect(remove).toHaveBeenCalledTimes(1);

    listeners.get('result')?.({ results: [{ transcript: 'Je marche dans un jardin' }], isFinal: false });
    expect(onPartial).toHaveBeenLastCalledWith('Je marche dans un jardin');
    listeners.get('result')?.({ results: [{ transcript: 'Je marche dans un jardin fleuri.' }], isFinal: true });
    await expect(session!.stop()).resolves.toMatchObject({ transcript: 'Je marche dans un jardin fleuri.' });
  });

  it('starts already-authorized iOS network dictation without a prompt or settling delay', async () => {
    jest.useFakeTimers();
    Platform.OS = 'ios';
    AppState.currentState = 'active';
    const { speechModule } = createSpeechModule();
    speechModule.getPermissionsAsync.mockResolvedValue({ granted: true });
    const onListeningChange = jest.fn();

    const pendingSession = startNativeSpeechSession('fr-FR', {
      permissionAlreadyGranted: true,
      onListeningChange,
    });
    await jest.advanceTimersByTimeAsync(0);

    expect(speechModule.start).toHaveBeenCalledTimes(1);
    expect(onListeningChange).toHaveBeenCalledWith(true);
    expect(speechModule.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);
    (await pendingSession)?.abort();
  });

  it('keeps iOS dictation open through pauses and joins the segments it finalizes', async () => {
    jest.useFakeTimers();
    Platform.OS = 'ios';
    AppState.currentState = 'active';
    const { speechModule, listeners } = createSpeechModule();
    speechModule.getPermissionsAsync.mockResolvedValue({ granted: true });
    const onEnd = jest.fn();
    const emit = (event: string, payload: unknown) => listeners.get(event)?.(payload);

    const pendingSession = startNativeSpeechSession('fr-FR', { permissionAlreadyGranted: true, onEnd });
    await jest.advanceTimersByTimeAsync(0);
    const session = await pendingSession;

    expect(speechModule.start).toHaveBeenCalledWith(expect.objectContaining({ continuous: true }));
    // iOS 18+ finalizes each phrase after a pause; the session must keep going.
    emit('result', { isFinal: true, results: [{ transcript: 'Je marchais au bord d’un lac.' }] });
    emit('result', { isFinal: true, results: [{ transcript: 'Une maison éclairée apparaissait.' }] });
    expect(onEnd).not.toHaveBeenCalled();

    await expect(session?.stop()).resolves.toMatchObject({
      transcript: 'Je marchais au bord d’un lac. Une maison éclairée apparaissait.',
    });
  });

  it.each([
    ['a call interrupts it', true],
    ['the recognizer never confirms the stop', false],
  ])('keeps the phrase in progress on screen when %s', async (_case: string, interrupted: boolean) => {
    jest.useFakeTimers();
    Platform.OS = 'ios';
    AppState.currentState = 'active';
    const { speechModule, listeners } = createSpeechModule();
    speechModule.getPermissionsAsync.mockResolvedValue({ granted: true });
    if (!interrupted) speechModule.stop.mockImplementation(() => undefined);
    const onPartial = jest.fn();
    const emit = (event: string, payload: unknown) => listeners.get(event)?.(payload);

    const pendingSession = startNativeSpeechSession('fr-FR', { permissionAlreadyGranted: true, onPartial });
    await jest.advanceTimersByTimeAsync(0);
    const session = await pendingSession;
    emit('result', { isFinal: true, results: [{ transcript: 'Je marchais au bord du lac.' }] });
    emit('result', { isFinal: false, results: [{ transcript: 'Une femme en rouge me tendait une clé' }] });
    if (interrupted) {
      emit('error', { error: 'interrupted', message: 'Audio session interrupted' });
      emit('end', null);
    }

    const stopped = session!.stop();
    await jest.advanceTimersByTimeAsync(10_000);
    const shown = 'Je marchais au bord du lac. Une femme en rouge me tendait une clé';
    expect(onPartial).toHaveBeenLastCalledWith(shown);
    await expect(stopped).resolves.toMatchObject({
      transcript: shown,
      errorCode: interrupted ? 'interrupted' : undefined,
    });
  });

  it('does not start when speech authorization is denied despite microphone access', async () => {
    Platform.OS = 'ios';
    const { speechModule } = createSpeechModule();
    speechModule.requestPermissionsAsync.mockResolvedValue({ granted: false });
    const onListeningChange = jest.fn();

    await expect(startNativeSpeechSession('fr-FR', {
      permissionAlreadyGranted: true,
      onListeningChange,
    })).rejects.toThrow('speech_permission_denied');
    expect(speechModule.start).not.toHaveBeenCalled();
    expect(onListeningChange).not.toHaveBeenCalled();
  });

  it.each(['permission', 'foreground', 'settling'])('cancels startup during %s without starting recognition', async (phase: 'permission' | 'foreground' | 'settling') => {
    jest.useFakeTimers();
    Platform.OS = 'ios';
    AppState.currentState = phase === 'foreground' ? 'inactive' : 'active';
    const remove = jest.fn();
    jest.spyOn(AppState, 'addEventListener').mockReturnValue({ remove });
    const { speechModule } = createSpeechModule();
    let grantSpeech!: (permission: { granted: boolean }) => void;
    if (phase === 'permission') {
      speechModule.requestPermissionsAsync.mockImplementation(() => new Promise((resolve) => {
        grantSpeech = resolve;
      }));
    }
    const controller = new AbortController();
    const onListeningChange = jest.fn();
    const pending = startNativeSpeechSession('fr-FR', {
      permissionAlreadyGranted: true,
      signal: controller.signal,
      onListeningChange,
    });
    await jest.advanceTimersByTimeAsync(0);
    controller.abort();
    if (phase === 'permission') grantSpeech({ granted: true });
    await jest.advanceTimersByTimeAsync(300);
    if (phase === 'foreground') expect(remove).toHaveBeenCalledTimes(1);
    expect(speechModule.start).not.toHaveBeenCalled();
    expect(onListeningChange).not.toHaveBeenCalled();
    await expect(pending).resolves.toBeNull();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('opts into isolated iOS capture only on supporting clients and keeps audio local', async () => {
    Platform.OS = 'ios';
    const { speechModule, listeners } = createSpeechModule(true);
    await expect(supportsCaptureSessionIOS()).resolves.toBe(false);
    Object.assign(speechModule, { supportsCaptureSessionIOS: () => true });
    const iosUseCaptureSession = await supportsCaptureSessionIOS();
    expect(iosUseCaptureSession).toBe(true);
    const session = await startNativeSpeechSession('fr-FR', {
      permissionAlreadyGranted: true, iosUseCaptureSession, onInputDetected: jest.fn(),
    });
    expect(speechModule.start).toHaveBeenCalledWith(expect.objectContaining({
      iosUseCaptureSession: true, requiresOnDeviceRecognition: true, continuous: true,
    }));
    expect(session?.usesCaptureSession).toBe(true);
    listeners.get('volumechange')?.({ value: -2 });
    await session?.stop();
    expect(speechModule.setAudioSessionActiveIOS).not.toHaveBeenCalled();
  });

  it('releases a flat iOS input on stop, without starting another capture', async () => {
    Platform.OS = 'ios';
    const { speechModule, listeners } = createSpeechModule(true);
    const onInputDetected = jest.fn();
    const session = await startNativeSpeechSession('fr-FR', { permissionAlreadyGranted: true, onInputDetected });
    for (let i = 0; i < 106; i++) listeners.get('volumechange')?.({ value: -2 });
    expect(onInputDetected).not.toHaveBeenCalled();
    expect(speechModule.setAudioSessionActiveIOS).not.toHaveBeenCalled();
    await expect(session?.stop()).resolves.toMatchObject({ transcript: '' });
    expect(speechModule.setAudioSessionActiveIOS).toHaveBeenCalledWith(false, { notifyOthersOnDeactivation: true });
    expect(speechModule.start).toHaveBeenCalledTimes(1);
  });

  it('counts input only once and keeps recognized speech out of diagnostics', async () => {
    Platform.OS = 'ios';
    const { speechModule, listeners } = createSpeechModule(true);
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});
    const onInputDetected = jest.fn();
    const session = await startNativeSpeechSession('fr-FR', { permissionAlreadyGranted: true, onInputDetected });
    listeners.get('volumechange')?.({ value: -2 });
    expect(onInputDetected).not.toHaveBeenCalled();
    listeners.get('volumechange')?.({ value: 1 });
    expect(onInputDetected).toHaveBeenCalledTimes(1);
    const text = 'Un bateau bleu';
    listeners.get('result')?.({ results: [{ transcript: text }], isFinal: true });
    expect(onInputDetected).toHaveBeenCalledTimes(1);
    await expect(session?.stop()).resolves.toMatchObject({ transcript: text });
    expect(speechModule.setAudioSessionActiveIOS).not.toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toContain(text);
  });

  it('accepts words before the first level update and ignores a late input callback', async () => {
    Platform.OS = 'ios';
    const { listeners } = createSpeechModule(true);
    const onInputDetected = jest.fn();
    const session = await startNativeSpeechSession('fr-FR', { permissionAlreadyGranted: true, onInputDetected });
    const level = listeners.get('volumechange');
    listeners.get('result')?.({ results: [{ transcript: 'Un bateau bleu' }], isFinal: false });
    expect(onInputDetected).toHaveBeenCalledTimes(1);
    await session?.stop();
    level?.({ value: 3 });
    expect(onInputDetected).toHaveBeenCalledTimes(1);
  });

  it('keeps on-device iOS dictation available with microphone permission alone', async () => {
    Platform.OS = 'ios';
    const { speechModule, listeners } = createSpeechModule(true);
    const onPartial = jest.fn();
    const session = await startNativeSpeechSession('fr-FR', {
      permissionAlreadyGranted: true,
      onPartial,
    });

    expect(speechModule.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(speechModule.start).toHaveBeenCalledWith(expect.objectContaining({ requiresOnDeviceRecognition: true }));
    listeners.get('result')?.({ results: [{ transcript: 'Un rêve local' }], isFinal: true });
    expect(onPartial).toHaveBeenCalledWith('Un rêve local');
    await expect(session!.stop()).resolves.toMatchObject({ transcript: 'Un rêve local' });
  });
});

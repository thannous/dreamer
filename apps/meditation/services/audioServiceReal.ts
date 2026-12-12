import { Asset } from 'expo-asset';
import {
  createAudioPlayer,
  setAudioModeAsync,
  type AudioMetadata,
  type AudioPlayer,
  type AudioSource,
  type AudioStatus,
} from 'expo-audio';

/**
 * The only place `expo-audio` is touched. Everything above it talks to this
 * interface, which is what lets the mock stand in for E2E and for development
 * without any audio files.
 */
export type PlayerHandle = AudioPlayer;

export type SessionLockScreenMetadata = {
  title: string;
  artist?: string;
  albumTitle?: string;
};

/**
 * Set once, before anything plays.
 *
 * `shouldPlayInBackground` is the whole point of the app: a guided session that
 * stops when the screen locks is useless. `playsInSilentMode` matters just as
 * much — people put their phone on silent precisely when going to bed.
 * `doNotMix` is required for lock-screen controls to stay attached to us.
 */
export async function configureAudioSession(): Promise<void> {
  await setAudioModeAsync({
    playsInSilentMode: true,
    shouldPlayInBackground: true,
    interruptionMode: 'doNotMix',
    shouldRouteThroughEarpiece: false,
  });
}

function assetFromSource(source: AudioSource): Asset | null {
  if (source == null) return null;
  if (typeof source === 'number') return Asset.fromModule(source);
  if (typeof source === 'string') return Asset.fromURI(source);
  if (typeof source === 'object') {
    if ('assetId' in source && typeof source.assetId === 'number') {
      return Asset.fromModule(source.assetId);
    }
    if ('uri' in source && typeof source.uri === 'string') {
      return Asset.fromURI(source.uri);
    }
  }
  return null;
}

/**
 * Cache a packager or remote source to a file URI before native playback.
 * Metro `http://localhost:8081` URIs die as soon as the bundler is gone;
 * expo-asset keeps the file after the first successful download.
 */
export async function resolvePlayableSource(source: AudioSource): Promise<AudioSource> {
  const asset = assetFromSource(source);
  if (!asset) {
    if (source == null) {
      throw new Error('Audio source is missing');
    }
    return source;
  }

  await asset.downloadAsync();
  if (!asset.localUri) {
    throw new Error('Audio source could not be cached');
  }

  if (source && typeof source === 'object') {
    return { ...source, uri: asset.localUri };
  }
  return { uri: asset.localUri };
}

export function createPlayer(source: AudioSource, updateIntervalMs = 500): PlayerHandle {
  const player = createAudioPlayer(source, { updateInterval: updateIntervalMs });
  return player;
}

type SessionPlayerHandle = {
  currentTime: number;
  duration: number;
  playing: boolean;
  volume: number;
  loop: boolean;
  play(): void;
  pause(): void;
  seekTo(seconds: number): Promise<void>;
  setPlaybackRate(rate: number): void;
  addListener(
    eventName: 'playbackStatusUpdate',
    listener: (status: AudioStatus) => void
  ): { remove(): void };
  remove(): void;
};

/**
 * Expo owns the looping source and lock-screen controls. Playback rate
 * colours the sound. Position, skips and duration stay in session seconds.
 */
export function createSessionPlayer(
  source: AudioSource,
  durationSec: number,
  trackDurationSec: number,
  updateIntervalMs = 500,
  lockScreen?: SessionLockScreenMetadata
): SessionPlayerHandle {
  const safeTrackDuration = Math.max(1, trackDurationSec);
  const safeDuration = Math.max(1, durationSec);
  const player = createAudioPlayer(source, {
    updateInterval: updateIntervalMs,
    keepAudioSessionActive: true,
  });
  player.loop = true;

  let disposed = false;
  let finished = false;
  let sourceRate = 1;
  // Session time at the start of the current native loop.
  let loopStartSec = 0;
  let lastNativeTime = 0;
  let sessionOffset = 0;
  let playStartedAt: number | null = null;
  let lockScreenActive = false;
  const loopEdgeWindowSec = Math.max(2, (updateIntervalMs / 1_000) * 4);
  /** The native position a seek asked for, until the native player reports from there. */
  let settlingSeek: { nativeTarget: number; startedAt: number } | null = null;
  const SEEK_SETTLE_TIMEOUT_MS = 5_000;

  /**
   * Whether a native time read after a seek still belongs to the position
   * before it. A status already on its way when the seek starts reports the
   * old position: taken as real, it moved the session clock back to where it
   * was, the wall clock kept it there, and every later position stayed far
   * from the one the screen asked for, so the screen ignored them all and the
   * progress never moved again.
   */
  const isPreSeekTime = (nativeTime: number): boolean => {
    if (!settlingSeek) return false;
    const elapsedSec = (Date.now() - settlingSeek.startedAt) / 1_000;
    const delta = nativeTime - settlingSeek.nativeTarget;
    // The target may be a fraction of a second before a natural wrap.
    const ahead = (delta < -sourceRate ? delta + safeTrackDuration : delta) / sourceRate;
    if (elapsedSec * 1_000 > SEEK_SETTLE_TIMEOUT_MS || (ahead >= -1 && ahead <= elapsedSec + 1)) {
      settlingSeek = null;
      return false;
    }
    return true;
  };
  const trusted = (nativeTime: number | undefined): number | undefined =>
    nativeTime == null || isPreSeekTime(nativeTime) ? undefined : nativeTime;

  const metadata: AudioMetadata = {
    title: lockScreen?.title ?? 'Noctalia Meditation',
    artist: lockScreen?.artist ?? 'Noctalia Meditation',
    albumTitle: lockScreen?.albumTitle,
  };

  const deactivateLockScreen = () => {
    if (!lockScreenActive) return;
    // Android expo-audio 57.0.4: clearLockScreenControls() unregisters the
    // service player but leaves isActiveForLockScreen true when the binder is
    // missing, so the paused media session and NO_CLEAR notification survive
    // close. setActiveForLockScreen(false) always drops that native flag.
    if (typeof player.setActiveForLockScreen === 'function') {
      player.setActiveForLockScreen(false);
    }
    if (typeof player.clearLockScreenControls === 'function') {
      player.clearLockScreenControls();
    }
    lockScreenActive = false;
  };

  const mappedSessionTime = (nativeTime: number): number => {
    // Count only a real end-to-start wrap. Audio focus loss can briefly expose
    // currentTime=0; treating any backward jump as a loop adds a full track.
    if (
      lastNativeTime >= safeTrackDuration - loopEdgeWindowSec * sourceRate &&
      nativeTime <= loopEdgeWindowSec * sourceRate
    ) {
      loopStartSec += safeTrackDuration / sourceRate;
    }
    lastNativeTime = nativeTime;
    return Math.min(safeDuration, loopStartSec + nativeTime / sourceRate);
  };

  const nowSessionTime = (nativeTime?: number): number => {
    if (finished) return safeDuration;
    // A native interruption can pause the handle without a JS callback.
    // Freeze from the native player so a later getter does not keep adding
    // wall-clock time from the other app's playback.
    if (!player.playing && playStartedAt != null) {
      const pausedAt = trusted(nativeTime ?? player.currentTime);
      if (pausedAt != null) {
        sessionOffset = Math.min(safeDuration, Math.max(sessionOffset, mappedSessionTime(pausedAt)));
      }
      playStartedAt = null;
      return sessionOffset;
    }
    const settledTime = trusted(nativeTime);
    const mapped =
      settledTime == null
        ? Math.min(safeDuration, sessionOffset)
        : mappedSessionTime(settledTime);
    if (playStartedAt == null) return Math.min(safeDuration, mapped);
    const wall = sessionOffset + (Date.now() - playStartedAt) / 1000;
    return Math.min(safeDuration, Math.max(mapped, wall));
  };

  const freezeClock = (nativeTime?: number) => {
    sessionOffset = nowSessionTime(nativeTime);
    playStartedAt = null;
  };

  const startClock = (nativeTime?: number) => {
    sessionOffset = nowSessionTime(nativeTime);
    playStartedAt = Date.now();
  };

  const toStatus = (status: AudioStatus, reachedSessionEnd: boolean, currentTime: number): AudioStatus => ({
    ...status,
    currentTime,
    duration: safeDuration,
    playbackState: status.playing && !reachedSessionEnd ? 'playing' : 'paused',
    timeControlStatus: status.isBuffering
      ? 'waiting'
      : status.playing && !reachedSessionEnd
        ? 'playing'
        : 'paused',
    playing: status.playing && !reachedSessionEnd,
    loop: false,
    didJustFinish: reachedSessionEnd,
    isLive: false,
    currentOffsetFromLive: null,
  });

  // One registration per native handle. In expo-audio 58 a second activation
  // queues another MediaSession.Builder with the same player ID before the
  // first can finish binding. The service already observes onIsPlayingChanged
  // and handles reconnection itself, including after a loss of audio focus.
  if (typeof player.setActiveForLockScreen === 'function') {
    player.setActiveForLockScreen(true, metadata, {
      showSeekForward: false,
      showSeekBackward: false,
      isLiveStream: true,
    });
    lockScreenActive = true;
  }

  return {
    get currentTime() {
      return nowSessionTime();
    },
    get duration() {
      return safeDuration;
    },
    get playing() {
      return player.playing && !finished;
    },
    get volume() {
      return player.volume;
    },
    set volume(value: number) {
      player.volume = value;
    },
    get loop() {
      return false;
    },
    set loop(_value: boolean) {
      player.loop = !finished;
    },
    play: () => {
      if (finished || disposed) return;
      startClock();
      player.loop = true;
      player.play();
    },
    pause: () => {
      freezeClock();
      player.pause();
    },
    async seekTo(seconds: number) {
      const target = Math.min(Math.max(seconds, 0), safeDuration);
      if (target >= safeDuration) {
        finished = true;
        playStartedAt = null;
        sessionOffset = safeDuration;
        player.loop = false;
        player.pause();
        deactivateLockScreen();
        return;
      }
      finished = false;
      lastNativeTime = (target * sourceRate) % safeTrackDuration;
      loopStartSec = target - lastNativeTime / sourceRate;
      sessionOffset = target;
      if (playStartedAt != null) playStartedAt = Date.now();
      settlingSeek = { nativeTarget: lastNativeTime, startedAt: Date.now() };
      player.loop = true;
      await player.seekTo(lastNativeTime);
    },
    setPlaybackRate: (rate: number) => {
      if (disposed || !Number.isFinite(rate) || rate <= 0) return;
      player.setPlaybackRate(rate);
      // Changing the speed must not retroactively stretch elapsed time.
      loopStartSec += lastNativeTime / sourceRate - lastNativeTime / rate;
      sourceRate = rate;
    },
    addListener(_eventName, listener) {
      return player.addListener('playbackStatusUpdate', (status) => {
        if (disposed) return;
        if (finished) {
          listener(toStatus(status, true, safeDuration));
          return;
        }

        const currentTime = nowSessionTime(status.currentTime);
        const reachedSessionEnd = currentTime >= safeDuration;
        const didFinishNow = reachedSessionEnd && !finished;
        if (didFinishNow) {
          finished = true;
          playStartedAt = null;
          sessionOffset = safeDuration;
          player.loop = false;
          player.pause();
          deactivateLockScreen();
        } else if (status.playing) {
          sessionOffset = currentTime;
          playStartedAt = Date.now();
        } else {
          sessionOffset = currentTime;
          playStartedAt = null;
        }
        listener(toStatus(status, didFinishNow, currentTime));
      });
    },
    remove: () => {
      if (disposed) return;
      disposed = true;
      playStartedAt = null;
      // remove() only drops Expo's registry entry. Release the manually-created
      // SharedObject explicitly so ExoPlayer cannot outlive this session.
      try {
        player.pause();
        deactivateLockScreen();
      } finally {
        try {
          player.remove();
        } finally {
          player.release();
        }
      }
    },
  };
}

export const play = (player: PlayerHandle): void => player.play();
export const pause = (player: PlayerHandle): void => player.pause();
export const seekTo = (player: PlayerHandle, seconds: number): Promise<void> =>
  player.seekTo(seconds);
export const setRate = (player: PlayerHandle, rate: number): void =>
  player.setPlaybackRate(rate);
export const setVolume = (player: PlayerHandle, volume: number): void => {
  player.volume = volume;
};
export const setLoop = (player: PlayerHandle, loop: boolean): void => {
  player.loop = loop;
};
type ReleasablePlayer = {
  pause(): void;
  remove(): void;
  release?(): void;
};
const releasedPlayers = new WeakSet<ReleasablePlayer>();
export const release = (player: ReleasablePlayer): void => {
  if (releasedPlayers.has(player)) return;
  releasedPlayers.add(player);
  // Session adapters own their cleanup; raw texture players also need native
  // release immediately, rather than waiting for garbage collection.
  if (typeof player.release !== 'function') {
    player.remove();
    return;
  }
  try {
    player.pause();
  } finally {
    try {
      player.remove();
    } finally {
      player.release();
    }
  }
};

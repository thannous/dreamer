import { useRouter } from 'expo-router';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import { SESSION_BY_ID } from '@/content/sessions';
import {
  resolveSoundProfile,
  worldSoundDuration,
  type SoundMix,
} from '@/content/worldSounds';
import { DEFAULT_WORLD_ID, type WorldId } from '@/constants/worlds';
import { useLibraryCommands } from '@/context/LibraryContext';
import { useTranslation } from '@/context/LanguageContext';
import {
  clampSeek,
  createListeningClock,
  createSoundscapeLevels,
  effectiveDuration,
  isPractised,
  seekBy as seekByPure,
  SEEK_STEP_SEC,
  type FadeTimerMinutes,
} from '@/lib/audio';
import type { TranslationKey } from '@/lib/i18n';
import { RESUME_MAX_RATIO, type ListeningProgress, type MeditationSession, type SessionId } from '@/lib/types';
import * as audio from '@/services/audioService';

/** How often the listening position is written to storage. */
const PERSIST_EVERY_SEC = 5;
const NATIVE_STATUS_SYNC_MS = 500;
/** Ignore native ticks that still report the pre-seek position. */
const SEEK_SETTLE_SEC = 1.5;

export type PlayerStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'unavailable';

type PlayerContextValue = {
  session: MeditationSession | null;
  worldId: WorldId | null;
  mix: SoundMix | undefined;
  status: PlayerStatus;
  positionSec: number;
  durationSec: number;
  soundEnabled: boolean;
  fadeMinutes: FadeTimerMinutes | null;
  /** Seconds left on the fade timer, or null when none is running. */
  fadeRemainingSec: number | null;
  open: (sessionId: SessionId, startAtSec?: number | 'current', worldId?: WorldId, listening?: ListeningProgress, mix?: SoundMix) => void;
  toggle: () => void;
  seekTo: (seconds: number) => void;
  skip: (deltaSec: number) => void;
  toggleSound: () => void;
  setFadeTimer: (minutes: FadeTimerMinutes | null) => void;
  close: () => void;
};

export type PlayerCommands = Pick<PlayerContextValue, 'open' | 'toggle' | 'seekTo' | 'skip' | 'toggleSound' | 'setFadeTimer' | 'close'>;
export type PlayerProgress = Pick<PlayerContextValue, 'positionSec' | 'fadeRemainingSec'>;
export type PlayerState = Omit<PlayerContextValue, keyof PlayerCommands | keyof PlayerProgress>;
const PlayerCommandsContext = createContext<PlayerCommands | null>(null);
const PlayerStateContext = createContext<PlayerState | null>(null);
const PlayerProgressContext = createContext<PlayerProgress | null>(null);

export const PlayerProvider: React.FC<React.PropsWithChildren> = ({ children }) => {
  const router = useRouter();
  const { recordProgress } = useLibraryCommands();
  const { t } = useTranslation();

  const [session, setSession] = useState<MeditationSession | null>(null);
  const [worldId, setWorldId] = useState<WorldId | null>(null);
  const [mix, setMix] = useState<SoundMix>();
  const [status, setStatus] = useState<PlayerStatus>('idle');
  const [positionSec, setPositionSec] = useState(0);
  const [loadedDuration, setLoadedDuration] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [fadeMinutes, setFadeMinutes] = useState<FadeTimerMinutes | null>(null);
  const [fadeRemainingSec, setFadeRemaining] = useState<number | null>(null);

  const playerRef = useRef<audio.PlayerHandle | null>(null);
  const textureRef = useRef<audio.PlayerHandle | null>(null);
  const levelsRef = useRef<ReturnType<typeof createSoundscapeLevels> | null>(null);
  const appliedLevelsRef = useRef<{ primary: number; secondary: number } | null>(null);
  const subscriptionRef = useRef<{ remove: () => void } | null>(null);
  const lastPersistedRef = useRef(0);
  const pendingSeekRef = useRef<number | null>(null);
  const seekRequestRef = useRef(0);
  const listeningRef = useRef<{
    id: string;
    clock: ReturnType<typeof createListeningClock>;
    mix?: SoundMix;
  }>({ id: '', clock: createListeningClock() });
  const openGenerationRef = useRef(0);
  const pausedMixLoadRef = useRef(false);
  const statusRef = useRef<PlayerStatus>('idle');
  const sessionRef = useRef<MeditationSession | null>(null);
  const positionSecRef = useRef(0);
  const soundEnabledRef = useRef(soundEnabled);
  const fadeRemainingRef = useRef<number | null>(null);
  /** Wall-clock moment the running fade timer ends; null while it is not counting. */
  const fadeEndsAtRef = useRef<number | null>(null);
  const advanceFadeTimerRef = useRef<() => boolean>(() => false);

  useEffect(() => {
    audio.configureAudioSession().catch(() => {
      // An audio session that refuses to configure still plays, just without
      // background or silent-mode behaviour. Not worth blocking on.
    });
  }, []);

  const teardown = useCallback(() => {
    subscriptionRef.current?.remove();
    subscriptionRef.current = null;
    if (playerRef.current) {
      audio.release(playerRef.current);
      playerRef.current = null;
    }
    if (textureRef.current) {
      audio.release(textureRef.current);
      textureRef.current = null;
    }
    levelsRef.current = null;
    appliedLevelsRef.current = null;
  }, []);

  // Every entry point (including unmute and changing a timer mid-fade)
  // applies the same two gains. Avoid writing unchanged levels to native.
  const applyLevels = useCallback((remaining = fadeRemainingRef.current) => {
    const levels = levelsRef.current?.(
      listeningRef.current.clock.seconds,
      soundEnabledRef.current,
      remaining
    );
    if (!levels) return;
    const last = appliedLevelsRef.current;
    if (playerRef.current && last?.primary !== levels.primary) {
      audio.setVolume(playerRef.current, levels.primary);
    }
    if (textureRef.current && last?.secondary !== levels.secondary) {
      audio.setVolume(textureRef.current, levels.secondary);
    }
    appliedLevelsRef.current = levels;
  }, []);

  const syncTexture = useCallback((playing: boolean) => {
    const texture = textureRef.current;
    if (!texture) return;
    if (playing && soundEnabledRef.current) {
      if (!texture.playing) audio.play(texture);
    } else {
      audio.pause(texture);
    }
  }, []);

  const durationSec = effectiveDuration(loadedDuration, session?.durationSec ?? 0);

  const persist = useCallback(
    (sessionId: SessionId, positionValue: number) => {
      const { id, clock, mix: savedMix } = listeningRef.current;
      const duration = SESSION_BY_ID[sessionId].durationSec;
      const seconds = Math.min(clock.seconds, duration);
      recordProgress(sessionId, Math.round(positionValue), isPractised(seconds, duration), {
        id, seconds, ...(savedMix ? { mix: savedMix } : {}),
      }).catch(() => {});
    },
    [recordProgress]
  );
  const persistRef = useRef(persist);
  const durationRef = useRef(durationSec);
  useLayoutEffect(() => { durationRef.current = durationSec; }, [durationSec]);

  useEffect(() => () => {
    openGenerationRef.current += 1;
    seekRequestRef.current += 1;
    const current = sessionRef.current;
    if (current) persistRef.current(current.id, positionSecRef.current);
    teardown();
  }, [teardown]);

  const resetIdleState = useCallback(() => {
    seekRequestRef.current += 1;
    statusRef.current = 'idle';
    sessionRef.current = null;
    setSession(null);
    setWorldId(null);
    setMix(undefined);
    setStatus('idle');
    positionSecRef.current = 0;
    setPositionSec(0);
    pendingSeekRef.current = null;
    setFadeMinutes(null);
    fadeRemainingRef.current = null;
    fadeEndsAtRef.current = null;
    setFadeRemaining(null);
  }, []);

  const finish = useCallback((current: MeditationSession, currentWorld: WorldId) => {
    const heard = Math.min(listeningRef.current.clock.seconds, current.durationSec);
    // Keep an incomplete session below the threshold after rounding for display.
    const listenedSec = isPractised(heard, current.durationSec) ? Math.round(heard) : Math.floor(heard);
    openGenerationRef.current += 1;
    teardown();
    resetIdleState();
    router.replace(`/session-complete?id=${current.id}&worldId=${currentWorld}&listenedSec=${listenedSec}`);
  }, [resetIdleState, router, teardown]);

  const recoverFailedSeek = useCallback(
    (
      player: audio.PlayerHandle,
      sessionId: SessionId,
      target: number,
      requestId: number
    ) => {
      if (
        requestId !== seekRequestRef.current ||
        playerRef.current !== player ||
        pendingSeekRef.current !== target
      ) {
        return;
      }

      pendingSeekRef.current = null;
      const reportedPosition = player.currentTime;
      const nativePosition = Number.isFinite(reportedPosition)
        ? Math.max(0, reportedPosition)
        : positionSecRef.current;
      lastPersistedRef.current = nativePosition;
      listeningRef.current.clock.reset(nativePosition, player.playing);
      positionSecRef.current = nativePosition;
      setPositionSec(nativePosition);
      persist(sessionId, nativePosition);
    },
    [persist]
  );

  const open = useCallback(
    (
      sessionId: SessionId,
      startAtSec: number | 'current' = 0,
      openedWorldId?: WorldId,
      listening?: ListeningProgress,
      openedMix?: SoundMix
    ) => {
      const next = SESSION_BY_ID[sessionId];
      if (!next) return;

      // A world change replaces the soundscape for this listening. The
      // active position and time heard are fresher than the persisted copy.
      const outgoing = sessionRef.current;
      const resolvedWorldId = openedWorldId ?? DEFAULT_WORLD_ID;
      // Another edit can arrive while the last sound is still resolving.
      // Carry the original transport intent through the replacement.
      const editingDuringLoad = openedMix !== undefined && statusRef.current === 'loading';
      const switchingWorld = startAtSec === 'current' && outgoing?.id === sessionId &&
        (statusRef.current === 'paused' || statusRef.current === 'playing' || editingDuringLoad);
      const stayPaused = switchingWorld && openedMix !== undefined &&
        (statusRef.current === 'paused' || (editingDuringLoad && pausedMixLoadRef.current));
      pausedMixLoadRef.current = stayPaused;

      // Replay must start at 0. A finished session still stores its last
      // second, and that saved position would otherwise reopen a dead loop.
      const requestedStart = typeof startAtSec === 'number' && Number.isFinite(startAtSec) ? Math.max(0, startAtSec) : 0;
      const replay = next.durationSec > 0 && requestedStart / next.durationSec > RESUME_MAX_RATIO;
      const startAt = switchingWorld ? positionSecRef.current : replay ? 0 : requestedStart;

      if (outgoing) persistRef.current(outgoing.id, positionSecRef.current);
      const generation = ++openGenerationRef.current;
      seekRequestRef.current += 1;
      teardown();
      if (switchingWorld) {
        listeningRef.current.clock.reset(startAt, false);
        listeningRef.current.mix = openedMix;
      } else {
        // A saved cursor can be zero after a rewind. Only replay drops a
        // supplied listening. An explicit fresh start already omits it.
        const previous = replay ? undefined : listening;
        listeningRef.current = {
          id: previous?.id ?? `${Date.now()}-${generation}`,
          clock: createListeningClock(previous?.seconds),
          mix: openedMix,
        };
      }
      pendingSeekRef.current = null;
      lastPersistedRef.current = startAt;
      setSession(next);
      sessionRef.current = next;
      const sound = resolveSoundProfile(resolvedWorldId, openedMix, sessionId);

      setWorldId(resolvedWorldId);
      setMix(openedMix);
      setPositionSec(startAt);
      positionSecRef.current = startAt;
      setLoadedDuration(0);
      if (!switchingWorld) {
        setFadeMinutes(null);
        fadeRemainingRef.current = null;
        fadeEndsAtRef.current = null;
        setFadeRemaining(null);
      }
      statusRef.current = 'loading';
      setStatus('loading');
      levelsRef.current = createSoundscapeLevels(
        next.durationSec,
        sound.primary.volume,
        sound.secondary?.volume ?? 0,
        listeningRef.current.clock.seconds
      );

      void (async () => {
        try {
          const primarySource = await audio.resolvePlayableSource(sound.primary.source);
          const textureSource = sound.secondary
            ? await audio.resolvePlayableSource(sound.secondary.source)
            : null;
          if (generation !== openGenerationRef.current) return;

          const player = audio.createSessionPlayer(
            primarySource,
            next.durationSec,
            worldSoundDuration(sound.primary.assetId),
            500,
            {
              title: t(`session.${next.id}.title` as TranslationKey),
              artist: 'Noctalia Meditation',
              albumTitle: t(`world.${resolvedWorldId}.name` as TranslationKey),
            }
          );
          // Store each handle before configuring it so a failed texture or
          // rate setup also releases the primary's lock-screen registration.
          playerRef.current = player;
          audio.setRate(player, sound.primary.rate);
          if (textureSource != null && sound.secondary) {
            const texture = audio.createPlayer(textureSource, 1_000);
            textureRef.current = texture;
            audio.setLoop(texture, true);
            audio.setRate(texture, sound.secondary.rate);
          }
          applyLevels();

          subscriptionRef.current = player.addListener('playbackStatusUpdate', (statusUpdate) => {
            if (generation !== openGenerationRef.current || playerRef.current !== player) return;
            if (statusUpdate.error) {
              if (textureRef.current) audio.pause(textureRef.current);
              statusRef.current = 'unavailable';
              setStatus('unavailable');
              return;
            }
            const pendingSeek = pendingSeekRef.current;
            const settled = pendingSeek === null ||
              Math.abs(statusUpdate.currentTime - pendingSeek) <= SEEK_SETTLE_SEC;
            const { clock } = listeningRef.current;
            const wasPractised = isPractised(clock.seconds, next.durationSec);
            if (settled) {
              pendingSeekRef.current = null;
              clock.observe(
                statusUpdate.currentTime,
                statusUpdate.playing && !statusUpdate.isBuffering && !statusUpdate.didJustFinish
              );
              setPositionSec(statusUpdate.currentTime);
              positionSecRef.current = statusUpdate.currentTime;
            }
            setLoadedDuration(statusUpdate.duration);
            // Screen-off Android can deliver only native ticks. An expiry
            // saves this tick's position and pauses both tracks. Never replay
            // the texture based on the status from before that pause.
            if (!statusUpdate.didJustFinish && advanceFadeTimerRef.current()) return;
            if (settled && statusUpdate.playing && !statusUpdate.didJustFinish) applyLevels();
            const nextStatus: PlayerStatus = statusUpdate.playing ? 'playing' : 'paused';
            statusRef.current = nextStatus;
            setStatus(nextStatus);
            syncTexture(statusUpdate.playing && !statusUpdate.didJustFinish);

            if (!settled) return;
            const practised = isPractised(clock.seconds, next.durationSec);
            if (statusUpdate.didJustFinish || (practised && !wasPractised) ||
              statusUpdate.currentTime - lastPersistedRef.current >= PERSIST_EVERY_SEC) {
              lastPersistedRef.current = statusUpdate.currentTime;
              persist(next.id, statusUpdate.currentTime);
            }

            if (statusUpdate.didJustFinish && generation === openGenerationRef.current) {
              finish(next, resolvedWorldId);
            }
          });

          if (startAt > 0) {
            const requestId = ++seekRequestRef.current;
            pendingSeekRef.current = startAt;
            audio
              .seekTo(player, startAt)
              .catch(() => recoverFailedSeek(player, next.id, startAt, requestId));
          }
          if (stayPaused) {
            statusRef.current = 'paused';
            setStatus('paused');
            persist(next.id, startAt);
            return;
          }
          listeningRef.current.clock.reset(startAt, true);
          audio.play(player);
          syncTexture(true);
        } catch {
          if (generation !== openGenerationRef.current) return;
          teardown();
          statusRef.current = 'unavailable';
          setStatus('unavailable');
        }
      })();
    },
    [
      applyLevels,
      finish,
      persist,
      recoverFailedSeek,
      syncTexture,
      t,
      teardown,
    ]
  );

  const toggle = useCallback(() => {
    const player = playerRef.current;
    const currentStatus = statusRef.current;
    if (!player || currentStatus === 'loading' || currentStatus === 'unavailable' || currentStatus === 'idle') return;

    if (currentStatus === 'playing') {
      listeningRef.current.clock.reset(positionSecRef.current, false);
      audio.pause(player);
      statusRef.current = 'paused';
      setStatus('paused');
      if (sessionRef.current) persistRef.current(sessionRef.current.id, positionSecRef.current);
      if (textureRef.current) audio.pause(textureRef.current);
      return;
    }

    listeningRef.current.clock.reset(positionSecRef.current, true);
    audio.play(player);
    statusRef.current = 'playing';
    setStatus('playing');
    syncTexture(true);
  }, [syncTexture]);

  const seekTo = useCallback(
    (seconds: number) => {
      const player = playerRef.current;
      const currentSession = sessionRef.current;
      if (!player || !currentSession || !Number.isFinite(seconds)) return;
      const target = clampSeek(seconds, durationRef.current);
      listeningRef.current.clock.reset(target, statusRef.current === 'playing');
      const requestId = ++seekRequestRef.current;
      pendingSeekRef.current = target;
      lastPersistedRef.current = target;
      positionSecRef.current = target;
      setPositionSec(target);
      persist(currentSession.id, target);
      if (target >= durationRef.current) {
        // A paused native handle need not emit a final event when scrubbed
        // to the end. Close it now, with the time heard before the jump.
        finish(currentSession, worldId ?? DEFAULT_WORLD_ID);
        return;
      }
      audio
        .seekTo(player, target)
        .catch(() => recoverFailedSeek(player, currentSession.id, target, requestId));
    },
    [finish, persist, recoverFailedSeek, worldId]
  );

  const skip = useCallback(
    (deltaSec: number) => seekTo(seekByPure(positionSecRef.current, deltaSec, durationRef.current)),
    [seekTo]
  );

  const toggleSound = useCallback(() => {
    const next = !soundEnabledRef.current;
    soundEnabledRef.current = next;
    setSoundEnabled(next);
    applyLevels();
    syncTexture(statusRef.current === 'playing');
  }, [applyLevels, syncTexture]);

  const setFadeTimer = useCallback((minutes: FadeTimerMinutes | null) => {
    setFadeMinutes(minutes);
    fadeRemainingRef.current = minutes === null ? null : minutes * 60;
    fadeEndsAtRef.current =
      minutes === null || statusRef.current !== 'playing' ? null : Date.now() + minutes * 60 * 1000;
    setFadeRemaining(fadeRemainingRef.current);
    // A timer changed during its last minute leaves the ramp where it stood.
    applyLevels();
  }, [applyLevels]);

  /**
   * The fade timer.
   *
   * Its last minute ramps the volume to silence rather than cutting: someone on
   * the edge of sleep must not be pulled back by an abrupt stop.
   *
   * What is left is read from the wall clock, never counted tick by tick: a
   * counter driven by a JavaScript interval stops with the screen on Android,
   * and a "15 minutes" timer then let the session play for the whole night.
   */
  const advanceFadeTimer = useCallback(() => {
    const endsAt = fadeEndsAtRef.current;
    const remaining = fadeRemainingRef.current;
    if (endsAt === null || remaining === null || statusRef.current !== 'playing') return false;
    const next = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
    if (next === remaining) return false;
    const player = playerRef.current;
    applyLevels(next);
    fadeRemainingRef.current = next <= 0 ? null : next;
    setFadeRemaining(fadeRemainingRef.current);
    if (next <= 0) {
      fadeEndsAtRef.current = null;
      listeningRef.current.clock.reset(positionSecRef.current, false);
      if (player) audio.pause(player);
      if (textureRef.current) audio.pause(textureRef.current);
      // The timer is spent: the next play starts at full volume, with no
      // timer shown as still selected.
      applyLevels();
      setFadeMinutes(null);
      statusRef.current = 'paused';
      setStatus('paused');
      if (sessionRef.current) persistRef.current(sessionRef.current.id, positionSecRef.current);
      return true;
    }
    return false;
  }, [applyLevels]);

  useLayoutEffect(() => {
    advanceFadeTimerRef.current = advanceFadeTimer;
  }, [advanceFadeTimer]);

  useEffect(() => {
    if (fadeRemainingSec === null || status !== 'playing') return;

    // Counting (again): the end is what is left, from now.
    if (fadeEndsAtRef.current === null && fadeRemainingRef.current !== null) {
      fadeEndsAtRef.current = Date.now() + fadeRemainingRef.current * 1000;
    }
    const tick = setInterval(advanceFadeTimer, 1000);

    return () => {
      clearInterval(tick);
      // Only a pause freezes the deadline. Muting keeps time moving.
      const endsAt = fadeEndsAtRef.current;
      if (endsAt !== null && fadeRemainingRef.current !== null) {
        fadeRemainingRef.current = Math.max(1, Math.ceil((endsAt - Date.now()) / 1000));
      }
      fadeEndsAtRef.current = null;
    };
  }, [advanceFadeTimer, fadeRemainingSec === null, status]); // eslint-disable-line react-hooks/exhaustive-deps

  const close = useCallback(() => {
    openGenerationRef.current += 1;
    if (sessionRef.current) persistRef.current(sessionRef.current.id, positionSecRef.current);
    teardown();
    resetIdleState();
  }, [resetIdleState, teardown]);

  useLayoutEffect(() => {
    persistRef.current = persist;
  }, [persist]);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  const syncNativePlayback = useCallback((forcePosition = false) => {
    const player = playerRef.current;
    const currentSession = sessionRef.current;
    if (!player || !currentSession) return;
    if (statusRef.current === 'idle' || statusRef.current === 'loading') return;

    const nativePlaying = player.playing === true;
    const nextStatus: PlayerStatus = nativePlaying ? 'playing' : 'paused';
    const statusChanged = statusRef.current !== nextStatus;
    if (!statusChanged && !forcePosition) return;

    const reportedPosition = player.currentTime;
    const nativePosition = Number.isFinite(reportedPosition)
      ? Math.max(0, reportedPosition)
      : positionSecRef.current;
    const pendingSeek = pendingSeekRef.current;
    if (pendingSeek !== null && Math.abs(nativePosition - pendingSeek) > SEEK_SETTLE_SEC) {
      if (statusChanged) {
        statusRef.current = nextStatus;
        setStatus(nextStatus);
        syncTexture(nativePlaying);
        persistRef.current(currentSession.id, positionSecRef.current);
      }
      return;
    }
    if (pendingSeek !== null) {
      pendingSeekRef.current = null;
    }
    const positionChanged = positionSecRef.current !== nativePosition;

    positionSecRef.current = nativePosition;
    listeningRef.current.clock.observe(nativePosition, nativePlaying);
    setPositionSec(nativePosition);
    statusRef.current = nextStatus;
    setStatus(nextStatus);

    syncTexture(nativePlaying);

    if (statusChanged || positionChanged) {
      persistRef.current(currentSession.id, nativePosition);
    }
  }, [syncTexture]);

  useEffect(() => {
    if (status !== 'playing') return;

    // Some Android activities can remain simultaneously resumed. In that
    // state AppState never leaves `active`, even though another media app has
    // taken audio focus and paused the native player without a JS callback.
    const timer = setInterval(syncNativePlayback, NATIVE_STATUS_SYNC_MS);
    return () => clearInterval(timer);
  }, [status, syncNativePlayback]);

  useEffect(() => {
    const onAppState = (next: AppStateStatus) => {
      if (next === 'active') {
        syncNativePlayback(true);
        return;
      }
      const currentSession = sessionRef.current;
      if (!currentSession || statusRef.current === 'idle') return;
      persistRef.current(currentSession.id, positionSecRef.current);
    };

    const appSub = AppState.addEventListener('change', onAppState);
    return () => appSub.remove();
  }, [syncNativePlayback]);

  // Stable command identities dispatch to the latest provider logic.
  const commandRef = useRef<PlayerCommands>({ open, toggle, seekTo, skip, toggleSound, setFadeTimer, close });
  useLayoutEffect(() => {
    commandRef.current = { open, toggle, seekTo, skip, toggleSound, setFadeTimer, close };
  }, [open, toggle, seekTo, skip, toggleSound, setFadeTimer, close]);
  const commands = useMemo<PlayerCommands>(() => ({
    open: (...args) => commandRef.current.open(...args),
    toggle: () => commandRef.current.toggle(),
    seekTo: (seconds) => commandRef.current.seekTo(seconds),
    skip: (delta) => commandRef.current.skip(delta),
    toggleSound: () => commandRef.current.toggleSound(),
    setFadeTimer: (minutes) => commandRef.current.setFadeTimer(minutes),
    close: () => commandRef.current.close(),
  }), []);
  const state = useMemo<PlayerState>(() => ({ session, worldId, mix, status, durationSec, soundEnabled, fadeMinutes }),
    [session, worldId, mix, status, durationSec, soundEnabled, fadeMinutes]);
  const progress = useMemo<PlayerProgress>(() => ({ positionSec, fadeRemainingSec }), [positionSec, fadeRemainingSec]);

  return (
    <PlayerCommandsContext.Provider value={commands}>
      <PlayerStateContext.Provider value={state}>
        <PlayerProgressContext.Provider value={progress}>{children}</PlayerProgressContext.Provider>
      </PlayerStateContext.Provider>
    </PlayerCommandsContext.Provider>
  );
};

const idleCommands: PlayerCommands = {
  open: () => {}, toggle: () => {}, seekTo: () => {}, skip: () => {},
  toggleSound: () => {}, setFadeTimer: () => {}, close: () => {},
};
const idleState: PlayerState = { session: null, worldId: null, mix: undefined, status: 'idle', durationSec: 0, soundEnabled: true, fadeMinutes: null };
const idleProgress: PlayerProgress = { positionSec: 0, fadeRemainingSec: null };
export const usePlayerCommands = (): PlayerCommands => useContext(PlayerCommandsContext) ?? idleCommands;
export const usePlayerState = (): PlayerState => useContext(PlayerStateContext) ?? idleState;
export const usePlayerProgress = (): PlayerProgress => useContext(PlayerProgressContext) ?? idleProgress;
/** Compatibility facade: progress-aware consumers should prefer the focused hooks. */
export const usePlayer = (): PlayerContextValue => ({ ...usePlayerState(), ...usePlayerProgress(), ...usePlayerCommands() });

export { SEEK_STEP_SEC };

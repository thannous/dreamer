import {
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  type AudioSource,
} from 'expo-audio';
import { useCallback, useEffect, useRef } from 'react';

const CUE_SOURCES: Readonly<Record<string, AudioSource>> = {
  'lucid_cue_chime_very_low.wav': require('@/assets/lucid/audio/lucid_cue_chime_very_low.wav'),
  'lucid_cue_chime_low.wav': require('@/assets/lucid/audio/lucid_cue_chime_low.wav'),
  'lucid_cue_chime.wav': require('@/assets/lucid/audio/lucid_cue_chime.wav'),
};

/**
 * Plays the night cue while the app is open, for the preview and the bedtime training.
 * The files already carry their level, as the notifications use them, so the player
 * stays at full volume: what is heard here is what the night will play.
 */
export function useLucidCuePlayer(soundFile: string) {
  const player = useAudioPlayer(CUE_SOURCES[soundFile], {
    downloadFirst: true,
    updateInterval: 500,
  });
  const status = useAudioPlayerStatus(player);
  const stopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearStopTimer = useCallback(() => {
    if (stopTimerRef.current) clearTimeout(stopTimerRef.current);
    stopTimerRef.current = null;
  }, []);

  const stop = useCallback(async () => {
    clearStopTimer();
    try {
      player.pause();
      await player.seekTo(0);
    } catch {
      // The component may have released its native player already.
    }
  }, [clearStopTimer, player]);

  /* eslint-disable react-hooks/immutability -- expo-audio player controls are mutable native handles. */
  const play = useCallback(
    async (expectedFile: string, durationMs: number) => {
      if (!status.isLoaded) throw new Error('audio_not_loaded');
      if (expectedFile !== soundFile || !CUE_SOURCES[expectedFile]) {
        throw new Error('audio_source_mismatch');
      }
      await setAudioModeAsync({
        allowsRecording: false,
        interruptionMode: 'doNotMix',
        playsInSilentMode: true,
        shouldPlayInBackground: false,
        shouldRouteThroughEarpiece: false,
      });
      clearStopTimer();
      await player.seekTo(0);
      player.loop = false;
      player.volume = 1;
      player.play();
      stopTimerRef.current = setTimeout(() => {
        void stop();
      }, durationMs);
    },
    [clearStopTimer, player, soundFile, status.isLoaded, stop]
  );
  /* eslint-enable react-hooks/immutability */

  useEffect(
    () => () => {
      clearStopTimer();
      try {
        player.pause();
      } catch {
        // The native player may already be released.
      }
    },
    [clearStopTimer, player]
  );

  return { isLoaded: status.isLoaded, isPlaying: status.playing, play, stop };
}

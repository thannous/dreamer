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
 * keeps its default full volume: what is heard here is what the night will play.
 */
export function useLucidCuePlayer(soundFile: string) {
  const player = useAudioPlayer(CUE_SOURCES[soundFile], {
    downloadFirst: true,
    updateInterval: 500,
  });
  const status = useAudioPlayerStatus(player);
  const stopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const requestRef = useRef(0);

  /** Makes any earlier start void, one still waiting for the audio session included. */
  const nextRequest = useCallback(() => {
    if (stopTimerRef.current) clearTimeout(stopTimerRef.current);
    stopTimerRef.current = null;
    requestRef.current += 1;
    return requestRef.current;
  }, []);

  const stop = useCallback(async () => {
    nextRequest();
    try {
      player.pause();
      await player.seekTo(0);
    } catch {
      // The component may have released its native player already.
    }
  }, [nextRequest, player]);

  /** Resolves to false when a stop or a newer start came before the sound. */
  const play = useCallback(
    async (expectedFile: string, durationMs: number): Promise<boolean> => {
      if (!status.isLoaded) throw new Error('audio_not_loaded');
      if (expectedFile !== soundFile || !CUE_SOURCES[expectedFile]) {
        throw new Error('audio_source_mismatch');
      }
      const request = nextRequest();
      await setAudioModeAsync({
        allowsRecording: false,
        interruptionMode: 'doNotMix',
        playsInSilentMode: true,
        shouldPlayInBackground: false,
        shouldRouteThroughEarpiece: false,
      });
      if (request !== requestRef.current) return false;
      await player.seekTo(0);
      if (request !== requestRef.current) return false;
      player.play();
      stopTimerRef.current = setTimeout(() => {
        void stop();
      }, durationMs);
      return true;
    },
    [nextRequest, player, soundFile, status.isLoaded, stop]
  );

  useEffect(
    () => () => {
      nextRequest();
      try {
        player.pause();
      } catch {
        // The native player may already be released.
      }
    },
    [nextRequest, player]
  );

  return { isLoaded: status.isLoaded, isPlaying: status.playing, play, stop };
}

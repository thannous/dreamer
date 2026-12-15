import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import type { WorldId } from '@/constants/worlds';
import { resolveSoundProfile, type SoundMix } from '@/content/worldSounds';
import { isSilentMix } from '@/lib/soundMix';
import * as audio from '@/services/audioService';

// A preview never borrows the session clock or writes to practice history.
export function useMixPreview(world: WorldId, mix: SoundMix, busy: boolean) {
  const focused = useIsFocused();
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const active = playing && focused && !busy && !isSilentMix(mix);
  const players = useRef<audio.PlayerHandle[]>([]);
  const { primary, secondary, primaryLevel, secondaryLevel } = mix;
  const volumes = useRef([0, 0]);

  // Discard the request on loss of focus. Returning must never restart an old preview.
  if (playing && !active) setPlaying(false);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') setPlaying(false);
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    const profile = resolveSoundProfile(world, { primary, secondary, primaryLevel, secondaryLevel });
    volumes.current = [profile.primary.volume, profile.secondary?.volume ?? 0];
    players.current.forEach((player, index) => audio.setVolume(player, volumes.current[index]));
  }, [world, primary, secondary, primaryLevel, secondaryLevel]);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const profile = resolveSoundProfile(world, { primary, secondary, primaryLevel: 0, secondaryLevel: 0 });
    const layers = profile.secondary ? [profile.primary, profile.secondary] : [profile.primary];
    const stop = () => {
      cancelled = true;
      players.current.forEach(audio.release);
      players.current = [];
    };
    void (async () => {
      try {
        await audio.configureAudioSession();
        const sources = await Promise.all(layers.map(layer => audio.resolvePlayableSource(layer.source)));
        if (cancelled) return;
        sources.forEach((source, index) => {
          const handle = audio.createPlayer(source, 1000);
          players.current.push(handle);
          audio.setLoop(handle, true);
          audio.setVolume(handle, volumes.current[index]);
          audio.play(handle);
        });
      } catch {
        if (cancelled) return;
        stop();
        setFailed(true);
        setPlaying(false);
      }
    })();
    return stop;
  }, [world, primary, secondary, active]);

  return { active, failed, toggle: () => { setFailed(false); setPlaying(!active); }, stop: () => setPlaying(false) };
}

import type { Voice } from 'expo-speech';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { lineAt, narrationFor } from '@/content/narration';
import type { NarrationId } from '@/content/narration.types';
import { usePlayerProgress } from '@/context/PlayerContext';
import { createNarrationReader, findVoice } from '@/lib/narration';
import type { AppLanguage } from '@/lib/types';

import { useKeepScreenAwake } from './useKeepScreenAwake';

type VoiceState = 'off' | 'checking' | 'unavailable' | Voice;

export function useNarration(id: NarrationId, language: AppLanguage, playing: boolean) {
  const { positionSec } = usePlayerProgress();
  const [voice, setVoice] = useState<VoiceState>('off');
  const [reader] = useState(() => createNarrationReader(() => setVoice('unavailable')));
  const request = useRef(0);
  const lines = useMemo(() => narrationFor(id, language), [id, language]);
  const line = lineAt(lines, positionSec);

  // Locking silences the voice, so the screen stays on while it still has lines
  // to read. Audio alone keeps playing on a locked phone and needs none of this.
  useKeepScreenAwake(playing && typeof voice === 'object' && line !== undefined, 'narration');

  const invalidate = useCallback(() => {
    request.current++;
    reader.reset();
  }, [reader]);

  const silence = useCallback(() => {
    invalidate();
    setVoice('off');
  }, [invalidate]);

  // A voice request belongs to this visit only. Background audio may continue,
  // but returning from the lock screen never starts speech by surprise.
  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => {
      if (state !== 'active') silence();
    });
    return () => {
      listener.remove();
      invalidate();
    };
  }, [invalidate, silence]);

  useEffect(() => {
    const active = playing && AppState.currentState === 'active';
    reader.follow(line, positionSec, active && typeof voice === 'object' ? voice : undefined);
  }, [line, playing, positionSec, reader, voice]);

  const toggle = async () => {
    if (typeof voice === 'object' || voice === 'checking') {
      silence();
      return;
    }
    const token = ++request.current;
    setVoice('checking');
    const chosen = await findVoice(language);
    if (token === request.current) setVoice(chosen ?? 'unavailable');
  };

  return { line: line ?? lines[lines.length - 1], toggle, voice };
}

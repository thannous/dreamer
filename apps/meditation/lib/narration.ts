import * as Speech from 'expo-speech';

import type { NarrationLine } from '@/content/narration';
import type { AppLanguage } from '@/lib/types';

const LOCALES: Record<AppLanguage, string> = {
  fr: 'fr-FR', en: 'en-US', es: 'es-ES', it: 'it-IT', de: 'de-DE', pt: 'pt-BR',
};

/** Never fall back to another language or a voice advertised as online-only. */
export function preferredVoice(voices: Speech.Voice[], language: AppLanguage) {
  let best: Speech.Voice | undefined;
  let bestScore = -1;
  for (const voice of voices) {
    const tag = voice.language.toLowerCase().replace(/_/g, '-');
    if (!voice.identifier || tag.split('-')[0] !== language) continue;
    if ('localService' in voice && !voice.localService) continue;
    if (/(?:^|[-_. ])(?:network|online|remote)(?:$|[-_. ])/i.test(voice.identifier)) continue;
    // Some iOS voices carry their premium tier only in the identifier.
    const quality = /\.premium\./i.test(voice.identifier) ? 2 : voice.quality === 'Enhanced' ? 1 : 0;
    const score = quality * 2 + Number(tag === LOCALES[language].toLowerCase());
    if (score > bestScore) {
      best = voice;
      bestScore = score;
    }
  }
  return best;
}

/** An uninitialised TTS service may never resolve, especially in a WebView. */
export async function findVoice(language: AppLanguage) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<Speech.Voice[]>((resolve) => {
      timer = setTimeout(() => resolve([]), 4000);
    });
    const voices = await Promise.race([Speech.getAvailableVoicesAsync(), timeout]);
    return preferredVoice(voices, language);
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Use the player clock, never a parallel timer or a queue of future speech.
 * expo-speech is shared with the breath trainer. Only cancel our own in-flight
 * request, and ignore late native callbacks after a pause, seek or blur.
 */
export function createNarrationReader(onError: () => void) {
  let generation = 0;
  let active: NarrationLine | undefined;
  let delivered: NarrationLine | undefined;
  let previous: number | undefined;
  let stopping: Promise<void> | undefined;

  function stop() {
    generation++;
    if (active) {
      active = undefined;
      stopping = Speech.stop().catch(() => undefined);
    }
  }

  return {
    reset() {
      stop();
      delivered = undefined;
      previous = undefined;
    },
    follow(line: NarrationLine | undefined, position: number, voice?: Speech.Voice) {
      // The scrubber and 15-second jumps can both land inside the current line.
      const jumped = previous != null && (position < previous - 1 || position > previous + 3);
      previous = position;
      if (jumped || delivered !== line) delivered = undefined;
      if (!voice || jumped || line !== active) stop();
      if (!voice || !line || line === active || line === delivered || line.end - position < 3) return;
      const request = ++generation;
      active = line;
      void (async () => {
        if (stopping) await stopping;
        if (request !== generation) return;
        const fail = () => {
          if (request !== generation) return;
          active = undefined;
          onError();
        };
        const finish = () => {
          if (request !== generation) return;
          active = undefined;
          delivered = line;
        };
        try {
          Speech.speak(line.text, {
            language: voice.language,
            voice: voice.identifier,
            rate: 0.85,
            useApplicationAudioSession: true,
            onDone: finish,
            onStopped: finish,
            onError: fail,
          });
        } catch {
          fail();
        }
      })();
    },
  };
}

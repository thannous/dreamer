import type { AppLanguage } from '@/lib/types';

import { de } from './narration.de';
import { en } from './narration.en';
import { es } from './narration.es';
import { fr } from './narration.fr';
import { it } from './narration.it';
import { pt } from './narration.pt';
import {
  GUIDED_MINUTES,
  type NarrationId,
  type NarrationLocale,
} from './narration.types';

export const NARRATIONS: Readonly<Record<AppLanguage, NarrationLocale>> = { de, en, es, fr, it, pt };

export function isGuidedSession(id: string): id is NarrationId {
  return id === 'story-forest' || id === 'story-tide' ||
    Object.prototype.hasOwnProperty.call(GUIDED_MINUTES, id);
}

// Leave unspoken space after each invitation and a quiet final minute.
// An explicit timeline also makes a saved position a complete bookmark.
const TIMES = {
  5: [0, 30, 75, 125, 180, 236],
  10: [0, 38, 95, 160, 235, 320, 415, 505],
} as const;

export type NarrationLine = {
  text: string;
  start: number;
  end: number;
  chapter?: string;
};

export function narrationFor(id: NarrationId, language: AppLanguage): NarrationLine[] {
  const { stories, practices } = NARRATIONS[language];
  if (id === 'story-forest' || id === 'story-tide') {
    // One chapter per minute. Each short paragraph stays on screen for 20 s.
    return stories[id].flatMap(({ lines, title }, chapter) => lines.map((text, index) => {
      const start = chapter * 60 + index * 20;
      return { text, start, end: start + 20, chapter: title };
    }));
  }
  const minutes = GUIDED_MINUTES[id];
  const times = TIMES[minutes];
  return practices[id].map((text, index) => ({
    text,
    start: times[index],
    end: times[index + 1] ?? minutes * 60,
  }));
}

export function lineAt(lines: NarrationLine[], positionSec: number) {
  return lines.find((line) => line.start <= positionSec && positionSec < line.end);
}

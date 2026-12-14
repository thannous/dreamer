import type { AppLanguage } from '@/lib/types';

export const GUIDED_MINUTES = {
  'sleep-descent': 10,
  'sleep-quick-fall': 5,
  'stress-shoulders': 5,
  'stress-unclench': 10,
  'focus-morning': 5,
  'focus-one-thing': 10,
  'anxiety-ground': 5,
  'anxiety-wave': 10,
  'gratitude-three': 5,
  'gratitude-people': 10,
  'dream-threshold': 10,
  'dream-recall': 5,
} as const;

export type MeditationId = keyof typeof GUIDED_MINUTES;
export type StoryId = 'story-forest' | 'story-tide';
export type NarrationId = MeditationId | StoryId;

export type Chapter = {
  title: string;
  lines: readonly [string, string, string];
};

type Six = readonly [string, string, string, string, string, string];

export type NarrationLocale = {
  language: AppLanguage;
  labels: {
    voice: string;
    voiceHint: string;
    searching: string;
    unavailable: string;
    fullText: string;
    close: string;
  };
  practices: {
    [Id in MeditationId]: (typeof GUIDED_MINUTES)[Id] extends 5
      ? Six : readonly [...Six, string, string];
  };
  stories: Record<StoryId, readonly [Chapter, Chapter, Chapter, Chapter, Chapter]>;
};

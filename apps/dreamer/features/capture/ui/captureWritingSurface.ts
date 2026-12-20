import type { ThemeAmbience } from '@/shared/design/themeAmbience';
import type { ThemeMode } from '@/shared/design/types';
import { journalAppearance } from '@/apps/dreamer/features/journal/ui/journalAppearance';

/** A writing surface needs a visible edge even before the keyboard opens. */
export function captureWritingSurface(mode: ThemeMode, ambience: ThemeAmbience) {
  const ink = journalAppearance(mode, ambience);
  const backgroundColor = ink.light
    ? ambience === 'morning' ? '#FFF0E3' : '#FFF8EB'
    : ambience === 'afterglow' ? '#342238' : '#171D33';
  return {
    backgroundColor,
    borderColor: ink.accent + (ink.light ? 'B5' : '80'),
    color: ink.prose,
  };
}

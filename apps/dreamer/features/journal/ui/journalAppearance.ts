import type { ThemeAmbience } from '@/shared/design/themeAmbience';
import type { ThemeMode } from '@/shared/design/types';

// Today and the Journal share paper. Navigation, sheets and night-only symbols keep their own ink.
const velin = {
  light: true, paper: '#FBEFDA', title: '#322332', prose: '#352433', secondary: '#4F4040', accent: '#763B21',
};
const maree = {
  light: false, paper: '#0A0E20', title: '#FFF9EF', prose: '#F9F3EA', secondary: '#E2DFEA', accent: '#F4D8B2',
};
const dawn = { ...velin, paper: '#FFE2CC', title: '#382433', secondary: '#493039', accent: '#75331F' };
const dusk = { ...maree, paper: '#221425', secondary: '#F5DBD9', accent: '#FFD49F' };

export function journalAppearance(mode: ThemeMode, ambience: ThemeAmbience) {
  if (mode === 'light') return ambience === 'morning' ? dawn : velin;
  return ambience === 'afterglow' ? dusk : maree;
}

/** The paper of the tabs and Capture, for what fades into it without reading the rest. */
export function journalPaper(mode: ThemeMode, ambience: ThemeAmbience) {
  return journalAppearance(mode, ambience).paper;
}

/** The status icons need a little ink on paint and solid paper over scrolling text. */
export function journalStatusBarOpacity(y: number, inset: number, pictureTop: number, pictureHeight: number) {
  'worklet';
  const fromTop = pictureTop === 0 ? 1 : (y - pictureTop) / 48;
  const toBottom = (pictureTop + pictureHeight - y - inset) / 48;
  return 1 - 0.5 * Math.max(0, Math.min(1, fromTop, toBottom));
}

/** Keep the start of the reading at the same height when putting the heading above the painting. */
export function journalCoverHeight(height: number, spread: boolean) {
  return spread ? height : Math.min(height, Math.max(400, Math.round(height * 0.72)));
}

/** The paper kept beneath a painting that stands under its heading. */
export const PLATE_FOOT = 16;

/** Shared by the real page, its turning preview and the flight of the first painting. */
export function journalPlateLayout(height: number, titleHeight: number | null, inset: number, light: boolean) {
  const title = titleHeight ?? 136;
  const firstLine = inset + 76;
  // A short landscape window can show a shallower picture. Oversize headings
  // grow the page instead of covering the picture or the way back.
  const minimum = height < 460 ? 84 : 180;
  const plate = Math.max(height, firstLine + title + minimum + PLATE_FOOT);
  const titleTop = light ? firstLine : plate - title;
  const pictureTop = light ? firstLine + title : 0;
  const pictureHeight = light ? plate - pictureTop - PLATE_FOOT : titleTop;
  // The least room the painting keeps: a longer heading makes the plate taller, never shows over it.
  const pictureLeast = light ? minimum : firstLine + minimum + PLATE_FOOT;
  return { plate, titleTop, pictureTop, pictureHeight, pictureLeast };
}

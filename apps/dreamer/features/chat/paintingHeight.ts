import { isTabletWindow } from '@/shared/design/layout';

/** The dream's painting above a conversation read on one page. */
const PHONE_PAINTING_HEIGHT = 320;
/** The painting on the left one of two facing pages, in a window too short for more. */
const PAGE_PAINTING_HEIGHT = 220;

/** A dream's painting is upright: at a phone's height across a tablet it would lose its subject. */
export function getChatPaintingHeight(width: number, height: number): number {
  if (!isTabletWindow(width, height)) return PHONE_PAINTING_HEIGHT;
  return Math.round(Math.max(PHONE_PAINTING_HEIGHT, Math.min(height * 0.42, width * 0.75)));
}

/** On the dream's own page the painting keeps room under it for the name, the quote and the symbols. */
export function getDreamPagePaintingHeight(paintingWidth: number, window: { width: number; height: number }): number {
  if (!isTabletWindow(window.width, window.height)) return PAGE_PAINTING_HEIGHT;
  return Math.round(Math.max(PAGE_PAINTING_HEIGHT, Math.min(paintingWidth * 1.5, window.height * 0.45)));
}

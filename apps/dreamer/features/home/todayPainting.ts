import { isTabletWindow } from '@/shared/design/layout';

/** The widest a painting is laid out, against its height: beyond, a tall painting is an enlarged ribbon. */
const PAINTING_MAX_ASPECT = 2.05;

/**
 * The size of Today's painting. A tablet gives it more height, day with a dream or not, and
 * on its side the painting stops short of the window's edges instead of filling its width.
 */
export function getTodayPaintingSize({ width, height, fullBleed, hasArtwork }: {
  width: number;
  height: number;
  /** The painting opens the page from the top of the window; on paper it sits beneath the title. */
  fullBleed: boolean;
  hasArtwork: boolean;
}): { width: number; height: number } {
  const tablet = isTabletWindow(width, height);
  // On short phones reserve three title lines, the excerpt, action and tab bar.
  // On paper the brand row sits above the painting and needs its own space.
  const paintingHeight = fullBleed
    ? Math.round(Math.max(152, Math.min(510, height - 400, height * (tablet ? 0.42 : hasArtwork ? 0.39 : 0.315))))
    : Math.round(Math.max(108, Math.min(tablet ? 420 : 338, height - 456, height * (tablet ? 0.36 : hasArtwork ? 0.31 : 0.26))));
  return {
    width: tablet ? Math.min(width, Math.round(paintingHeight * PAINTING_MAX_ASPECT)) : width,
    height: paintingHeight,
  };
}

import { ThemeLayout } from '@/shared/design/journalTheme';
import { LARGE_WINDOW_MIN_WIDTH, SPREAD_GUTTER } from '@/shared/design/layout';

const cardMargin = ThemeLayout.spacing.lg20 + SPREAD_GUTTER / 2;
const minimumCardWidth = LARGE_WINDOW_MIN_WIDTH / 2 - cardMargin;

/** The window centre in the safe content frame. An asymmetric system strip
 * leaves one card wider than its neighbour while the gap stays on the fold. */
export function getSymbolGrid(width: number, fontScale: number, gutters: { left: number; right: number }) {
  const centre = (width + gutters.right - gutters.left) / 2;
  const leftWidth = centre - cardMargin;
  const rightWidth = width - centre - cardMargin;
  if (Math.min(leftWidth, rightWidth) < minimumCardWidth * Math.max(1, fontScale)) return null;
  return { leftWidth };
}

import { ThemeLayout } from '@/shared/design/journalTheme';
import { getGridColumns, getJournalSpread, LARGE_WINDOW_MIN_WIDTH, SPREAD_GUTTER, type JournalSpread } from '@/shared/design/layout';

const PAGE_MARGIN = ThemeLayout.spacing.lg20;
const cardMargin = PAGE_MARGIN + SPREAD_GUTTER / 2;
const minimumCardWidth = LARGE_WINDOW_MIN_WIDTH / 2 - cardMargin;
/** Three cards and more lie on a tablet, with no fold to keep clear of. */
const WIDE_GAP = ThemeLayout.spacing.lg20;
const WIDE_CARD_MIN_WIDTH = 300;

export type SymbolGrid = { widths: number[]; gap: number };

/** One width per column. Two cards meet on the window centre in the safe content frame: an
 * asymmetric system strip leaves one wider than its neighbour while the gap stays on the
 * fold. A wider window sets three or four equal cards. */
export function getSymbolGrid(width: number, fontScale: number, gutters: { left: number; right: number }): SymbolGrid | null {
  const textScale = Math.max(1, fontScale);
  const room = width - PAGE_MARGIN * 2;
  const columns = getGridColumns(room, WIDE_CARD_MIN_WIDTH * textScale, { gap: WIDE_GAP, most: 4 });
  if (columns > 2) {
    const cardWidth = Math.floor((room - WIDE_GAP * (columns - 1)) / columns);
    return { widths: Array.from({ length: columns }, () => cardWidth), gap: WIDE_GAP };
  }
  const centre = (width + gutters.right - gutters.left) / 2;
  const leftWidth = centre - cardMargin;
  const rightWidth = width - centre - cardMargin;
  if (Math.min(leftWidth, rightWidth) < minimumCardWidth * textScale) return null;
  return { widths: [leftWidth, rightWidth], gap: SPREAD_GUTTER };
}

/**
 * A symbol's sheet opens as two facing pages where the window is wider than tall and has room
 * for both: its painting, upright as it was painted, and its reading. Upright, or with very
 * large text, it keeps its single page.
 */
export function getSymbolSpread(window: Parameters<typeof getJournalSpread>[0] & { fontScale: number }): JournalSpread | null {
  return window.width > window.height && window.fontScale < 1.5 ? getJournalSpread(window) : null;
}

import { ThemeLayout } from '@/shared/design/journalTheme';
import { TABLET_BREAKPOINT, getGridColumns, isTabletWindow } from '@/shared/design/layout';

/** The list's side margins together. */
const LIST_MARGINS = 2 * ThemeLayout.spacing.md;
/** The narrowest column past two: a card's date and three actions keep one line, a row its text. */
const COLUMN_MIN_WIDTH = 316;
const MAX_COLUMNS = 4;

/**
 * How many dreams the journal sets side by side. Two from 600 points, so the open iPhone Duo's
 * fold runs between them, and more on a tablet wide enough for them, where two cards would show
 * no more than a strip of their paintings. Larger text needs wider columns. A journal of a few
 * dreams takes no more columns than it fills, and its only dream stands alone in the middle.
 * The keyboard never regroups the list: a native window keeps its height under it, and the web,
 * whose window does not, keeps to its width.
 */
export function getJournalColumns({ width, height, fontScale, count }: {
  width: number;
  height: number;
  fontScale: number;
  /** The dreams of the whole journal, 0 while they load: a filter never regroups the list. */
  count: number;
}): number {
  if (width < TABLET_BREAKPOINT) return 1;
  if (!isTabletWindow(width, height)) return 2;
  if (count === 1) return 1;
  const columns = getGridColumns(width - LIST_MARGINS, COLUMN_MIN_WIDTH * Math.max(1, fontScale), { least: 2, most: MAX_COLUMNS });
  return count > 0 ? Math.max(2, Math.min(columns, count)) : columns;
}

/** The width of one of the list's columns: a dream alone in the journal keeps that of two. */
export function getJournalColumnWidth(width: number, columns: number): number {
  return (width - LIST_MARGINS) / Math.max(2, columns);
}

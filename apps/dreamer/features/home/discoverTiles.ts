import { getGridColumns } from '@/shared/design/layout';

export const DISCOVER_GUTTER = 24;
export const DISCOVER_TILE_GAP = 12;
const TILE_WIDTH = 148;
export const DISCOVER_TILE_ASPECT = TILE_WIDTH / 124;
/** Across a tablet's page every tile shows at once, between these widths. */
const ROW_TILE_MIN = 140;
const ROW_TILE_MAX = 200;

/** Tiles laid side by side where a tablet has room for all of them, else a row to scroll, cut at half a tile. */
export function getDiscoverTiles(rowWidth: number | undefined, count: number): { width: number; scrolls: boolean } {
  if (!rowWidth) return { width: TILE_WIDTH, scrolls: true };
  if (getGridColumns(rowWidth, ROW_TILE_MIN, { gap: DISCOVER_TILE_GAP, most: count }) === count) {
    return { width: Math.min(ROW_TILE_MAX, Math.floor((rowWidth - DISCOVER_TILE_GAP * (count - 1)) / count)), scrolls: false };
  }
  const visible = rowWidth + DISCOVER_GUTTER;
  const whole = Math.floor(visible / (TILE_WIDTH + DISCOVER_TILE_GAP) - 0.5);
  return { width: Math.floor(visible / (whole + 0.5)) - DISCOVER_TILE_GAP, scrolls: true };
}

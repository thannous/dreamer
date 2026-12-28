import { describe, expect, it } from '@jest/globals';

import { DISCOVER_GUTTER, DISCOVER_TILE_ASPECT, DISCOVER_TILE_GAP, getDiscoverTiles } from '../discoverTiles';

describe('getDiscoverTiles', () => {
  it('keeps the phone row as it is', () => {
    const { width, scrolls } = getDiscoverTiles(undefined, 6);
    expect([width, Math.round(width / DISCOVER_TILE_ASPECT), scrolls]).toEqual([148, 124, true]);
  });

  // Tablets on their side beside the rail: the page's width between its margins.
  it.each([989, 1066, 1136, 1232])('shows the six tiles at once across %i points', (rowWidth: number) => {
    const { width, scrolls } = getDiscoverTiles(rowWidth, 6);
    expect(scrolls).toBe(false);
    expect(6 * width + 5 * DISCOVER_TILE_GAP).toBeLessThanOrEqual(rowWidth);
  });

  // Upright tablets: a row ending on a whole tile would hide that more follow.
  it.each([696, 752, 786])('cuts a tile at the edge across %i points', (rowWidth: number) => {
    const { width, scrolls } = getDiscoverTiles(rowWidth, 6);
    expect(scrolls).toBe(true);
    expect(width).toBeGreaterThanOrEqual(148);
    const shown = (rowWidth + DISCOVER_GUTTER) / (width + DISCOVER_TILE_GAP);
    expect(shown % 1).toBeGreaterThan(0.4);
    expect(shown % 1).toBeLessThan(0.6);
  });
});

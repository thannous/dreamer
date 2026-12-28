import { SPREAD_GUTTER } from '@/shared/design/layout';
import { ThemeLayout } from '@/shared/design/journalTheme';
import { getSymbolGrid, getSymbolSpread } from '../symbolGrid';

const EDGES = { left: 0, right: 0 };

it('uses a compact list on the cover and in a narrow split window', () => {
  expect(getSymbolGrid(466 - 84, 1, { left: 0, right: 84 })).toBeNull();
  expect(getSymbolGrid(430, 1, EDGES)).toBeNull();
});

it('centres the card gap on the full display with either system strip', () => {
  for (const left of [0, 84]) {
    const right = 84 - left;
    const width = 951 - left - right;
    const grid = getSymbolGrid(width, 1, { left, right })!;
    expect(grid.widths).toHaveLength(2);
    expect(left + ThemeLayout.spacing.lg20 + grid.widths[0] + SPREAD_GUTTER / 2).toBe(951 / 2);
  }
});

it('reflows when larger text needs more room than either card can offer', () => {
  expect(getSymbolGrid(669, 1, EDGES)).toBeTruthy();
  expect(getSymbolGrid(669, 1.4, EDGES)).toBeNull();
  expect(getSymbolGrid(951, 2, EDGES)).toBeNull();
});

it('sets three or four cards of a readable size on a tablet, within the page margins', () => {
  const columns = (width: number, fontScale = 1) => getSymbolGrid(width, fontScale, EDGES)!.widths.length;
  expect([744, 834, 951].map(width => columns(width))).toEqual([2, 2, 2]);
  expect([1032, 1133, 1210, 1280].map(width => columns(width))).toEqual([3, 3, 3, 3]);
  expect(columns(1376)).toBe(4);
  expect(columns(1376, 1.4)).toBe(3);
  const { widths, gap } = getSymbolGrid(1376, 1, EDGES)!;
  expect(widths.reduce((total, width) => total + width) + gap * 3).toBeLessThanOrEqual(1376 - 40);
});

it('faces the painting and the reading only in a window wider than tall', () => {
  const spread = (width: number, height: number, fontScale = 1, web = false) =>
    getSymbolSpread({ width, height, windowWidth: width, leftInset: 0, web, fontScale });
  expect(spread(1376, 1032)).toEqual({ spine: 688, width: 1376 });
  expect(spread(951, 669)?.spine).toBe(476);
  expect(spread(1032, 1376)).toBeNull();
  expect(spread(874, 402)).toBeNull();
  expect(spread(1376, 1032, 1.5)).toBeNull();
  expect(spread(1376, 1032, 1, true)).toBeNull();
});

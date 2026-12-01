import { SPREAD_GUTTER } from '@/shared/design/layout';
import { ThemeLayout } from '@/shared/design/journalTheme';
import { getSymbolGrid } from '../symbolGrid';

it('uses a compact list on the cover and in a narrow split window', () => {
  expect(getSymbolGrid(466 - 84, 1, { left: 0, right: 84 })).toBeNull();
  expect(getSymbolGrid(430, 1, { left: 0, right: 0 })).toBeNull();
});

it('centres the card gap on the full display with either system strip', () => {
  for (const left of [0, 84]) {
    const right = 84 - left;
    const width = 951 - left - right;
    const grid = getSymbolGrid(width, 1, { left, right })!;
    expect(left + ThemeLayout.spacing.lg20 + grid.leftWidth + SPREAD_GUTTER / 2).toBe(951 / 2);
  }
});

it('reflows when larger text needs more room than either card can offer', () => {
  const edges = { left: 0, right: 0 };
  expect(getSymbolGrid(669, 1, edges)).toBeTruthy();
  expect(getSymbolGrid(669, 1.4, edges)).toBeNull();
  expect(getSymbolGrid(951, 2, edges)).toBeNull();
});

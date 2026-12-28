import { describe, expect, it } from '@jest/globals';

import { getJournalColumns, getJournalColumnWidth } from '@/apps/dreamer/features/journal/listLayout';
import { NAVIGATION_RAIL_WIDTH } from '@/shared/design/layout';

const columns = (width: number, height: number, { count = 20, fontScale = 1 } = {}) =>
  getJournalColumns({ width, height, count, fontScale });
/** The width a tablet on its side leaves its journal beside the navigation. */
const beside = (width: number) => width - NAVIGATION_RAIL_WIDTH;

describe('getJournalColumns', () => {
  it.each([
    [402, 874, 1], // a phone
    [874, 402, 2], // a phone on its side
    [1067, 480, 2], // the largest, with small text
    [669, 951, 2], // the open iPhone Duo
    [beside(951), 669, 2], // on its side, its fold between the two
    [744, 1133, 2], // iPad mini
    [834, 1210, 2], // iPad 11
    [1032, 1376, 3], // iPad 13
    [beside(1080), 810, 3], // the smallest iPad on its side
    [beside(1133), 744, 3],
    [beside(1210), 834, 3],
    [beside(1280), 800, 3], // an Android tablet
    [beside(1376), 1032, 3],
    [beside(1480), 924, 4], // the largest Android tablets
  ])('sets a %i by %i window in %i columns', (width: number, height: number, expected: number) => {
    expect(columns(width, height)).toBe(expected);
  });

  it('keeps two columns where larger text needs the width', () => {
    expect(columns(beside(1210), 834, { fontScale: 1.4 })).toBe(2);
    expect(columns(834, 1210, { fontScale: 2 })).toBe(2);
  });

  it('takes no more columns than a short journal fills', () => {
    const wide = (count: number) => columns(beside(1376), 1032, { count });
    expect([1, 2, 3, 9].map(wide)).toEqual([1, 2, 3, 3]);
    // While the dreams load, the columns are those of a full journal.
    expect(wide(0)).toBe(3);
  });

  it('leaves the only dream of a phone on its side where it was', () => {
    expect(columns(874, 402, { count: 1 })).toBe(2);
  });
});

it('keeps the width of one of two columns for the only dream', () => {
  expect(getJournalColumnWidth(1032, 1)).toBe(500);
  expect(getJournalColumnWidth(1032, 2)).toBe(500);
  expect(getJournalColumnWidth(1232, 3)).toBe(400);
});

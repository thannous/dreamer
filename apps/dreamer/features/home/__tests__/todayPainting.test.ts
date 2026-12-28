import { describe, expect, it, jest } from '@jest/globals';

import { getTodayPaintingSize } from '../todayPainting';

jest.mock('react-native', () => ({ Platform: { OS: 'ios' } }));

const night = (width: number, height: number, hasArtwork = true) =>
  getTodayPaintingSize({ width, height, fullBleed: true, hasArtwork });

describe('getTodayPaintingSize', () => {
  it('keeps the phone painting as it is, upright and on its side', () => {
    expect(night(402, 874)).toEqual({ width: 402, height: 341 });
    expect(night(402, 874, false)).toEqual({ width: 402, height: 275 });
    expect(night(832, 440)).toEqual({ width: 832, height: 152 });
    expect(getTodayPaintingSize({ width: 402, height: 874, fullBleed: false, hasArtwork: true }))
      .toEqual({ width: 402, height: 271 });
  });

  it('fills the width of an upright tablet', () => {
    for (const [width, height] of [[744, 1133], [834, 1210], [1032, 1376]]) expect(night(width, height).width).toBe(width);
  });

  // A tall painting across the whole width of a tablet on its side shows a sixth of itself, blurred.
  it('stops short of the edges beside a navigation rail, day with a dream or not', () => {
    for (const [width, height] of [[1037, 744], [1114, 834], [1280, 1032]]) {
      const painting = night(width, height);
      expect(painting.width).toBeLessThan(width - 300);
      expect(painting.width / painting.height).toBeLessThan(2.1);
      expect(night(width, height, false)).toEqual(painting);
    }
  });
});

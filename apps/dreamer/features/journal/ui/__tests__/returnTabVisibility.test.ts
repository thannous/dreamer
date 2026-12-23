import { describe, expect, it } from '@jest/globals';
import { journalPlateLayout } from '../journalAppearance';
import { returnTabAnswers, returnTabVisibility } from '../returnTabVisibility';

describe('Journal return tab', () => {
  it('leaves the first letters of a just-saved, unillustrated dream clear on iPhone 17', () => {
    // At scroll offset 57 the running head is gone but the title is still at y=81.
    expect(returnTabVisibility(68, 62 + 76 - 57, 96)).toBe(0);
    expect(returnTabVisibility(68, 81, null)).toBe(0);
  });

  it.each([0, 24, 62])('keeps the measured title and quote free with a %i point inset', (inset: number) => {
    const top = inset + 6;
    for (const height of [80, 148, 340]) {
      for (const light of [true, false]) {
        const { titleTop } = journalPlateLayout(628, height, inset, light);
        // Include both edges and the entire crossing, even on a large multiline title.
        for (const edge of [-height, -height / 2, 0, 40]) {
          const y = titleTop - top - edge;
          expect(returnTabVisibility(top, titleTop - y, height)).toBe(0);
        }
        // Return stays available below the heading and over the night painting.
        expect(returnTabVisibility(top, titleTop - (titleTop + height + 24), height)).toBe(1);
        if (!light) expect(returnTabVisibility(top, titleTop - 60, height)).toBe(1);
      }
    }
  });

  it('fades on both approaches before the hit area reaches the text', () => {
    expect(returnTabVisibility(68, 124, 80)).toBeCloseTo(0.5);
    expect(returnTabVisibility(68, 118, 80)).toBe(0);
    expect(returnTabVisibility(68, -22, 80)).toBe(0);
    expect(returnTabVisibility(68, -28, 80)).toBeCloseTo(0.5);
  });

  it('answers wherever it is seen, a page stopped with it half faded included', () => {
    for (let introTop = 160; introTop >= -60; introTop -= 1) {
      const visibility = returnTabVisibility(68, introTop, 80);
      expect(returnTabAnswers(1, visibility)).toBe(visibility > 0);
      expect(returnTabAnswers(0, visibility)).toBe(false);
    }
    expect(returnTabAnswers(1, returnTabVisibility(68, -28, 80))).toBe(true);
  });
});

import { isRightToLeftText, userTextDirectionStyle } from '../textDirection';

describe('isRightToLeftText', () => {
  it('follows the first letter, as the bidi rule does', () => {
    expect(isRightToLeftText('حلم البحر في الإسكندرية — Alexandria')).toBe(true);
    expect(isRightToLeftText('Alexandria — حلم البحر في الإسكندرية')).toBe(false);
    expect(isRightToLeftText('“הים יודע את שמותינו.”')).toBe(true);
  });

  it('reads left to right without any letter', () => {
    expect(isRightToLeftText('🌊🌊🦈😱')).toBe(false);
    expect(isRightToLeftText('')).toBe(false);
    expect(isRightToLeftText(undefined)).toBe(false);
  });

  it('skips the leading punctuation and emoji', () => {
    expect(isRightToLeftText('🌙 — البحر')).toBe(true);
    expect(isRightToLeftText('🌙 Giấc mơ')).toBe(false);
  });
});

describe('userTextDirectionStyle', () => {
  it('aligns right-to-left text on the right only', () => {
    expect(userTextDirectionStyle('البحر يعرف أسماءنا.')).toEqual({ textAlign: 'right', writingDirection: 'rtl' });
    expect(userTextDirectionStyle('Teeth falling out (again)')).toBeUndefined();
  });
});

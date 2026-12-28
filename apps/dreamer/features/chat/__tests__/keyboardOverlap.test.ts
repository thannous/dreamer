import { describe, expect, it } from '@jest/globals';

import { keyboardOverlap } from '../useChatList';

describe('keyboardOverlap', () => {
  it('counts the whole keyboard where the window reaches the bottom of the screen', () => {
    expect(keyboardOverlap({ height: 400, screenY: 810 }, 1210)).toBe(400);
  });

  it('counts only what covers an iPad window that ends higher, and nothing below it', () => {
    expect(keyboardOverlap({ height: 400, screenY: 876 }, 1000)).toBe(124);
    expect(keyboardOverlap({ height: 400, screenY: 720 }, 700)).toBe(0);
  });

  it('counts nothing for a floating keyboard, reported with no height at the top', () => {
    expect(keyboardOverlap({ height: 0, screenY: 0 }, 1210)).toBe(0);
  });
});

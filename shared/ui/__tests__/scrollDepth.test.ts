import { describe, expect, it } from '@jest/globals';

import { pageDrift } from '../scrollDepth';

describe('pageDrift', () => {
  it('rests with the page and follows its scroll no further than the picture overhangs', () => {
    expect(pageDrift(0, 36, 600)).toBe(0);
    expect(pageDrift(300, 36, 600)).toBe(18);
    expect(pageDrift(-300, 36, 600)).toBe(-18);
    expect(pageDrift(5000, 36, 600)).toBe(36);
    expect(pageDrift(-5000, 36, 600)).toBe(-36);
    expect(pageDrift(300, 0, 600)).toBe(0);
  });
});

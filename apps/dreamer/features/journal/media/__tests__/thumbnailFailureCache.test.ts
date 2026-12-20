import { createThumbnailFailureCache } from '../thumbnailFailureCache';

describe('thumbnail failure retry boundary', () => {
  it('only checks the expiry of the requested thumbnail while scrolling', () => {
    let time = 0;
    const now = jest.fn(() => time);
    const cache = createThumbnailFailureCache({ now, ttlMs: 100 });
    for (let i = 0; i < 256; i++) cache.record(null, String(i));
    now.mockClear();
    expect(cache.has(null, 'missing')).toBe(false);
    expect(cache.has('other', '1')).toBe(false);
    expect(cache.has(null, '1')).toBe(true);
    expect(now).toHaveBeenCalledTimes(1);
    time = 100;
    expect(cache.has(null, '1')).toBe(false);
    expect(cache.has(null, '1')).toBe(false);
    expect(now).toHaveBeenCalledTimes(2);
  });

  it('expires errors, bounds memory and rejects late callbacks after account changes', () => {
    let now = 0;
    const cache = createThumbnailFailureCache({ now: () => now, ttlMs: 100, capacity: 2 });
    cache.setScope('A');
    cache.record('A', 'one'); cache.record('A', 'two'); cache.record('A', 'three');
    expect(cache.has('A', 'one')).toBe(false);
    expect(cache.has('A', 'two')).toBe(true);
    now = 101;
    expect(cache.has('A', 'two')).toBe(false);
    cache.setScope('B'); cache.record('A', 'late');
    expect(cache.has('B', 'late')).toBe(false);
    cache.setScope('A');
    expect(cache.has('A', 'late')).toBe(false);
    expect(cache.has('A', 'three')).toBe(false);
  });
});

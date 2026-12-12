import {
  availableFadeTimers,
  clampSeek,
  COMPLETION_RATIO,
  createListeningClock,
  createSoundscapeLevels,
  effectiveDuration,
  FADE_TAIL_SEC,
  fadeVolume,
  formatTime,
  isPractised,
  seekBy,
} from '@/lib/audio';

describe('listening time', () => {
  it('resumes actual listening without crediting a paused seek or the pause itself', () => {
    const clock = createListeningClock(13);
    clock.reset(60, true, 0);
    expect(clock.observe(62, false, 2000)).toBe(15);
    clock.reset(276, false, 4000);
    expect(clock.observe(276, true, 200_000)).toBe(15);
    expect(clock.observe(300, false, 224_000)).toBe(39);
  });

  it('bounds time by playback and elapsed seconds across seeks and delayed native ticks', () => {
    const clock = createListeningClock();
    clock.reset(0, true, 0);
    expect(clock.observe(270, true, 1000)).toBe(1);
    clock.reset(30, true, 1000);
    expect(clock.observe(50, true, 31_000)).toBe(21);
    expect(clock.observe(300, false, 271_000)).toBe(271);
  });
});

it('only offers timers that stop playback before the end', () => {
  expect(availableFadeTimers(23)).toEqual([]);
  expect(availableFadeTimers(300)).toEqual([]);
  expect(availableFadeTimers(301)).toEqual([5]);
  expect(availableFadeTimers(1200)).toEqual([5, 10, 15]);
});

describe('formatTime', () => {
  it('pads the seconds', () => {
    expect(formatTime(65)).toBe('1:05');
    expect(formatTime(600)).toBe('10:00');
  });

  it('floors partial seconds rather than rounding up past the end', () => {
    expect(formatTime(59.9)).toBe('0:59');
  });

  it('treats an unknown duration as zero instead of showing NaN', () => {
    expect(formatTime(Number.NaN)).toBe('0:00');
    expect(formatTime(-5)).toBe('0:00');
    expect(formatTime(Number.POSITIVE_INFINITY)).toBe('0:00');
  });
});

describe('clampSeek', () => {
  it('keeps a target inside the track', () => {
    expect(clampSeek(-10, 300)).toBe(0);
    expect(clampSeek(400, 300)).toBe(300);
    expect(clampSeek(120, 300)).toBe(120);
  });

  it('returns zero when the duration is not known yet', () => {
    expect(clampSeek(120, 0)).toBe(0);
    expect(clampSeek(120, Number.NaN)).toBe(0);
  });
});

describe('seekBy', () => {
  it('does not rewind past the start', () => {
    expect(seekBy(5, -15, 300)).toBe(0);
  });

  it('does not run past the end', () => {
    expect(seekBy(295, 15, 300)).toBe(300);
  });
});

describe('fadeVolume', () => {
  it('stays at full volume outside the tail', () => {
    expect(fadeVolume(FADE_TAIL_SEC + 1)).toBe(1);
    expect(fadeVolume(600)).toBe(1);
  });

  it('ramps down across the tail', () => {
    expect(fadeVolume(FADE_TAIL_SEC / 2)).toBeCloseTo(0.5);
  });

  it('reaches silence, and never goes below it', () => {
    expect(fadeVolume(0)).toBe(0);
    expect(fadeVolume(-10)).toBe(0);
  });

  it('scales a quieter bed proportionally', () => {
    expect(fadeVolume(FADE_TAIL_SEC / 2, 0.35)).toBeCloseTo(0.175);
  });
});

describe('long session soundscape', () => {
  it('leaves a short soundscape and silent layers alone', () => {
    const short = createSoundscapeLevels(300, 0.3, 0.2);
    expect(short(125, true, null)).toEqual({ primary: 0.3, secondary: 0.2 });
    const single = createSoundscapeLevels(3600, 0.3, 0, 125);
    expect(single(125, true, null).secondary).toBe(0);
  });

  it('moves each layer independently, always below the chosen level and without sudden changes', () => {
    const levels = createSoundscapeLevels(3600, 0.3, 0.2);
    const start = levels(0, true, null);
    expect(start).toEqual({ primary: 0.3, secondary: 0.2 });
    let previous = start;
    let largestStep = 0;
    let minPrimary = start.primary;
    let minSecondary = start.secondary;
    for (let second = 1; second <= 3600; second++) {
      const current = levels(second, true, null);
      largestStep = Math.max(largestStep, Math.abs(previous.primary - current.primary) / 0.3,
        Math.abs(previous.secondary - current.secondary) / 0.2);
      minPrimary = Math.min(minPrimary, current.primary);
      minSecondary = Math.min(minSecondary, current.secondary);
      if (current.primary > 0.3 || current.secondary > 0.2) throw new Error('Exceeded the selected mix');
      previous = current;
    }
    expect(largestStep).toBeLessThan(0.005);
    expect(minPrimary).toBeGreaterThan(0.25);
    expect(minPrimary).toBeLessThan(0.285);
    expect(minSecondary).toBeGreaterThan(0.13);
    expect(minSecondary).toBeLessThan(0.16);
  });

  it('limits changes on a delayed callback and composes the mix with mute and fade', () => {
    const levels = createSoundscapeLevels(1800, 1, 1, 120);
    const before = levels(120, true, null);
    expect(before.primary).not.toEqual(before.secondary);
    const delayed = levels(700, true, null);
    expect(Math.abs(delayed.primary - before.primary)).toBeLessThanOrEqual(0.0051);
    expect(Math.abs(delayed.secondary - before.secondary)).toBeLessThanOrEqual(0.0051);
    expect(levels(700, false, 30)).toEqual({ primary: 0, secondary: 0 });
    expect(levels(700, true, 30)).toEqual({ primary: delayed.primary / 2, secondary: delayed.secondary / 2 });
    expect(levels(700, true, 0)).toEqual({ primary: 0, secondary: 0 });
  });
});

describe('isPractised', () => {
  it('counts a session heard nearly to the end', () => {
    expect(isPractised(300 * COMPLETION_RATIO, 300)).toBe(true);
  });

  it('does not count a session abandoned halfway', () => {
    expect(isPractised(150, 300)).toBe(false);
  });

  it('is false while the duration is unknown', () => {
    expect(isPractised(100, 0)).toBe(false);
  });
});

describe('effectiveDuration', () => {
  // The file is the truth; the catalogue length is what we show until it loads.
  it('prefers the loaded duration', () => {
    expect(effectiveDuration(287, 600)).toBe(287);
  });

  it('falls back to the advertised length while loading', () => {
    expect(effectiveDuration(0, 600)).toBe(600);
    expect(effectiveDuration(Number.NaN, 600)).toBe(600);
  });
});

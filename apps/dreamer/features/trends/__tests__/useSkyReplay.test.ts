/* @jest-environment jsdom */

import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as Haptics from 'expo-haptics';

import { planSkyReplay } from '@/apps/dreamer/features/trends/sky';
import { REPLAY_SETTLE_MS, useSkyReplay } from '@/apps/dreamer/features/trends/useSkyReplay';

jest.mock('expo-haptics', () => {
  const { jest: mock } = require('@jest/globals');
  return {
    notificationAsync: mock.fn(async () => {}),
    impactAsync: mock.fn(async () => {}),
    NotificationFeedbackType: { Success: 'success' },
    ImpactFeedbackStyle: { Light: 'light' },
  };
});

// The replay is felt and seen in time with the stars, and never outlives what started it:
// stopping it, the sky leaving the screen or the screen closing ends it at once.

const plan = planSkyReplay([{ x: 0.1 }, { x: 0.4 }, { x: 0.8 }], [{ x: 0.25 }, { x: 0.75 }]);
const [first, second, third] = plan.steps;
type Props = { active: boolean; plan: typeof plan };
const setup = (props: Partial<Props> = {}) => renderHook(
  ({ active, plan: current }: Props) => useSkyReplay(current, { active, haptics: true }),
  { initialProps: { active: true, plan, ...props } },
);
const advance = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });

beforeEach(() => {
  jest.useFakeTimers();
  jest.mocked(Haptics.impactAsync).mockClear();
  jest.mocked(Haptics.notificationAsync).mockClear();
});
afterEach(() => {
  jest.useRealTimers();
});

describe('useSkyReplay', () => {
  it('clears the sky, lights the stars step by step with the rail, then ends by itself with a success haptic', () => {
    const { result } = setup();
    expect(result.current.playing).toBe(false);

    act(() => result.current.start());
    expect(result.current).toMatchObject({ playing: true, shown: 0, nights: 0, step: -1 });

    advance(first.at);
    expect(result.current).toMatchObject({ shown: 1, nights: 1, step: 0 });
    advance(second.at - first.at);
    expect(result.current).toMatchObject({ shown: 2, nights: 1, step: 1 });
    advance(third.at - second.at);
    expect(result.current).toMatchObject({ shown: 3, nights: 2, step: 2 });
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(3);
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();

    advance(REPLAY_SETTLE_MS);
    expect(result.current.playing).toBe(false);
    expect(result.current.cut).toBe(false);
    expect(Haptics.notificationAsync).toHaveBeenCalledTimes(1);
  });

  it('keeps the light haptics to eight a second when steps come faster', () => {
    // Sixty stars: sixty steps about 106 ms apart, faster than a haptic may follow another.
    const many = planSkyReplay(Array.from({ length: 60 }, (_, i) => ({ x: i / 60 })), []);
    const { result } = setup({ plan: many });
    act(() => result.current.start());
    let elapsed = 0;
    for (const step of many.steps) {
      advance(step.at - elapsed);
      elapsed = step.at;
    }
    expect(result.current.shown).toBe(60);
    const felt = jest.mocked(Haptics.impactAsync).mock.calls.length;
    expect(felt).toBeGreaterThan(20);
    expect(felt).toBeLessThanOrEqual(Math.ceil((many.duration - many.steps[0].at) / 125) + 1);
  });

  it('stops at once, the sky back whole, and nothing fires after', () => {
    const { result } = setup();
    act(() => result.current.start());
    advance(first.at);
    act(() => result.current.stop());
    expect(result.current).toMatchObject({ playing: false, cut: true });

    advance(10000);
    expect(result.current.playing).toBe(false);
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();
  });

  it('ends when the sky leaves the screen, and does not resume when it comes back', () => {
    const { result, rerender } = setup();
    act(() => result.current.start());
    advance(first.at);
    rerender({ active: false, plan });
    expect(result.current).toMatchObject({ playing: false, cut: true });
    rerender({ active: true, plan });
    advance(10000);
    expect(result.current.playing).toBe(false);
  });

  it('ends when another period brings another plan', () => {
    const { result, rerender } = setup();
    act(() => result.current.start());
    rerender({ active: true, plan: planSkyReplay([{ x: 0.5 }, { x: 0.6 }], []) });
    expect(result.current.playing).toBe(false);
  });

  it('leaves no timer behind once unmounted', () => {
    const { result, unmount } = setup();
    act(() => result.current.start());
    advance(first.at);
    unmount();
    expect(jest.getTimerCount()).toBe(0);
  });
});

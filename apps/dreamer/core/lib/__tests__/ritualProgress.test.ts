import { describe, expect, it } from '@jest/globals';

import { getLocalDateKey, shouldResetDailyProgress } from '@/apps/dreamer/core/lib/ritualProgress';

describe('ritualProgressUtils', () => {
  it('[B] Given a local Date When building the key Then it returns YYYY-MM-DD', () => {
    const date = new Date(2024, 0, 2, 10, 30, 0);

    const key = getLocalDateKey(date);

    expect(key).toBe('2024-01-02');
  });

  it('[E] Given a previous key When the day changes Then it requires a reset', () => {
    const previous = '2024-01-02';
    const sameDay = new Date(2024, 0, 2, 23, 59, 59);
    const nextDay = new Date(2024, 0, 3, 0, 0, 0);

    const resetSameDay = shouldResetDailyProgress(previous, sameDay);
    const resetNextDay = shouldResetDailyProgress(previous, nextDay);

    expect(resetSameDay).toBe(false);
    expect(resetNextDay).toBe(true);
  });
});


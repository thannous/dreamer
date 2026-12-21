import type { DreamAnalysis } from '@/apps/dreamer/core/types';
import { getHomeWeekNights } from '../weekNights';

const dream = (id: number): DreamAnalysis => ({
  id, transcript: 'x', title: 'Dream', interpretation: '', shareableQuote: '',
  imageUrl: '', chatHistory: [], dreamType: 'Symbolic Dream',
});

it.each([[3, 29], [10, 25], [12, 31]])('keeps seven local dates across %i/%i', (month, day) => {
  const start = new Date(2026, month - 1, day - 3).getTime();
  const end = new Date(2026, month - 1, day + 4).getTime();
  const now = new Date(2026, month - 1, day + 3, 10).getTime();
  const first = dream(start);
  const last = dream(end - 1);
  const nights = getHomeWeekNights([dream(end), last, first, dream(start - 1), dream(NaN)], now);
  expect(nights.map(night => night.date)).toEqual(
    Array.from({ length: 7 }, (_, i) => new Date(2026, month - 1, day - 3 + i, 12)),
  );
  expect(nights.map(night => night.dream)).toEqual([first, null, null, null, null, null, last]);
  expect(nights.map(night => night.today)).toEqual([false, false, false, false, false, false, true]);
});

it('keeps the first of the newest recordings per night, ignoring later memories', () => {
  const now = new Date(2026, 6, 12, 9).getTime();
  const latest = dream(now);
  const tie = dream(now);
  const memory = dream(now + 1);
  memory.memory = { origin: 'remembered', approximatePeriod: 'childhood' };
  const nights = getHomeWeekNights([dream(now - 10), latest, memory, tie, dream(now - 2)], now);
  expect(nights[6].key).toBe('2026-07-12');
  expect(nights[6].dream).toBe(latest);
});

it('reads only the timestamp of older entries', () => {
  const old = Object.defineProperty(dream(1), 'memory', { get() { throw new Error('Outside the week'); } });
  const nights = getHomeWeekNights(Array(5000).fill(old), new Date(2026, 1, 2).getTime());
  expect(nights.every(night => night.dream === null)).toBe(true);
});

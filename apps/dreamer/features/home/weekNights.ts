import { hasRecordedNight } from '@/apps/dreamer/core/dream/streaks';
import { getLocalDateKey } from '@/apps/dreamer/core/lib/ritualProgress';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';

const NIGHTS = 7;

export type Night = { key: string; date: Date; dream: DreamAnalysis | null; today: boolean };

/** The newest recording on each of the seven local days ending today. */
export function getHomeWeekNights(dreams: readonly DreamAnalysis[], now: number): Night[] {
  const today = new Date(now);
  const year = today.getFullYear();
  const month = today.getMonth();
  const firstDay = today.getDate() - (NIGHTS - 1);
  // Bound the search before formatting dates. Local midnights account for 23- and 25-hour days.
  const start = new Date(year, month, firstDay).getTime();
  const end = new Date(year, month, firstDay + NIGHTS).getTime();
  const latest = new Map<string, DreamAnalysis>();
  for (const dream of dreams) {
    const { id } = dream;
    if (!(id >= start && id < end) || !hasRecordedNight(dream)) continue;
    const key = getLocalDateKey(new Date(id));
    const kept = latest.get(key);
    if (!kept || id > kept.id) latest.set(key, dream);
  }
  return Array.from({ length: NIGHTS }, (_, index) => {
    const date = new Date(year, month, firstDay + index, 12);
    const key = getLocalDateKey(date);
    return { key, date, dream: latest.get(key) ?? null, today: index === NIGHTS - 1 };
  });
}

import { hasRecordedNight } from '@/apps/dreamer/core/dream/streaks';
import { isDreamAnalyzed } from '@/apps/dreamer/features/journal/usage';
import type { LinkedSymbol, SymbolIndex } from '@/apps/dreamer/features/symbols/links';
import type { DreamAnalysis, DreamTheme } from '@/apps/dreamer/core/types';

/** Nights with a dream, Monday to Sunday, that make a week form its constellation. */
export const CONSTELLATION_NIGHTS = 5;

/** A calendar week of nights, Monday first. */
export type WeekNights = {
  /** Its Monday's local midnight, and the next Monday's. */
  start: number;
  end: number;
  /** Whether a dream was noted on each day, Monday first. */
  nights: boolean[];
  count: number;
  /** The week's dreams, oldest first. */
  dreams: DreamAnalysis[];
  formed: boolean;
};

/** The local midnight of the Monday that opens a moment's week. */
export function startOfWeek(timestamp: number): number {
  const day = new Date(timestamp);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() - ((day.getDay() + 6) % 7)).getTime();
}

const dayOfWeek = (timestamp: number) => (new Date(timestamp).getDay() + 6) % 7;

function nextMonday(start: number): number {
  const monday = new Date(start);
  return new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 7).getTime();
}

function weekFrom(start: number, dreams: DreamAnalysis[], end = nextMonday(start)): WeekNights {
  const nights = Array.from({ length: 7 }, () => false);
  for (const dream of dreams) nights[dayOfWeek(dream.id)] = true;
  const count = nights.filter(Boolean).length;
  return { start, end, nights, count, dreams: [...dreams].sort((a, b) => a.id - b.id), formed: count >= CONSTELLATION_NIGHTS };
}

function groupByWeek(dreams: readonly DreamAnalysis[]): Map<number, DreamAnalysis[]> {
  const weeks = new Map<number, DreamAnalysis[]>();
  for (const dream of dreams) {
    if (!Number.isFinite(dream.id) || !hasRecordedNight(dream)) continue;
    const start = startOfWeek(dream.id);
    const week = weeks.get(start);
    if (week) week.push(dream);
    else weeks.set(start, [dream]);
  }
  return weeks;
}

/** The week under way, with the nights noted since Monday. */
export function getWeekNights(dreams: readonly DreamAnalysis[], now: number): WeekNights {
  const start = startOfWeek(now);
  // Compare timestamps against two local midnights. A clock change can shorten or lengthen the week.
  const end = nextMonday(start);
  const week: DreamAnalysis[] = [];
  for (const dream of dreams) {
    if (dream.id >= start && dream.id < end && hasRecordedNight(dream)) week.push(dream);
  }
  return weekFrom(start, week, end);
}

/** Every week that formed its constellation, the newest first. */
export function getFormedWeeks(dreams: readonly DreamAnalysis[]): WeekNights[] {
  return [...groupByWeek(dreams)]
    .map(([start, week]) => weekFrom(start, week))
    .filter((week) => week.formed)
    .sort((a, b) => b.start - a.start);
}

/** Whether the days left in the week can still bring it to its constellation. */
export function canStillForm(week: WeekNights, now: number): boolean {
  if (week.formed) return true;
  const today = dayOfWeek(now);
  const open = week.nights.filter((noted, day) => !noted && day >= today).length;
  return week.count + open >= CONSTELLATION_NIGHTS;
}

type WeekName = { symbol: LinkedSymbol } | { theme: DreamTheme } | null;
type AppearanceCount = { count: number; last: number };
type WeekSymbol = AppearanceCount & { symbol: LinkedSymbol };

function nameWeekByTheme(week: WeekNights): WeekName {
  const themes = new Map<DreamTheme, number>();
  for (const dream of week.dreams) if (dream.theme) themes.set(dream.theme, (themes.get(dream.theme) ?? 0) + 1);
  const theme = [...themes].sort((a, b) => b[1] - a[1])[0];
  return theme ? { theme: theme[0] } : null;
}

function ranksHigher(candidate: AppearanceCount, symbol: LinkedSymbol, best: WeekSymbol): boolean {
  if (candidate.count !== best.count) return candidate.count > best.count;
  if (candidate.last !== best.last) return candidate.last > best.last;
  return symbol.kind === 'personal' && best.symbol.kind !== 'personal';
}

/** Name calendar weeks in one scan of the journal's symbol appearances. */
export function nameWeeks(weeks: readonly WeekNights[], index: SymbolIndex | null): Map<number, WeekName> {
  const weekByDreamId = new Map<number, number>();
  const winners = new Map<number, WeekSymbol>();
  if (index && weeks.length > 0) {
    for (const week of weeks) {
      for (const dream of week.dreams) {
        if (isDreamAnalyzed(dream)) weekByDreamId.set(dream.id, week.start);
      }
    }
    const appearances = new Map<number, AppearanceCount>();
    for (const symbol of weekByDreamId.size > 0 ? index.symbols.values() : []) {
      appearances.clear();
      for (const { dream } of symbol.appearances) {
        const weekStart = weekByDreamId.get(dream.id);
        if (weekStart === undefined) continue;
        const seen = appearances.get(weekStart);
        if (seen) {
          seen.count++;
          seen.last = dream.id;
        } else {
          appearances.set(weekStart, { count: 1, last: dream.id });
        }
      }
      for (const [weekStart, candidate] of appearances) {
        const best = winners.get(weekStart);
        if (!best || ranksHigher(candidate, symbol, best)) winners.set(weekStart, { ...candidate, symbol });
      }
    }
  }
  return new Map(weeks.map((week) => {
    const winner = winners.get(week.start);
    return [week.start, winner ? { symbol: winner.symbol } : nameWeekByTheme(week)];
  }));
}

/** Name a single week using the same symbol ranking and theme fallback as the archive. */
export function nameWeek(week: WeekNights, index: SymbolIndex | null): WeekName {
  return nameWeeks([week], index).get(week.start) ?? null;
}

/** A star's height in its week's figure, between 0 and 1: scattered, yet the same at every visit. */
export function starHeight(weekStart: number, day: number): number {
  let hash = (Math.floor(weekStart / 1000) + day * 0x9e3779b9) >>> 0;
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  hash ^= hash >>> 16;
  return (hash >>> 0) / 4294967296;
}

import { isResumableAnalysisRequest } from '@/apps/dreamer/features/analysis/request';
import { DREAM_THEMES } from '@/apps/dreamer/core/dream/themes';
import { compareDreamFacets } from '@/apps/dreamer/core/dream/facets';
import { matchEmotionFamily, type EmotionFamilyId } from '@/apps/dreamer/core/dream/emotions';
import { isDreamAnalyzed } from '@/apps/dreamer/features/journal/usage';
import { hasRecordedNight, startOfDay } from '@/apps/dreamer/core/dream/streaks';
import type { DreamAnalysis, DreamTheme, DreamType } from '@/apps/dreamer/core/types';

/** The span the whole Tendances screen reads: the last 7 nights, the last 30, or the whole journal. */
export type DreamTrendsPeriod = '7' | '30' | 'all';
export const DREAM_TRENDS_PERIODS: readonly DreamTrendsPeriod[] = ['7', '30', 'all'];
export const DEFAULT_DREAM_TRENDS_PERIOD: DreamTrendsPeriod = '30';

const PERIOD_NIGHTS: Record<Exclude<DreamTrendsPeriod, 'all'>, number> = { '7': 7, '30': 30 };
const WEEK_DAYS = 7;
/** Below this many dreams, no theme "leads" and nothing is said to return. */
export const MIN_DREAMS_FOR_TRENDS = 3;
const MAX_MONTHS = 12;
const MAX_EMOTIONS = 3;
/** A share must move by more than this between two periods before an arrow says it rose or fell. */
const EMOTION_TREND_STEP = 0.1;
/** The richest night of the week is only named once there is enough to compare. */
const MIN_DREAMS_FOR_RICHEST_WEEKDAY = 4;
const KNOWN_THEMES: ReadonlySet<DreamTheme> = new Set(DREAM_THEMES);
// Unknown is deliberately not a motif: insufficient evidence must not become a pattern.
const DREAM_TYPES: ReadonlySet<DreamType> = new Set([
  'Lucid Dream',
  'Recurring Dream',
  'Nightmare',
  'Symbolic Dream',
  'Everyday Dream',
  'Fantastical Dream',
]);

/** A dream type Tendances counts: any known type, never `Unknown`. */
export const isTrendDreamType = (type: unknown): type is DreamType => DREAM_TYPES.has(type as DreamType);

export type DreamTrendsFacet<T extends string> = {
  value: T;
  count: number;
};

export type DreamTrendsShift = 'up' | 'down' | 'same';

export type DreamTrendsEmotion = {
  family: EmotionFamilyId;
  count: number;
  /** Of the period's analyzed dreams, the part that carries this emotion (0 to 1). */
  share: number;
  /** Against the previous period, when it had enough analyzed dreams to compare. */
  trend: DreamTrendsShift | null;
};

/** One night of the calendar, in or around the period. */
export type DreamTrendsNight = {
  dateKey: string;
  dayStart: number;
  /** 0 is Sunday, as `Date#getDay`. */
  weekday: number;
  inRange: boolean;
  isToday: boolean;
  /** Part of the run of nights that ends today or yesterday. */
  inStreak: boolean;
  /** The night's dreams, oldest first. Empty outside the period. */
  dreams: DreamAnalysis[];
};

export type DreamTrendsMonth = {
  /** `YYYY-MM`, local. */
  key: string;
  count: number;
  current: boolean;
};

export type DreamTrends = {
  period: DreamTrendsPeriod;
  /** No dream in the journal at all. */
  empty: boolean;
  /** Local day starts; `nights` counts both ends. */
  range: { start: number; end: number; nights: number };
  /** The span of the same length just before, compared with when it holds a dream. */
  previous: { start: number; end: number } | null;
  count: number;
  /** Against the previous period; null when it holds no dream to compare with. */
  countDelta: number | null;
  activeNights: number;
  activeNightsDelta: number | null;
  streak: { current: number; longest: number; dreamedToday: boolean };
  themes: {
    counts: Record<DreamTheme, number>;
    total: number;
    /** The one theme ahead of every other, once the period holds enough themed dreams. */
    dominant: DreamTheme | null;
    /** The previous period's counts, when it holds a themed dream. */
    previousCounts: Record<DreamTheme, number> | null;
  };
  /** The calendar of the 7 or 30 nights; empty for the whole journal. */
  nights: DreamTrendsNight[];
  /** The whole journal's months, the latest twelve; empty otherwise. */
  months: DreamTrendsMonth[];
  averagePerWeek: number | null;
  richestWeekday: number | null;
  lastActivityAt: number | null;
  patterns: {
    analyzed: number;
    unanalyzed: number;
    /** Unanalyzed dreams with no request under way or to resume: only these need a new analysis. */
    unrequested: number;
    /** Enough analyzed dreams in the period to say what returns. */
    ready: boolean;
    /** Ids of the period's analyzed dreams: what the symbols that return are counted in. */
    analyzedIds: number[];
    emotions: DreamTrendsEmotion[];
    types: DreamTrendsFacet<DreamType>[];
  };
};

export type DreamTrendsCalendar = {
  localDateKey: (timestamp: number) => string;
  startOfLocalDay: (timestamp: number) => number;
  addLocalDays: (startOfDayTimestamp: number, days: number) => number;
  weekday: (timestamp: number) => number;
};

export type BuildDreamTrendsOptions = {
  now?: number;
  period?: DreamTrendsPeriod;
  calendar?: Partial<DreamTrendsCalendar>;
};

export function getLocalDateKey(timestamp: number): string {
  const date = new Date(timestamp);
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export const defaultDreamTrendsCalendar: DreamTrendsCalendar = {
  localDateKey: getLocalDateKey,
  startOfLocalDay: (timestamp) => startOfDay(timestamp).getTime(),
  addLocalDays: (startOfDayTimestamp, days) => {
    const date = new Date(startOfDayTimestamp);
    date.setDate(date.getDate() + days);
    date.setHours(0, 0, 0, 0);
    return date.getTime();
  },
  weekday: (timestamp) => new Date(timestamp).getDay(),
};

function isFiniteTimestamp(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function resolveCalendar(calendar?: Partial<DreamTrendsCalendar>): DreamTrendsCalendar {
  return {
    localDateKey: calendar?.localDateKey ?? defaultDreamTrendsCalendar.localDateKey,
    startOfLocalDay: calendar?.startOfLocalDay ?? defaultDreamTrendsCalendar.startOfLocalDay,
    addLocalDays: calendar?.addLocalDays ?? defaultDreamTrendsCalendar.addLocalDays,
    weekday: calendar?.weekday ?? defaultDreamTrendsCalendar.weekday,
  };
}

const MAX_LOCAL_DAY_WALK = 366 * 40;

function inclusiveLocalDayCount(
  fromStart: number,
  toStart: number,
  calendar: DreamTrendsCalendar,
): number | null {
  if (!Number.isFinite(fromStart) || !Number.isFinite(toStart) || toStart < fromStart) {
    return null;
  }

  let days = 1;
  let cursor = fromStart;
  while (cursor < toStart) {
    const next = calendar.addLocalDays(cursor, 1);
    if (!Number.isFinite(next) || next <= cursor) return null;
    cursor = next;
    days += 1;
    if (days > MAX_LOCAL_DAY_WALK) return null;
  }

  return cursor === toStart ? days : null;
}

/** Consecutive local days, newest first, as the run that ends today or yesterday and the longest run. */
function calculateCalendarStreaks(
  days: Set<number>,
  todayStart: number,
  calendar: DreamTrendsCalendar,
) {
  const uniqueDays = Array.from(days).sort((a, b) => b - a);
  const recent = uniqueDays[0];
  const active = days.size && (recent === todayStart || recent === calendar.addLocalDays(todayStart, -1));
  let current = active ? 1 : 0;
  let run = days.size ? 1 : 0;
  let longest = run;
  for (let i = 1; i < uniqueDays.length; i++) {
    if (calendar.addLocalDays(uniqueDays[i], 1) === uniqueDays[i - 1]) {
      run++;
      if (current === i) current++;
      longest = Math.max(longest, run);
    } else {
      run = 1;
    }
  }
  return { current, longest, currentStart: current ? uniqueDays[current - 1] : Infinity };
}

function emptyThemeCounts(): Record<DreamTheme, number> {
  return Object.fromEntries(DREAM_THEMES.map((theme) => [theme, 0])) as Record<DreamTheme, number>;
}

function countThemes(dreams: DreamAnalysis[]): { counts: Record<DreamTheme, number>; total: number } {
  const counts = emptyThemeCounts();
  let total = 0;
  for (const dream of dreams) {
    if (dream.theme && KNOWN_THEMES.has(dream.theme)) {
      counts[dream.theme] += 1;
      total += 1;
    }
  }
  return { counts, total };
}

/** The single theme ahead of all others; a tie, or too few dreams, leads nowhere. */
function dominantTheme(counts: Record<DreamTheme, number>, total: number): DreamTheme | null {
  if (total < MIN_DREAMS_FOR_TRENDS) return null;
  let best: DreamTheme | null = null;
  let tied = false;
  for (const theme of DREAM_THEMES) {
    const count = counts[theme];
    if (best === null || count > counts[best]) {
      best = theme;
      tied = false;
    } else if (count === counts[best]) {
      tied = true;
    }
  }
  return best && !tied && counts[best] > 0 ? best : null;
}

/** The emotion families a dream's reading names, in the order it names them. */
export function emotionFamilies(dream: DreamAnalysis): Set<EmotionFamilyId> {
  return collectFamilies(dream, new Set());
}

function collectFamilies(
  dream: DreamAnalysis,
  families: Set<EmotionFamilyId>,
  labels?: Map<string, EmotionFamilyId | null>,
) {
  for (const emotion of dream.emotions ?? []) {
    const name = typeof emotion?.name === 'string' ? emotion.name.trim() : '';
    if (!name) continue;
    let family = labels?.get(name);
    if (family === undefined) {
      family = matchEmotionFamily(name);
      if (labels && labels.size < 128) labels.set(name, family);
    }
    if (family) families.add(family);
  }
  return families;
}

function emotionCounts(dreams: DreamAnalysis[]): Map<EmotionFamilyId, number> {
  const counts = new Map<EmotionFamilyId, number>();
  // Tokenize recurring labels once, including unrecognized names. Keep the
  // vocabulary bounded and local to this period, even for long journals.
  const labels = new Map<string, EmotionFamilyId | null>();
  const families = new Set<EmotionFamilyId>();
  for (const dream of dreams) {
    if (!dream.emotions?.length) continue;
    families.clear();
    for (const family of collectFamilies(dream, families, labels)) {
      counts.set(family, (counts.get(family) ?? 0) + 1);
    }
  }
  return counts;
}

function toFacets<T extends string>(map: Map<T, number>): DreamTrendsFacet<T>[] {
  return Array.from(map.entries())
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => compareDreamFacets(a.count, a.value, b.count, b.value));
}

function shiftOf(current: number, previous: number): DreamTrendsShift {
  if (current - previous > EMOTION_TREND_STEP) return 'up';
  if (previous - current > EMOTION_TREND_STEP) return 'down';
  return 'same';
}

/**
 * Pure Tendances model.
 *
 * Journal-only: no chat, messages, or analyzed-engagement counters. Inject `now`
 * and a local calendar so period, DST, and weekday math stay deterministic. Every
 * figure reads the chosen period; the streak and the last dream read the whole journal.
 */
export function buildDreamTrends(
  dreams: DreamAnalysis[],
  options: BuildDreamTrendsOptions = {},
): DreamTrends {
  const now = isFiniteTimestamp(options.now) ? options.now : Date.now();
  const period = options.period ?? DEFAULT_DREAM_TRENDS_PERIOD;
  const calendar = resolveCalendar(options.calendar);
  const todayStart = calendar.startOfLocalDay(now);

  const nightsInPeriod = period === 'all' ? null : PERIOD_NIGHTS[period];
  const windowStart = nightsInPeriod === null ? -Infinity : calendar.addLocalDays(todayStart, -(nightsInPeriod - 1));
  const previous = nightsInPeriod === null
    ? null
    : { start: calendar.addLocalDays(windowStart, -nightsInPeriod), end: calendar.addLocalDays(windowStart, -1) };

  // Keep the full journal only as distinct local midnights. The charts need
  // dream objects from the two visible periods and one date key per reading.
  const days = new Set<number>();
  const periodDreams: DreamAnalysis[] = [];
  const previousDreams: DreamAnalysis[] = [];
  const activeKeys = new Set<string>();
  const previousActiveKeys = new Set<string>();
  const byDay = new Map<number, DreamAnalysis[]>();
  const monthCounts = new Map<string, number>();
  let total = 0;
  let firstDay: number | null = null;
  let lastActivityAt: number | null = null;
  for (const dream of dreams) {
    if (!dream || !isFiniteTimestamp(dream.id) || dream.id > now) continue;
    const dayStart = calendar.startOfLocalDay(dream.id);
    if (!Number.isFinite(dayStart)) continue;
    total++;
    const recorded = hasRecordedNight(dream);
    if (recorded) days.add(dayStart);
    if (firstDay === null || dayStart < firstDay) firstDay = dayStart;
    if (recorded && (lastActivityAt === null || dream.id > lastActivityAt)) lastActivityAt = dream.id;
    // Keep entries and their analyses in the journal period, even when their night is unknown.
    if (dayStart >= windowStart && dayStart <= todayStart) {
      periodDreams.push(dream);
      const key = calendar.localDateKey(dream.id);
      if (recorded) activeKeys.add(key);
      if (period === 'all') {
        const month = key.slice(0, 7);
        monthCounts.set(month, (monthCounts.get(month) ?? 0) + 1);
      } else if (recorded) {
        const list = byDay.get(dayStart);
        if (list) list.push(dream);
        else byDay.set(dayStart, [dream]);
      }
    }
    if (previous && dayStart >= previous.start && dayStart <= previous.end) {
      previousDreams.push(dream);
      if (recorded) previousActiveKeys.add(calendar.localDateKey(dream.id));
    }
  }
  const rangeStart = nightsInPeriod === null ? Math.min(firstDay ?? todayStart, todayStart) : windowStart;
  const span = nightsInPeriod ?? inclusiveLocalDayCount(rangeStart, todayStart, calendar);
  const rangeNights = span ?? 1;
  const comparable = previousDreams.length > 0;
  const streak = calculateCalendarStreaks(days, todayStart, calendar);
  const dreamedToday = days.has(todayStart);

  const themes = countThemes(periodDreams);
  const previousThemes = countThemes(previousDreams);

  // The calendar: 7 nights in a row, or 30 laid out in whole weeks from Monday.
  const nights: DreamTrendsNight[] = [];
  if (nightsInPeriod !== null) {
    for (const list of byDay.values()) list.sort((a, b) => a.id - b.id);
    let first = rangeStart;
    let last = todayStart;
    if (nightsInPeriod > WEEK_DAYS) {
      first = calendar.addLocalDays(rangeStart, -((calendar.weekday(rangeStart) + 6) % 7));
      last = calendar.addLocalDays(todayStart, (7 - calendar.weekday(todayStart)) % 7);
    }
    for (let cursor = first, guard = 0; cursor <= last && guard < 7 * 7; guard += 1) {
      const within = cursor >= rangeStart && cursor <= todayStart;
      nights.push({
        dateKey: calendar.localDateKey(cursor),
        dayStart: cursor,
        weekday: calendar.weekday(cursor),
        inRange: within,
        isToday: cursor === todayStart,
        inStreak: within && cursor >= streak.currentStart && days.has(cursor),
        dreams: within ? byDay.get(cursor) ?? [] : [],
      });
      const next = calendar.addLocalDays(cursor, 1);
      if (!Number.isFinite(next) || next <= cursor) break;
      cursor = next;
    }
  }

  const months: DreamTrendsMonth[] = [];
  if (period === 'all' && firstDay !== null) {
    const currentKey = calendar.localDateKey(todayStart).slice(0, 7);
    const [firstYear, firstMonth] = calendar.localDateKey(firstDay).slice(0, 7).split('-').map(Number);
    const [lastYear, lastMonth] = currentKey.split('-').map(Number);
    const last = lastYear * 12 + lastMonth - 1;
    const first = Math.max(firstYear * 12 + firstMonth - 1, last - MAX_MONTHS + 1);
    for (let i = first; i <= last; i++) {
      const key = `${Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, '0')}`;
      months.push({ key, count: monthCounts.get(key) ?? 0, current: key === currentKey });
    }
  }

  // Per week: the period's own pace once it covers a full week of the journal; for
  // 7 nights, which would only repeat its count, and for the whole journal, the journal's.
  let averagePerWeek: number | null = null;
  const averageOver = (count: number, from: number) => {
    const length = period === 'all' && from === rangeStart ? span : inclusiveLocalDayCount(from, todayStart, calendar);
    if (count <= 0 || length == null || length < WEEK_DAYS) return null;
    const average = count / (length / WEEK_DAYS);
    return Number.isFinite(average) ? average : null;
  };
  if (firstDay !== null) {
    averagePerWeek = period === '30'
      ? averageOver(periodDreams.length, Math.max(rangeStart, firstDay))
      : averageOver(total, firstDay);
  }

  let richestWeekday: number | null = null;
  const datedDreams = periodDreams.filter(hasRecordedNight);
  if (datedDreams.length >= MIN_DREAMS_FOR_RICHEST_WEEKDAY) {
    const byWeekday = new Map<number, number>();
    for (const dream of datedDreams) {
      const weekday = calendar.weekday(dream.id);
      if (Number.isFinite(weekday)) byWeekday.set(weekday, (byWeekday.get(weekday) ?? 0) + 1);
    }
    const ranked = Array.from(byWeekday.entries()).sort((a, b) => b[1] - a[1]);
    if (ranked.length > 0 && (ranked.length === 1 || ranked[0][1] > ranked[1][1])) {
      richestWeekday = ranked[0][0];
    }
  }

  const analyzedDreams = periodDreams.filter((dream) => isDreamAnalyzed(dream));
  const previousAnalyzed = previousDreams.filter((dream) => isDreamAnalyzed(dream));
  const ready = analyzedDreams.length >= MIN_DREAMS_FOR_TRENDS;
  const previousEmotions = previousAnalyzed.length >= MIN_DREAMS_FOR_TRENDS ? emotionCounts(previousAnalyzed) : null;
  const emotions: DreamTrendsEmotion[] = ready
    ? toFacets(emotionCounts(analyzedDreams))
      .filter((facet) => facet.count >= 2)
      .slice(0, MAX_EMOTIONS)
      .map(({ value, count }) => {
        const share = count / analyzedDreams.length;
        return {
          family: value,
          count,
          share,
          trend: previousEmotions
            ? shiftOf(share, (previousEmotions.get(value) ?? 0) / previousAnalyzed.length)
            : null,
        };
      })
    : [];
  const typeCounts = new Map<DreamType, number>();
  if (ready) {
    for (const dream of analyzedDreams) {
      if (isTrendDreamType(dream.dreamType)) {
        typeCounts.set(dream.dreamType, (typeCounts.get(dream.dreamType) ?? 0) + 1);
      }
    }
  }

  return {
    period,
    empty: total === 0,
    range: { start: rangeStart, end: todayStart, nights: rangeNights },
    previous,
    count: periodDreams.length,
    countDelta: comparable ? periodDreams.length - previousDreams.length : null,
    activeNights: activeKeys.size,
    activeNightsDelta: comparable ? activeKeys.size - previousActiveKeys.size : null,
    streak: { current: streak.current, longest: streak.longest, dreamedToday },
    themes: {
      counts: themes.counts,
      total: themes.total,
      dominant: dominantTheme(themes.counts, themes.total),
      previousCounts: previousThemes.total > 0 ? previousThemes.counts : null,
    },
    nights,
    months,
    averagePerWeek,
    richestWeekday,
    lastActivityAt,
    patterns: {
      analyzed: analyzedDreams.length,
      unanalyzed: periodDreams.length - analyzedDreams.length,
      unrequested: periodDreams.filter((dream) => !isDreamAnalyzed(dream) && !isResumableAnalysisRequest(dream)).length,
      ready,
      analyzedIds: analyzedDreams.map((dream) => dream.id),
      emotions,
      types: toFacets(typeCounts),
    },
  };
}

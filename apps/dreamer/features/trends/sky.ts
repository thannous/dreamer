import type { LinkedSymbol } from '@/apps/dreamer/features/symbols/links';
import type { PeriodSymbol } from '@/apps/dreamer/features/trends/symbols';
import { isDreamAnalyzed } from '@/apps/dreamer/features/journal/usage';
import { getDreamIdentityKey } from '@/apps/dreamer/core/dream/identity';
import { hasRecordedNight } from '@/apps/dreamer/core/dream/streaks';
import { emotionFamilies } from '@/apps/dreamer/features/trends/model';
import { fullMoonMorningKey, fullMoonsBetween } from '@/apps/dreamer/core/dream/fullMoon';
import type { EmotionFamilyId } from '@/apps/dreamer/core/dream/emotions';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';

/** Keep the cost of drawing and spacing stars bounded, even in a journal spanning years. */
export const MAX_SKY_STARS = 365;

/** A dream's star: across the sky by the hour it was noted, at a height of its own. */
export type SkyStar = {
  dream: DreamAnalysis;
  /** 0 at the period's first night, 1 past its last one. */
  x: number;
  /** 0 at the top of the sky, 1 at the bottom; the same for a dream in every period. */
  y: number;
  analyzed: boolean;
  /** Noted after a full moon's night: the star wears a silver ring. */
  fullMoon: boolean;
};

/** A symbol that came back in the period, drawn through its dreams in the order they came. */
export type SkyConstellation = {
  symbol: LinkedSymbol;
  /** The stars it joins, oldest first: indexes into `stars`. */
  stars: number[];
};

/** One local night of the sky's span, so a night without a dream shows as one. */
export type SkyNight = {
  /** The middle of that day, on the stars' scale. */
  x: number;
  dreamt: boolean;
};

export type DreamSky = {
  /** Oldest first. */
  stars: SkyStar[];
  constellations: SkyConstellation[];
  /** Every dream of the period, drawn or not: more than `stars` once the cap applies. */
  total: number;
  /** Pages count back from the newest dreams. Omitted while the sky fits on one page. */
  page?: number;
  /** Local midnight of the first night drawn: the period's start, or later once the cap applies. */
  start: number;
  /** Local midnight of the last night drawn. Today only on the latest page. */
  end: number;
  /** Local midnight of the night at the middle of the sky. */
  middle: number;
  /** Nights from `start` to `end`, both counted. */
  nightCount: number;
  /** Each night of the span, oldest first; empty past `MAX_RAIL_NIGHTS`, too many to tell apart. */
  nights: SkyNight[];
  /** A dream was noted on the last day, today: the sky has no star still to come. */
  todayNoted: boolean;
  /** The middle of the last day, today, on the stars' scale: where its star will appear. */
  todayX: number;
  /** The full moons whose night falls in the span, oldest first: the `MAX_SKY_FULL_MOONS` most recent. */
  fullMoons: SkyFullMoon[];
};

/** A full moon whose night the sky spans: its morning after has come, so its letter can be asked for. */
export type SkyFullMoon = {
  /** The full moon's moment, in ms. */
  at: number;
  /** The middle of the morning after its night, on the stars' scale: under that night's stars. */
  x: number;
};

/** Past a season, a night's mark would be too small to read. */
export const MAX_RAIL_NIGHTS = 92;
/** Two years of full moons: older ones would only crowd the foot of the sky. */
export const MAX_SKY_FULL_MOONS = 24;

/** A height between 0 and 1 drawn from the dream's id: scattered, yet always the same. */
function heightOf(id: number): number {
  let hash = (Math.floor(id) ^ Math.floor(id / 4294967296) ^ 0x9e3779b9) >>> 0;
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  hash ^= hash >>> 16;
  return (hash >>> 0) / 4294967296;
}

const DAY = 24 * 60 * 60 * 1000;

const startOfLocalDay = (timestamp: number) => {
  const day = new Date(timestamp);
  day.setHours(0, 0, 0, 0);
  return day.getTime();
};

/** The midnight that ends a local day: 23 or 25 hours on, the nights the clocks change. */
const endOfLocalDay = (timestamp: number) => {
  const day = new Date(startOfLocalDay(timestamp));
  day.setDate(day.getDate() + 1);
  return day.getTime();
};

/**
 * The period's dreams as a sky: each dream a star, set across by when it was noted, and
 * each symbol that came back drawn as a constellation through the dreams it came back in.
 * `range` is the period's first and last local day, as Tendances counts them.
 */
export function buildDreamSky(
  dreams: readonly DreamAnalysis[],
  range: { start: number; end: number },
  symbols: readonly PeriodSymbol[],
  pageOrDream: number | DreamAnalysis = 0,
): DreamSky {
  // Compare timestamps to local midnight boundaries once, including 23/25-hour nights.
  const until = endOfLocalDay(range.end);
  const from = range.start === startOfLocalDay(range.start) ? range.start : endOfLocalDay(range.start);
  const inPeriod = dreams
    .filter(dream => Number.isFinite(dream.id) && dream.id >= from && dream.id < until)
    .sort((a, b) => a.id - b.id);
  const index = typeof pageOrDream === 'number' ? -1 : inPeriod.indexOf(pageOrDream);
  const requested = typeof pageOrDream === 'number' ? pageOrDream
    : index < 0 ? 0 : Math.floor((inPeriod.length - 1 - index) / MAX_SKY_STARS);
  const page = Math.max(0, Math.min(requested, Math.ceil(inPeriod.length / MAX_SKY_STARS) - 1));
  const past = inPeriod.length - page * MAX_SKY_STARS;
  const shown = inPeriod.slice(Math.max(0, past - MAX_SKY_STARS), past);
  // Once the oldest dreams give way, the sky opens on the first night it still draws:
  // measured from the period's start, the newest stars would crowd into its last part.
  const start = shown.length < inPeriod.length ? startOfLocalDay(shown[0].id) : range.start;
  const end = startOfLocalDay(page > 0 ? shown[shown.length - 1].id : range.end);
  const span = Math.max(1, endOfLocalDay(end) - start);
  // One lunar calendar serves both the rail and the silver rings. Only the rail is capped.
  const moons = fullMoonsBetween(start - DAY, endOfLocalDay(end) + DAY)
    .map(at => ({ at, morning: morningOf(at) }))
    .filter(moon => moon.morning >= start && moon.morning <= end);
  const silver = new Set(moons.map(moon => moon.morning));
  const stars = shown.map((dream) => ({
    dream,
    x: Math.min(1, Math.max(0, (dream.id - start) / span)),
    y: heightOf(dream.id),
    analyzed: isDreamAnalyzed(dream),
    fullMoon: silver.has(startOfLocalDay(dream.id)),
  }));
  const at = new Map(stars.map((star, index) => [getDreamIdentityKey(star.dream), index]));
  const constellations = symbols
    .map(({ symbol }) => ({
      symbol,
      // Only analyzed dreams, as Tendances counts a symbol's returns: a dream read again
      // keeps its symbols in the index while its new reading is on its way.
      stars: symbol.appearances
        .map(({ dream }) => at.get(getDreamIdentityKey(dream)))
        .filter((index): index is number => index !== undefined && stars[index].analyzed),
    }))
    .filter((constellation) => constellation.stars.length >= 2);
  // Rounded: a night the clocks change lasts 23 or 25 hours.
  const nightCount = Math.max(1, Math.round((end - start) / DAY) + 1);
  const middleOf = (day: number) => Math.min(1, Math.max(0, ((day + endOfLocalDay(day)) / 2 - start) / span));
  const nights: SkyNight[] = [];
  if (nightCount <= MAX_RAIL_NIGHTS) {
    const dreamt = new Set(inPeriod.filter(hasRecordedNight).map(dream => startOfLocalDay(dream.id)));
    for (let day = start; day <= end; day = endOfLocalDay(day)) {
      nights.push({ x: middleOf(day), dreamt: dreamt.has(day) });
    }
  }
  // A full moon belongs to the night whose midnight is nearest; its morning must be in the
  // span, so a full moon still to come tonight is left out until its morning.
  const fullMoons = moons
    .slice(-MAX_SKY_FULL_MOONS)
    .map(({ at, morning }) => ({ at, x: middleOf(morning) }));
  return {
    stars,
    constellations,
    total: inPeriod.length,
    ...(inPeriod.length > MAX_SKY_STARS ? { page } : {}),
    start,
    end,
    middle: startOfLocalDay(start + span / 2),
    nightCount,
    nights,
    todayNoted: inPeriod.length > 0 && inPeriod[inPeriod.length - 1].id >= end,
    todayX: middleOf(end),
    fullMoons,
  };
}

/** Local midnight of the morning after a full moon's night. */
function morningOf(fullMoonAt: number): number {
  const [year, month, day] = fullMoonMorningKey(fullMoonAt).split('-').map(Number);
  return new Date(year, month - 1, day).getTime();
}

/** The full moon whose letter the sky offers: the most recent one in its span. */
export const latestSkyFullMoon = (sky: DreamSky): SkyFullMoon | null => sky.fullMoons[sky.fullMoons.length - 1] ?? null;

/**
 * The star just born: the newest one, when it is newer than every star the sky held before
 * (`previousNewest`, the id of the previous newest dream). Every period ends today, so a
 * switch of period keeps the same newest star, and a removed dream never makes one newer;
 * on the first sight there is nothing to compare with. Its index in `stars`, or null.
 */
export function getBornStar(previousNewest: number | null, stars: readonly SkyStar[]): number | null {
  if (previousNewest === null || stars.length === 0) return null;
  return stars[stars.length - 1].dream.id > previousNewest ? stars.length - 1 : null;
}

/** What can be told of a constellation without reading its dreams again. */
export type ConstellationStory = {
  count: number;
  /** When its first and last dreams were noted. */
  first: number;
  last: number;
  /** Every one of its dreams was noted the same local day. */
  sameDay: boolean;
  /** The symbol seen most tellingly beside it, by its link key: the caller names it. */
  companion: string | null;
  /** The emotion family that returns in most of its dreams, when at least two share one. */
  emotion: EmotionFamilyId | null;
};

/**
 * The facts a constellation's story is told from: its span, the symbol it keeps company
 * with, and the emotion its dreams share most. Ties between emotions go to the one in the
 * most recent dream, then to the one that dream names first.
 */
export function getConstellationStory(sky: DreamSky, constellation: SkyConstellation): ConstellationStory {
  const dreams = constellation.stars.map((index) => sky.stars[index].dream);
  const first = dreams[0]?.id ?? sky.start;
  const last = dreams[dreams.length - 1]?.id ?? first;
  const counts = new Map<EmotionFamilyId, { count: number; latest: number; order: number }>();
  dreams.forEach((dream, at) => {
    [...emotionFamilies(dream)].forEach((family, order) => {
      const seen = counts.get(family);
      counts.set(family, { count: (seen?.count ?? 0) + 1, latest: at, order });
    });
  });
  let emotion: EmotionFamilyId | null = null;
  let best: { count: number; latest: number; order: number } | undefined;
  for (const [family, seen] of counts) {
    if (seen.count < 2) continue;
    if (!best || seen.count > best.count || (seen.count === best.count
      && (seen.latest > best.latest || (seen.latest === best.latest && seen.order < best.order)))) {
      emotion = family;
      best = seen;
    }
  }
  return {
    count: dreams.length,
    first,
    last,
    sameDay: startOfLocalDay(first) === startOfLocalDay(last),
    companion: constellation.symbol.companions[0]?.linkKey ?? null,
    emotion,
  };
}

/** Clear sky left between two stars' tips. */
const STAR_GAP = 3;
/** A star's tips reach this far past its radius, top and bottom. */
const STAR_REACH = 1.14;
/** How far apart two stars' centres sit to read, and be tapped, as two. */
export const starsApart = (a: { radius: number }, b: { radius: number }) => STAR_REACH * (a.radius + b.radius) + STAR_GAP;
/** Stars drawn at their full spacing fill no more than this share of the sky. */
const SKY_FILL = 0.55;
const SPREAD_PASSES = 48;

type Drawn = { x: number; y: number; radius: number };

/**
 * Moves apart the stars that would be drawn over one another, so each dream reads and is
 * tapped as its own: dreams noted the same day share a place across the sky, and their
 * heights may fall together. A star alone keeps its place; a crowded one moves the least
 * that clears its neighbours, and the same way at every visit. `box` is where a star's
 * centre may sit. In a sky too full to clear, the stars close up evenly instead.
 */
export function spreadStars<Star extends Drawn>(
  stars: readonly Star[],
  box: { left: number; top: number; right: number; bottom: number },
): Star[] {
  const width = Math.max(0, box.right - box.left);
  const height = Math.max(0, box.bottom - box.top);
  if (stars.length < 2 || width === 0 || height === 0) return [...stars];
  const wanted = stars.reduce((sum, star) => sum + starsApart(star, star) ** 2, 0);
  const tighten = Math.min(1, Math.sqrt((SKY_FILL * width * height) / wanted));
  const xs = stars.map((star) => Math.min(box.right, Math.max(box.left, star.x)));
  const ys = stars.map((star) => Math.min(box.bottom, Math.max(box.top, star.y)));
  // The timeline is usually ordered left to right. Bound the rest of each row
  // even for an unsorted input, keeping the exact order of the collision pushes.
  const leftmost = xs.slice();
  for (let i = leftmost.length - 2; i >= 0; i--) leftmost[i] = Math.min(leftmost[i], leftmost[i + 1]);
  const maxGap = stars.reduce((gap, star) => Math.max(gap, starsApart(star, star)), 0) * tighten;
  let drift = 0;
  for (let pass = 0; pass < SPREAD_PASSES; pass++) {
    let moved = false;
    for (let i = 0; i < stars.length; i++) {
      for (let j = i + 1; j < stars.length; j++) {
        if (leftmost[j] - xs[i] > maxGap + drift) break;
        const apart = starsApart(stars[i], stars[j]) * tighten;
        let dx = xs[j] - xs[i];
        let dy = ys[j] - ys[i];
        if (Math.abs(dx) >= apart || Math.abs(dy) >= apart) continue;
        // Stars in one column would only ever push up and down, and stars on one point
        // along one line: a slight lean lets a pile too long for the sky fan out instead.
        if (Math.abs(dx) < 0.5) dx += j % 2 ? 0.5 : -0.5;
        if (Math.abs(dy) < 0.5) dy += i % 2 ? 0.5 : -0.5;
        const distance = Math.hypot(dx, dy);
        if (distance >= apart - 0.05) continue;
        const push = (apart - distance) / 2 / distance;
        xs[i] = Math.min(box.right, Math.max(box.left, xs[i] - dx * push));
        ys[i] = Math.min(box.bottom, Math.max(box.top, ys[i] - dy * push));
        xs[j] = Math.min(box.right, Math.max(box.left, xs[j] + dx * push));
        ys[j] = Math.min(box.bottom, Math.max(box.top, ys[j] + dy * push));
        // Either star can cross its original bound, including during this pass.
        drift = Math.max(drift, leftmost[i] - xs[i], leftmost[j] - xs[j]);
        moved = true;
      }
    }
    if (!moved) break;
  }
  return stars.map((star, index) => (xs[index] === star.x && ys[index] === star.y ? star : { ...star, x: xs[index], y: ys[index] }));
}

/** A replay lasts long enough to be watched with a handful of stars, and never drags with a full sky. */
export const REPLAY_MIN_MS = 2500;
export const REPLAY_MAX_MS = 8000;
const REPLAY_PER_STAR_MS = 110;
/** Past this many steps the stars come in small groups: a step is then still seen, and felt. */
export const REPLAY_MAX_STEPS = 60;
/** The cleared sky holds a beat before its first star. */
export const REPLAY_LEAD_MS = 350;

/** One beat of a replay: from `at`, the oldest `shown` stars are lit and the first `nights` nights reached. */
export type SkyReplayStep = { at: number; shown: number; nights: number };
export type SkyReplayPlan = { steps: SkyReplayStep[]; duration: number };

/**
 * The period replayed on its own sky: the stars light oldest to newest at an even pace,
 * in groups once there are more than `REPLAY_MAX_STEPS`, and the nights' rail sweeps along
 * under them, reaching each night as its first star does. The last step reaches every
 * night, today's empty ones too. `stars` oldest first and `nights` in order, on one scale.
 */
export function planSkyReplay(stars: readonly { x: number }[], nights: readonly { x: number }[]): SkyReplayPlan {
  const count = stars.length;
  if (count === 0) return { steps: [], duration: 0 };
  const total = Math.min(REPLAY_MAX_MS, Math.max(REPLAY_MIN_MS, count * REPLAY_PER_STAR_MS));
  const stepCount = Math.min(count, REPLAY_MAX_STEPS);
  const interval = stepCount > 1 ? (total - REPLAY_LEAD_MS) / (stepCount - 1) : 0;
  // A night opens halfway from the previous night's middle: its midnight, on the stars' scale.
  const opens = nights.map((night, i) => (i === 0 ? -Infinity : (nights[i - 1].x + night.x) / 2));
  const steps: SkyReplayStep[] = [];
  let reached = 0;
  for (let k = 1; k <= stepCount; k++) {
    const shown = Math.round((k * count) / stepCount);
    const x = stars[shown - 1].x;
    while (reached < nights.length && opens[reached] <= x) reached++;
    steps.push({ at: Math.round(REPLAY_LEAD_MS + (k - 1) * interval), shown, nights: k === stepCount ? nights.length : reached });
  }
  return { steps, duration: steps[steps.length - 1].at };
}

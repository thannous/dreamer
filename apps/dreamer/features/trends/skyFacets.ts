import { compareDreamFacets } from '@/apps/dreamer/core/dream/facets';
import { emotionFamilies, isTrendDreamType } from '@/apps/dreamer/features/trends/model';
import type { DreamSky } from '@/apps/dreamer/features/trends/sky';
import type { EmotionFamilyId } from '@/apps/dreamer/core/dream/emotions';
import type { DreamType } from '@/apps/dreamer/core/types';

/** How the sky is read: by the symbols that link dreams, by their emotions, or by their kind. */
export type SkyLens = 'symbols' | 'emotions' | 'types';
export const SKY_LENSES: readonly SkyLens[] = ['symbols', 'emotions', 'types'];
/** Past six chips the row wraps into a wall: the rarer ones say little about the period. */
export const MAX_SKY_FACETS = 6;
/** A weekday is only named once a facet holds this many dreams. */
export const MIN_DREAMS_FOR_FACET_WEEKDAY = 3;

/** An emotion family or a dream type the sky's analyzed dreams carry. */
export type SkyFacet<T extends string = string> = {
  value: T;
  /** The stars of the dreams that carry it, oldest first: indexes into `sky.stars`. */
  stars: number[];
};

export type SkyFacets = {
  emotions: SkyFacet<EmotionFamilyId>[];
  types: SkyFacet<DreamType>[];
};

/** Ranked as Tendances ranks what returns, so the same tie reads in the same order in both places. */
function ranked<T extends string>(tallies: Map<T, number[]>): SkyFacet<T>[] {
  return [...tallies]
    .sort(([a, aStars], [b, bStars]) => compareDreamFacets(aStars.length, a, bStars.length, b))
    .slice(0, MAX_SKY_FACETS)
    .map(([value, stars]) => ({ value, stars }));
}

/**
 * The emotions and the dream types the sky's analyzed dreams carry, as Tendances counts
 * them: a dream counts once per emotion family, however many of its emotions fall in it,
 * and an `Unknown` type is no type. Unanalyzed dreams carry neither.
 */
export function getSkyFacets(sky: DreamSky): SkyFacets {
  const emotions = new Map<EmotionFamilyId, number[]>();
  const types = new Map<DreamType, number[]>();
  const add = <T,>(tallies: Map<T, number[]>, value: T, index: number) => {
    const stars = tallies.get(value);
    if (stars) stars.push(index);
    else tallies.set(value, [index]);
  };
  sky.stars.forEach((star, index) => {
    if (!star.analyzed) return;
    for (const family of emotionFamilies(star.dream)) add(emotions, family, index);
    const type = star.dream.dreamType;
    if (isTrendDreamType(type)) add(types, type, index);
  });
  return { emotions: ranked(emotions), types: ranked(types) };
}

/** What can be told of a facet from its dreams' dates alone. */
export type FacetStory = {
  count: number;
  /** The sky's analyzed dreams, the facet's among them. */
  total: number;
  first: number;
  last: number;
  /** Every one of its dreams was noted the same local day. */
  sameDay: boolean;
  /**
   * A dream noted on the weekday that holds at least half of its dreams, once it has three;
   * the caller names that weekday from it. Null below three, or when two weekdays share half.
   */
  weekdayAt: number | null;
};

const localDay = (timestamp: number) => new Date(timestamp).toDateString();

export function getFacetStory(sky: DreamSky, facet: SkyFacet): FacetStory {
  const ids = facet.stars.map((index) => sky.stars[index].dream.id);
  const first = ids[0] ?? sky.start;
  const last = ids[ids.length - 1] ?? first;
  let weekdayAt: number | null = null;
  if (ids.length >= MIN_DREAMS_FOR_FACET_WEEKDAY) {
    const byWeekday = new Map<number, number[]>();
    for (const id of ids) {
      const weekday = new Date(id).getDay();
      byWeekday.set(weekday, [...(byWeekday.get(weekday) ?? []), id]);
    }
    const [best, runnerUp] = [...byWeekday.values()].sort((a, b) => b.length - a.length);
    if (best.length * 2 >= ids.length && best.length > (runnerUp?.length ?? 0)) weekdayAt = best[best.length - 1];
  }
  return {
    count: ids.length,
    total: sky.stars.filter(({ analyzed }) => analyzed).length,
    first,
    last,
    sameDay: localDay(first) === localDay(last),
    weekdayAt,
  };
}

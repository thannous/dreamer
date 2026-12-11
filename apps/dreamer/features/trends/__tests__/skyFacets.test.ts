import { describe, expect, it } from '@jest/globals';

import { getFacetStory, getSkyFacets, MAX_SKY_FACETS } from '../skyFacets';
import { tellFacet } from '../TrendsSkyStory';
import type { DreamSky } from '../sky';
import type { DreamAnalysis, DreamType } from '@/apps/dreamer/core/types';

// The emotions and types lenses light the stars of the dreams that carry a chip: the chips
// must count each dream once, in an order that tells what dominates the period.

const dream = (day: number, emotions: string[] = [], dreamType: DreamType | 'Unknown' = 'Symbolic Dream', hour = 6): DreamAnalysis => ({
  id: new Date(2026, 9, day, hour).getTime(),
  transcript: 'x',
  title: `Dream ${day}`,
  interpretation: '',
  shareableQuote: '',
  imageUrl: '',
  chatHistory: [],
  dreamType: dreamType as DreamType,
  emotions: emotions.map((name) => ({ name, insight: '' })),
});

/** A sky of these dreams, oldest first; the unanalyzed ones by their day. */
const skyOf = (dreams: DreamAnalysis[], unanalyzed: number[] = []): DreamSky => ({
  stars: [...dreams].sort((a, b) => a.id - b.id).map((entry) => ({
    dream: entry, x: 0.5, y: 0.5, analyzed: !unanalyzed.includes(new Date(entry.id).getDate()), fullMoon: false,
  })),
  constellations: [],
  total: dreams.length,
  start: new Date(2026, 9, 1).getTime(),
  end: new Date(2026, 9, 30).getTime(),
  middle: new Date(2026, 9, 15).getTime(),
  nightCount: 30,
  nights: [],
  todayNoted: true,
  todayX: 1,
  fullMoons: [],
});

describe('getSkyFacets', () => {
  it('counts a dream once per emotion family, however many of its emotions fall in it', () => {
    const { emotions } = getSkyFacets(skyOf([dream(2, ['fear', 'afraid', 'joy']), dream(3, ['afraid'])]));
    expect(emotions).toEqual([{ value: 'fear', stars: [0, 1] }, { value: 'joy', stars: [0] }]);
  });

  it('ranks the most present first and a tie as Tendances ranks what returns', () => {
    const { emotions } = getSkyFacets(skyOf([
      dream(2, ['grief']),
      dream(3, ['grief', 'joy']),
      dream(4, ['calm', 'guilt']),
      dream(5, ['joy']),
    ]));
    // Grief and joy twice, guilt and serenity once: a tie reads in the families' own order, as in "What returns".
    expect(emotions.map(({ value }) => value)).toEqual(['grief', 'joy', 'guilt', 'serenity']);
  });

  it('keeps the six most present and leaves unanalyzed dreams and the Unknown type out', () => {
    const words = ['fear', 'joy', 'lonely', 'tired', 'helpless', 'angry', 'confused', 'grief'];
    const sky = skyOf([
      dream(2, words, 'Nightmare'),
      dream(3, ['fear'], 'Unknown'),
      dream(4, ['grief', 'joy'], 'Lucid Dream'),
      dream(5, ['guilt'], 'Nightmare'),
    ], [5]);
    const { emotions, types } = getSkyFacets(sky);

    expect(emotions).toHaveLength(MAX_SKY_FACETS);
    // Fear, grief and joy twice each.
    expect(emotions.slice(0, 3).map(({ value }) => value)).toEqual(['fear', 'grief', 'joy']);
    expect(emotions.some(({ value }) => value === 'guilt')).toBe(false);
    expect(types).toEqual([{ value: 'Lucid Dream', stars: [2] }, { value: 'Nightmare', stars: [0] }]);
  });
});

// Under the chips, the chosen facet is told in a sentence or two: its count against the
// period's analyzed dreams, its dates, and the weekday it favours when that says something.
describe('getFacetStory', () => {
  const facetOf = (sky: DreamSky) => ({ value: 'fear', stars: sky.stars.map((_, index) => index) });

  it('counts the facet against the analyzed dreams and spans its first and last', () => {
    const sky = skyOf([dream(5), dream(9), dream(12)], [12]);
    const story = getFacetStory(sky, { value: 'fear', stars: [0, 1] });
    expect(story).toMatchObject({ count: 2, total: 2, first: sky.stars[0].dream.id, last: sky.stars[1].dream.id, sameDay: false });
  });

  it('knows when every dream was noted the same day', () => {
    const sky = skyOf([dream(5, [], 'Nightmare', 3), dream(5, [], 'Nightmare', 7)]);
    expect(getFacetStory(sky, facetOf(sky)).sameDay).toBe(true);
  });

  it('names a weekday from three dreams, once it holds at least half of them alone', () => {
    // The 5th, 12th, 19th and 26th of October 2026 fall on one weekday.
    const atThreshold = skyOf([dream(5), dream(12), dream(13), dream(14)]);
    expect(getFacetStory(atThreshold, facetOf(atThreshold)).weekdayAt).toBe(atThreshold.stars[1].dream.id);

    const twoOfThree = skyOf([dream(5), dream(6), dream(12)]);
    expect(getFacetStory(twoOfThree, facetOf(twoOfThree)).weekdayAt).toBe(twoOfThree.stars[2].dream.id);

    // Below three dreams, under half, or two weekdays sharing half: nothing is said.
    const two = skyOf([dream(5), dream(12)]);
    expect(getFacetStory(two, facetOf(two)).weekdayAt).toBeNull();
    const scattered = skyOf([dream(5), dream(6), dream(7)]);
    expect(getFacetStory(scattered, facetOf(scattered)).weekdayAt).toBeNull();
    const tied = skyOf([dream(5), dream(6), dream(12), dream(13)]);
    expect(getFacetStory(tied, facetOf(tied)).weekdayAt).toBeNull();
  });
});

describe('tellFacet', () => {
  const t = (key: string, params?: Record<string, string | number>) =>
    `${key}${params ? ` ${Object.entries(params).map(([name, value]) => `${name}=${value}`).join(' ')}` : ''}`;
  const formatDate = (value: Date | number, options?: Intl.DateTimeFormatOptions) =>
    (options?.weekday ? `weekday ${new Date(value).getDay()}` : `day ${new Date(value).getDate()}`);
  const tell = (sky: DreamSky, stars: number[]) => tellFacet(sky, { value: 'fear', stars }, 'Fear', { t, formatNumber: String, formatDate });

  it('tells a single dream with its day, and an only analyzed dream as such', () => {
    const sky = skyOf([dream(5), dream(9)]);
    expect(tell(sky, [1])).toBe('trends.sky.facet.one label=Fear total=2 date=day 9');
    expect(tell(skyOf([dream(5)]), [0])).toBe('trends.sky.facet.only label=Fear total=1 date=day 5');
  });

  it('tells a span, a single day, and the weekday it favours', () => {
    const sky = skyOf([dream(5, [], 'Nightmare', 3), dream(5, [], 'Nightmare', 7), dream(9)]);
    expect(tell(sky, [0, 1])).toBe('trends.sky.facet.same_day label=Fear count=2 total=3 date=day 5');
    const weekly = skyOf([dream(5), dream(12), dream(14)]);
    expect(tell(weekly, [0, 1, 2])).toBe([
      'trends.sky.facet.span label=Fear count=3 total=3 first=day 5 last=day 14',
      `trends.sky.facet.weekday weekday=weekday ${new Date(2026, 9, 5).getDay()}`,
    ].join(' '));
  });
});

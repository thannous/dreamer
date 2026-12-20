import {
  buildDreamSky,
  getBornStar,
  getConstellationStory,
  latestSkyFullMoon,
  MAX_RAIL_NIGHTS,
  MAX_SKY_FULL_MOONS,
  MAX_SKY_STARS,
  planSkyReplay,
  REPLAY_LEAD_MS,
  REPLAY_MAX_MS,
  REPLAY_MAX_STEPS,
  REPLAY_MIN_MS,
  spreadStars,
  type DreamSky,
} from '../sky';
import { fullMoonMorningKey, fullMoonsBetween, isFullMoonDream } from '@/apps/dreamer/core/dream/fullMoon';
import { buildSymbolIndex } from '@/apps/dreamer/features/symbols/links';
import { getPeriodSymbols } from '../symbols';
import { findSkyPair } from '../skyPair';
import type { DreamAnalysis, DreamSymbolInsight } from '@/apps/dreamer/core/types';

// A constellation must join only the dreams the sky shows, in the order they came: a line
// drawn to a dream outside the period would point at a star that is not there.

const night = (day: number, symbols: DreamSymbolInsight[], analyzed = true): DreamAnalysis => ({
  id: new Date(2026, 9, day, 6).getTime(),
  ...(analyzed ? { analyzedAt: new Date(2026, 9, day, 7).getTime() } : {}),
  transcript: 'x',
  title: `Dream ${day}`,
  interpretation: analyzed ? 'Reading' : '',
  shareableQuote: '',
  imageUrl: '',
  chatHistory: [],
  dreamType: 'Symbolic Dream',
  isAnalyzed: analyzed,
  analysisStatus: analyzed ? 'done' : 'none',
  symbols,
});

const water = { name: 'Water', meaning: 'Calm.', symbolId: 'water' };
const cat = { name: 'Cat', meaning: 'Waiting.', symbolId: 'cat' };

describe('buildDreamSky', () => {
  it('draws each dream of the period once and joins a returning symbol through them, oldest first', () => {
    const dreams = [
      night(14, [water]),
      night(2, [water, cat]),
      night(10, [cat]),
      night(12, [water, cat]),
      night(13, [], false),
    ];
    const period = dreams.filter((dream) => new Date(dream.id).getDate() >= 10);
    const index = buildSymbolIndex(dreams, 'en');
    const symbols = getPeriodSymbols(index, period.filter((dream) => dream.isAnalyzed).map((dream) => dream.id));
    const range = { start: new Date(2026, 9, 10).getTime(), end: new Date(2026, 9, 14).getTime() };

    const sky = buildDreamSky(dreams, range, symbols);

    expect(sky.stars.map((star) => new Date(star.dream.id).getDate())).toEqual([10, 12, 13, 14]);
    expect(sky.stars.map((star) => star.analyzed)).toEqual([true, true, false, true]);
    expect(sky.stars.every((star) => star.x > 0 && star.x < 1 && star.y >= 0 && star.y < 1)).toBe(true);
    const joined = Object.fromEntries(sky.constellations.map(({ symbol, stars }) => [
      symbol.linkKey,
      stars.map((at) => new Date(sky.stars[at].dream.id).getDate()),
    ]));
    // The dream of the 2nd is outside the period: neither symbol reaches back to it.
    expect(joined).toEqual({ 'd:water': [12, 14], 'd:cat': [10, 12] });
  });

  it('keeps every dream at its height from one period to the next', () => {
    const dreams = [night(10, []), night(12, [])];
    const week = buildDreamSky(dreams, { start: new Date(2026, 9, 8).getTime(), end: new Date(2026, 9, 14).getTime() }, []);
    const month = buildDreamSky(dreams, { start: new Date(2026, 8, 15).getTime(), end: new Date(2026, 9, 14).getTime() }, []);

    expect(month.stars.map((star) => star.y)).toEqual(week.stars.map((star) => star.y));
    expect(month.stars[0].x).toBeGreaterThan(week.stars[0].x);
  });

  it('draws the newest dreams once the sky is full, from the first night it still shows', () => {
    const first = new Date(2024, 0, 1, 6);
    const dreams = Array.from({ length: 2 * MAX_SKY_STARS }, (_, day) => ({
      ...night(1, []),
      id: new Date(first.getFullYear(), first.getMonth(), first.getDate() + day, 6).getTime(),
    }));
    const last = new Date(dreams[dreams.length - 1].id);
    const range = {
      start: new Date(2024, 0, 1).getTime(),
      end: new Date(last.getFullYear(), last.getMonth(), last.getDate()).getTime(),
    };

    const sky = buildDreamSky(dreams, range, []);

    expect(sky.total).toBe(2 * MAX_SKY_STARS);
    expect(sky.stars).toHaveLength(MAX_SKY_STARS);
    expect(sky.stars[0].dream.id).toBe(dreams[MAX_SKY_STARS].id);
    // Measured from the period's start, the first star drawn would sit halfway across.
    expect(sky.stars[0].x).toBeLessThan(0.01);
    expect(sky.stars[MAX_SKY_STARS - 1].x).toBeGreaterThan(0.99);

    const archive = buildDreamSky(dreams, range, [], dreams[0]);
    expect(archive.page).toBe(1);
    expect(archive.stars[0].dream).toBe(dreams[0]);
    expect(archive.end).toBeLessThan(sky.start);
    expect([...archive.stars, ...sky.stars].map(star => star.dream)).toEqual(dreams);
    expect(buildDreamSky(dreams, range, [], 99).page).toBe(1);
    expect(buildDreamSky(dreams, range, [], 0).stars[0].dream).toBe(dreams[MAX_SKY_STARS]);
  });

  // Meaningful where the clocks change: the owners' machines run on Europe/Paris, and
  // `TZ=Europe/Paris npx jest apps/dreamer/features/trends/__tests__/sky.test.ts` checks it from anywhere.
  it('keeps a dream noted late on the last night short of the edge, the night the clocks go back too', () => {
    // Europe and North America turn their clocks back on these nights of 2026.
    for (const last of [new Date(2026, 9, 25), new Date(2026, 10, 1)]) {
      const late = { ...night(1, []), id: new Date(2026, last.getMonth(), last.getDate(), 23, 30).getTime() };
      const range = { start: new Date(2026, last.getMonth(), last.getDate() - 6).getTime(), end: last.getTime() };

      const sky = buildDreamSky([late], range, []);

      expect(sky.stars[0].x).toBeGreaterThan(0.99);
      expect(sky.stars[0].x).toBeLessThan(1);
    }
  });
});

describe('private reading pairs', () => {
  const range = { start: new Date(2026, 9, 1).getTime(), end: new Date(2026, 9, 16).getTime() };
  const find = (dreams: DreamAnalysis[], anchor?: number) => findSkyPair(
    buildDreamSky(dreams, range, []), buildSymbolIndex(dreams, 'fr'), 'fr', anchor,
  );
  const story = (day: number, transcript: string) => ({ ...night(day, [], false), transcript });

  it('links explicit symbols first without promoting two dreams into statistical trends', () => {
    const dreams = [night(1, [water]), night(2, [water]), story(3, 'Maison.'), story(4, 'Ma maison.')];
    expect(find(dreams)).toEqual({ stars: [0, 1], reason: 'symbol', label: 'Eau' });
    expect(find(dreams, 2)).toEqual({ stars: [2, 3], reason: 'word', label: 'Maison' });
    expect(buildDreamSky(dreams, range, []).constellations).toHaveLength(0);
  });

  it('never pairs a dream with itself or a substring, an inferred theme, chat or private reflection', () => {
    const a = { ...story(1, 'Une maison, ma maison.'), memory: { strongestFragment: 'place' as const } };
    const b = { ...story(2, 'Une maisonnette.'), memory: a.memory,
      interpretation: 'Maison', personalNotes: [{ id: 'a', text: 'Maison', createdAt: 1, updatedAt: 1 }] };
    expect(find([a, b])).toBeNull();
    expect(find([a, b, story(3, 'Mon école.')], 1)).toBeNull();
    expect(find([story(1, 'Une porte bleue.'), story(2, 'Derrière la porte…')])).toEqual({
      stars: [0, 1], reason: 'word', label: 'Porte',
    });
  });

  it('pairs matching recurrence notes without revealing them or a personal symbol name', () => {
    const memory = { recurrenceNote: 'Le bus de notre enfance' };
    const dreams = [{ ...story(1, 'Mon rêve.'), memory }, { ...story(3, 'Un autre rêve.'), memory }];
    expect(find(dreams)).toEqual({ stars: [0, 1], reason: 'memory' });
    const personal = { name: 'Le nom de mon chat', key: 'name', meaning: 'Un souvenir.' };
    expect(find([night(3, [personal]), night(4, [personal])])).toEqual({ stars: [0, 1], reason: 'symbol' });
  });

  it.each([['fr', 'maison'], ['en', 'house'], ['de', 'Haus'], ['pt', 'casa'], ['es', 'casa'], ['it', 'casa']] as const)(
    'matches a whole place word without AI in %s', (lang, place) => {
      const dreams = [story(1, place), story(2, place.toUpperCase() + '!')];
      const sky = buildDreamSky(dreams, range, []);
      expect(findSkyPair(sky, buildSymbolIndex(dreams, lang), lang)).toMatchObject({ stars: [0, 1], reason: 'word' });
    },
  );
});

// Left to right is time: the axis names the sky's first night, its middle and today, and
// the rail shows every night, a night without a dream too, so regularity reads at a glance.
describe('the sky\'s nights', () => {
  it('marks each night of the span once, the dreamt ones apart, under the stars of that night', () => {
    const range = { start: new Date(2026, 9, 10).getTime(), end: new Date(2026, 9, 14).getTime() };

    const sky = buildDreamSky([night(10, []), night(12, []), night(12, [])], range, []);

    expect(sky.start).toBe(range.start);
    expect(sky.end).toBe(range.end);
    expect(sky.nightCount).toBe(5);
    expect(sky.middle).toBe(new Date(2026, 9, 12).getTime());
    expect(sky.nights.map((entry) => entry.dreamt)).toEqual([true, false, true, false, false]);
    expect(sky.nights.map((entry) => entry.x)).toEqual([0.1, 0.3, 0.5, 0.7, 0.9].map((x) => expect.closeTo(x, 5)));
    // Noted at 6 in the morning, a dream sits early in its own night's slot.
    expect(sky.stars[0].x).toBeGreaterThan(0);
    expect(sky.stars[0].x).toBeLessThan(sky.nights[0].x);
  });

  it('keeps one mark per night across the night the clocks go back', () => {
    const range = { start: new Date(2026, 9, 20).getTime(), end: new Date(2026, 10, 3).getTime() };

    const sky = buildDreamSky([], range, []);

    expect(sky.nightCount).toBe(15);
    expect(sky.nights).toHaveLength(15);
    expect(sky.nights.every((entry, i) => i === 0 || entry.x > sky.nights[i - 1].x)).toBe(true);
  });

  it('draws no rail past a season, where the nights could not be told apart', () => {
    const end = new Date(2026, 9, 31);
    const season = buildDreamSky([], { start: new Date(2026, 9, 31 - (MAX_RAIL_NIGHTS - 1)).getTime(), end: end.getTime() }, []);
    const longer = buildDreamSky([], { start: new Date(2026, 9, 31 - MAX_RAIL_NIGHTS).getTime(), end: end.getTime() }, []);

    expect(season.nights).toHaveLength(MAX_RAIL_NIGHTS);
    expect(longer.nightCount).toBe(MAX_RAIL_NIGHTS + 1);
    expect(longer.nights).toEqual([]);
  });
});

// The chosen constellation is told in a few true sentences: when its dreams came, the
// symbol it keeps company with and the emotion its dreams share, never one that came once.
describe('getConstellationStory', () => {
  const felt = (dream: DreamAnalysis, ...names: string[]): DreamAnalysis => ({
    ...dream,
    emotions: names.map((name) => ({ name, insight: '' })),
  });
  const story = (dreams: DreamAnalysis[], companions: { linkKey: string; count: number }[] = []) => {
    const sky: DreamSky = buildDreamSky(dreams, {
      start: new Date(2026, 9, 1).getTime(), end: new Date(2026, 9, 20).getTime(),
    }, []);
    return getConstellationStory(sky, {
      symbol: { linkKey: 'd:water', kind: 'dictionary', name: 'Water', appearances: [], confirmed: false, companions },
      stars: sky.stars.map((_, index) => index),
    });
  };

  it('tells the span from its first dream to its last, or the one day they all came', () => {
    const spread = story([night(3, []), night(9, []), night(12, [])]);
    expect(spread).toMatchObject({ count: 3, sameDay: false, first: night(3, []).id, last: night(12, []).id });

    const oneDay = story([night(9, []), { ...night(9, []), id: new Date(2026, 9, 9, 23).getTime() }]);
    expect(oneDay).toMatchObject({ count: 2, sameDay: true });
  });

  it('names its first companion when the symbol has one', () => {
    expect(story([night(3, []), night(9, [])]).companion).toBeNull();
    expect(story([night(3, []), night(9, [])], [{ linkKey: 'd:cat', count: 2 }, { linkKey: 'd:key', count: 1 }]).companion)
      .toBe('d:cat');
  });

  it('names an emotion only once two of its dreams share it, the most frequent first', () => {
    expect(story([felt(night(3, []), 'fear'), felt(night(9, []), 'joy')]).emotion).toBeNull();
    expect(story([
      felt(night(3, []), 'fear', 'joy'),
      felt(night(6, []), 'afraid'),
      felt(night(9, []), 'happy'),
      felt(night(12, []), 'scared'),
    ]).emotion).toBe('fear');
  });

  it('breaks a tie for the emotion in the most recent dream', () => {
    expect(story([
      felt(night(3, []), 'fear'),
      felt(night(6, []), 'joy'),
      felt(night(9, []), 'afraid'),
      felt(night(12, []), 'happy'),
    ]).emotion).toBe('joy');
    // Both in the latest dream: the one it names first.
    expect(story([
      felt(night(3, []), 'fear', 'joy'),
      felt(night(9, []), 'happy', 'scared'),
    ]).emotion).toBe('joy');
  });
});

// Dreams noted the same day share a place across the sky: drawn over one another, they
// read as one star and only the nearest can be tapped.
describe('spreadStars', () => {
  const box = { left: 22, top: 26, right: 368, bottom: 254 };
  const clear = (stars: { x: number; y: number; radius: number }[]) => stars.every((a, i) => stars.every((b, j) =>
    i >= j || Math.hypot(a.x - b.x, a.y - b.y) >= a.radius + b.radius));

  it('moves apart the stars of one day and leaves a star alone where it was', () => {
    const column = [40, 44, 120, 126, 131, 200].map((y) => ({ x: 150, y, radius: 9 }));
    const alone = { x: 300, y: 90, radius: 6.4 };

    const spread = spreadStars([...column, alone], box);

    expect(clear(column)).toBe(false);
    expect(clear(spread)).toBe(true);
    expect(spread[6]).toBe(alone);
    expect(spread.every((star) => star.x >= box.left && star.x <= box.right && star.y >= box.top && star.y <= box.bottom)).toBe(true);
    // The same sky at every visit.
    expect(spreadStars([...column, alone], box)).toEqual(spread);
  });

  it('widens a column taller than the sky instead of leaving its stars piled up', () => {
    const column = Array.from({ length: 16 }, () => ({ x: 150, y: 140, radius: 9 }));

    const spread = spreadStars(column, box);

    expect(clear(spread)).toBe(true);
    expect(new Set(spread.map((star) => Math.round(star.x))).size).toBeGreaterThan(1);
    expect(new Set(spread.map((star) => Math.round(star.y))).size).toBeGreaterThan(1);
  });

  it('keeps the original pair order when a later star crosses the initial spacing bound', () => {
    // The second star is far away, but the third and fourth still affect the first.
    // Coordinates from the exhaustive layout, at the precision of the SVG artwork.
    const stars = [50, 120, 60, 69].map((x, i) => ({ x, y: i === 1 ? 44 : 45, radius: 8 }));
    const result = spreadStars(stars, box);
    expect(result.map(({ x, y }) => [Math.round(x * 100), Math.round(y * 100)])).toEqual([
      [3847, 4551], [12000, 4400], [5966, 4519], [8088, 4430],
    ]);
  });

  it('keeps a full year of stars inside the sky', () => {
    const year = Array.from({ length: 365 }, (_, day) => ({ x: 22 + (day / 365) * 346, y: 26 + ((day * 89) % 228), radius: 6.4 }));

    const spread = spreadStars(year, box);

    expect(spread.every((star) => star.x >= box.left && star.x <= box.right && star.y >= box.top && star.y <= box.bottom)).toBe(true);
  });
});

// The sky gives a reason to come back each morning: until a dream is noted today, it keeps
// today's place for the star to come, under today's night on the rail.
describe('today\'s place in the sky', () => {
  const range = { start: new Date(2026, 9, 10).getTime(), end: new Date(2026, 9, 14).getTime() };

  it('waits for today\'s star while no dream has been noted today, at today\'s night', () => {
    const sky = buildDreamSky([night(12, [])], range, []);

    expect(sky.todayNoted).toBe(false);
    expect(sky.todayX).toBeCloseTo(0.9, 5);
    expect(sky.todayX).toBe(sky.nights[sky.nights.length - 1].x);
  });

  it('holds no place once today\'s dream is noted, late at night too', () => {
    const late = { ...night(14, []), id: new Date(2026, 9, 14, 23, 50).getTime() };

    expect(buildDreamSky([night(12, []), late], range, []).todayNoted).toBe(true);
    // A dream of the day before does not count for today.
    expect(buildDreamSky([{ ...night(13, []), id: new Date(2026, 9, 13, 23, 59).getTime() }], range, []).todayNoted).toBe(false);
  });
});

// A star born while the sky is drawn lights once: only a dream newer than every star the sky
// held, never on the first sight, a switch of period or a dream taken away.
describe('getBornStar', () => {
  const week = { start: new Date(2026, 9, 8).getTime(), end: new Date(2026, 9, 14).getTime() };
  const month = { start: new Date(2026, 8, 15).getTime(), end: new Date(2026, 9, 14).getTime() };
  const dreams = [night(1, []), night(10, []), night(12, [])];
  const newestOf = (sky: DreamSky) => sky.stars[sky.stars.length - 1].dream.id;

  it('finds the dream just noted, newer than every star before', () => {
    const before = buildDreamSky(dreams, week, []);
    const after = buildDreamSky([...dreams, night(14, [])], week, []);

    expect(getBornStar(newestOf(before), after.stars)).toBe(after.stars.length - 1);
    expect(after.stars[getBornStar(newestOf(before), after.stars)!].dream.id).toBe(night(14, []).id);
  });

  it('finds none on the first sight, nor when nothing changed', () => {
    const sky = buildDreamSky(dreams, week, []);

    expect(getBornStar(null, sky.stars)).toBeNull();
    expect(getBornStar(newestOf(sky), sky.stars)).toBeNull();
  });

  it('finds none when the period switches: every period ends on the same newest star', () => {
    const before = buildDreamSky(dreams, week, []);
    const after = buildDreamSky(dreams, month, []);

    expect(after.stars.length).toBeGreaterThan(before.stars.length);
    expect(getBornStar(newestOf(before), after.stars)).toBeNull();
  });

  it('finds none when a star leaves, nor in an empty sky', () => {
    const before = buildDreamSky(dreams, week, []);
    const after = buildDreamSky(dreams.slice(0, -1), week, []);

    expect(getBornStar(newestOf(before), after.stars)).toBeNull();
    expect(getBornStar(newestOf(before), [])).toBeNull();
  });
});

// The full moons the sky spans are marked on its rail, and the latest leads to its letter:
// never one whose night is still to come, whose letter cannot be asked for yet.
describe('the sky\'s full moons', () => {
  // The full moon of 26 October 2026, 04:11 UTC.
  const [moon] = fullMoonsBetween(Date.UTC(2026, 9, 20), Date.UTC(2026, 10, 1));
  const [year, month, day] = fullMoonMorningKey(moon).split('-').map(Number);
  const morning = new Date(year, month - 1, day).getTime();

  it('marks a full moon whose night the span holds, under that night', () => {
    const range = { start: new Date(2026, 9, 20).getTime(), end: new Date(2026, 10, 1).getTime() };

    const sky = buildDreamSky([], range, []);

    expect(sky.fullMoons.map((entry) => entry.at)).toEqual([moon]);
    const night = sky.nights.find((entry) => entry.x === sky.fullMoons[0].x);
    expect(night).toBeDefined();
    expect(sky.nights.indexOf(night!)).toBe(Math.round((morning - range.start) / (24 * 60 * 60 * 1000)));
    expect(latestSkyFullMoon(sky)?.at).toBe(moon);
  });

  it('keeps silver stars on older nights even when their full moon has left the rail', () => {
    const start = new Date(2022, 0, 1).getTime();
    const end = new Date(2026, 9, 31).getTime();
    const entries = fullMoonsBetween(start, end).flatMap(at => {
      const [y, m, d] = fullMoonMorningKey(at).split('-').map(Number);
      return [0, 1].map(delta => ({ ...night(1, []), id: new Date(y, m - 1, d + delta, 8).getTime() }));
    });
    const sky = buildDreamSky(entries.reverse(), { start, end }, []);
    expect(sky.fullMoons).toHaveLength(MAX_SKY_FULL_MOONS);
    expect(sky.stars.filter(star => star.fullMoon).length).toBeGreaterThan(MAX_SKY_FULL_MOONS);
    expect(sky.stars.map(s => s.fullMoon)).toEqual(sky.stars.map(s => isFullMoonDream(s.dream.id)));
  });

  it('marks none in a span between two full moons', () => {
    const sky = buildDreamSky([], { start: new Date(2026, 9, 1).getTime(), end: new Date(2026, 9, 14).getTime() }, []);

    expect(sky.fullMoons).toEqual([]);
    expect(latestSkyFullMoon(sky)).toBeNull();
  });

  it('leaves out a full moon until the morning after its night', () => {
    const eve = new Date(year, month - 1, day - 1).getTime();
    const before = buildDreamSky([], { start: eve - 6 * 24 * 60 * 60 * 1000, end: eve }, []);
    const after = buildDreamSky([], { start: eve - 6 * 24 * 60 * 60 * 1000, end: morning }, []);

    expect(before.fullMoons).toEqual([]);
    expect(after.fullMoons.map((entry) => entry.at)).toEqual([moon]);
  });

  it('keeps the most recent ones only, oldest first, over a long journal', () => {
    const sky = buildDreamSky([], { start: new Date(2020, 0, 1).getTime(), end: new Date(2026, 10, 1).getTime() }, []);

    expect(sky.fullMoons).toHaveLength(MAX_SKY_FULL_MOONS);
    expect(sky.fullMoons[MAX_SKY_FULL_MOONS - 1].at).toBe(moon);
    expect(sky.fullMoons.every((entry, i) => i === 0 || entry.at > sky.fullMoons[i - 1].at)).toBe(true);
  });
});

// « Rejouer » lights the period's stars oldest to newest: long enough to be watched with a
// few dreams, never dragging with a full sky, and the nights' rail sweeping under the stars.
describe('planSkyReplay', () => {
  const evenly = (count: number) => Array.from({ length: count }, (_, i) => ({ x: (i + 0.5) / count }));

  it('lights one more star at each step, oldest first, over at least the minimum duration', () => {
    const plan = planSkyReplay(evenly(4), []);
    expect(plan.steps.map((step) => step.shown)).toEqual([1, 2, 3, 4]);
    expect(plan.steps[0].at).toBe(REPLAY_LEAD_MS);
    expect(plan.duration).toBe(REPLAY_MIN_MS);
    const times = plan.steps.map((step) => step.at);
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it('grows with the count and stops at the cap for a full sky', () => {
    expect(planSkyReplay(evenly(40), []).duration).toBeGreaterThan(REPLAY_MIN_MS);
    expect(planSkyReplay(evenly(40), []).duration).toBeLessThan(REPLAY_MAX_MS);
    expect(planSkyReplay(evenly(MAX_SKY_STARS), []).duration).toBe(REPLAY_MAX_MS);
  });

  it('brings many stars in small groups, never more steps than the cap, and every star in the end', () => {
    const plan = planSkyReplay(evenly(MAX_SKY_STARS), []);
    expect(plan.steps).toHaveLength(REPLAY_MAX_STEPS);
    expect(plan.steps.at(-1)?.shown).toBe(MAX_SKY_STARS);
    const groups = plan.steps.map((step, i) => step.shown - (plan.steps[i - 1]?.shown ?? 0));
    expect(Math.min(...groups)).toBeGreaterThanOrEqual(1);
    expect(Math.max(...groups)).toBeLessThanOrEqual(Math.ceil(MAX_SKY_STARS / REPLAY_MAX_STEPS));
  });

  it('reaches each night of the rail as its first star lights, and every night at the end', () => {
    // Seven nights; dreams on the 2nd, 2nd again, 5th and 6th night.
    const nights = Array.from({ length: 7 }, (_, i) => ({ x: (i + 0.5) / 7 }));
    const stars = [{ x: 1.2 / 7 }, { x: 1.8 / 7 }, { x: 4.1 / 7 }, { x: 5.6 / 7 }];
    expect(planSkyReplay(stars, nights).steps.map((step) => step.nights)).toEqual([2, 2, 5, 7]);
  });

  it('has nothing to play without a star', () => {
    expect(planSkyReplay([], [{ x: 0.5 }])).toEqual({ steps: [], duration: 0 });
  });
});

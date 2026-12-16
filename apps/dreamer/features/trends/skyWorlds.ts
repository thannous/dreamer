import type { EmotionFamilyId } from '@/apps/dreamer/core/dream/emotions';
import { hasRecordedNight } from '@/apps/dreamer/core/dream/streaks';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';
import { emotionFamilies } from './model';
import type { DreamSky, SkyStar } from './sky';
import { getSkyFacets } from './skyFacets';

export type SkyText = {
  t: (key: string, params?: Record<string, string | number>) => string;
  formatNumber: (value: number) => string;
  formatDate: (value: Date | number, options?: Intl.DateTimeFormatOptions) => string;
};

/** Never mount a journal's worth of media, even on the all-time view. */
export const SKY_PAGE_SIZE = 6;

export type SkyWorld = {
  id: string;
  label: string;
  stars: SkyStar[];
};

/** The original, bounded sky is also the source of the orbits. No transcript mining. */
export function skyWorlds(sky: DreamSky, allLabel: string, emotionLabel: (id: EmotionFamilyId) => string): SkyWorld[] {
  const all = { id: 'all', label: allLabel, stars: sky.stars };
  const symbols = sky.constellations.map(({ symbol, stars }) => ({
    id: symbol.linkKey, label: symbol.name, stars: stars.map(i => sky.stars[i]),
  }));
  if (symbols.length) return [...symbols, all];
  // The journal can have feelings before its first linked symbol. Keep the whole sky first.
  const emotions = getSkyFacets(sky).emotions.filter(facet => facet.stars.length >= 2).slice(0, 3);
  return [all, ...emotions.map(({ value, stars }) => ({
    id: `emotion:${value}`, label: emotionLabel(value), stars: stars.map(i => sky.stars[i]),
  }))];
}

/** Start with the greatest span, then walk adjacent entries without repeating a pair. */
export function passages(stars: readonly SkyStar[]) {
  if (stars.length < 2) return [];
  const pairs = stars.slice(1).map((star, i) => [stars[i].dream, star.dream] as const);
  if (stars.length > 2) pairs.unshift([stars[0].dream, stars[stars.length - 1].dream]);
  return pairs;
}

export function nightGap(a: number, b: number) {
  const date = (id: number) => {
    const d = new Date(id);
    return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  };
  return (date(b) - date(a)) / 86400000;
}

/** Prefer a sentence containing the selected motif. Always quote the journal verbatim. */
export function passageText(dream: DreamAnalysis, motif: string) {
  const text = dream.transcript?.trim() ?? '';
  if (!text || !motif) return text;
  const word = motif.toLowerCase();
  return text.match(/[^.!?…。！？]+[.!?…。！？]*/gu)?.find(sentence =>
    sentence.toLowerCase().includes(word))?.trim() ?? text;
}

/** Read the first named family as in the journal. Missing readings have no invented hue. */
export function auroraNights(stars: readonly SkyStar[]) {
  return stars.flatMap(({ dream, analyzed }) => {
    const emotion = analyzed ? emotionFamilies(dream).values().next().value : undefined;
    return emotion ? [{ dream, emotion }] : [];
  });
}

/** Real calendar months, including the part outside a 7/30-night rolling window. */
export function printMonths(journal: readonly DreamAnalysis[]) {
  // Build each calendar boundary only once. The journal can span years.
  const months = new Map<number, { month: number; dreams: DreamAnalysis[]; days: Set<number> }>();
  for (const dream of journal) {
    const date = new Date(dream.id);
    if (!Number.isFinite(date.getTime())) continue;
    const year = date.getFullYear();
    const number = date.getMonth();
    const key = year * 12 + number;
    let entry = months.get(key);
    if (!entry) {
      entry = { month: new Date(year, number, 1).getTime(), dreams: [], days: new Set() };
      months.set(key, entry);
    }
    entry.dreams.push(dream);
    if (hasRecordedNight(dream)) entry.days.add(date.getDate());
  }
  return [...months.values()].sort((a, b) => b.month - a.month).map(({ month, dreams, days }) => ({
    month,
    dreams: dreams.sort((a, b) => a.id - b.id),
    nights: days.size,
  }));
}

const TILT = -24 * Math.PI / 180;
const COS_TILT = Math.cos(TILT);
const SIN_TILT = Math.sin(TILT);
const DEPTH = 0.66;
const Z_FACTOR = 0.18 * Math.sqrt(1 - DEPTH * DEPTH);

export function orbitDirection(angle: number) {
  'worklet';
  return { cos: Math.cos(angle), sin: Math.sin(angle) };
}

/** Rotate each fixed direction by the same phase, then project the inclined ring. */
export function orbitPoint(base: ReturnType<typeof orbitDirection>, turn: ReturnType<typeof orbitDirection>, width: number) {
  'worklet';
  const cos = base.cos * turn.cos - base.sin * turn.sin;
  const sin = base.sin * turn.cos + base.cos * turn.sin;
  const perspective = 1 / (1 - Z_FACTOR * sin);
  const radius = width * 0.211 * 1.73 * perspective;
  const x = radius * cos;
  const y = radius * sin * DEPTH;
  return {
    x: x * COS_TILT - y * SIN_TILT,
    y: x * SIN_TILT + y * COS_TILT,
    scale: perspective * (1 + Z_FACTOR * sin),
  };
}

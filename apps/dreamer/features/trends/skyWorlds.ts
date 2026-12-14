import type { EmotionFamilyId } from '@/apps/dreamer/core/dream/emotions';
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
  const months = new Map<number, DreamAnalysis[]>();
  for (const dream of journal) {
    const d = new Date(dream.id);
    if (!Number.isFinite(d.getTime())) continue;
    const month = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
    const entries = months.get(month);
    if (entries) entries.push(dream);
    else months.set(month, [dream]);
  }
  return [...months].sort(([a], [b]) => b - a).map(([month, dreams]) => ({
    month,
    dreams: dreams.sort((a, b) => a.id - b.id),
    nights: new Set(dreams.map(d => new Date(d.id).getDate())).size,
  }));
}

/** Perspective projection of the same inclined ellipse as the orbit illustration. */
export function orbitPoint(angle: number, width: number) {
  'worklet';
  const tilt = -24 * Math.PI / 180;
  const depth = 0.66;
  const z = Math.sin(angle) * Math.sqrt(1 - depth * depth);
  const perspective = 1 / (1 - 0.18 * z);
  const radius = width * 0.211 * 1.73 * perspective;
  const x = radius * Math.cos(angle);
  const y = radius * Math.sin(angle) * depth;
  return {
    x: x * Math.cos(tilt) - y * Math.sin(tilt),
    y: x * Math.sin(tilt) + y * Math.cos(tilt),
    scale: perspective * (1 + 0.18 * z),
  };
}

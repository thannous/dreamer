import { useCallback, useMemo, useState } from 'react';

import { getDreamIdentityKey } from '@/apps/dreamer/core/dream/identity';
import { getDreamTypeLabel, getEmotionFamilyLabel } from '@/apps/dreamer/core/dream/labels';
import type { DreamSky } from '@/apps/dreamer/features/trends/sky';
import { getSkyFacets, type SkyFacet, type SkyLens } from '@/apps/dreamer/features/trends/skyFacets';
import type { EmotionFamilyId } from '@/apps/dreamer/core/dream/emotions';
import type { DreamType } from '@/apps/dreamer/core/types';

import { tellFacet, type SkyStoryLink } from './TrendsSkyStory';

type Translate = (key: string, params?: Record<string, string | number>) => string;
type FormatDate = (value: Date | number, options?: Intl.DateTimeFormatOptions) => string;
type FacetLens = Exclude<SkyLens, 'symbols'>;

export type SkyLensView = {
  lens: SkyLens;
  chooseLens: (lens: SkyLens) => void;
  /** The chips of an emotions or types lens, most present first; none for symbols. */
  facets: readonly SkyFacet[];
  /** The chosen facet's value, or null when every star is drawn alike. */
  selected: string | null;
  chooseFacet: (value: string) => void;
  labelOf: (value: string) => string;
  /** The dreams the chosen facet lights, by identity; null while every star is drawn as usual. */
  bright: ReadonlySet<string> | null;
  /** Names what lights the stars, so a change of it fades the light across. */
  brightKey: string;
  story: string | null;
  /** What the lens says while it has no chip to choose. */
  idle: string | null;
  link: SkyStoryLink | null;
};

/**
 * The lens the sky is read through, and in an emotions or types lens the chip chosen: its
 * dreams' stars stay lit, and its story is told. Unset, the first chip is chosen; a lens
 * changed starts from its first chip again. A new period keeps the lens unless it has
 * nothing to show there. `onChange` runs on every choice: a replay stops then.
 */
export function useSkyLens(sky: DreamSky, { t, formatNumber, formatDate, onOpenType, onChange }: {
  t: Translate;
  formatNumber: (value: number) => string;
  formatDate: FormatDate;
  onOpenType?: (type: DreamType) => void;
  onChange: () => void;
}): SkyLensView {
  const facetsByLens = useMemo(() => getSkyFacets(sky), [sky]);
  const [view, setView] = useState<{ lens: SkyLens; chosen: string | null | undefined; period: string }>(
    () => ({ lens: 'symbols', chosen: undefined, period: `${sky.start}:${sky.end}` }));
  const period = `${sky.start}:${sky.end}`;
  if (view.period !== period) {
    const empty = view.lens !== 'symbols' && facetsByLens[view.lens].length === 0;
    setView(empty ? { lens: 'symbols', chosen: undefined, period } : { ...view, period });
  }
  const { lens, chosen } = view;
  const facets: readonly SkyFacet[] = lens === 'symbols' ? NONE : facetsByLens[lens];
  const facet = chosen === null ? undefined : facets.find(({ value }) => value === chosen) ?? facets[0];
  const selected = facet?.value ?? null;

  const chooseLens = useCallback((next: SkyLens) => {
    onChange();
    setView((current) => (current.lens === next ? current : { ...current, lens: next, chosen: undefined }));
  }, [onChange]);
  const chooseFacet = useCallback((value: string) => {
    onChange();
    setView((current) => ({ ...current, chosen: value === selected ? null : value }));
  }, [onChange, selected]);

  const labelOf = useCallback((value: string) => (lens === 'types'
    ? getDreamTypeLabel(value as DreamType, t)
    : getEmotionFamilyLabel(value as EmotionFamilyId, t)) ?? value, [lens, t]);
  const bright = useMemo(() => (facet ? new Set(facet.stars.map((index) => getDreamIdentityKey(sky.stars[index].dream))) : null), [facet, sky]);
  const story = useMemo(() => (facet ? tellFacet(sky, facet, labelOf(facet.value), { t, formatNumber, formatDate }) : null),
    [facet, formatDate, formatNumber, labelOf, sky, t]);
  const link = useMemo(() => (lens === 'types' && facet && onOpenType ? {
    label: t('trends.sky.facet.open_type'),
    onPress: () => onOpenType(facet.value as DreamType),
    testID: 'trends.sky.facet.open',
  } : null), [facet, lens, onOpenType, t]);
  const idle = lens !== 'symbols' && facets.length === 0 ? t(EMPTY[lens]) : null;

  return {
    lens, chooseLens, facets, selected, chooseFacet, labelOf, bright,
    brightKey: facet ? `${lens}:${facet.value}` : 'all',
    story, idle, link,
  };
}

const NONE: readonly SkyFacet[] = [];
const EMPTY: Record<FacetLens, string> = {
  emotions: 'trends.sky.facet.empty_emotions',
  types: 'trends.sky.facet.empty_types',
};

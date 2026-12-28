import React, { memo } from 'react';
import { Text, View } from 'react-native';

import { PressableScale } from '@/shared/ui/motion';
import { getEmotionFamilyLabel } from '@/apps/dreamer/core/dream/labels';
import { getConstellationStory, type DreamSky, type SkyConstellation } from '@/apps/dreamer/features/trends/sky';
import { getFacetStory, type SkyFacet } from '@/apps/dreamer/features/trends/skyFacets';

type Translate = (key: string, params?: Record<string, string | number>) => string;
type FormatDate = (value: Date | number, options?: Intl.DateTimeFormatOptions) => string;

const LONG: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long' };
const WEEKDAY: Intl.DateTimeFormatOptions = { weekday: 'long' };

/** The chosen constellation told in a few sentences, from what its dreams already hold. */
export function tellConstellation(sky: DreamSky, constellation: SkyConstellation, { t, formatNumber, formatDate, nameOfSymbol }: {
  t: Translate;
  formatNumber: (value: number) => string;
  formatDate: FormatDate;
  nameOfSymbol: (linkKey: string) => string | undefined;
}): string {
  const story = getConstellationStory(sky, constellation);
  const symbol = constellation.symbol.name;
  const count = formatNumber(story.count);
  const companion = story.companion ? nameOfSymbol(story.companion) : undefined;
  const emotion = story.emotion ? getEmotionFamilyLabel(story.emotion, t) : undefined;
  return [
    story.sameDay
      ? t('trends.sky.story.same_day', { symbol, count, date: formatDate(story.first, LONG) })
      : t('trends.sky.story.span', { symbol, count, first: formatDate(story.first, LONG), last: formatDate(story.last, LONG) }),
    companion ? t('trends.sky.story.companion', { companion }) : null,
    emotion ? t('trends.sky.story.emotion', { emotion }) : null,
  ].filter(Boolean).join(' ');
}

/** The chosen emotion or dream type told from its dreams' dates: how many, when, and on which weekday most. */
export function tellFacet(sky: DreamSky, facet: SkyFacet, label: string, { t, formatNumber, formatDate }: {
  t: Translate;
  formatNumber: (value: number) => string;
  formatDate: FormatDate;
}): string {
  const story = getFacetStory(sky, facet);
  const count = formatNumber(story.count);
  const total = formatNumber(story.total);
  const date = formatDate(story.first, LONG);
  const opening = story.count === 1
    ? t(story.total === 1 ? 'trends.sky.facet.only' : 'trends.sky.facet.one', { label, total, date })
    : story.sameDay
      ? t('trends.sky.facet.same_day', { label, count, total, date })
      : t('trends.sky.facet.span', { label, count, total, first: date, last: formatDate(story.last, LONG) });
  return [
    opening,
    story.weekdayAt !== null ? t('trends.sky.facet.weekday', { weekday: formatDate(story.weekdayAt, WEEKDAY) }) : null,
  ].filter(Boolean).join(' ');
}

/** A way out of the story: to a symbol's page, or to the chosen dreams in the journal. */
export type SkyStoryLink = { label: string; onPress: () => void; testID: string };

/**
 * Under the chips: the chosen constellation's or facet's story and the way onward from it,
 * what the lens waits for while it has nothing to show, and the touch hint. A screen reader
 * hears the story as it changes, not the hint: it opens dreams on the sky itself. Last, the
 * way to the letter of the latest full moon the sky spans.
 */
export const TrendsSkyStory = memo(function TrendsSkyStory({ story, idle, link, t, moonLetter, hintAbove }: {
  /** The chosen constellation's or facet's story, if one is chosen. */
  story: string | null;
  /** Said instead of a story while the lens has nothing to choose. */
  idle: string | null;
  link: SkyStoryLink | null;
  hintAbove?: boolean;
  t: Translate;
  /** The link to a full moon's letter, when the sky spans one whose letter can be asked for. */
  moonLetter?: { label: string; onPress: () => void } | null;
}) {
  const caption = story ?? idle;
  if (!caption && hintAbove && !moonLetter) return null;
  return (
    <View className="w-full max-w-[520px] gap-1 self-center">
      <Text className="text-body-sm leading-[21px] font-sans text-ivory-muted" accessibilityLiveRegion="polite" testID="trends.sky.caption"
        accessibilityLabel={caption ?? undefined} accessibilityElementsHidden={!caption}
        importantForAccessibility={caption ? 'auto' : 'no-hide-descendants'}>
        {[caption, hintAbove ? null : t('trends.sky.hint')].filter(Boolean).join(' ')}
      </Text>
      {story && link ? (
        <PressableScale testID={link.testID} onPress={link.onPress} accessibilityRole="button"
          className="min-h-[44px] max-w-full flex-row items-center self-start">
          <Text className="min-w-0 shrink text-body-sm font-sans-medium text-champagne-on">{link.label}</Text>
        </PressableScale>
      ) : null}
      {moonLetter ? (
        <PressableScale testID="trends.sky.moon_letter" onPress={moonLetter.onPress} accessibilityRole="button"
          className="min-h-[44px] max-w-full flex-row items-center self-start">
          <Text className="min-w-0 shrink text-body-sm font-sans-medium text-champagne-on">{moonLetter.label}</Text>
        </PressableScale>
      ) : null}
    </View>
  );
});

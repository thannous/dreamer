import { Image } from 'expo-image';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { IconSymbol } from '@/shared/ui/icon-symbol';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { useContentWindow } from '@/shared/design/ContentWindowContext';
import { isTabletWindow } from '@/shared/design/layout';
import { useTheme } from '@/shared/design/ThemeContext';
import { useDreamMedia } from '@/apps/dreamer/features/journal/media/useDreamMedia';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { getTodayDreamHref } from '@/apps/dreamer/core/dream/route';
import { getDreamThumbnailCacheKey, getDreamThumbnailUri, getPictureCachePolicy } from '@/apps/dreamer/core/dream/images';
import { getFormattingLocale } from '@/apps/dreamer/core/lib/locale';
import { getHomeWeekNights, type Night } from '@/apps/dreamer/features/home/weekNights';
import { TID } from '@/shared/platform/testIDs';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';
import { WEEKLY_RECAP_ROUTE } from '@/apps/dreamer/features/recap/weeklyRecap';

const FACE = 42;
const TABLET_FACE = 56;

/**
 * The last seven nights, each one opening its dream. A night without a dream stays a quiet
 * dot: no count to keep and no streak to break.
 */
export function HomeWeekNights({ dreams, now }: { dreams: DreamAnalysis[]; now: number }) {
  const { colors, mode } = useTheme();
  const ink = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);
  const { t, currentLang } = useTranslation();
  const locale = getFormattingLocale(currentLang ?? 'en');
  const nights = useMemo(() => getHomeWeekNights(dreams, now), [dreams, now]);
  const { width, height } = useContentWindow();
  const face = isTabletWindow(width, height) ? TABLET_FACE : FACE;

  return (
    <View testID={TID.Component.HomeWeek} className="gap-2 pb-5 pt-2">
      <View className="flex-row items-center justify-between gap-3">
        <Text maxFontSizeMultiplier={1.4}
          className="min-w-0 shrink font-sans-medium text-overline uppercase text-ivory-muted">
          {t('home.week.title')}
        </Text>
        <Pressable onPress={() => router.push(WEEKLY_RECAP_ROUTE)} accessibilityRole="button"
          testID={TID.Button.HomeWeekRecap}
          className="min-h-11 flex-row items-center gap-1 active:opacity-70">
          <Text maxFontSizeMultiplier={1.4} className="font-sans-medium text-body-sm text-champagne-on">
            {t('inspiration.reading.recap_cta')}
          </Text>
          <IconSymbol name="chevron.right" size={14} color={ink.accent.text} />
        </Pressable>
      </View>
      <View className="flex-row">
        {nights.map((night) => <WeekNight key={night.key} night={night} locale={locale} size={face} />)}
      </View>
    </View>
  );
}

function WeekNight({ night, locale, size }: { night: Night; locale: string; size: number }) {
  const { colors, mode } = useTheme();
  const ink = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);
  const { t } = useTranslation();
  const { dream } = night;
  const media = useDreamMedia(dream, { variant: 'thumbnail' });
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const thumbnail = dream ? getDreamThumbnailUri({
    thumbnailUrl: media.thumbnailUrl,
    imageUrl: media.imageUrl,
    imageUpdatedAt: dream.imageUpdatedAt,
    analysisRequestId: dream.analysisRequestId,
    analyzedAt: dream.analyzedAt,
    id: dream.id,
  })?.trim() : undefined;
  // The journal cards' cache entry: a dream's image downloads once for both screens.
  const cacheKey = getDreamThumbnailCacheKey(media);
  const source = useMemo(() => thumbnail ? { uri: thumbnail, cacheKey } : undefined, [cacheKey, thumbnail]);
  const dayLabel = night.date.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
  const face = (
    <>
      <Text maxFontSizeMultiplier={1.4}
        className={`font-sans-medium text-caption uppercase ${night.today ? 'text-champagne-on' : 'text-ivory-muted'}`}>
        {night.date.toLocaleDateString(locale, { weekday: 'narrow' })}
      </Text>
      {/* expo-image and the ring's colours take native props. */}
      {/* Natively the height comes from the width before its cap: capped too, the face stays round. */}
      <View style={{
        width: '100%', maxWidth: size, maxHeight: size, aspectRatio: 1, borderRadius: size / 2, overflow: 'hidden',
        alignItems: 'center', justifyContent: 'center',
        borderWidth: night.today ? 2 : 1,
        borderColor: night.today ? ink.accent.text : ink.surface.border,
        backgroundColor: dream ? ink.surface.raised : 'transparent',
      }}>
        {/* After the hero's image: these faces are small and can wait. */}
        {source && thumbnail !== failedUri ? <Image source={source} contentFit="cover" cachePolicy={getPictureCachePolicy(thumbnail)}
          priority="low" recyclingKey={`${dream?.id}:${thumbnail}`} transition={0} onError={() => setFailedUri(thumbnail ?? null)}
          style={{ width: '100%', height: '100%' }} />
          : dream ? <IconSymbol name="sparkles" size={16} color={ink.accent.text} />
            : <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: ink.text.tertiary }} />}
      </View>
      <Text maxFontSizeMultiplier={1.4} className="font-sans text-caption text-ivory-muted">{night.date.getDate()}</Text>
    </>
  );

  if (!dream) {
    return <View accessible accessibilityLabel={t('home.week.night_empty', { day: dayLabel })}
      className="flex-1 items-center gap-1.5 px-0.5">{face}</View>;
  }
  return (
    <Pressable onPress={() => router.push(getTodayDreamHref(dream))}
      accessibilityRole="button"
      accessibilityLabel={`${dayLabel}, ${dream.title?.trim() || t('weekly_recap.next.untitled')}`}
      testID={TID.Button.HomeWeekNight(night.key)}
      className="flex-1 items-center gap-1.5 px-0.5 active:opacity-70">
      {face}
    </Pressable>
  );
}

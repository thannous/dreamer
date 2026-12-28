import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useMemo, useState } from 'react';
import { Text, View } from 'react-native';

import { NoctaliaScreenHeader } from '@/apps/dreamer/core/ui/NoctaliaScreenHeader';
import { TodayCard } from '@/apps/dreamer/features/home/TodayCard';
import { getTodayPaintingSize } from '@/apps/dreamer/features/home/todayPainting';
import { useContentWindow } from '@/shared/design/ContentWindowContext';
import { getDreamerArtwork } from '@/shared/design/dreamerArtwork';
import { journalAppearance } from '@/apps/dreamer/features/journal/ui/journalAppearance';
import { JournalPaintingEdge } from '@/apps/dreamer/features/journal/ui/JournalPaintingEdge';
import { BookOrnament } from '@/apps/dreamer/features/journal/ui/JournalBook';
import { isTabletWindow } from '@/shared/design/layout';
import { useTheme } from '@/shared/design/ThemeContext';
import { useDreamMedia } from '@/apps/dreamer/features/journal/media/useDreamMedia';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { getDreamImageVersion, getPictureCachePolicy, withCacheBuster } from '@/apps/dreamer/core/dream/images';
import { getFormattingLocale } from '@/apps/dreamer/core/lib/locale';
import { TID } from '@/shared/platform/testIDs';
import type { TodayState } from '@/apps/dreamer/features/home/todayState';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';
import { RailEdgeFade } from '@/shared/ui/RailEdgeFade';
import { useHeaderStretchStyle, usePaintingArrival, usePaintingDepthStyle } from '@/shared/ui/headerStretch';
import { PaintingTilt } from '@/apps/dreamer/core/ui/PaintingTilt';
import Animated from 'react-native-reanimated';

type Props = {
  state: TodayState | null;
  dream: DreamAnalysis | null;
  now: number;
  onPressCta: () => void;
  onOpenSettings: () => void;
};

// expo-image and LinearGradient consume native props rather than Uniwind classes.
const IMAGE_FILL = { position: 'absolute', inset: 0, width: '100%', height: '100%' } as const;
const collapse = (text: string | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();

/** How far each side of the painting fades into the page when the column is narrower than the window. */
const SIDE_FADE_WIDTH = 96;

/**
 * The dream's opening sentence, cut on a word when it runs long. None when the title already
 * is that opening, as for a dream not yet read: its title is its first line.
 */
function dreamExcerpt(text: string | undefined, title: string, max = 140): string {
  const clean = collapse(text);
  const opening = collapse(title).replace(/…$/, '');
  if (opening && clean.startsWith(opening)) return '';
  const end = clean.search(/[.!?…](\s|$)/);
  const sentence = end > 20 ? clean.slice(0, end + 1) : clean;
  return sentence.length > max ? `${sentence.slice(0, max - 1).replace(/\s+\S*$/, '')}…` : sentence;
}

/**
 * Marée opens on the painting and lets it dissolve above the words. Vélin
 * introduces the dream on paper, then sets the same painting beneath its title.
 */
export function TodayHero({ state, dream, now, onPressCta, onOpenSettings }: Props) {
  const { mode, ambience } = useTheme();
  const ink = journalAppearance(mode, ambience);
  const { t, currentLang } = useTranslation();
  const { height, width: windowWidth, fontScale } = useContentWindow();
  const media = useDreamMedia(dream);
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const [heroWidth, setHeroWidth] = useState(0);
  const uri = media.imageUrl
    ? withCacheBuster(media.imageUrl, getDreamImageVersion(dream ?? {}))
    : '';
  const source = useMemo(() => uri ? { uri, cacheKey: media.imageCacheKey } : undefined, [uri, media.imageCacheKey]);
  const hasArtwork = Boolean(source && uri !== failedUri);
  const compact = height < 720;
  const immersive = fontScale < 1.5;
  const fullBleed = immersive && !ink.light;
  const { width: pictureWidth, height: pictureHeight } = getTodayPaintingSize({ width: windowWidth, height, fullBleed, hasArtwork });
  const tablet = isTabletWindow(windowWidth, height);
  // On a tablet on its side the painting stands centred, clear of the wordmark and the settings.
  const pictureMargin = (windowWidth - pictureWidth) / 2;
  const framed = pictureMargin > 0;
  const sceneMode = ink.light ? 'light' : 'dark';
  const artworkStretch = useHeaderStretchStyle(fullBleed ? pictureHeight : 0);
  const artworkDepth = usePaintingDepthStyle(fullBleed ? pictureHeight : 0);
  const artworkArrival = usePaintingArrival();
  const locale = getFormattingLocale(currentLang ?? 'en');
  const formattedDate = new Date(now).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
  const dateLabel = formattedDate.charAt(0).toLocaleUpperCase(locale) + formattedDate.slice(1);
  const ground = ink.paper;
  const copyKey = state?.id ?? 'loading';
  const headline = dream?.title?.trim() || t(`home.today.${copyKey}.title`);
  const excerpt = dream ? dreamExcerpt(dream.transcript, dream.title ?? '', immersive && windowWidth < 360 ? 56 : 140) : '';
  const sideFades = framed || (heroWidth > 0 && windowWidth - heroWidth >= 2 * SIDE_FADE_WIDTH);
  const sideFadeWidth = framed ? Math.round(pictureWidth * 0.24) : SIDE_FADE_WIDTH;
  const painting = (
    <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      className="overflow-hidden" style={[
        { height: pictureHeight, transformOrigin: 'top center' },
        fullBleed ? [{ position: 'absolute', top: 0, left: pictureMargin, right: pictureMargin }, artworkStretch]
          : { marginHorizontal: pictureMargin },
      ]}>
      <Animated.View style={[IMAGE_FILL, fullBleed ? artworkDepth : null]}>
        <Animated.View style={[IMAGE_FILL, artworkArrival]}>
          <PaintingTilt active={immersive} dominantUntil={pictureHeight * 0.35}>
            {hasArtwork ? (
              <Image testID="image.home.today" source={source} contentFit="cover"
                // A wide frame keeps a band of a tall painting: a little above its middle, where faces are.
                contentPosition={tablet ? { top: '42%', left: '50%' } : 'center'}
                cachePolicy={getPictureCachePolicy(uri)} recyclingKey={`${dream?.id}:${uri}`} transition={0}
                onError={() => setFailedUri(uri)} style={IMAGE_FILL} />
            ) : (
              <Image testID="image.background.reverie" source={getDreamerArtwork('reverie', sceneMode)}
                contentFit="cover" contentPosition={tablet ? { top: '8%', left: '50%' } : 'top'} cachePolicy="memory" recyclingKey={`reverie:${sceneMode}`}
                style={IMAGE_FILL} />
            )}
          </PaintingTilt>
        </Animated.View>
      </Animated.View>
      {/* Only the wordmark and settings sit over paint. Keep the date, title and excerpt on paper. */}
      {fullBleed && !framed ? (
        <LinearGradient colors={[`${ground}C4`, `${ground}8A`, `${ground}00`]} locations={[0, 0.48, 1]}
          style={{ position: 'absolute', left: 0, right: 0, top: 0, height: compact ? 104 : 142 }} />
      ) : null}
      <JournalPaintingEdge paper={ground} wash={ink.light}
        top={fullBleed ? 0 : 64} bottom={Math.min(134, pictureHeight * 0.42)} />
      {sideFades && !ink.light ? <>
        <LinearGradient colors={[ground, `${ground}00`]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
          style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: sideFadeWidth }} />
        <LinearGradient colors={[`${ground}00`, ground]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
          style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: sideFadeWidth }} />
      </> : null}
      {fullBleed && !framed ? <RailEdgeFade ground={ground} /> : null}
    </Animated.View>
  );
  const heading = (
    <View className="w-full max-w-[540px] self-center items-center gap-2">
      <Text maxFontSizeMultiplier={1.4} className="text-center font-sans-medium text-caption uppercase tracking-[1.8px]"
        style={{ color: ink.accent, lineHeight: 18 }}>
        {dream ? `${dateLabel} · ${t('home.today.dream_eyebrow')}` : dateLabel}
      </Text>
      <Text testID={TID.Text.HomeTodayTitle} accessibilityRole="header" textBreakStrategy="balanced"
        numberOfLines={immersive ? 3 : undefined} maxFontSizeMultiplier={1.4}
        className="text-center font-display" style={{ color: ink.title, fontSize: compact ? 28 : 35,
          lineHeight: compact ? 32 : 41, letterSpacing: -0.85 }}>
        {headline}
      </Text>
    </View>
  );
  return (
    <View className="relative" onLayout={(event) => {
      const next = Math.round(event.nativeEvent.layout.width);
      setHeroWidth((previous) => previous === next ? previous : next);
    }}>
      {fullBleed ? painting : null}
      <NoctaliaScreenHeader scene="reverie" titleKey="nav.home" variant="tab" backdrop={false}
        immersive={fullBleed} overArtwork={fullBleed} immersiveHeight={fullBleed ? pictureHeight : undefined}
        actions={[{
          icon: 'gear',
          onPress: onOpenSettings,
          accessibilityLabel: t('nav.settings'),
          testID: TID.Button.HeaderHomeSettings,
        }]}
        titleSlot={fullBleed ? <></> : heading} />
      {fullBleed ? <View className="px-6">{heading}</View> : immersive || hasArtwork ? painting : null}
      <View className="w-full max-w-[540px] self-center items-center px-6" style={{ paddingBottom: compact ? 12 : 20 }}>
        {fullBleed && (excerpt || !dream) ? <BookOrnament width={22} className={compact ? "my-2" : "my-3"} /> : null}
        {excerpt ? (
          <Text maxFontSizeMultiplier={1.4} numberOfLines={immersive ? 2 : undefined}
            className="text-center font-serif-italic text-[17px] leading-6" style={{ color: ink.prose }}>
            {t('home.today.dream_excerpt', { text: excerpt })}
          </Text>
        ) : !dream ? (
          <Text testID={TID.Text.HomeTodayBody} maxFontSizeMultiplier={1.4}
            className="text-center font-serif text-[16px] leading-6" style={{ color: ink.secondary }}>
            {t(`home.today.${copyKey}.body`)}
          </Text>
        ) : null}
      </View>
      <TodayCard state={state} onPressCta={onPressCta} />
    </View>
  );
}

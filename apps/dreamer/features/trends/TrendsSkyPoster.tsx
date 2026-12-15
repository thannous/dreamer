import { LinearGradient } from 'expo-linear-gradient';
import React, { forwardRef, useEffect, useMemo, useState } from 'react';
import { Image as RNImage, StyleSheet, Text, View, type ViewInstance } from 'react-native';
import Svg from 'react-native-svg';

import { SymbolMedallion } from '@/apps/dreamer/features/journal/symbols/SymbolMedallion';
import { Fonts } from '@/shared/design/theme';
import type { DreamSky } from '@/apps/dreamer/features/trends/sky';

import { ConstellationThread } from './ConstellationThread';
import { DreamSkyBackdrop, SKY_HEIGHT, SKY_PALETTE } from './DreamSkyBackdrop';
import { INSET_X, placeStars, StarField } from './TrendsSkyField';
import { moonMarksFit, railFits, TrendsSkyMoonMarks, TrendsSkyRail } from './TrendsSkyRail';

type Translate = (key: string, params?: Record<string, string | number>) => string;

/** A 9:16 story drawn at this logical size and captured at three times it: 1080 by 1920 pixels. */
export const POSTER_WIDTH = 360;
export const POSTER_HEIGHT = 640;
export const POSTER_SCALE = 3;
const SKY_WIDTH = POSTER_WIDTH - 40;
/** Three names at most: a poster, not a list. */
const MAX_NAMED = 3;
/** How long the poster waits for its painting and its logo before it is captured without them. */
const MARKS_WAIT_MS = 1000;

/** The poster's stats line: its dreams, and its constellations when it has some. */
export function posterStats(sky: DreamSky, t: Translate, formatNumber: (value: number) => string): string {
  const constellations = sky.constellations.length;
  return [
    t(sky.stars.length === 1 ? 'trends.sky.poster.dreams_one' : 'trends.sky.poster.dreams', { count: formatNumber(sky.stars.length) }),
    constellations > 0
      ? t(constellations === 1 ? 'trends.sky.poster.constellations_one' : 'trends.sky.poster.constellations', {
        count: formatNumber(constellations),
      })
      : null,
  ].filter(Boolean).join(' · ');
}

/**
 * The period's sky as a vertical poster to share: its dates, its title, the sky with every
 * thread drawn, its counts, up to three of its constellations, and the app's signature. Always
 * in the night palette, whatever the app's theme. Counts, dates and symbol names only: no
 * dream's title or words. Still: no breath, no glint, no star to come, nothing to touch.
 * `onReady` is called once its painting and logo are drawn, or once they were waited for.
 */
export const TrendsSkyPoster = forwardRef<ViewInstance, {
  sky: DreamSky;
  /** The period as the screen names it, e.g. « 8 nov. – 7 déc. ». */
  period: string;
  t: Translate;
  formatNumber: (value: number) => string;
  onReady?: () => void;
}>(function TrendsSkyPoster({ sky, period, t, formatNumber, onReady }, ref) {
  const { placed } = useMemo(() => placeStars(sky, SKY_WIDTH, false), [sky]);
  const right = SKY_WIDTH - INSET_X;
  // A personal symbol may be a name or an address. Only public dictionary
  // labels belong on a poster, never the private reading suggestion.
  const named = sky.constellations.filter(({ symbol }) => symbol.kind === 'dictionary').slice(0, MAX_NAMED);

  const [marks, setMarks] = useState<{ painting?: true; logo?: true; waited?: true }>({});
  const ready = Boolean(marks.waited || (marks.painting && marks.logo));
  const mark = (name: 'painting' | 'logo') => setMarks((current) => (current[name] ? current : { ...current, [name]: true }));
  useEffect(() => {
    if (!onReady || ready) return;
    const timer = setTimeout(() => setMarks((current) => ({ ...current, waited: true })), MARKS_WAIT_MS);
    return () => clearTimeout(timer);
  }, [onReady, ready]);
  useEffect(() => {
    if (ready) onReady?.();
  }, [onReady, ready]);

  return (
    <View ref={ref} collapsable={false} style={styles.poster} testID="trends.sky.poster"
      accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <LinearGradient colors={['rgba(234,212,180,0.16)', 'rgba(234,212,180,0.04)', 'transparent']}
        locations={[0, 0.35, 0.7]} style={StyleSheet.absoluteFill} />
      <Text allowFontScaling={false} numberOfLines={1} style={styles.period}>{period}</Text>
      <Text allowFontScaling={false} numberOfLines={2} style={styles.title}>{t('trends.sky.poster.title')}</Text>

      <View style={styles.sky}>
        <DreamSkyBackdrop width={SKY_WIDTH} lit={false} reduced focus={0} onDrawn={() => mark('painting')} />
        <Svg width={SKY_WIDTH} height={SKY_HEIGHT} style={StyleSheet.absoluteFill}>
          {sky.constellations.map((constellation) => (
            <ConstellationThread key={constellation.symbol.linkKey} points={constellation.stars.map((index) => placed[index])}
              ink={SKY_PALETTE.accent} lit still />
          ))}
        </Svg>
        {railFits(sky.nights, INSET_X, right)
          ? <TrendsSkyRail nights={sky.nights} width={SKY_WIDTH} left={INSET_X} right={right} /> : null}
        {moonMarksFit(sky.fullMoons, INSET_X, right)
          ? <TrendsSkyMoonMarks moons={sky.fullMoons} width={SKY_WIDTH} left={INSET_X} right={right} /> : null}
        <View style={StyleSheet.absoluteFill}>
          <StarField placed={placed} width={SKY_WIDTH} lit={false} reduced focus={null} />
        </View>
      </View>

      <Text allowFontScaling={false} numberOfLines={1} style={styles.stats} testID="trends.sky.poster.stats">
        {posterStats(sky, t, formatNumber)}
      </Text>
      {named.length > 0 ? (
        <View style={styles.names}>
          {named.map(({ symbol }) => (
            <View key={symbol.linkKey} style={styles.name}>
              <SymbolMedallion symbol={symbol} size={26} />
              <Text allowFontScaling={false} numberOfLines={1} style={styles.nameText}>{symbol.name}</Text>
            </View>
          ))}
        </View>
      ) : null}

      <View style={styles.footer}>
        <Text allowFontScaling={false} style={styles.footerText}>{t('journal.detail.share_image.footer')}</Text>
        <RNImage source={require('@/assets/images/icon-transparent.webp')} style={styles.logo}
          onLoad={() => mark('logo')} onError={() => mark('logo')} />
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  poster: {
    width: POSTER_WIDTH,
    height: POSTER_HEIGHT,
    overflow: 'hidden',
    backgroundColor: SKY_PALETTE.background,
    paddingHorizontal: 20,
    paddingTop: 44,
  },
  period: {
    fontFamily: Fonts.outfit.medium,
    fontSize: 11,
    lineHeight: 16,
    letterSpacing: 1.8,
    textTransform: 'uppercase',
    color: SKY_PALETTE.accent,
  },
  title: {
    marginTop: 6,
    fontFamily: Fonts.fraunces.semiBold,
    fontSize: 30,
    lineHeight: 36,
    color: SKY_PALETTE.title,
  },
  sky: {
    marginTop: 22,
    width: SKY_WIDTH,
    height: SKY_HEIGHT,
    overflow: 'hidden',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: SKY_PALETTE.line,
    backgroundColor: SKY_PALETTE.background,
  },
  stats: {
    marginTop: 20,
    fontFamily: Fonts.outfit.medium,
    fontSize: 15,
    lineHeight: 20,
    color: SKY_PALETTE.title,
  },
  names: {
    marginTop: 14,
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 14,
    rowGap: 8,
    maxHeight: 64,
    overflow: 'hidden',
  },
  name: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    maxWidth: SKY_WIDTH,
  },
  nameText: {
    flexShrink: 1,
    fontFamily: Fonts.outfit.regular,
    fontSize: 13,
    lineHeight: 18,
    color: SKY_PALETTE.muted,
  },
  footer: {
    position: 'absolute',
    left: 20,
    right: 20,
    bottom: 26,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
  },
  footerText: {
    fontFamily: Fonts.outfit.regular,
    fontSize: 13,
    color: SKY_PALETTE.muted,
  },
  logo: {
    width: 20,
    height: 20,
  },
});

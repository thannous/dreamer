import { Image, type ImageProps } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { useIsFocused, type Href } from 'expo-router';
import React, { useEffect } from 'react';
import {
  StyleSheet,
  View,
  useWindowDimensions,
  type ScrollViewProps,
} from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Place, type PlaceShot } from '@/components/place';
import { GrainOverlay } from '@/components/atmosphere/GrainOverlay';
import { BackLink, IconSymbol, Ornament, Text } from '@/components/ui';
import { Curve, Duration } from '@/constants/motion';
import { Themes } from '@/constants/theme';
import { TitleOverline } from '@/constants/typography';
import type { MeditationWorld } from '@/constants/worlds';
import { useTranslation } from '@/context/LanguageContext';
import { ThemeScope, useTheme } from '@/context/ThemeContext';
import { useReducedMotion } from '@/hooks/useReducedMotion';

import { PAINTING_FOCUS, PaintingFoot, PaintingShade, PaintingWash, UNDER_WASH } from './PaintingEdge';

/** The controls' row: 48 pt of touch, 12 pt under the status bar. */
const CONTROLS = { gap: 12, height: 48 } as const;
/** The first line of a heading rests on the last, already faded, strip of paint. */
const HERO_OVERLAP = 26;
/** The page's text block on a wide screen, its margins included. */
const MEASURE = 640;

/** A big painting leaves room for the title, its line of copy and the action. */
export function heroPaintingHeight(height: number, light: boolean): number {
  return Math.round(light
    ? Math.max(108, Math.min(338, height - 456, height * 0.31))
    : Math.max(152, Math.min(510, height - 400, height * 0.39)));
}

export type PaintedPageProps<Item = never> = {
  world: MeditationWorld;
  /** What the page is about; the world's own painting otherwise. */
  painting?: ImageProps['source'];
  paintingTestID?: string;
  /** Override the crop when the focal point sits high in a shallow header. */
  paintingPosition?: ImageProps['contentPosition'];
  /** In a world one can enter: no painting on paper, the page is written over the place. */
  shot?: PlaceShot;
  /** How far the practice is, for the place's moon. */
  moon?: number;
  /** One subject carries the page: a tall painting with the title beside it. */
  hero?: boolean;
  title: string;
  titleLabel?: string;
  titleTestID?: string;
  overline?: string;
  overlineTestID?: string;
  subtitle?: string;
  /** Tabs show the wordmark; every other page a way back. */
  back?: {
    label?: string;
    testID?: string;
    fallbackHref?: Href;
    /** Writes the label out, where leaving is an answer: « Not now ». */
    written?: boolean;
  } | false;
  action?: React.ReactNode;
  /** Stays in reach under the scrolling page. */
  footer?: React.ReactNode;
  bottomInset?: number;
  contentClassName?: string;
  testID?: string;
  /** A long list, drawn as it scrolls, under the same head. */
  list?: {
    data: Item[];
    keyExtractor: (item: Item) => string;
    renderItem: (info: { item: Item }) => React.ReactElement;
    footer?: React.ReactElement;
  };
  scrollProps?: Pick<ScrollViewProps,
    'automaticallyAdjustKeyboardInsets' | 'keyboardShouldPersistTaps' | 'alwaysBounceVertical'>;
  children?: React.ReactNode;
};

/**
 * The page every quiet screen shares with the Noctalia journal: solid paper, one
 * painting that opens it and dissolves, a centred title, then copy on paper.
 *
 * The painting scrolls with the page. At night it comes first, edge to edge. On light
 * paper a hero reads its title first and shows its painting as a watercolour.
 */
export function PaintedPage<Item = never>({
  world, shot, moon = 0, painting = world.artwork.journey as ImageProps['source'], paintingTestID = 'page.painting', hero = false, title,
  paintingPosition, titleLabel, titleTestID, overline, overlineTestID, subtitle, back, action, footer, bottomInset,
  contentClassName = '', testID, list, scrollProps, children,
}: PaintedPageProps<Item>) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const focused = useIsFocused();
  const reducedMotion = useReducedMotion();
  const paper = Themes[world.appearance].background;
  const inPlace = !!shot && !!world.place;
  const plate = hero && world.appearance === 'light';
  const controlsEnd = insets.top + CONTROLS.gap + CONTROLS.height;
  const largeText = fontScale >= 1.3;
  const heroHeight = heroPaintingHeight(height, plate);
  // The title of a list sits on the foot of its painting, whatever the text size.
  const paintingHeight = hero ? heroHeight : controlsEnd + 8 + 46 * Math.min(fontScale, 1.3) + 40;

  const scrollY = useSharedValue(0);
  const arrival = useSharedValue(0);
  useEffect(() => {
    arrival.set(withTiming(1, {
      duration: Duration.arrival, easing: Curve.enter, reduceMotion: ReduceMotion.System,
    }));
  }, [arrival]);
  const onScroll = useAnimatedScrollHandler((event) => {
    scrollY.set(event.contentOffset.y);
  });
  // The painting travels more slowly than its page; a pull stretches it, never a gap.
  const depth = useAnimatedStyle(() => {
    if (reducedMotion) return { transform: [{ translateY: 0 }, { scale: 1 }] };
    const y = scrollY.get();
    const travel = y < 0 ? y : Math.min(y, paintingHeight) * 0.45;
    return {
      transform: [
        { translateY: travel },
        { scale: (y < 0 ? 1 - y / paintingHeight : 1) * (1.05 - arrival.get() * 0.05) },
      ],
    };
  }, [paintingHeight, reducedMotion]);
  // Going down the page is turning one's eyes from the lake: it dims, it does not leave.
  const veil = useAnimatedStyle(() => ({
    opacity: 0.88 * Math.max(0, Math.min(1, scrollY.get() / (height * 0.42))),
  }));
  // The status icons need a little ink over paint and solid paper over scrolling text.
  const strip = useAnimatedStyle(() => ({
    opacity: inPlace ? Math.max(0, Math.min(1, scrollY.get() / 120)) * 0.9
      : plate ? 1
      : 1 - 0.5 * Math.max(0, Math.min(1, (paintingHeight - scrollY.get() - insets.top) / 48)),
  }));

  // Keep the canopy and rooftops in the strip. The two lake scenes open lower,
  // so their moon and sun stay out of the wordmark.
  const highLandscape = painting === world.artwork.journey
    && world.id !== 'constellation' && world.id !== 'dawn';
  const focus = (hero && !plate) || highLandscape ? PAINTING_FOCUS.tall : PAINTING_FOCUS.short;

  // Words begin on the water, just under the far shore; higher when they need the room.
  const shoreline = height * (height < 700 || largeText ? 0.3 : 0.47);

  const picture = inPlace ? null : (
    <View testID={paintingTestID} pointerEvents="none" accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ height: paintingHeight, overflow: 'hidden' },
        plate ? styles.plate : styles.bleed]}>
      <Animated.View style={plate ? UNDER_WASH : [StyleSheet.absoluteFill, { transformOrigin: 'top center' }, depth]}>
        <Image accessible={false} source={painting} contentFit="cover"
          contentPosition={paintingPosition ?? focus}
          transition={reducedMotion ? 0 : Duration.base} style={StyleSheet.absoluteFill}
          testID={`${paintingTestID}.image`} />
      </Animated.View>
      {plate ? <PaintingWash paper={paper} /> : (
        <>
          <PaintingShade paper={paper} height={Math.min(142 + insets.top, paintingHeight)} />
          <PaintingFoot paper={paper} height={Math.min(150, paintingHeight * 0.55)} />
        </>
      )}
    </View>
  );

  const heading = (
    <View className="items-center px-gutter" style={{
      paddingTop: inPlace ? Math.max(8, shoreline - controlsEnd) : hero && !plate ? Math.max(8, paintingHeight - controlsEnd - HERO_OVERLAP) : 8,
    }}>
      {overline ? (
        <Text variant="overline" className="text-center" style={TitleOverline} testID={overlineTestID}>
          {overline}
        </Text>
      ) : null}
      <Text accessibilityRole="header" accessibilityLabel={titleLabel} testID={titleTestID}
        variant={hero || largeText || width < 360 ? 'display' : 'hero'}
        maxFontSizeMultiplier={1.5} className="text-center"
        style={{ letterSpacing: -0.6, marginTop: overline ? 6 : 0 }}>
        {title}
      </Text>
      {subtitle ? <Text variant="bodySm" className="mt-1 text-center">{subtitle}</Text> : null}
      {hero && !plate ? <Ornament className="mt-3" /> : null}
    </View>
  );

  const head = (
    <>
      {plate ? null : picture}
      <View className="flex-row items-center justify-between px-gutter"
        style={{ marginTop: insets.top + CONTROLS.gap, minHeight: CONTROLS.height }}>
        {back === false ? <Brand /> : (
          <BackLink round={!back?.written} label={back?.label ?? t('common.back')} testID={back?.testID}
            fallbackHref={back?.fallbackHref} />
        )}
        {action}
      </View>
      {heading}
      {plate ? picture : null}
      <View className={`w-full self-center px-gutter ${contentClassName}`} style={{ maxWidth: MEASURE, paddingTop: hero ? 12 : subtitle ? 24 : 36 }}>
        {children}
      </View>
    </>
  );
  const scroller = {
    testID,
    onScroll,
    scrollEventThrottle: 16,
    showsVerticalScrollIndicator: false,
    contentContainerStyle: {
      flexGrow: 1,
      paddingBottom: bottomInset ?? (footer ? 16 : Math.max(insets.bottom, 24) + 32),
    },
    ...scrollProps,
  };

  return (
    <View style={{ flex: 1, backgroundColor: paper }}>
      {focused ? <StatusBar style={world.appearance === 'dark' ? 'light' : 'dark'} /> : null}
      {inPlace ? (
        <>
          <Place world={world} shot={shot} moon={moon} />
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: paper }, veil]} />
        </>
      ) : null}
      <ThemeScope mode={world.appearance}>
        {inPlace ? null : <GrainOverlay />}
        {list ? (
          <Animated.FlatList {...scroller} data={list.data} keyExtractor={list.keyExtractor}
            renderItem={(info: { item: Item }) => <Column>{list.renderItem(info)}</Column>}
            ListHeaderComponent={head}
            ListFooterComponent={list.footer ? <Column>{list.footer}</Column> : undefined} />
        ) : (
          <Animated.ScrollView {...scroller}>{head}</Animated.ScrollView>
        )}
        {footer ? (
          <View className="w-full self-center px-gutter pt-3"
            style={{ maxWidth: MEASURE, paddingBottom: Math.max(insets.bottom, 12), backgroundColor: inPlace ? undefined : paper }}>
            {footer}
          </View>
        ) : null}
        {insets.top > 0 ? (
          <Animated.View pointerEvents="none"
            style={[styles.strip, { height: insets.top, backgroundColor: paper }, strip]} />
        ) : null}
      </ThemeScope>
    </View>
  );
}

function Column({ children }: React.PropsWithChildren) {
  return <View className="w-full self-center px-gutter" style={{ maxWidth: MEASURE }}>{children}</View>;
}

/** The family's wordmark. The drawer button faces it from the tab shell. */
function Brand() {
  const { colors } = useTheme();
  return (
    <View accessible accessibilityLabel="Noctalia" className="flex-row items-center gap-2">
      <IconSymbol name="moon.stars.fill" size={22} color={colors.accentText} />
      <Text variant="chapter" maxFontSizeMultiplier={1.3} style={{ fontSize: 18, lineHeight: 24 }}>Noctalia</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bleed: { position: 'absolute', top: 0, left: 0, right: 0 },
  plate: { marginTop: 12, marginHorizontal: 12 },
  strip: { position: 'absolute', top: 0, left: 0, right: 0 },
});

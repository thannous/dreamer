import { router } from 'expo-router';
import React, { memo, useCallback, useMemo, useState } from 'react';
import { FlatList, Text, View, type ListRenderItem } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { getDreamIdentityKey } from '@/apps/dreamer/core/dream/identity';
import { getDreamRouteParams } from '@/apps/dreamer/core/dream/route';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';
import { NoctaliaScreenHeader } from '@/apps/dreamer/core/ui/NoctaliaScreenHeader';
import { useLocaleFormatting } from '@/apps/dreamer/core/hooks/useLocaleFormatting';
import { useDreamsData } from '@/apps/dreamer/features/journal/DreamsContext';
import { SymbolMedallion } from '@/apps/dreamer/features/journal/symbols/SymbolMedallion';
import { sparklePath } from '@/apps/dreamer/features/journal/story/sparkle';
import { getSymbolIndex, type LinkedSymbol } from '@/apps/dreamer/features/symbols/links';
import { useContentWindow } from '@/shared/design/ContentWindowContext';
import { TABLET_BREAKPOINT } from '@/shared/design/layout';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { useTheme } from '@/shared/design/ThemeContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { TID } from '@/shared/platform/testIDs';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { PressableScale } from '@/shared/ui/motion';

import { AtlasSeals, useConstellationFacts } from './AtlasFacts';
import { AtlasFigure } from './AtlasFigure';
import {
  buildConstellationAtlas,
  constellationHref,
  type AtlasConstellation,
  type AtlasForming,
} from './model';

type Translate = (key: string, params?: Record<string, string | number>) => string;

const GUTTER = 20;
const GAP = 12;
const MAX_CONTENT_WIDTH = 960;
const FIGURE_HEIGHT = 104;
/** On a wide window the cards are wider: their sky grows too, so the constellation is not flattened. */
const WIDE_FIGURE_RATIO = 0.45;
const MEDALLION = 32;

type AtlasRow =
  | { kind: 'cards'; key: string; cards: readonly AtlasConstellation[] }
  | { kind: 'forming'; key: 'forming' };

const rowKey = (row: AtlasRow) => row.key;

/** Phones read two cards a row; a narrow screen or large text reads one, a wide screen three. */
export function columnsFor(width: number, fontScale: number): number {
  if (width >= 900 || (width >= TABLET_BREAKPOINT && !(fontScale >= 1.3))) return 3;
  if (width < 360 || (Number.isFinite(fontScale) && fontScale >= 1.3)) return 1;
  return 2;
}

const AtlasCard = memo(function AtlasCard({ constellation, width, figureHeight, label, stars, discovered, sealLabels, ink, reduced, onOpen }: {
  constellation: AtlasConstellation;
  width: number;
  figureHeight: number;
  label: string;
  stars: string;
  discovered: string;
  sealLabels: readonly string[];
  ink: string;
  reduced: boolean;
  onOpen: (linkKey: string) => void;
}) {
  const [engaged, setEngaged] = useState(false);
  const engage = useCallback(() => setEngaged(true), []);
  const disengage = useCallback(() => setEngaged(false), []);
  const { symbol, dreams, seals } = constellation;
  const dreamIds = useMemo(() => dreams.map((dream) => dream.id), [dreams]);
  const open = useCallback(() => onOpen(symbol.linkKey), [onOpen, symbol.linkKey]);
  return (
    <PressableScale onPress={open} onPressIn={engage} onPressOut={disengage} onHoverIn={engage} onHoverOut={disengage}
      haptic="light" accessibilityRole="button" accessibilityLabel={label}
      testID={`atlas.card.${symbol.linkKey}`} style={{ width }}
      className="min-h-[44px] gap-3 overflow-hidden rounded-[20px] border border-line bg-ink-card p-2">
      <View className="overflow-hidden rounded-[14px]">
        <AtlasFigure linkKey={symbol.linkKey} dreamIds={dreamIds} width={width - 18} height={figureHeight}
          engaged={engaged} reduced={reduced} />
      </View>
      <View className="gap-2 px-1 pb-1">
        <View className="flex-row items-center gap-2">
          <SymbolMedallion symbol={symbol} size={MEDALLION} />
          <Text numberOfLines={2} className="min-w-0 flex-1 text-body leading-[21px] font-display-semibold text-ivory">
            {symbol.name}
          </Text>
        </View>
        <View className="gap-0.5">
          <Text className="text-caption font-sans-bold text-champagne-on">{stars}</Text>
          <Text className="text-caption font-sans text-ivory-muted">{discovered}</Text>
        </View>
        <AtlasSeals seals={seals} labels={sealLabels} ink={ink} />
      </View>
    </PressableScale>
  );
});

/** A symbol seen once, with the dream it came from. */
const FormingEntry = memo(function FormingEntry({ symbol, line, ink, onOpen }: {
  symbol: LinkedSymbol;
  line: string;
  ink: string;
  onOpen: (linkKey: string) => void;
}) {
  const open = useCallback(() => onOpen(symbol.linkKey), [onOpen, symbol.linkKey]);
  return (
    <PressableScale onPress={open} accessibilityRole="button" accessibilityLabel={`${symbol.name}. ${line}`}
      testID={`atlas.forming.${symbol.linkKey}`}
      className="min-h-[56px] flex-row items-center gap-3 border-t border-line py-2">
      <SymbolMedallion symbol={symbol} size={MEDALLION} />
      <Text numberOfLines={2} className="min-w-0 flex-1 text-body font-sans-medium text-ivory">{symbol.name}</Text>
      <IconSymbol name="chevron.right" size={16} color={ink} />
    </PressableScale>
  );
});

/** The symbols seen once: how many, and the newest few, each opening its own page. */
export const AtlasFormingBlock = memo(function AtlasFormingBlock({ forming, count, t, formatNumber, ink, onOpen }: {
  forming: readonly AtlasForming[];
  count: number;
  t: Translate;
  formatNumber: (value: number) => string;
  ink: string;
  onOpen: (linkKey: string) => void;
}) {
  const { formatDate } = useLocaleFormatting();
  const groups = new Map<DreamAnalysis, LinkedSymbol[]>();
  for (const { symbol } of forming) {
    const dream = symbol.appearances[0].dream;
    const group = groups.get(dream);
    if (group) group.push(symbol);
    else groups.set(dream, [symbol]);
  }
  return (
    <View className="gap-3 pt-4" testID="atlas.forming">
      <Text accessibilityRole="header" className="text-h3 font-display-semibold text-ivory">{t('atlas.forming.title')}</Text>
      <Text className="text-body-sm font-sans text-ivory-muted" testID="atlas.forming.count">
        {t(count === 1 ? 'atlas.forming.body_one' : 'atlas.forming.body', { count: formatNumber(count) })}
      </Text>
      {Array.from(groups, ([dream, symbols]) => {
        const title = dream.title?.trim() || t('trends.nights.untitled');
        const date = formatDate(dream.id, { day: 'numeric', month: 'short', year: 'numeric' });
        return (
          <View key={getDreamIdentityKey(dream)} className="rounded-[20px] border border-line bg-ink-card px-4 pb-1">
            <PressableScale testID="atlas.first.dream" accessibilityRole="link" hitSlop={0}
              accessibilityLabel={`${t('moon_letter.read')}, ${title}, ${date}`}
              onPress={() => router.push({ pathname: '/journal/[id]', params: getDreamRouteParams(dream) })}
              className="min-h-12 flex-row items-center gap-3 py-4">
              <View className="min-w-0 flex-1 gap-1">
                <Text className="text-caption font-sans-medium text-champagne-on">{date}</Text>
                <Text numberOfLines={2} className="text-h3 font-display-semibold text-ivory">{title}</Text>
              </View>
              <IconSymbol name="arrow.right" size={16} color={ink} />
            </PressableScale>
            {symbols.map(symbol => (
              <FormingEntry key={symbol.linkKey} symbol={symbol} line={`${date} · ${title}`} ink={ink} onOpen={onOpen} />
            ))}
          </View>
        );
      })}
    </View>
  );
});

/**
 * The constellation atlas: every symbol that came back in the journal, as the constellation
 * the dreamer discovered, newest first. Each card opens the constellation's own page, its story
 * and its dreams. Free for everyone, read from the local journal.
 */
export function AtlasScreen() {
  const { dreams, loaded } = useDreamsData();
  const { t, currentLang } = useTranslation();
  const { formatNumber } = useLocaleFormatting();
  const factsOf = useConstellationFacts();
  const { colors, mode } = useTheme();
  const noctalia = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);
  const ink = noctalia.accent.text;
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useContentWindow();
  const reduced = useReducedMotion();

  const index = useMemo(() => (loaded ? getSymbolIndex(dreams, currentLang) : null), [currentLang, dreams, loaded]);
  const atlas = useMemo(() => (index ? buildConstellationAtlas(index) : null), [index]);
  const count = atlas?.constellations.length ?? 0;

  const columns = columnsFor(width, fontScale);
  const contentWidth = Math.min(width, MAX_CONTENT_WIDTH) - GUTTER * 2;
  const cardWidth = Math.floor((contentWidth - GAP * (columns - 1)) / columns);
  const figureHeight = width >= TABLET_BREAKPOINT
    ? Math.max(FIGURE_HEIGHT, Math.round((cardWidth - 18) * WIDE_FIGURE_RATIO)) : FIGURE_HEIGHT;

  const rows = useMemo<AtlasRow[]>(() => {
    if (!atlas) return [];
    const result: AtlasRow[] = [];
    for (let i = 0; i < atlas.constellations.length; i += columns) {
      const cards = atlas.constellations.slice(i, i + columns);
      result.push({ kind: 'cards', key: cards.map((card) => card.symbol.linkKey).join('|'), cards });
    }
    if (atlas.formingCount > 0) result.push({ kind: 'forming', key: 'forming' });
    return result;
  }, [atlas, columns]);

  const back = useCallback(() => (router.canGoBack() ? router.back() : router.replace('/')), []);
  const capture = useCallback(() => router.push('/recording'), []);
  const openConstellation = useCallback((linkKey: string) => router.push(constellationHref(linkKey)), []);

  const renderRow: ListRenderItem<AtlasRow> = useCallback(({ item }) => {
    if (item.kind === 'forming') {
      return atlas ? (
        <View style={{ width: contentWidth, alignSelf: 'center' }}>
          <AtlasFormingBlock forming={atlas.forming} count={atlas.formingCount} t={t} formatNumber={formatNumber}
            ink={ink} onOpen={openConstellation} />
          {atlas.constellations.length === 0 ? (
            <PressableScale testID="atlas.first.capture" accessibilityRole="button" onPress={capture}
              className="mt-5 min-h-12 items-center justify-center self-center rounded-full border border-champagne-soft px-6">
              <Text className="text-body font-sans-bold text-champagne-on">{t('atlas.empty.cta')}</Text>
            </PressableScale>
          ) : null}
        </View>
      ) : null;
    }
    return (
      <View className="flex-row" style={{ width: contentWidth, alignSelf: 'center', gap: GAP, marginBottom: GAP }}>
        {item.cards.map((constellation) => {
          const { stars, discovered, sealLabels, label } = factsOf(constellation);
          return (
            <AtlasCard key={constellation.symbol.linkKey} constellation={constellation} width={cardWidth}
              figureHeight={figureHeight} label={label}
              stars={stars} discovered={discovered} sealLabels={sealLabels} ink={ink} reduced={reduced}
              onOpen={openConstellation} />
          );
        })}
      </View>
    );
  }, [atlas, capture, cardWidth, contentWidth, factsOf, figureHeight, formatNumber, ink, openConstellation, reduced, t]);

  const listHeader = (
    <View style={{ width: contentWidth, alignSelf: 'center' }} className="gap-5 pb-5 pt-2">
      {!loaded ? (
        <Text className="text-body font-sans text-ivory-muted" accessibilityLiveRegion="polite">{t('atlas.loading')}</Text>
      ) : count > 0 ? (
        <Text testID="atlas.count" className="text-body font-sans-medium text-champagne-on">
          {t(count === 1 ? 'atlas.count_one' : 'atlas.count', { count: formatNumber(count) })}
        </Text>
      ) : atlas?.formingCount ? null : (
        <View className="items-center gap-5 px-2 pb-2 pt-8" testID="atlas.empty">
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Svg width={44} height={44}><Path d={sparklePath(22, 22, 20)} fill={ink} /></Svg>
          </View>
          <Text className="max-w-[340px] text-center text-h3 leading-[26px] font-display-semibold text-ivory">
            {t('atlas.empty.body')}
          </Text>
          <PressableScale testID="atlas.empty.capture" onPress={capture} accessibilityRole="button"
            accessibilityLabel={t('atlas.empty.cta')}
            className="min-h-[50px] items-center justify-center rounded-[18px] border border-champagne-soft bg-champagne px-[22px]">
            <Text className="text-body font-sans-bold text-on-champagne">{t('atlas.empty.cta')}</Text>
          </PressableScale>
        </View>
      )}
    </View>
  );

  return (
    <View className="flex-1 bg-ink" testID={TID.Screen.Atlas}>
      <NoctaliaScreenHeader titleKey="atlas.title" contentMaxWidth={contentWidth + 48} actions={[{
        icon: 'chevron.left',
        accessibilityLabel: t('navigation.back'),
        testID: 'atlas.back',
        onPress: back,
      }]} />
      {/* A long journal holds many constellations: only the rows in view are drawn. */}
      <FlatList data={rows} keyExtractor={rowKey} renderItem={renderRow} ListHeaderComponent={listHeader}
        initialNumToRender={4} windowSize={7} testID="atlas.list"
        contentContainerStyle={{ paddingBottom: insets.bottom + 48 }} />
    </View>
  );
}

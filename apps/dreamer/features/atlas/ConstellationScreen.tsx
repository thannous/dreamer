import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useMemo } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { NoctaliaScreenHeader } from '@/apps/dreamer/core/ui/NoctaliaScreenHeader';
import { useDreamsData } from '@/apps/dreamer/features/journal/DreamsContext';
import { SymbolPage } from '@/apps/dreamer/features/journal/symbols/DreamSymbolSheet';
import { SymbolMedallion } from '@/apps/dreamer/features/journal/symbols/SymbolMedallion';
import { usePersonalSymbolConfirmation } from '@/apps/dreamer/features/journal/symbols/usePersonalSymbolConfirmation';
import { DreamPages } from '@/apps/dreamer/features/journal/ui/DreamPages';
import { getSymbolIndex, verifiedSymbolExcerpt } from '@/apps/dreamer/features/symbols/links';
import { useContentWindow } from '@/shared/design/ContentWindowContext';
import { getTabletTabLayout } from '@/shared/design/layout';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { useTheme } from '@/shared/design/ThemeContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { TID } from '@/shared/platform/testIDs';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { PressableScale } from '@/shared/ui/motion';

import { AtlasSeals, useConstellationFacts } from './AtlasFacts';
import { AtlasFigure } from './AtlasFigure';
import { ATLAS_ROUTE, constellationHref, describeConstellation, linkKeyFromParam } from './model';

const GUTTER = 20;
/** A reading column: the figure and the story keep one measure on a wide window. */
const MAX_CONTENT_WIDTH = 720;
/** On a tablet on its side, the figure and the story read side by side. */
const MAX_FACING_WIDTH = 1160;
const COLUMN_GAP = 40;
const MEDALLION = 56;
const noop = () => undefined;

/** The figure grows with the screen, within a height that leaves the name in view. */
const figureHeightFor = (width: number) => Math.round(Math.min(280, Math.max(168, width * 0.55)));

/**
 * One constellation's own page, opened from the atlas or from a companion: its figure large,
 * its name, its stars, the night it was discovered and its seals, then the symbol's whole story
 * as its sheet tells it. Read from the local journal; a symbol the journal no longer holds
 * says so and leads back to the atlas.
 */
export function ConstellationScreen() {
  const { key, star } = useLocalSearchParams<{ key?: string | string[]; star?: string }>();
  const { dreams, loaded } = useDreamsData();
  const { t, currentLang } = useTranslation();
  const { colors, mode } = useTheme();
  const ink = useMemo(() => getNoctaliaDesignTokens(colors, mode).accent.text, [colors, mode]);
  const insets = useSafeAreaInsets();
  const { width, height, fontScale } = useContentWindow();
  const reduced = useReducedMotion();
  const factsOf = useConstellationFacts();

  const index = useMemo(() => (loaded ? getSymbolIndex(dreams, currentLang) : null), [currentLang, dreams, loaded]);
  const { shown, constellation, entries, dreamIds } = useMemo(() => {
    const requested = linkKeyFromParam(key);
    // An older reading's name that has become the dreamer's own symbol leads to that symbol.
    const linkKey = requested && index ? index.aliases.get(requested) ?? requested : null;
    const symbol = linkKey && index ? index.symbols.get(linkKey) : undefined;
    const described = symbol ? describeConstellation(symbol) : null;
    const entries = symbol?.appearances.map(appearance => appearance.dream) ?? [];
    return {
      shown: described ? symbol : undefined,
      constellation: described?.kind === 'constellation' ? described.constellation : null,
      entries,
      dreamIds: entries.map(entry => entry.id),
    };
  }, [index, key]);

  // Opening the dreamer's own symbol makes it theirs, here as in its sheet.
  usePersonalSymbolConfirmation(shown, null, shown !== undefined);

  const facing = shown !== undefined && width > height && getTabletTabLayout(width, height, fontScale).twoColumns;
  const contentWidth = Math.max(0, Math.min(width, facing ? MAX_FACING_WIDTH : MAX_CONTENT_WIDTH) - GUTTER * 2);
  const figureWidth = facing ? (contentWidth - COLUMN_GAP) / 2 : contentWidth;
  const back = useCallback(() => (router.canGoBack() ? router.back() : router.replace(ATLAS_ROUTE)), []);
  const toAtlas = useCallback(() => router.dismissTo(ATLAS_ROUTE), []);
  const openConstellation = useCallback((next: string) => router.push(constellationHref(next)), []);
  const dictionaryId = shown?.symbolId;
  const openDictionary = useCallback(() => {
    if (dictionaryId) router.push({ pathname: '/symbol-detail/[id]', params: { id: dictionaryId } });
  }, [dictionaryId]);

  let body: React.ReactNode;
  if (!loaded) {
    body = (
      <Text testID="constellation.loading" accessibilityLiveRegion="polite" className="pt-6 text-body font-sans text-ivory-muted">
        {t('atlas.loading')}
      </Text>
    );
  } else if (!shown || !index) {
    body = (
      <View testID="constellation.missing" className="items-center gap-5 px-2 pt-10">
        <Text accessibilityRole="header" className="max-w-[340px] text-center text-h3 leading-[26px] font-display-semibold text-ivory">
          {t('atlas.constellation.missing')}
        </Text>
        <PressableScale testID="constellation.missing.atlas" onPress={toAtlas} accessibilityRole="button"
          accessibilityLabel={t('atlas.constellation.back')}
          className="min-h-[50px] items-center justify-center rounded-[18px] border border-champagne-soft bg-champagne px-[22px]">
          <Text className="text-body font-sans-bold text-on-champagne">{t('atlas.constellation.back')}</Text>
        </PressableScale>
      </View>
    );
  } else {
    const facts = constellation ? factsOf(constellation) : null;
    body = (
      <>
        <View testID="constellation.hero" className={facing ? 'min-w-0 flex-1 gap-4' : 'gap-4'}>
          <View className="flex-row items-center gap-3">
            <SymbolMedallion symbol={shown} size={MEDALLION} />
            <Text testID="constellation.name" accessibilityRole="header"
              className="min-w-0 flex-1 text-h2 font-display-semibold text-ivory">
              {shown.name}
            </Text>
          </View>
          <View className="gap-2">
            {constellation ? (
              <Text className="text-center font-sans text-body-sm text-ivory-muted">{t('atlas.explore')}</Text>
            ) : null}
            <DreamPages key={shown.linkKey} id="atlas.dreams" dreams={entries} initialKey={star}
              excerpt={index => verifiedSymbolExcerpt(shown.appearances[index])}
              figure={(selected, onSelect) => (
                <AtlasFigure linkKey={shown.linkKey} dreamIds={dreamIds} width={figureWidth - 2}
                  height={constellation ? figureHeightFor(figureWidth) : 100} engaged={false} reduced={reduced}
                  selected={selected} onSelect={onSelect} />
              )} />
          </View>
          {facts && constellation ? (
            <View className="gap-3">
              <View className="gap-0.5">
                <Text testID="constellation.stars" className="text-body font-sans-bold text-champagne-on">{facts.stars}</Text>
                <Text testID="constellation.discovered" className="text-body-sm font-sans text-ivory-muted">{facts.discovered}</Text>
              </View>
              <AtlasSeals seals={constellation.seals} labels={facts.sealLabels} ink={ink} />
            </View>
          ) : (
            <Text testID="constellation.forming" className="text-body-sm font-sans text-ivory-muted">{t('atlas.forming.entry')}</Text>
          )}
          {dictionaryId ? (
            <PressableScale testID="constellation.dictionary" onPress={openDictionary} accessibilityRole="link"
              accessibilityLabel={t('journal.symbols.guide.read_more')}
              className="min-h-11 flex-row items-center gap-2 self-start rounded-full border border-champagne-soft px-5">
              <Text className="font-sans-bold text-[15px] text-champagne-on">{t('journal.symbols.guide.read_more')}</Text>
              <IconSymbol name="arrow.right" size={14} color={ink} />
            </PressableScale>
          ) : null}
        </View>
        {/* Keyed: another constellation is another story, told from its start. */}
        <View className={facing ? 'min-w-0 flex-1' : undefined}>
          <SymbolPage key={shown.linkKey} symbol={shown} index={index} dream={null} born={false} language={currentLang}
            onSelect={openConstellation} onClose={noop} face={false} />
        </View>
      </>
    );
  }

  return (
    <View className="flex-1 bg-ink" testID={TID.Screen.Constellation}>
      <NoctaliaScreenHeader titleKey="atlas.title" contentMaxWidth={contentWidth + 48} actions={[{
        icon: 'chevron.left',
        accessibilityLabel: t('navigation.back'),
        testID: 'constellation.back',
        onPress: back,
      }]} />
      <ScrollView testID="constellation.scroll" contentContainerStyle={{ paddingBottom: insets.bottom + 48 }}>
        <View style={{ width: contentWidth, alignSelf: 'center' }} className={facing ? 'flex-row items-start gap-10 pt-2' : 'gap-8 pt-2'}>
          {body}
        </View>
      </ScrollView>
    </View>
  );
}

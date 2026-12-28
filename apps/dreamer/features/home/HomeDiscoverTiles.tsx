import { Image, type ImageSource } from 'expo-image';
import { router } from 'expo-router';
import React, { memo, useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { DISCOVER_GUTTER, DISCOVER_TILE_ASPECT, DISCOVER_TILE_GAP, getDiscoverTiles } from '@/apps/dreamer/features/home/discoverTiles';
import { badgeNewCardsText } from '@/apps/dreamer/features/badges/copy';
import { CollectionFan, COLLECTION_ROUTE } from '@/apps/dreamer/features/badges/CollectionEntry';
import { PressableScale } from '@/shared/ui/motion';
import { getDreamerArtwork } from '@/shared/design/dreamerArtwork';
import { journalAppearance } from '@/apps/dreamer/features/journal/ui/journalAppearance';
import { JournalPaintingEdge } from '@/apps/dreamer/features/journal/ui/JournalPaintingEdge';
import { getSymbolIllustration } from '@/apps/dreamer/features/symbols/illustrations';
import { useTheme } from '@/shared/design/ThemeContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { getDreamGuideCopy } from '@/apps/dreamer/features/guides/copy';
import type { DreamGuideLanguage } from '@/apps/dreamer/features/guides/types';
import type { RitualId } from '@/apps/dreamer/features/ritual/rituals';
import { getSleepSoundCopy } from '@/shared/sleep-sounds/copy';
import type { SymbolLanguage } from '@/apps/dreamer/features/symbols/types';
import { useBadgeSummary } from '@/apps/dreamer/features/badges/useBadgeSummary';
import { useLocaleFormatting } from '@/apps/dreamer/core/hooks/useLocaleFormatting';
import { TID } from '@/shared/platform/testIDs';
import { getSymbolById } from '@/apps/dreamer/features/symbols/dictionary';

const IMAGE_FILL = { position: 'absolute', inset: 0, width: '100%', height: '100%' } as const;
const DAY_MS = 24 * 60 * 60 * 1000;

// Dedicated portrait paintings keep each door recognizable across themes:
// an amber lantern, a teal waterfall and a violet dream book.
const DISCOVER_ARTWORK = {
  ritual: require('@/assets/images/dreamer/discover/ritual-v2.webp'),
  sleep: require('@/assets/images/dreamer/discover/sleep-v2.webp'),
  guides: require('@/assets/images/dreamer/discover/guides-v2.webp'),
} as const;

// Gentle symbols most dreamers share: Today greets a sleepy reader, never with a nightmare.
const DAILY_SYMBOLS = [
  'moon', 'stars', 'sky', 'light', 'clouds', 'rainbow', 'sun', 'water', 'ocean', 'river', 'lake',
  'waterfall', 'forest', 'tree', 'mountain', 'snow', 'rose', 'flowers', 'wind', 'waves', 'bird',
  'butterfly', 'owl', 'whale', 'dolphin', 'deer', 'fox', 'cat', 'turtle', 'elephant', 'horse',
  'unicorn', 'fish', 'key', 'door', 'mirror', 'book', 'letter', 'candle', 'clock', 'window', 'boat',
  'train', 'gift', 'bridge', 'stairs', 'garden', 'island', 'lighthouse', 'library', 'path', 'beach',
  'castle', 'house',
].filter((id) => getSymbolById(id) && getSymbolIllustration(id, 'poster'));

/** The same symbol all day long, another tomorrow; a prime stride visits every one before any returns. */
function getDailySymbolId(now: number): string | undefined {
  const date = new Date(now);
  const day = Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS);
  return DAILY_SYMBOLS[(day * 97) % DAILY_SYMBOLS.length];
}

type Tile = {
  key: string;
  art: ImageSource | number | undefined;
  /** Drawn in place of a painting. */
  scene?: React.ReactNode;
  eyebrow?: string;
  title: string;
  onPress: () => void;
  testID: string;
};

type Props = {
  now: number;
  selectedRitualId: RitualId;
  sleepSoundsAvailable: boolean;
  /** On a tablet, the page's width between its margins. */
  rowWidth?: number;
};

/** Painted doors to the app's resources, led by a symbol of the day from the dictionary. */
export const HomeDiscoverTiles = memo(function HomeDiscoverTiles({ now, selectedRitualId, sleepSoundsAvailable, rowWidth }: Props) {
  const { mode, ambience } = useTheme();
  const ink = journalAppearance(mode, ambience);
  const [unavailableSymbol, setUnavailableSymbol] = useState<string>();
  const { t, currentLang } = useTranslation();
  const language = currentLang ?? 'en';
  const artMode = mode === 'light' ? 'light' : 'dark';
  const symbolId = getDailySymbolId(now);
  const symbol = symbolId ? getSymbolById(symbolId) : undefined;
  const guideCopy = useMemo(() => getDreamGuideCopy(language as DreamGuideLanguage), [language]);
  const sleepCopy = useMemo(() => getSleepSoundCopy(language), [language]);
  const { formatNumber } = useLocaleFormatting();
  const badges = useBadgeSummary();

  const doors: Tile[] = [
    ...(symbolId && symbol ? [{
      key: 'symbol',
      art: unavailableSymbol === symbolId
        ? getDreamerArtwork('symbols', 'dark') : getSymbolIllustration(symbolId, 'poster'),
      eyebrow: t('home.discover.symbol_of_day'),
      title: symbol.names[language as SymbolLanguage] ?? symbol.names.en,
      onPress: () => router.push({ pathname: '/symbol-detail/[id]', params: { id: symbolId } }),
      testID: TID.Button.HomeDailySymbol,
    }] : []),
    {
      key: 'ritual',
      art: DISCOVER_ARTWORK.ritual,
      title: t('inspiration.ritual.title'),
      onPress: () => router.push(`/ritual/${selectedRitualId}` as any),
      testID: TID.Button.HomeResourcesRitual,
    },
    ...(sleepSoundsAvailable ? [{
      key: 'sleep',
      art: DISCOVER_ARTWORK.sleep,
      title: sleepCopy.screenTitle,
      onPress: () => router.push('/sleep-sounds' as any),
      testID: TID.Button.HomeSleepSounds,
    }] : []),
    {
      key: 'guides',
      art: DISCOVER_ARTWORK.guides,
      title: guideCopy.screenTitle,
      onPress: () => router.push('/dream-guides' as any),
      testID: TID.Button.HomeResourcesGuides,
    },
    {
      key: 'symbols',
      art: getDreamerArtwork('symbols', artMode),
      title: t('symbols.home_card_title'),
      onPress: () => router.push('/symbol-dictionary' as any),
      testID: TID.Button.HomeResourcesSymbols,
    },
    {
      key: 'collection',
      art: undefined,
      scene: <View className="absolute inset-x-0 top-3 items-center"><CollectionFan width={112} /></View>,
      // A card waiting to be turned over is said first.
      eyebrow: badges.unrevealedCards > 0 ? badgeNewCardsText(t, badges.unrevealedCards, formatNumber) : undefined,
      title: t('badges.title'),
      onPress: () => router.push(COLLECTION_ROUTE),
      testID: 'btn.home.collection',
    },
  ];
  // A card waiting to be turned over moves the collection beside the symbol of the day.
  const collectionDoor = doors[doors.length - 1];
  const tiles = badges.unrevealedCards > 0
    ? [...doors.slice(0, 1), collectionDoor, ...doors.slice(1, -1)]
    : doors;
  const { width: tileWidth, scrolls } = getDiscoverTiles(rowWidth, tiles.length);

  return (
    <View testID={TID.Component.HomeResources} accessibilityRole="summary"
      accessibilityLabel={t('home.today.resources')} className="gap-3">
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.4} style={{ color: ink.accent }}
        className="text-center font-sans-medium text-[12px] uppercase leading-[18px] tracking-[2.3px]">
        {t('home.today.resources')}
      </Text>
      {/* The row runs to the screen's edges, so the next painting peeks out as a cue to scroll. */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-6" scrollEnabled={scrolls}
        contentContainerStyle={{
          gap: DISCOVER_TILE_GAP, paddingHorizontal: DISCOVER_GUTTER,
          flexGrow: 1, justifyContent: scrolls ? 'flex-start' : 'center',
        }}>
        {tiles.map((tile) => (
          <PressableScale key={tile.key} onPress={tile.onPress} accessibilityRole="button"
            accessibilityLabel={tile.eyebrow ? `${tile.eyebrow}, ${tile.title}` : tile.title}
            testID={tile.testID} style={{ width: tileWidth }}>
            <View className="items-center overflow-hidden"
              style={{ height: Math.round(tileWidth / DISCOVER_TILE_ASPECT), borderRadius: ink.light ? 0 : 20 }}>
              {tile.art ? (
                <Image source={tile.art} contentFit="cover" cachePolicy="memory-disk" style={IMAGE_FILL}
                  onError={tile.key === 'symbol' && unavailableSymbol !== symbolId
                    ? () => setUnavailableSymbol(symbolId) : undefined} />
              ) : tile.scene ?? null}
              {tile.art ? <JournalPaintingEdge paper={ink.paper} wash={ink.light} bottom={54} /> : null}
            </View>
            <View className="items-center gap-1 px-1 pt-1">
              {tile.eyebrow ? <Text maxFontSizeMultiplier={1.3} style={{ color: ink.accent }}
                className="text-center font-sans-medium text-overline uppercase tracking-[0.8px]">
                {tile.eyebrow}
              </Text> : null}
              <Text numberOfLines={3} maxFontSizeMultiplier={1.3} style={{ color: ink.title }}
                className="text-center font-display text-[19px] leading-[23px]">
                {tile.title}
              </Text>
            </View>
          </PressableScale>
        ))}
      </ScrollView>
    </View>
  );
});

import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated from 'react-native-reanimated';

import { EmptyIllustration } from '@/components/atmosphere/EmptyIllustration';
import { SessionCard } from '@/components/session/SessionCard';
import { StudioEntry } from '@/components/studio/StudioEntry';
import { isGuidedSession } from '@/content/narration';
import { SESSIONS, STORIES } from '@/content/sessions';
import { ArtworkGlassPanel, Chip, IconSymbol, Rule, Text, TextField } from '@/components/ui';
import { WorldScene } from '@/components/worlds/WorldScene';
import { getCategoryArtwork } from '@/constants/catalogArtwork';
import { Atmosphere, Themes, type ThemeMode } from '@/constants/theme';
import { CATEGORIES } from '@/content/categories';
import { useTranslation } from '@/context/LanguageContext';
import { DrawerButtonClearance, useTabBarInset } from '@/hooks/useTabBarInset';
import { TID } from '@/lib/testIDs';
import { usePressMotion } from '@/hooks/usePressMotion';
import type { TranslationKey } from '@/lib/i18n';
import { searchSessions, searchText, sessionQuery } from '@/lib/library';
import { DAILY_INTENTIONS, type Category, type DailyIntention } from '@/lib/types';
import { useCompactLayout } from '@/hooks/useCompactLayout';
import { useWorld } from '@/context/WorldContext';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

function CategoryTile({
  category,
  fullWidth,
  appearance,
}: {
  category: Category;
  fullWidth: boolean;
  appearance: ThemeMode;
}) {
  const router = useRouter();
  const { t } = useTranslation();
  const { style, handlePressIn, handlePressOut } = usePressMotion({ surface: 'card' });
  const { width, fontScale } = useWindowDimensions();
  const horizontal = fullWidth && width / fontScale >= 280;

  return (
    <AnimatedPressable
      testID={category.slug === 'dream-prep' ? TID.Option.CategoryDreamPrep : undefined}
      accessibilityRole="button"
      accessibilityLabel={t(`category.${category.slug}.name` as TranslationKey)}
      accessibilityHint={t(`category.${category.slug}.tagline` as TranslationKey)}
      onPress={() => router.push(`/category/${category.slug}`)}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={style}
      className={fullWidth ? 'w-full rounded-xl' : 'w-[48%] rounded-xl'}>
      <ArtworkGlassPanel
        appearance={appearance}
        contentStyle={horizontal ? styles.wideCategory : styles.category}
        testID={`search.category-glass.${category.slug}`}>
        <Image
          accessible={false}
          source={getCategoryArtwork(category.slug, appearance)}
          contentFit="cover"
          style={horizontal ? styles.thumbnail : styles.landscape}
          testID={`search.category-glass.${category.slug}.artwork`}
        />
        <Text
          variant="body"
          className={horizontal ? 'flex-1 px-3 py-2' : 'px-3 py-2'}
          testID={`search.category-title.${category.slug}`}>
          {t(`category.${category.slug}.name` as TranslationKey)}
        </Text>
        {horizontal ? <IconSymbol name="chevron.right" size={18} color={Themes[appearance].textPrimary} /> : null}
      </ArtworkGlassPanel>
    </AnimatedPressable>
  );
}

export default function SearchTab() {
  const tabBarInset = useTabBarInset();
  const { t } = useTranslation();
  const [guidedOnly, setGuidedOnly] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedMinutes, setSelectedMinutes] = useState<DailyIntention | null>(null);
  const { width, fontScale } = useWindowDimensions();
  const compact = useCompactLayout();
  const { world } = useWorld();
  const worldColors = Themes[world.appearance];

  const parsed = sessionQuery(query);
  const activeMinutes = parsed.minutes ?? selectedMinutes;
  const keyword = searchText(parsed.text);
  const isFiltered = guidedOnly || keyword.length > 0 || activeMinutes !== null;
  const results = useMemo(() => {
    const catalogue = guidedOnly ? SESSIONS.filter(session => isGuidedSession(session.id)) : SESSIONS;
    const matches = searchSessions(query, key => t(key as TranslationKey), catalogue, selectedMinutes);
    if (!keyword || guidedOnly) return matches;
    const stories = STORIES.filter(story => (!activeMinutes || activeMinutes * 60 === story.durationSec) &&
      [t('studio.stories'), t(`session.${story.id}.title` as TranslationKey)].some(value =>
        searchText(value).includes(keyword)));
    return [...stories, ...matches];
  }, [activeMinutes, guidedOnly, keyword, query, selectedMinutes, t]);
  const categories = guidedOnly || activeMinutes !== null ? [] : CATEGORIES.filter(category =>
    searchText(t(`category.${category.slug}.name` as TranslationKey)).includes(keyword));
  const singleColumn = width / fontScale < 360 || categories.length === 1;
  const wrapDurations = width / fontScale < 300;
  const clear = () => {
    setGuidedOnly(false);
    setQuery('');
    setSelectedMinutes(null);
  };

  // Zero and one are their own words in most languages — "0 séances" is wrong
  // in French, and "Aucune séance" reads better than a digit anyway.
  const countLabel =
    results.length === 0
      ? t('search.results.zero')
      : results.length === 1
        ? t('search.results.one')
        : t('search.results', { count: results.length });

  return (
    <WorldScene
      world={world}
      artwork="journey"
      edges={['top']}
      scrimStrength={1.12}>
      <ScrollView
        testID={TID.Screen.Search}
        contentContainerClassName={compact ? 'gap-4 px-4 pt-3' : 'gap-6 px-gutter pt-4'}
        contentContainerStyle={{ paddingBottom: tabBarInset }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <View testID="search.title-row" className="gap-3" style={{ paddingRight: DrawerButtonClearance }}>
          <Text variant={compact || fontScale >= 1.5 ? 'h2' : 'h1'}>{t('search.title')}</Text>
          <Rule className="self-start" />
        </View>

        <View className="gap-2">
          <View className="flex-row items-center gap-2">
            <TextField
              className="flex-1"
              label={t('search.title')}
              hideLabel
              icon="magnifyingglass"
              appearance={world.appearance}
              value={query}
              onChangeText={text => {
                if (sessionQuery(text).minutes !== null) setSelectedMinutes(null);
                setQuery(text);
              }}
              placeholder={t('search.placeholder')}
              autoCapitalize="none"
              returnKeyType="search"
            />
            {isFiltered ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('search.reset')}
                testID="btn.search.clear"
                className="h-12 w-12 items-center justify-center rounded-full bg-ink-raised active:opacity-70"
                onPress={clear}>
                <IconSymbol name="xmark" size={18} color={worldColors.textPrimary} />
              </Pressable>
            ) : null}
          </View>
          <View className="flex-row flex-wrap justify-between gap-y-1 rounded-3xl bg-ink-raised p-1">
            {DAILY_INTENTIONS.map(minutes => {
              const selected = minutes === activeMinutes;
              const duration = t('common.minutes', { count: minutes });
              return (
                <Pressable
                  key={minutes}
                  accessibilityRole="button"
                  accessibilityLabel={duration}
                  accessibilityState={{ selected }}
                  testID={`btn.search.duration.${minutes}`}
                  className={`min-h-12 items-center justify-center rounded-full py-2 active:opacity-70 ${wrapDurations ? 'w-[49%]' : 'w-[24%]'} ${selected ? 'bg-champagne' : ''}`}
                  onPress={() => {
                    if (parsed.minutes !== null) setQuery(parsed.text);
                    setSelectedMinutes(selected ? null : minutes);
                  }}>
                  <Text variant="label" tone={selected ? 'onAccent' : 'default'}>{duration}</Text>
                </Pressable>
              );
            })}
          </View>
          <View className="self-start pt-1">
            <Chip testID="btn.search.guided" label={t('studio.guides')} selected={guidedOnly}
              onPress={() => setGuidedOnly(value => !value)} />
          </View>
        </View>

        {categories.length > 0 ? (
          <View className={compact ? 'gap-2' : 'gap-3'}>
            {!isFiltered ? <Text variant="h2">{t('search.categories')}</Text> : null}
            <View className={`flex-row flex-wrap justify-between ${compact ? 'gap-2' : 'gap-3'}`}>
              {categories.map((category) => (
                <CategoryTile
                  key={category.slug}
                  category={category}
                  fullWidth={singleColumn}
                  appearance={world.appearance}
                />
              ))}
            </View>
          </View>
        ) : null}

        {!isFiltered ? <StudioEntry origin="search" /> : null}
        <View className="gap-3">
          {results.length > 0 ? (
            <Text variant="h2">{isFiltered ? countLabel : t('search.all')}</Text>
          ) : null}

          {results.length === 0 ? (
            <ArtworkGlassPanel
              appearance={world.appearance}
              contentStyle={styles.emptyState}
              testID="search.empty-glass">
              <EmptyIllustration
                name="search"
                lineColor={worldColors.accentText}
                dustColor={Atmosphere[world.appearance].star}
              />
              <Text variant="h3" className="text-center">{countLabel}</Text>
            </ArtworkGlassPanel>
          ) : (
            results.map((session) => (
              <SessionCard
                key={session.id}
                session={session}
                appearance={world.appearance}
                testID={
                  session.id === 'sleep-descent' ? TID.Option.SearchSleepDescent : undefined
                }
              />
            ))
          )}
        </View>
      </ScrollView>
    </WorldScene>
  );
}

const styles = StyleSheet.create({
  wideCategory: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 72,
    paddingRight: 12,
  },
  category: {
    flexGrow: 1,
  },
  thumbnail: { width: 84, alignSelf: 'stretch' },
  landscape: { width: '100%', height: 68 },
  emptyState: {
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 32,
  },
});

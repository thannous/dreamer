import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';

import { EmptyIllustration } from '@/components/atmosphere/EmptyIllustration';
import { PaintedPage } from '@/components/page';
import { SessionCard } from '@/components/session/SessionCard';
import { StudioEntry } from '@/components/studio/StudioEntry';
import { isGuidedSession } from '@/content/narration';
import { SESSIONS, STORIES } from '@/content/sessions';
import { Chip, RoundButton, Text, TextField } from '@/components/ui';
import { Atmosphere, Themes } from '@/constants/theme';
import { CATEGORIES } from '@/content/categories';
import { useTranslation } from '@/context/LanguageContext';
import { useTabBarInset } from '@/hooks/useTabBarInset';
import { TID } from '@/lib/testIDs';
import type { TranslationKey } from '@/lib/i18n';
import { searchSessions, searchText, sessionQuery } from '@/lib/library';
import { DAILY_INTENTIONS, type CategorySlug, type DailyIntention } from '@/lib/types';
import { useWorld } from '@/context/WorldContext';

const SEARCH_SCROLL = { keyboardShouldPersistTaps: 'handled' } as const;

/** Underlined words, as the journal switches its views. They wrap with enlarged text. */
function CategoryTabs({ selected, onSelect }: {
  selected: CategorySlug | null;
  onSelect: (slug: CategorySlug | null) => void;
}) {
  const { t } = useTranslation();
  const { fontScale } = useWindowDimensions();
  const tabs = [null, ...CATEGORIES.map(({ slug }) => slug)].map((slug) => {
    const current = slug === selected;
    const name = slug ? t(`category.${slug}.name` as TranslationKey) : t('search.filter.all');
    return (
      <Pressable key={slug ?? 'all'} accessibilityRole="button" accessibilityLabel={name}
        accessibilityState={{ selected: current }}
        accessibilityHint={slug ? t(`category.${slug}.tagline` as TranslationKey) : undefined}
        testID={slug === 'dream-prep' ? TID.Option.CategoryDreamPrep : `option.category.${slug ?? 'all'}`}
        className={`min-h-12 justify-center border-b-2 px-1 active:opacity-70 ${current ? 'border-champagne' : 'border-transparent'}`}
        onPress={() => onSelect(slug)}>
        <Text variant="label" tone={current ? 'default' : 'muted'}>
          {name}
        </Text>
      </Pressable>
    );
  });
  return fontScale >= 1.3 ? (
    <View className="flex-row flex-wrap gap-x-5 border-b border-hairline">{tabs}</View>
  ) : (
    <View className="-mx-gutter border-b border-hairline">
      <ScrollView horizontal nestedScrollEnabled keyboardShouldPersistTaps="handled"
        showsHorizontalScrollIndicator={false} contentContainerClassName="gap-5 px-gutter">
        {tabs}
      </ScrollView>
    </View>
  );
}

export default function SearchTab() {
  const tabBarInset = useTabBarInset();
  const { t } = useTranslation();
  const [guidedOnly, setGuidedOnly] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedMinutes, setSelectedMinutes] = useState<DailyIntention | null>(null);
  const [category, setCategory] = useState<CategorySlug | null>(null);
  const { world } = useWorld();

  const parsed = sessionQuery(query);
  const activeMinutes = parsed.minutes ?? selectedMinutes;
  const keyword = searchText(parsed.text);
  const isFiltered = category !== null || guidedOnly || keyword.length > 0 || activeMinutes !== null;
  const results = useMemo(() => {
    const catalogue = SESSIONS.filter(session => (!guidedOnly || isGuidedSession(session.id))
      && (!category || session.categorySlug === category));
    const matches = searchSessions(query, key => t(key as TranslationKey), catalogue, selectedMinutes);
    if (!keyword || guidedOnly || category) return matches;
    const stories = STORIES.filter(story => (!activeMinutes || activeMinutes * 60 === story.durationSec) &&
      [t('studio.stories'), t(`session.${story.id}.title` as TranslationKey)].some(value =>
        searchText(value).includes(keyword)));
    return [...stories, ...matches];
  }, [activeMinutes, category, guidedOnly, keyword, query, selectedMinutes, t]);
  const clear = () => {
    setGuidedOnly(false);
    setQuery('');
    setSelectedMinutes(null);
    setCategory(null);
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
    <PaintedPage back={false} world={world} title={t('search.title')} testID={TID.Screen.Search}
      bottomInset={tabBarInset} contentClassName="gap-4" scrollProps={SEARCH_SCROLL}>
      <View className="gap-1">
        <View className="flex-row items-center gap-2">
          <TextField
            className="flex-1"
            label={t('search.title')}
            hideLabel
            icon="magnifyingglass"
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
            <RoundButton icon="xmark" accessibilityLabel={t('search.reset')} testID="btn.search.clear"
              onPress={clear} />
          ) : null}
        </View>
        <CategoryTabs selected={category} onSelect={setCategory} />
      </View>

      <View className="flex-row flex-wrap gap-2">
        {DAILY_INTENTIONS.map(minutes => {
          const selected = minutes === activeMinutes;
          return (
            <Chip key={minutes} className="min-h-10" selected={selected}
              label={t('common.minutes', { count: minutes })}
              testID={`btn.search.duration.${minutes}`}
              onPress={() => {
                if (parsed.minutes !== null) setQuery(parsed.text);
                setSelectedMinutes(selected ? null : minutes);
              }} />
          );
        })}
        <Chip className="min-h-10" testID="btn.search.guided" label={t('studio.guides')} selected={guidedOnly}
          onPress={() => setGuidedOnly(value => !value)} />
      </View>

      {results.length === 0 ? (
        <View className="items-center gap-3 py-8" testID="search.empty">
          <EmptyIllustration
            name="search"
            lineColor={Themes[world.appearance].accentText}
            dustColor={Atmosphere[world.appearance].star}
          />
          <Text variant="h2" className="text-center" accessibilityLiveRegion="polite">{countLabel}</Text>
        </View>
      ) : (
        <View>
          {isFiltered ? (
            <Text variant="caption" accessibilityLiveRegion="polite" testID="search.count">{countLabel}</Text>
          ) : null}
          {results.map((session) => (
            <SessionCard
              key={session.id}
              session={session}
              appearance={world.appearance}
              testID={
                session.id === 'sleep-descent' ? TID.Option.SearchSleepDescent : undefined
              }
            />
          ))}
          {isFiltered ? null : <StudioEntry />}
        </View>
      )}
    </PaintedPage>
  );
}

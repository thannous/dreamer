import { PressableScale } from '@/shared/ui/motion';
import { journalAppearance } from './journalAppearance';
import { useTheme } from '@/shared/design/ThemeContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import React, { memo, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { ScrollView, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { IconSymbol } from '@/shared/ui/icon-symbol';

type FilterItemId =
  | 'all'
  | 'favorites'
  | 'to_deepen'
  | 'theme'
  | 'type'
  | 'date'
  | 'remembered'
  | 'recurring'
  | 'search'
  | 'sort'
  | 'unanalyzed'
  | 'analyzed'
  | 'explored'
  | 'symbol'
  | 'more';

export type FilterBarItem = {
  id: FilterItemId;
  active: boolean;
  onPress: () => void;
  label?: string;
  accessibilityLabel?: string;
  testID?: string;
};

interface FilterBarProps {
  items: FilterBarItem[];
  onClear: () => void;
  clearTestID?: string;
}

function CategoryIcon({ size = 16, color = '#FFFFFF' }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 2l-5.5 9h11L12 2zm0 3.84L13.93 9h-3.87L12 5.84zM17.5 13c-2.49 0-4.5 2.01-4.5 4.5s2.01 4.5 4.5 4.5 4.5-2.01 4.5-4.5-2.01-4.5-4.5-4.5zm0 7c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5zM3 21.5h8v-8H3v8zm2-6h4v4H5v-4z"
        fill={color}
      />
    </Svg>
  );
}

function AllIcon({ size = 16, color = '#FFFFFF' }) {
  return <IconSymbol name="rectangle.stack.fill" size={size} color={color} />;
}

function ToDeepenIcon({ size = 16, color = '#FFFFFF' }) {
  return <IconSymbol name="sparkles" size={size} color={color} />;
}

function AnalyzedIcon({ size = 16, color = '#FFFFFF' }) {
  return <IconSymbol name="sparkles" size={size} color={color} />;
}

function ExploredIcon({ size = 16, color = '#FFFFFF' }) {
  return <IconSymbol name="bubble.left.and.bubble.right" size={size} color={color} />;
}

function MoreIcon({ size = 16, color = '#FFFFFF' }) {
  return <IconSymbol name="slider.horizontal.3" size={size} color={color} />;
}

function RecurringIcon({ size = 16, color = '#FFFFFF' }) {
  return <IconSymbol name="arrow.triangle.2.circlepath" size={size} color={color} />;
}

function SearchFilterIcon({ size = 16, color = '#FFFFFF' }) {
  return <IconSymbol name="magnifyingglass" size={size} color={color} />;
}

function SymbolIcon({ size = 16, color = '#FFFFFF' }) {
  return <IconSymbol name="star.fill" size={size} color={color} />;
}

function SortIcon({ size = 16, color = '#FFFFFF' }) {
  return <IconSymbol name="arrow.up.circle" size={size} color={color} />;
}

function FavoriteIcon({ size = 16, color = '#FFFFFF' }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 6 4 4 6.5 4c1.74 0 3.41.81 4.5 2.09C12.09 4.81 13.76 4 15.5 4 18 4 20 6 20 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
        fill={color}
      />
    </Svg>
  );
}

function CalendarIcon({ size = 16, color = '#FFFFFF' }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M19 4h-1V2h-2v2H8V2H6v2H5c-1.11 0-1.99.9-1.99 2L3 20c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 16H5V10h14v10zM9 14H7v-2h2v2zm4 0h-2v-2h2v2zm4 0h-2v-2h2v2zm-8 4H7v-2h2v2zm4 0h-2v-2h2v2zm4 0h-2v-2h2v2z"
        fill={color}
      />
    </Svg>
  );
}

function CloseIcon({ size = 16, color = '#FFFFFF' }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12 19 6.41z"
        fill={color}
      />
    </Svg>
  );
}

function ActiveCheck({ visible, color }: { visible: boolean; color: string }) {
  if (!visible) return null;
  return <IconSymbol name="checkmark" size={12} color={color} />;
}

const renderIcon = (id: FilterItemId, color: string) => {
  switch (id) {
    case 'all':
      return <AllIcon size={16} color={color} />;
    case 'theme':
      return <CategoryIcon size={16} color={color} />;
    case 'type':
      return <CategoryIcon size={16} color={color} />;
    case 'date':
      return <CalendarIcon size={16} color={color} />;
    case 'favorites':
      return <FavoriteIcon size={16} color={color} />;
    case 'to_deepen':
      return <ToDeepenIcon size={16} color={color} />;
    case 'remembered':
      return <CalendarIcon size={16} color={color} />;
    case 'recurring':
      return <RecurringIcon size={16} color={color} />;
    case 'search':
      return <SearchFilterIcon size={16} color={color} />;
    case 'sort':
      return <SortIcon size={16} color={color} />;
    case 'unanalyzed':
      return <AnalyzedIcon size={16} color={color} />;
    case 'analyzed':
      return <AnalyzedIcon size={16} color={color} />;
    case 'explored':
      return <ExploredIcon size={16} color={color} />;
    case 'symbol':
      return <SymbolIcon size={16} color={color} />;
    case 'more':
      return <MoreIcon size={16} color={color} />;
  }
};

const getAccessibilityLabel = (id: FilterItemId, t: (key: string) => string, explicitLabel?: string) => {
  if (explicitLabel) return explicitLabel;
  switch (id) {
    case 'all':
      return t('journal.filter.accessibility.all');
    case 'theme':
      return t('journal.filter.accessibility.theme');
    case 'type':
      return t('journal.filter_sheet.type_section');
    case 'date':
      return t('journal.filter.accessibility.date');
    case 'favorites':
      return t('journal.filter.accessibility.favorites');
    case 'to_deepen':
      return t('journal.filter.accessibility.to_deepen');
    case 'remembered':
      return t('journal.filter.accessibility.remembered');
    case 'recurring':
      return t('journal.filter.accessibility.recurring');
    case 'search':
      return t('journal.search_placeholder');
    case 'sort':
      return t('journal.filter_sheet.sort_section');
    case 'unanalyzed':
      return t('journal.filter_sheet.status.unanalyzed');
    case 'analyzed':
      return t('journal.filter.accessibility.analyzed');
    case 'explored':
      return t('journal.filter.accessibility.explored');
    case 'symbol':
      return t('journal.filter.accessibility.symbol');
    case 'more':
      return t('journal.filter.accessibility.more');
  }
};

const PILL_CLASSNAME =
  'min-h-[44px] min-w-[44px] flex-row shrink-0 grow-0 items-center gap-1 self-start justify-center rounded-full border-continuous px-2 py-2';

/**
 * Filter pill.
 *
 * Toggling a filter happens dozens of times a session, so it gets press feedback and
 * nothing else: the previous version bounced every pill on mount and cross-faded its
 * background on every toggle, which is animation the user pays for on every tap. Selection uses a
 * check mark on the night ground and an underline on paper.
 */
const FilterPill = memo(function FilterPill({
  id,
  active: isActive,
  onPress,
  accessibilityLabel,
  testID,
  label,
  color,
  activeFill,
  fontScale,
  labelStyle,
}: FilterBarItem & {
  color: string;
  activeFill?: string;
  fontScale: number;
  labelStyle: { fontSize: number; lineHeight: number };
}) {
  return (
    <PressableScale
      className={PILL_CLASSNAME}
      style={isActive && activeFill ? { backgroundColor: activeFill } : undefined}
      haptic="selection"
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: isActive }}
      aria-pressed={isActive}
      accessibilityLabel={accessibilityLabel}
      testID={testID}
    >
      {id !== 'all' && renderIcon(id, color)}
      {label ? (
        <Text
          key={fontScale}
          allowFontScaling={false}
          style={{ ...labelStyle, color }}
          className="web:whitespace-nowrap shrink-0 grow-0 font-sans-medium"
        >
          {label}
        </Text>
      ) : null}
      {isActive && !activeFill ? (
        <View className="absolute bottom-1 h-px w-8 items-center justify-center" style={{ backgroundColor: color }}>
          <View style={{ width: 5, height: 5, backgroundColor: color, transform: [{ rotate: '45deg' }] }} />
        </View>
      ) : <ActiveCheck visible={isActive} color={color} />}
    </PressableScale>
  );
});

export const FilterBar = memo(function FilterBar({
  items,
  onClear,
  clearTestID,
}: FilterBarProps) {
  const { mode, ambience } = useTheme();
  const { fontScale } = useWindowDimensions();
  const labelStyle = useMemo(() => {
    const scale = Math.min(1.15, Math.max(1, fontScale));
    return { fontSize: 14 * scale, lineHeight: 20 * scale };
  }, [fontScale]);
  const ink = journalAppearance(mode, ambience);
  const { t } = useTranslation();
  const scrollMetrics = useRef({ viewport: 0, content: 0, offset: 0 });
  const [canScrollRight, setCanScrollRight] = useState(false);
  const updateScrollMetrics = useCallback((next: Partial<{ viewport: number; content: number; offset: number }>) => {
    const metrics = Object.assign(scrollMetrics.current, next);
    setCanScrollRight(metrics.content > metrics.viewport + metrics.offset + 1);
  }, []);
  const hasActiveFilters = items.some((item) => item.id !== 'all' && item.active);
  const allActive = items.some((item) => item.id === 'all' && item.active);
  const scrollRef = useRef<React.ElementRef<typeof ScrollView>>(null);
  const wasAllActive = useRef(allActive);
  useLayoutEffect(() => {
    // Filters can also be cleared from the empty state or the advanced sheet.
    if (allActive && !wasAllActive.current) {
      scrollRef.current?.scrollTo({ x: 0, animated: false });
      updateScrollMetrics({ offset: 0 });
    }
    wasAllActive.current = allActive;
  }, [allActive, updateScrollMetrics]);
  const iconColor = ink.title;
  const activeIconColor = ink.light ? ink.accent : ink.paper;
  return (
    <View className="relative w-full">
    <ScrollView
      ref={scrollRef}
      horizontal
      showsHorizontalScrollIndicator={false}
      className="w-full"
      contentContainerClassName="flex-row items-center gap-1"
      testID="journal-filter-scroll"
      onLayout={({ nativeEvent: { layout } }) => updateScrollMetrics({ viewport: layout.width })}
      onContentSizeChange={(width) => updateScrollMetrics({ content: width })}
      onScroll={({ nativeEvent }) => updateScrollMetrics({
        viewport: nativeEvent.layoutMeasurement.width,
        content: nativeEvent.contentSize.width,
        offset: nativeEvent.contentOffset.x,
      })}
      scrollEventThrottle={32}
    >
        {items.map((item) => {
          const isActive = item.active;
          const color = isActive ? activeIconColor : iconColor;
          return (
            <FilterPill
              key={item.id}
              {...item}
              color={color}
              activeFill={ink.light ? undefined : ink.accent}
              fontScale={fontScale}
              labelStyle={labelStyle}
              accessibilityLabel={getAccessibilityLabel(item.id, t, item.accessibilityLabel)}
            />
          );
        })}

        {hasActiveFilters && (
          <PressableScale
            className={`${PILL_CLASSNAME} bg-ink-soft`}
            onPress={onClear}
            accessibilityRole="button"
            accessibilityLabel={t('journal.filter.accessibility.clear')}
            testID={clearTestID}
          >
            <CloseIcon size={16} color={iconColor} />
            <Text key={fontScale} allowFontScaling={false} style={labelStyle} className="shrink-0 grow-0 font-sans-medium text-[14px] leading-5 text-ivory">
              {t('journal.filter.clear')}
            </Text>
          </PressableScale>
        )}
    </ScrollView>
    {canScrollRight && (
      <LinearGradient
        testID="journal-filter-overflow"
        pointerEvents="none"
        accessible={false}
        colors={[`${ink.paper}00`, ink.paper]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={{ position: 'absolute', top: 0, bottom: 0, right: 0, width: 24 }}
      />
    )}
    </View>
  );
});

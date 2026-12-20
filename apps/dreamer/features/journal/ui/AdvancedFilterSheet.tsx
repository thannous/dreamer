import { PressableScale } from '@/shared/ui/motion';
import { BottomSheet } from '@/shared/ui/BottomSheet';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { useTheme } from '@/shared/design/ThemeContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import type { JournalAnalysisStatusFilter } from '@/apps/dreamer/features/journal/filters';
import { getDreamThemeLabel, getDreamTypeLabel } from '@/apps/dreamer/core/dream/labels';
import { TID } from '@/shared/platform/testIDs';
import type { DreamTheme, DreamType, JournalLayoutPreference } from '@/apps/dreamer/core/types';
import React, { useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { DateRangePicker } from './DateRangePicker';

/**
 * `BottomSheet` styles its content through a `style` prop, so the sheet's own padding
 * cannot be a className. Everything inside it is Uniwind.
 */
const SHEET_STYLE = { paddingHorizontal: 24, paddingTop: 24, paddingBottom: 16 } as const;

const OPTION_CLASS =
  'min-h-[40px] flex-row items-center gap-1.5 rounded-full border-continuous border-[length:hairlineWidth()] px-3.5 py-[9px]';

type AdvancedFilterSheetProps = {
  visible: boolean;
  onClose: () => void;
  maxHeight: number;
  availableThemes: DreamTheme[];
  availableDreamTypes: DreamType[];
  value: AdvancedFilters;
  onApply: (value: AdvancedFilters) => void;
};

export type AdvancedFilters = {
  selectedTheme: DreamTheme | null;
  selectedDreamType: DreamType | null;
  dateRange: { start: Date | null; end: Date | null };
  rememberedOnly: boolean;
  recurringOnly: boolean;
  analysisStatus: JournalAnalysisStatusFilter | null;
  sortOrder?: JournalSortOrder;
  layout?: JournalLayoutPreference;
};

export type JournalSortOrder = 'newest' | 'oldest';
const SORT_ORDERS: JournalSortOrder[] = ['newest', 'oldest'];
const ANALYSIS_STATUS_OPTIONS: (JournalAnalysisStatusFilter | 'all')[] = [
  'all',
  'unanalyzed',
  'analyzed',
  'explored',
];

export function AdvancedFilterSheet({
  visible,
  onClose,
  maxHeight,
  availableThemes,
  availableDreamTypes,
  value,
  onApply,
}: AdvancedFilterSheetProps) {
  const { colors, mode } = useTheme();
  const noctalia = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);
  const { t } = useTranslation();
  // Every dismissal path (including swipe and Escape) discards the whole draft.
  const [draft, setDraft] = useState<AdvancedFilters | null>(null);
  if (!visible && draft) setDraft(null);
  const filters = draft ?? value;
  const { selectedTheme, selectedDreamType, dateRange, rememberedOnly, recurringOnly, analysisStatus, sortOrder } = filters;
  const change = (patch: Partial<AdvancedFilters>) => setDraft({ ...filters, ...patch });
  const reset = () => setDraft({
    selectedTheme: null, selectedDreamType: null, dateRange: { start: null, end: null },
    rememberedOnly: false, recurringOnly: false, analysisStatus: null,
    sortOrder: value.sortOrder ? 'newest' : undefined,
    // Clearing search criteria never changes the chosen way to display the journal.
    layout: filters.layout,
  });
  const selectableDreamTypes = availableDreamTypes.filter((dreamType) => dreamType !== 'Recurring Dream');

  const renderOption = <T extends string>({
    id,
    label,
    selected,
    onPress,
    icon,
  }: {
    id: T;
    label: string;
    selected: boolean;
    onPress: (id: T) => void;
    icon?: 'arrow.up' | 'arrow.down' | 'rectangle.stack.fill' | 'list.bullet.rectangle.fill';
  }) => (
    <PressableScale
      key={id}
      className={`${OPTION_CLASS} ${selected ? 'border-champagne-soft bg-champagne' : 'border-line bg-ink-soft'}`}
      onPress={() => onPress(id)}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      aria-pressed={selected}
    >
      {icon ? <IconSymbol name={icon} size={16} color={selected ? noctalia.action.primaryText : noctalia.text.primary} /> : null}
      <Text
        className={`shrink font-sans-medium text-[14px] ${selected ? 'text-on-champagne' : 'text-ivory'}`}
      >
        {label}
      </Text>
      {selected && !icon ? (
        <IconSymbol
          name="checkmark"
          size={15}
          color={noctalia.action.primaryText}
        />
      ) : null}
    </PressableScale>
  );

  return (
    <BottomSheet
      visible={visible}
      scrollable={false}
      onClose={onClose}
      style={[SHEET_STYLE, { backgroundColor: noctalia.surface.raised, maxHeight }]}
      testID={TID.Modal.AdvancedFilters}
    >
      <View className="mb-3 flex-row items-center gap-2">
        <Text accessibilityRole="header" className="flex-1 font-sans-bold text-[20px] text-ivory">
          {t('journal.filter_sheet.title')}
        </Text>
        <PressableScale
          className="min-h-11 justify-center rounded-full px-2"
          onPress={reset}
          accessibilityRole="button"
          accessibilityLabel={t('journal.filter.accessibility.clear')}
          testID={TID.Button.AdvancedFiltersClear}
        >
          <Text className="font-sans-medium text-[14px] text-champagne-on">{t('journal.filter.clear')}</Text>
        </PressableScale>
        <PressableScale
          className="h-11 w-11 items-center justify-center rounded-full bg-ink-soft"
          accessibilityRole="button"
          accessibilityLabel={t('common.cancel')}
          onPress={onClose}
          testID="btn.advancedFilters.cancel"
        >
          <IconSymbol name="xmark" size={18} color={noctalia.text.primary} />
        </PressableScale>
      </View>

      <ScrollView
        nestedScrollEnabled
        style={{ flexShrink: 1 }}
        showsVerticalScrollIndicator={false}
        contentContainerClassName="gap-6 pb-4"
      >
        {filters.layout ? (
          <View className="gap-2">
            <Text className="font-sans-bold text-[15px] text-ivory">
              {t('settings.journal_layout.title')}
            </Text>
            <View className="flex-row flex-wrap gap-2">
              {(['cards', 'compact'] as const).map((layout) =>
                renderOption({
                  id: layout,
                  label: t(`settings.journal_layout.option.${layout}.label`),
                  icon: layout === 'cards' ? 'rectangle.stack.fill' : 'list.bullet.rectangle.fill',
                  selected: filters.layout === layout,
                  onPress: () => change({ layout }),
                })
              )}
            </View>
          </View>
        ) : null}
        <View className="gap-2">
          <Text className="font-sans-bold text-[15px] text-ivory">
            {t('journal.filter_sheet.theme_section')}
          </Text>
          {availableThemes.length > 0 ? (
            <View className="flex-row flex-wrap gap-2">
              {availableThemes.map((theme) =>
                renderOption({
                  id: theme,
                  label: getDreamThemeLabel(theme, t) ?? theme,
                  selected: selectedTheme === theme,
                  onPress: () => change({ selectedTheme: theme === selectedTheme ? null : theme }),
                })
              )}
            </View>
          ) : (
            <Text className="font-sans text-[14px] text-ivory-muted">
              {t('journal.filter_sheet.empty_themes')}
            </Text>
          )}
        </View>

        <View className="gap-2">
          <Text className="font-sans-bold text-[15px] text-ivory">
            {t('journal.filter_sheet.type_section')}
          </Text>
          {selectableDreamTypes.length > 0 ? (
            <View className="flex-row flex-wrap gap-2">
              {selectableDreamTypes.map((dreamType) =>
                renderOption({
                  id: dreamType,
                  label: getDreamTypeLabel(dreamType, t) ?? dreamType,
                  selected: selectedDreamType === dreamType,
                  onPress: () => change({ selectedDreamType: dreamType === selectedDreamType ? null : dreamType }),
                })
              )}
            </View>
          ) : (
            <Text className="font-sans text-[14px] text-ivory-muted">
              {t('journal.filter_sheet.empty_types')}
            </Text>
          )}
        </View>

        <View className="gap-2">
          <Text className="font-sans-bold text-[15px] text-ivory">
            {t('journal.filter_sheet.memory_section')}
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {renderOption({
              id: 'remembered',
              label: t('journal.filter.remembered'),
              selected: rememberedOnly,
              onPress: () => change({ rememberedOnly: !rememberedOnly }),
            })}
            {renderOption({
              id: 'recurring',
              label: t('journal.filter.recurring'),
              selected: recurringOnly,
              onPress: () => change({ recurringOnly: !recurringOnly }),
            })}
          </View>
        </View>

        <View className="gap-2">
          <Text className="font-sans-bold text-[15px] text-ivory">
            {t('journal.filter_sheet.status_section')}
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {ANALYSIS_STATUS_OPTIONS.map((status) => {
              const selected = status === 'all' ? analysisStatus == null : analysisStatus === status;
              const testID = status === 'all'
                ? TID.Button.FilterStatusAll
                : status === 'unanalyzed'
                  ? TID.Button.FilterStatusUnanalyzed
                  : status === 'analyzed'
                    ? TID.Button.FilterStatusAnalyzed
                    : TID.Button.FilterStatusExplored;
              return (
                <PressableScale
                  key={status}
                  className={`${OPTION_CLASS} ${selected ? 'border-champagne-soft bg-champagne' : 'border-line bg-ink-soft'}`}
                  onPress={() => change({ analysisStatus: status === 'all' ? null : status })}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  aria-pressed={selected}
                  testID={testID}
                >
                  <Text
                    className={`font-sans-medium text-[14px] ${selected ? 'text-on-champagne' : 'text-ivory'}`}
                  >
                    {t(`journal.filter_sheet.status.${status}`)}
                  </Text>
                </PressableScale>
              );
            })}
          </View>
        </View>

        {sortOrder ? (
          <View className="gap-2">
            <Text className="font-sans-bold text-[15px] text-ivory">
              {t('journal.filter_sheet.sort_section')}
            </Text>
            <View className="flex-row flex-wrap gap-2" testID={TID.Component.JournalSortOptions}>
              {SORT_ORDERS.map((order) =>
                renderOption({
                  id: order,
                  label: t(`journal.filter_sheet.sort.${order}`),
                  selected: sortOrder === order,
                  onPress: () => change({ sortOrder: order }),
                  icon: order === 'newest' ? 'arrow.down' : 'arrow.up',
                })
              )}
            </View>
          </View>
        ) : null}

        <DateRangePicker
          startDate={dateRange.start}
          endDate={dateRange.end}
          onRangeChange={(start, end) => change({ dateRange: { start, end } })}
        />
      </ScrollView>

      <PressableScale
        className="mt-3 min-h-[46px] items-center justify-center rounded-full border-continuous bg-champagne px-3 py-2"
        onPress={() => { onApply(filters); onClose(); }}
        accessibilityRole="button"
        testID="btn.advancedFilters.apply"
      >
        <Text className="text-center font-sans-bold text-[15px] text-on-champagne">
          {t('journal.filter_sheet.show_results')}
        </Text>
      </PressableScale>
    </BottomSheet>
  );
}

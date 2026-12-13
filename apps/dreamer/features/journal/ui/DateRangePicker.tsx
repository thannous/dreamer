import React, { useState } from 'react';
import { View, Text, Platform } from 'react-native';

import { PressableScale } from '@/shared/ui/motion';
import { DateTimePicker } from '@/shared/ui/DateTimePicker';
import { useTheme } from '@/shared/design/ThemeContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { useLocaleFormatting } from '@/apps/dreamer/core/hooks/useLocaleFormatting';

interface DateRangePickerProps {
  startDate: Date | null;
  endDate: Date | null;
  onRangeChange: (start: Date | null, end: Date | null) => void;
}

type PickerMode = 'none' | 'start' | 'end';

export function DateRangePicker({ startDate, endDate, onRangeChange }: DateRangePickerProps) {
  const [pickerMode, setPickerMode] = useState<PickerMode>('none');
  const { mode } = useTheme();
  const { t } = useTranslation();
  const { formatDate } = useLocaleFormatting();

  const quickRange = (days: number) => {
    const end = new Date();
    end.setHours(23, 59, 59, 999);
    // Include today. Step through calendar dates, even across a daylight-saving change.
    const start = new Date(end);
    start.setDate(start.getDate() - (days - 1));
    start.setHours(0, 0, 0, 0);
    return { start, end };
  };

  const handleStartDateChange = (_event: unknown, selectedDate: Date) => {
    if (Platform.OS === 'android') {
      setPickerMode('none');
    }

    // Set to start of day
    const startOfDay = new Date(selectedDate);
    startOfDay.setHours(0, 0, 0, 0);
    if (!Number.isFinite(startOfDay.getTime()) || startOfDay > new Date()) return;
    onRangeChange(startOfDay, endDate && endDate < startOfDay ? null : endDate);
  };

  const handleEndDateChange = (_event: unknown, selectedDate: Date) => {
    if (Platform.OS === 'android') {
      setPickerMode('none');
    }

    // Set to end of day
    const endOfDay = new Date(selectedDate);
    endOfDay.setHours(23, 59, 59, 999);
    // A manually typed web date can bypass the picker's native min/max.
    const today = new Date();
    today.setHours(23, 59, 59, 999);
    if (!Number.isFinite(endOfDay.getTime()) || endOfDay > today || (startDate && endOfDay < startDate)) return;
    onRangeChange(startDate, endOfDay);
  };

  const formatPickerDate = (date: Date | null) => {
    if (!date) return t('journal.date_picker.not_set');
    return formatDate(date, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  return (
    <View className="gap-2">
      <Text className="font-sans-bold text-[15px] text-ivory">
        {t('journal.filter.date')}
      </Text>
      <View className="mb-2 flex-row flex-wrap gap-2">
        {([1, 7, 30] as const).map(days => {
          const { start, end } = quickRange(days);
          const selected = startDate?.getTime() === start.getTime() && endDate?.getTime() === end.getTime();
          return (
            <PressableScale
              key={days}
              className={`min-h-11 justify-center rounded-full px-3 py-2 ${selected ? 'bg-champagne' : 'bg-ink-soft'}`}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              aria-pressed={selected}
              onPress={() => {
                setPickerMode('none');
                if (selected) onRangeChange(null, null);
                else onRangeChange(start, end);
              }}
            >
              <Text className={`font-sans-medium text-[14px] ${selected ? 'text-on-champagne' : 'text-ivory'}`}>
                {t(days === 1 ? 'journal.date_picker.quick.today' : `journal.date_picker.quick.last${days}`)}
              </Text>
            </PressableScale>
          );
        })}
      </View>
      <View>
        {/* Start Date */}
        <View className="mb-2 flex-row items-center">
          <Text className="w-[60px] font-sans text-[16px] text-ivory-muted">
            {t('journal.date_picker.from')}
          </Text>
          <PressableScale
            testID="journal-date-range-start-button"
            className="flex-1 rounded-sm bg-ink-soft px-4 py-3"
            onPress={() => setPickerMode(pickerMode === 'start' ? 'none' : 'start')}
          >
            <Text className="font-sans-medium text-[16px] text-ivory">{formatPickerDate(startDate)}</Text>
          </PressableScale>
        </View>

        {/* End Date */}
        <View className="mb-2 flex-row items-center">
          <Text className="w-[60px] font-sans text-[16px] text-ivory-muted">
            {t('journal.date_picker.to')}
          </Text>
          <PressableScale
            testID="journal-date-range-end-button"
            className="flex-1 rounded-sm bg-ink-soft px-4 py-3"
            onPress={() => setPickerMode(pickerMode === 'end' ? 'none' : 'end')}
          >
            <Text className="font-sans-medium text-[16px] text-ivory">{formatPickerDate(endDate)}</Text>
          </PressableScale>
        </View>
      </View>

      {/* Date Pickers */}
      {pickerMode === 'start' && (
        <DateTimePicker
          value={startDate || new Date()}
          mode="date"
          display={Platform.OS === 'ios' ? 'spinner' : 'default'}
          onValueChange={handleStartDateChange}
          onDismiss={() => setPickerMode('none')}
          maximumDate={new Date()}
          themeVariant={mode}
          testID="journal-date-range-start-input"
        />
      )}

      {pickerMode === 'end' && (
        <DateTimePicker
          value={endDate || new Date()}
          mode="date"
          display={Platform.OS === 'ios' ? 'spinner' : 'default'}
          onValueChange={handleEndDateChange}
          onDismiss={() => setPickerMode('none')}
          minimumDate={startDate || undefined}
          maximumDate={new Date()}
          themeVariant={mode}
          testID="journal-date-range-end-input"
        />
      )}
    </View>
  );
}

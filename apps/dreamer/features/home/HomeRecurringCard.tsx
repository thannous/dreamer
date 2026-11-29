import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { DreamSymbolSheet } from '@/apps/dreamer/features/journal/symbols/DreamSymbolSheet';
import { SymbolMedallion } from '@/apps/dreamer/features/journal/symbols/SymbolMedallion';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { useTheme } from '@/shared/design/ThemeContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { getDreamThemeLabel } from '@/apps/dreamer/core/dream/labels';
import { isDreamAnalyzed } from '@/apps/dreamer/features/journal/usage';
import { PERSONAL_READING_WINDOW_DAYS, type PersonalReading } from '@/apps/dreamer/features/home/personalReading';
import { getSymbolIndex } from '@/apps/dreamer/features/symbols/links';
import { TID } from '@/shared/platform/testIDs';
import { getPeriodSymbols } from '@/apps/dreamer/features/trends/symbols';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';
import { WEEKLY_RECAP_ROUTE } from '@/apps/dreamer/features/recap/weeklyRecap';

const DAY_MS = 24 * 60 * 60 * 1000;
const MEDALLION = 64;

/**
 * What keeps coming back over thirty days. A returning symbol wears its painting and opens
 * its page, as in Tendances; otherwise the theme that returns, or what is still missing,
 * opens the weekly recap.
 */
export function HomeRecurringCard({ dreams, reading, now }: {
  dreams: DreamAnalysis[];
  reading: PersonalReading;
  now: number;
}) {
  const { colors, mode } = useTheme();
  const ink = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);
  const { t, currentLang } = useTranslation();
  const [openSymbol, setOpenSymbol] = useState<string | null>(null);
  // The same index as the dream readings and Tendances, built once per journal state.
  const index = useMemo(() => getSymbolIndex(dreams, currentLang), [currentLang, dreams]);
  const lead = useMemo(() => {
    const since = now - PERSONAL_READING_WINDOW_DAYS * DAY_MS;
    const analyzedIds = dreams.filter((dream) => dream.id >= since && isDreamAnalyzed(dream)).map((dream) => dream.id);
    return getPeriodSymbols(index, analyzedIds)[0] ?? null;
  }, [dreams, index, now]);

  const theme = reading.recurringTheme;
  const title = lead
    ? lead.symbol.name
    : theme ? getDreamThemeLabel(theme.theme, t) ?? theme.theme : null;
  const count = lead?.count ?? theme?.count;
  const detail = count
    ? t('inspiration.reading.recurring_count', { count })
    : t(reading.analyzedInWindow > 0 ? 'inspiration.reading.recurring_none' : 'inspiration.reading.recurring_needs_analysis');
  const label = t('inspiration.reading.recurring_label');

  return (
    <>
      <Pressable onPress={() => lead ? setOpenSymbol(lead.symbol.linkKey) : router.push(WEEKLY_RECAP_ROUTE)}
        accessibilityRole="button" accessibilityLabel={[label, title, detail].filter(Boolean).join('. ')}
        testID={TID.Button.HomeRecurring}
        className="min-h-[88px] flex-row items-center gap-4 border-t border-line py-4 active:opacity-70">
        {lead ? <SymbolMedallion symbol={lead.symbol} size={MEDALLION} /> : (
          <View className="h-16 w-16 items-center justify-center rounded-full bg-ink-active">
            <IconSymbol name="arrow.triangle.2.circlepath" size={26} color={ink.accent.text} />
          </View>
        )}
        <View className="min-w-0 flex-1 gap-0.5">
          <Text maxFontSizeMultiplier={1.4}
            className="font-sans-medium text-overline uppercase text-ivory-muted">{label}</Text>
          {title ? <Text numberOfLines={2} maxFontSizeMultiplier={1.3}
            className="font-display-semibold text-h2 leading-[26px] text-ivory">{title}</Text> : null}
          <Text testID={TID.Text.HomeRecurringDetail} maxFontSizeMultiplier={1.4}
            className={title ? 'font-sans text-body-sm leading-[18px] text-ivory-muted' : 'font-sans text-body leading-[22px] text-ivory'}>
            {detail}
          </Text>
        </View>
        <IconSymbol name="chevron.right" size={18} color={ink.text.tertiary} />
      </Pressable>
      <DreamSymbolSheet index={index} dream={null} linkKey={openSymbol} onSelect={setOpenSymbol}
        onClose={() => setOpenSymbol(null)} />
    </>
  );
}

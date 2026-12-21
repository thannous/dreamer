import { router } from 'expo-router';
import React, { useState } from 'react';
import { Text, View } from 'react-native';

import { getDreamIdentityKey } from '@/apps/dreamer/core/dream/identity';
import { getDreamRouteParams } from '@/apps/dreamer/core/dream/route';
import { useLocaleFormatting } from '@/apps/dreamer/core/hooks/useLocaleFormatting';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { useTheme } from '@/shared/design/ThemeContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { PressableScale } from '@/shared/ui/motion';

type Props = {
  id: string;
  dreams: readonly DreamAnalysis[];
  initialKey?: string;
  excerpt?: (index: number) => string | undefined;
  figure?: (index: number, select: (next: number) => void) => React.ReactNode;
};

/** One local journal entry at a time. Keep the same dream selected as the journal changes. */
export function DreamPages({ id, dreams, initialKey, excerpt, figure }: Props) {
  const { t } = useTranslation();
  const { colors, mode } = useTheme();
  const { formatDate, formatNumber } = useLocaleFormatting();
  const [key, setKey] = useState(initialKey);
  const found = key ? dreams.findIndex(entry => getDreamIdentityKey(entry) === key) : -1;
  const index = found < 0 ? dreams.length - 1 : found;
  const dream = dreams[index];
  if (!dream) return null;

  const accent = getNoctaliaDesignTokens(colors, mode).accent.text;
  const date = formatDate(dream.id, { day: 'numeric', month: 'short', year: 'numeric' });
  const title = dream.title?.trim() || t('trends.nights.untitled');
  const text = excerpt?.(index) || dream.transcript?.trim();
  const preview = text && text !== title ? Array.from(text.slice(0, 360)).slice(0, 160).join('') : '';
  const select = (next: number) => setKey(getDreamIdentityKey(dreams[next]));
  const arrow = (previous: boolean) => {
    const next = index + (previous ? -1 : 1);
    const disabled = !dreams[next];
    return (
      <PressableScale testID={`${id}.${previous ? 'previous' : 'next'}`} accessibilityRole="button"
        accessibilityLabel={t(previous ? 'journal.pages.previous' : 'journal.pages.next')}
        accessibilityState={{ disabled }} disabled={disabled} onPress={() => select(next)} hitSlop={0}
        className="h-12 w-12 items-center justify-center rounded-full border border-line"
        style={{ opacity: disabled ? 0.35 : 1 }}>
        <IconSymbol name={previous ? 'chevron.left' : 'chevron.right'} size={18} color={accent} />
      </PressableScale>
    );
  };
  return (
    <View testID={id} className="overflow-hidden rounded-[20px] border border-line bg-ink-card">
      {figure?.(index, select)}
      <View className="gap-2 px-4 py-3">
        <View className="flex-row items-center gap-2">
          {dreams.length > 1 ? arrow(true) : null}
          <View className="min-w-0 flex-1 items-center" accessibilityLiveRegion="polite">
            <Text className="text-center font-sans-medium text-body-sm text-champagne-on">{date}</Text>
            {dreams.length > 1 ? (
              <Text testID={`${id}.position`} className="font-sans text-caption text-ivory-muted">
                {formatNumber(index + 1)} / {formatNumber(dreams.length)}
              </Text>
            ) : null}
          </View>
          {dreams.length > 1 ? arrow(false) : null}
        </View>
        <PressableScale testID={`${id}.open`} hitSlop={0} accessibilityRole="link"
          accessibilityLabel={[`${t('moon_letter.read')}, ${title}, ${date}`, preview].filter(Boolean).join('. ')}
          onPress={() => router.push({ pathname: '/journal/[id]', params: getDreamRouteParams(dream) })}
          className="min-h-12 items-center gap-1">
          <Text numberOfLines={2} className="text-center font-display-semibold text-h3 text-ivory">{title}</Text>
          {preview ? (
            <Text testID={`${id}.excerpt`} numberOfLines={3} className="text-center font-serif-italic text-body-sm text-ivory-muted">
              {preview}{preview.length < text.length ? '…' : ''}
            </Text>
          ) : null}
          <View className="flex-row items-center gap-2 py-2">
            <Text className="font-sans-medium text-body-sm text-champagne-on">{t('moon_letter.read')}</Text>
            <IconSymbol name="arrow.right" size={14} color={accent} />
          </View>
        </PressableScale>
      </View>
    </View>
  );
}

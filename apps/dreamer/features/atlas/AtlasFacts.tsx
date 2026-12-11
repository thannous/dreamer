import React, { memo, useCallback } from 'react';
import { Text, View } from 'react-native';

import { FullMoonSeal } from '@/apps/dreamer/core/ui/FullMoonSeal';
import { useLocaleFormatting } from '@/apps/dreamer/core/hooks/useLocaleFormatting';
import { withFirstDayOrdinal } from '@/apps/dreamer/features/quota/reset';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { IconSymbol } from '@/shared/ui/icon-symbol';

import type { AtlasConstellation, AtlasSealKind } from './model';

/** What a constellation's card and its page both say of it, and what a screen reader hears. */
export type ConstellationFacts = {
  stars: string;
  discovered: string;
  sealLabels: readonly string[];
  /** All of it in one line: the name, the stars, the discovery and the seals. */
  label: string;
};

/** Words for a constellation's facts, the same on its card and on its page. */
export function useConstellationFacts(): (constellation: AtlasConstellation) => ConstellationFacts {
  const { t } = useTranslation();
  const { formatDate, formatNumber, locale } = useLocaleFormatting();
  return useCallback((constellation: AtlasConstellation) => {
    const stars = t('atlas.stars', { count: formatNumber(constellation.dreams.length) });
    const discovered = t('atlas.discovered', {
      date: withFirstDayOrdinal(formatDate(constellation.discoveredAt, { day: 'numeric', month: 'long', year: 'numeric' }), locale),
    });
    const sealLabels = constellation.seals.map((kind) => t(`atlas.seal.${kind}`));
    return { stars, discovered, sealLabels, label: [constellation.symbol.name, stars, discovered, ...sealLabels].join(', ') };
  }, [formatDate, formatNumber, locale, t]);
}

/** A seal's mark: the full moon's own seal, the open eye of lucidity, the sparkles of a great figure. */
function SealMark({ kind, ink }: { kind: AtlasSealKind; ink: string }) {
  if (kind === 'full_moon') return <FullMoonSeal size={14} />;
  return <IconSymbol name={kind === 'lucid' ? 'eye.fill' : 'sparkles'} size={12} color={ink} />;
}

/** A constellation's rarity marks, each a small pill with its mark and its word. */
export const AtlasSeals = memo(function AtlasSeals({ seals, labels, ink, centered = false }: {
  seals: readonly AtlasSealKind[];
  labels: readonly string[];
  ink: string;
  centered?: boolean;
}) {
  if (!seals.length) return null;
  return (
    <View className={`flex-row flex-wrap gap-1.5${centered ? ' justify-center' : ''}`}>
      {seals.map((kind, i) => (
        <View key={kind} testID={`atlas.seal.${kind}`}
          className="flex-row items-center gap-1 rounded-full border border-champagne-soft px-2 py-0.5">
          <SealMark kind={kind} ink={ink} />
          <Text className="text-caption font-sans-medium text-champagne-on">{labels[i]}</Text>
        </View>
      ))}
    </View>
  );
});

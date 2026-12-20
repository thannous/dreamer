import React, { memo } from 'react';
import { View } from 'react-native';

import { useBadgeSummary } from '@/apps/dreamer/features/badges/useBadgeSummary';
import { useLocaleFormatting } from '@/apps/dreamer/core/hooks/useLocaleFormatting';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { BADGE_FAMILIES, getBadgeFamily } from '@/apps/dreamer/features/badges/catalog';

import { BADGE_CARD_RATIO, BadgeCardFrame } from './BadgeCard';
import { BadgeMedallion } from './BadgeMedallion';
import { badgeGuestEntryText, badgeHeldText, badgeNewCardsText } from './copy';
import { finishOf } from './materials';

export const COLLECTION_ROUTE = '/collection' as const;

/** A small fan of three cards: the one earned last in front, two families behind it. */
export const CollectionFan = memo(function CollectionFan({ width }: { width: number }) {
  const { featured } = useBadgeSummary();
  const tier = finishOf(getBadgeFamily(featured.id)!, featured.tier);
  const behind = BADGE_FAMILIES.filter((family) => family.id !== featured.id).slice(0, 2);
  const card = Math.round(width * 0.56);
  return (
    <View style={{ width, height: Math.round(card / BADGE_CARD_RATIO) + 6 }} accessible={false}>
      {behind.map((family, index) => (
        <View key={family.id} style={{
          position: 'absolute',
          left: index === 0 ? 0 : width - card,
          top: 6,
          transform: [{ rotate: index === 0 ? '-10deg' : '10deg' }],
          opacity: 0.85,
        }}>
          <BadgeCardFrame tier={null} width={card}>
            <View className="flex-1 items-center justify-center">
              <BadgeMedallion family={family.id} tier={null} size={Math.round(card * 0.66)} veiled small />
            </View>
          </BadgeCardFrame>
        </View>
      ))}
      <View style={{ position: 'absolute', left: (width - card) / 2, top: 0 }}>
        <BadgeCardFrame tier={tier} width={card}>
          <View className="flex-1 items-center justify-center">
            <BadgeMedallion family={featured.id} tier={tier} size={Math.round(card * 0.7)} veiled={!tier} small />
          </View>
        </BadgeCardFrame>
      </View>
    </View>
  );
});

export function useCollectionEntrySummary() {
  const { t } = useTranslation();
  const { formatNumber } = useLocaleFormatting();
  const { earnedCards, unrevealedCards, waitingCards, guest, ready } = useBadgeSummary();
  // How many cards are held, and how many wait to be turned over; for a guest, how many an
  // account would receive.
  const held = badgeHeldText(t, earnedCards, formatNumber);
  return !ready ? t('badges.entry.body')
    : guest ? badgeGuestEntryText(t, waitingCards, formatNumber)
    : unrevealedCards === 0 ? held : `${held}\n${badgeNewCardsText(t, unrevealedCards, formatNumber)}`;
}

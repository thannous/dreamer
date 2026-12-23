import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { PressableScale } from '@/shared/ui/motion';
import { useDreamsData } from '../DreamsContext';
import { DreamComparison } from '@/apps/dreamer/features/guides/films/DreamComparison';

/** The first prompt sits by the personal notes. Only a deliberate tap on
 * the second save brings another story into view. No AI or notification. */
export function FirstNights() {
  const { dreams, loaded } = useDreamsData();
  const count = loaded ? dreams.length : 0;
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  if (count === 1) {
    return <View className="mx-2 mb-5 gap-2" testID="firstNights.prompt">
      <Text accessibilityRole="header" className="font-serif-bold text-[19px] text-ivory">
        {t('journal.nights.question')}
      </Text>
      <Text className="font-sans text-[15px] leading-[22px] text-ivory-muted">
        {t('journal.nights.next')}
      </Text>
    </View>;
  }
  if (count !== 2) return null;
  return <View className="mx-2 mb-4">
    <PressableScale accessibilityRole="button" accessibilityState={{ expanded }}
      onPress={() => setExpanded(value => !value)} testID="btn.firstNights.compare"
      className="min-h-[48px] justify-center py-2">
      <Text className="font-sans-medium text-[16px] text-champagne-on">
        {t(expanded ? 'journal.nights.close' : 'journal.nights.compare')}
      </Text>
    </PressableScale>
    {expanded ? <View className="rounded-xl px-4" style={{ backgroundColor: '#11172B' }}>
      <DreamComparison prompt={t('journal.nights.revisit')} />
    </View> : null}
  </View>;
}

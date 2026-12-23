import React from 'react';
import { Text, View } from 'react-native';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { useDreamsData } from '../DreamsContext';

export function FirstNights() {
  const { dreams, loaded } = useDreamsData();
  const { t } = useTranslation();
  if (!loaded || dreams.length !== 1) return null;

  return (
    <View className="mx-2 mb-5 gap-2" testID="firstNights.prompt">
      <Text accessibilityRole="header" className="font-serif-bold text-[19px] text-ivory">
        {t('journal.nights.question')}
      </Text>
      <Text className="font-sans text-[15px] leading-[22px] text-ivory-muted">
        {t('journal.nights.next')}
      </Text>
    </View>
  );
}

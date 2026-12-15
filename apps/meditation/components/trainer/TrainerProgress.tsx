import React from 'react';
import { View } from 'react-native';

import { Text } from '@/components/ui';

/** One time indication. A screen reader can also inspect the cycle count. */
export function TrainerProgress({
  label,
  current,
  total,
  remainingLabel,
}: {
  label: string;
  current: number;
  total: number;
  remainingLabel: string;
}) {
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: total, now: current, text: remainingLabel }}
      accessibilityLabel={label}>
      <Text variant="body" className="text-center">{remainingLabel}</Text>
    </View>
  );
}

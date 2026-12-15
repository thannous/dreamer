import React from 'react';
import { Text, View } from 'react-native';

import { useTranslation } from '@/shared/i18n/useTranslation';
import { TID } from '@/shared/platform/testIDs';

import { WaitingStars } from './WaitingStars';

/**
 * Act II while the analysis runs: stars take turns lighting up, which says "working"
 * without inventing a percentage the service does not report. The copy carries the
 * state for screen readers and under reduce motion, where the stars hold still.
 */
export function DreamReadingWait() {
  const { t } = useTranslation();

  return (
    <View testID={TID.Component.DreamReadingWait} className="min-h-11 flex-row items-center justify-center gap-3 py-2">
      <WaitingStars count={3} compact />
      <Text accessibilityLiveRegion="polite" testID={TID.Text.DreamDetailActionTitle}
        className="shrink text-center font-sans-medium text-[15px] leading-[22px] text-ivory">
        {t('journal.detail.reading.wait.title')}
      </Text>
    </View>
  );
}

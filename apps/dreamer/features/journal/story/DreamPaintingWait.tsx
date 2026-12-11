import React from 'react';
import { Text, View } from 'react-native';

import type { DreamTheme } from '@/apps/dreamer/core/types';
import { useTranslation } from '@/shared/i18n/useTranslation';

import { DreamSealMedallion } from '../ui/DreamSealMedallion';
import { PaintingCanvas } from './PaintingCanvas';
import { SEAL_GOLD } from './sealEmblems';

const CANVAS = 112;

/**
 * Act III while the illustration is made: the same glass window as the saved moment,
 * painted as the seal's is, under a band of light and a brush. It says "being painted"
 * without a percentage; the copy distinguishes a queued request from one already running.
 *
 * The test ID is the historical pending-illustration contract that journeys assert.
 */
export function DreamPaintingWait({ theme, queued }: { theme?: DreamTheme; queued: boolean }) {
  const { t } = useTranslation();

  return (
    <View testID="journal.detail.image.generation_dots" accessibilityLiveRegion="polite"
      className="items-center gap-3 rounded-lg bg-ink-soft px-5 py-6">
      <View accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <DreamSealMedallion theme={theme} size={CANVAS} rimInk={SEAL_GOLD} showEmblem={false}>
          <PaintingCanvas travel={CANVAS} ink={SEAL_GOLD} brush={26} />
        </DreamSealMedallion>
      </View>
      <Text className="text-center font-display-medium text-[18px] leading-6 text-ivory">
        {t('journal.detail.image.painting_title')}
      </Text>
      <Text className="text-center font-sans text-[14px] leading-5 text-ivory-muted">
        {t(queued ? 'journal.detail.image.queued_subtitle' : 'journal.detail.image.painting_body')}
      </Text>
    </View>
  );
}

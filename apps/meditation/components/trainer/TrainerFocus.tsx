import { Image } from 'expo-image';
import React from 'react';
import { View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';

import { BreathGauge } from '@/components/breathe/BreathGauge';
import { BreathRing } from '@/components/breathe/BreathRing';
import { Text } from '@/components/ui';
import type { WorldMotion } from '@/constants/worlds';
import type { AccentPair } from '@/lib/types';

import { TrainerProgress } from './TrainerProgress';
import { WorldTrainerSignature } from './WorldTrainerSignature';

type Props = {
  accent: AccentPair;
  compact: boolean;
  largeText: boolean;
  cycleCurrent: number;
  cycleLabel: string;
  cycleTotal: number;
  phaseLabel: string;
  phaseProgress: number;
  phaseRemainingSec: number;
  live: boolean;
  paused: boolean;
  reducedMotion: boolean;
  remainingLabel: string;
  ringSize: number;
  scale: SharedValue<number>;
  phaseTestID: string;
  worldMotion: WorldMotion;
};

/** The verb stays fixed as the halo moves. It must remain accessible even
 * when the engine animation is hidden from the accessibility tree. */
export function TrainerFocus({
  accent,
  compact,
  largeText,
  cycleCurrent,
  cycleLabel,
  cycleTotal,
  phaseLabel,
  phaseProgress,
  phaseRemainingSec,
  live,
  paused,
  reducedMotion,
  remainingLabel,
  ringSize,
  scale,
  phaseTestID,
  worldMotion,
}: Props) {
  const phase = (
    <Text
      testID={phaseTestID}
      variant={compact ? 'h2' : 'h1'}
      className="text-center"
      accessibilityRole="header">
      {phaseLabel}
    </Text>
  );

  return (
    <View className={`w-full items-center justify-center ${compact ? 'gap-2' : 'gap-4'}`}>
      {largeText ? (
        <>
          {phase}
          {live ? (
            <BreathGauge progress={phaseProgress} remainingSec={phaseRemainingSec} compact={compact} />
          ) : null}
        </>
      ) : (
        <WorldTrainerSignature motion={worldMotion} size={ringSize}>
          <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {reducedMotion ? (
              <Image
                accessible={false}
                source={require('@/assets/onboarding/breath-halo-v2.png')}
                contentFit="contain"
                style={{ width: ringSize, height: ringSize, opacity: 0.85, transform: [{ scale: 1.3 }] }}
              />
            ) : (
              <BreathRing scale={scale} accent={accent} size={ringSize} />
            )}
          </View>
          <View className="absolute inset-0 items-center justify-center gap-1">
            {phase}
            {live && reducedMotion ? (
              <View style={{ width: ringSize * 0.75 }}>
                <BreathGauge progress={phaseProgress} remainingSec={phaseRemainingSec} compact />
              </View>
            ) : live ? (
              <Text variant="hero" tone="accent">{phaseRemainingSec}</Text>
            ) : null}
          </View>
        </WorldTrainerSignature>
      )}
      {live ? (
        <TrainerProgress
          current={cycleCurrent}
          label={cycleLabel}
          total={cycleTotal}
          remainingLabel={remainingLabel}
        />
      ) : paused ? (
        <Text variant="body">{remainingLabel}</Text>
      ) : null}
    </View>
  );
}

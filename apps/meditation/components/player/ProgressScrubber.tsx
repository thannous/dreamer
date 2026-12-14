import React, { useState } from 'react';
import { Pressable, View, type LayoutChangeEvent } from 'react-native';

import { Text } from '@/components/ui';
import { useTranslation } from '@/context/LanguageContext';
import { formatTime, SEEK_STEP_SEC } from '@/lib/audio';
import { TID } from '@/lib/testIDs';

type Props = {
  positionSec: number;
  durationSec: number;
  onSeek: (seconds: number) => void;
};

/**
 * Position bar. Tap anywhere on it to seek — a drag handle on a 4 px bar is a
 * fiddly target, and this screen is used with the lights off.
 */
export function ProgressScrubber({ positionSec, durationSec, onSeek }: Props) {
  const { t } = useTranslation();
  const [width, setWidth] = useState(0);

  const ratio = durationSec > 0 ? Math.min(1, positionSec / durationSec) : 0;
  const remaining = Math.max(0, durationSec - positionSec);

  const onLayout = (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width);

  return (
    <View className="gap-1">
      <Pressable
        accessibilityRole="adjustable"
        accessibilityLabel={t('player.scrub')}
        accessibilityValue={{ min: 0, max: Math.round(durationSec), now: Math.round(positionSec) }}
        // Tapping a position on a 4px bar is not something a screen reader can
        // do. These give it the same control by increments.
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(event) => {
          const delta = event.nativeEvent.actionName === 'increment' ? SEEK_STEP_SEC : -SEEK_STEP_SEC;
          onSeek(Math.min(durationSec, Math.max(0, positionSec + delta)));
        }}
        onLayout={onLayout}
        // Generous vertical padding: the visible bar stays thin, the target does not.
        className="min-h-12 justify-center"
        onPress={(event) => {
          // React Native Web can dispatch a DOM click instead of a native touch.
          const native = event.nativeEvent as typeof event.nativeEvent & { offsetX?: number };
          const x = native.locationX ?? native.offsetX;
          if (width <= 0 || durationSec <= 0 || !Number.isFinite(x)) return;
          onSeek((x / width) * durationSec);
        }}>
        <View pointerEvents="none" className="h-1 w-full justify-center">
          <View className="absolute inset-0 rounded-full bg-ivory-muted opacity-40" />
          <View className="h-full rounded-full bg-champagne" style={{ width: `${ratio * 100}%` }} />
          <View className="absolute h-3 w-3 rounded-full border border-ink bg-champagne"
            style={{ left: Math.max(0, width - 12) * ratio }} />
        </View>
      </Pressable>

      <View className="flex-row justify-between">
        <Text testID={TID.Text.PlayerPosition} variant="caption">
          {formatTime(positionSec)}
        </Text>
        <Text variant="caption">-{formatTime(remaining)}</Text>
      </View>
    </View>
  );
}

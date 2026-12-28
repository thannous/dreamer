import React, { memo, useMemo } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';

import { PressableScale } from '@/shared/ui/motion';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { useTheme } from '@/shared/design/ThemeContext';

type Translate = (key: string, params?: Record<string, string | number>) => string;

const PILL = 'min-h-[44px] flex-row items-center justify-center gap-2 rounded-full border border-champagne-soft px-5';
const LABEL = 'text-body-sm font-sans-medium text-champagne-on';

/**
 * At the end of the sky: replay the period on it, and share it as a picture. Outside the
 * sky's canvas, which a screen reader meets as one adjustable element. Changes only when
 * a replay starts or ends, or a share is under way, never on a replay's every step.
 */
export const TrendsSkyActions = memo(function TrendsSkyActions({ replay, playing, onReplay, share, sharing, onShare, t }: {
  /** A replay can be offered: two stars or more, and motion is welcome. */
  replay: boolean;
  playing: boolean;
  /** Starts the replay, or stops the one playing. */
  onReplay: () => void;
  /** The sky can leave as a picture here. */
  share: boolean;
  sharing: boolean;
  onShare: () => void;
  t: Translate;
}) {
  const { colors, mode } = useTheme();
  const ink = useMemo(() => getNoctaliaDesignTokens(colors, mode).accent.text, [colors, mode]);
  if (!replay && !share) return null;
  return (
    <View className="w-full max-w-[520px] flex-row flex-wrap gap-3 self-center" testID="trends.sky.actions">
      {replay ? (
        <PressableScale testID="trends.sky.replay" onPress={onReplay} haptic="light" accessibilityRole="button"
          accessibilityLabel={t(playing ? 'trends.sky.replay.stop_label' : 'trends.sky.replay.label')} className={PILL}>
          <IconSymbol name={playing ? 'stop.fill' : 'play.fill'} size={14} color={ink} />
          <Text className={LABEL}>{t(playing ? 'trends.sky.replay.stop' : 'trends.sky.replay.start')}</Text>
        </PressableScale>
      ) : null}
      {share ? (
        <PressableScale testID="trends.sky.share" onPress={onShare} disabled={sharing} accessibilityRole="button"
          accessibilityLabel={t('trends.sky.share.label')} accessibilityState={{ disabled: sharing, busy: sharing }}
          className={`${PILL} ${sharing ? 'opacity-70' : ''}`}>
          {sharing
            ? <ActivityIndicator size="small" color={ink} testID="trends.sky.share.loading" />
            : <IconSymbol name="square.and.arrow.up" size={15} color={ink} />}
          <Text className={LABEL}>{t('trends.sky.share.start')}</Text>
        </PressableScale>
      ) : null}
    </View>
  );
});

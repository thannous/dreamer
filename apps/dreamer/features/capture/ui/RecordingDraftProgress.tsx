import React, { useMemo } from 'react';
import { StyleSheet, Text, View, useWindowDimensions, type ViewProps } from 'react-native';

import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { Fonts } from '@/shared/design/theme';
import { useDreamLengthLabel } from '@/apps/dreamer/features/capture/ui/DreamLengthCounter';
import { useCaptureMeasure } from './captureLayout';
import { useTheme } from '@/shared/design/ThemeContext';
import { TID } from '@/shared/platform/testIDs';

type RecordingDraftProgressProps = {
  value: string;
  onLayout?: ViewProps['onLayout'];
};

// A dream's text needs no running commentary: the count shows only near its maximum length.
export function RecordingDraftProgress({ value, onLayout }: RecordingDraftProgressProps) {
  const { colors, mode } = useTheme();
  const { fontScale } = useWindowDimensions();
  const measure = useCaptureMeasure();
  const controlFontScale = Math.min(1.3, Math.max(1, fontScale));
  const captionTypography = { fontSize: 12 * controlFontScale, lineHeight: 16 * controlFontScale };
  const noctalia = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);
  const nearMaximum = useDreamLengthLabel(value.length);
  if (!nearMaximum) return null;

  return (
    <View
      style={[styles.container, { maxWidth: measure }]}
      testID={TID.Component.RecordingDraftProgress}
      onLayout={onLayout}
    >
      <Text
        key={`count-${fontScale}`}
        allowFontScaling={false}
        testID={TID.Component.RecordingDraftProgressCount}
        accessibilityLabel={nearMaximum.accessibilityLabel}
        style={[styles.count, captionTypography, { color: noctalia.text.secondary }]}
      >
        {nearMaximum.text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    alignSelf: 'center',
    gap: 8,
  },
  count: {
    alignSelf: 'flex-end',
    fontFamily: Fonts.outfit.medium,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
});

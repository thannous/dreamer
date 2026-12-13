import { Image } from 'expo-image';
import React from 'react';
import {
  Pressable,
  StyleSheet,
  TextInput,
  View,
  useWindowDimensions,
  type PressableProps,
} from 'react-native';
import Animated from 'react-native-reanimated';

import { IconSymbol, Text } from '@/components/ui';
import { NightTheme } from '@/constants/theme';
import { FontFamily } from '@/constants/typography';
import { useCompactLayout } from '@/hooks/useCompactLayout';
import { usePressMotion } from '@/hooks/usePressMotion';
import { TID } from '@/lib/testIDs';

const DIAL_ARTWORK = require('@/assets/onboarding/reminder/orbital-clock-v1.webp');
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type Props = {
  error?: string;
  onChangeTime: (value: string) => void;
  onStepTime: (minutes: number) => void;
  time: string;
  timeHint: string;
  timeLabel: string;
};

type StepButtonProps = Pick<
  PressableProps,
  'accessibilityLabel' | 'onPress' | 'testID'
> & {
  direction: 'up' | 'down';
};

function StepButton({ direction, ...rest }: StepButtonProps) {
  const { style, handlePressIn, handlePressOut } = usePressMotion({ surface: 'chip' });

  return (
    <AnimatedPressable
      {...rest}
      accessibilityRole="button"
      hitSlop={6}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      pressRetentionOffset={12}
      style={[styles.stepButton, style]}>
      <IconSymbol
        name={direction === 'up' ? 'chevron.up' : 'chevron.down'}
        color={NightTheme.accentText}
        size={28}
      />
    </AnimatedPressable>
  );
}

/** An editable preview of the time used when the listener enables the reminder. */
export function ReminderOrbitalClock({ error, onChangeTime, onStepTime, time, timeHint, timeLabel }: Props) {
  const { width, fontScale } = useWindowDimensions();
  const compact = useCompactLayout();
  const dialSize = Math.min(width - 48, compact ? 252 : 280);

  return (
    <View className="items-center">
      <View
        style={[
          styles.dial,
          { borderRadius: dialSize / 2, height: dialSize, width: dialSize },
        ]}>
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <Image
            accessible={false}
            source={DIAL_ARTWORK}
            contentFit="contain"
            recyclingKey="onboarding-reminder-orbital-clock"
            style={StyleSheet.absoluteFill}
          />
        </View>

        <View pointerEvents="box-none" style={styles.timeStack}>
          <StepButton
            testID={TID.Button.ReminderTimeUp}
            direction="up"
            onPress={() => onStepTime(15)}
            accessibilityLabel={`${timeLabel}, +15`}
          />

          {fontScale <= 1.3 ? (
            <Text variant="overline" className="mb-1" style={{ color: NightTheme.accentText }}>
              {timeLabel}
            </Text>
          ) : null}
          <TextInput
            testID={TID.Text.ReminderTime}
            accessibilityLabel={timeLabel}
            accessibilityHint={timeHint}
            aria-invalid={!!error}
            allowFontScaling
            maxFontSizeMultiplier={2}
            selectTextOnFocus
            keyboardType="number-pad"
            inputMode="numeric"
            maxLength={5}
            value={time}
            onChangeText={onChangeTime}
            selectionColor={NightTheme.accent}
            style={[styles.timeInput, fontScale > 1.3 && styles.largeInput]}
          />

          <StepButton
            testID={TID.Button.ReminderTimeDown}
            direction="down"
            onPress={() => onStepTime(-15)}
            accessibilityLabel={`${timeLabel}, -15`}
          />
        </View>
      </View>

      {error ? (
        <Text
          variant="caption"
          accessibilityLiveRegion="polite"
          className="mt-2 px-gutter text-center">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  dial: {
    alignItems: 'center',
    backgroundColor: NightTheme.background,
    boxShadow: '0 0 30px rgba(212, 165, 116, 0.12)',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  stepButton: {
    alignItems: 'center',
    height: 44,
    justifyContent: 'center',
    width: 52,
  },
  timeInput: {
    color: NightTheme.accentText,
    textShadowColor: 'rgba(212, 165, 116, 0.30)',
    textShadowRadius: 16,
    fontFamily: FontFamily.displayLight,
    fontSize: 52,
    lineHeight: 62,
    paddingHorizontal: 0,
    paddingVertical: 0,
    textAlign: 'center',
    width: 220,
  },
  largeInput: {
    fontSize: 36,
    lineHeight: 44,
  },
  timeStack: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'absolute',
  },
});

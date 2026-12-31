import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  View,
  type PressableProps,
} from 'react-native';
import Animated from 'react-native-reanimated';

import { useTheme } from '@/context/ThemeContext';
import { usePressMotion } from '@/hooks/usePressMotion';

import { IconSymbol } from './icon-symbol';
import { Text, type TextTone, type TextVariant } from './Text';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost';
export type ButtonSize = 'md' | 'lg';

type Props = Omit<PressableProps, 'children' | 'style'> & {
  label: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  className?: string;
  labelVariant?: TextVariant;
  labelTone?: TextTone;
  /** The main action of a page: its label starts the line, an arrow ends it. */
  arrow?: boolean;
};

const CONTAINER: Record<ButtonVariant, string> = {
  // `champagne` is a FILL here — the label uses `champagne-on` for contrast.
  primary: 'bg-champagne border border-champagne',
  secondary: 'bg-ink-card/60 border border-hairline',
  ghost: 'bg-transparent border border-transparent',
};

const LABEL_TONE: Record<ButtonVariant, TextTone> = {
  primary: 'onAccent',
  secondary: 'default',
  ghost: 'accent',
};

/**
 * Minimum heights, not fixed ones: at 200% text scaling a fixed height clips
 * the label instead of growing with it. The minimum still guarantees the 44pt
 * touch target at normal scale.
 */
const SIZE: Record<ButtonSize, string> = {
  md: 'min-h-12 px-5 py-3',
  lg: 'min-h-14 px-5 py-4',
};

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function Button({
  label,
  variant = 'primary',
  size = 'lg',
  loading = false,
  disabled,
  className,
  labelVariant = 'action',
  labelTone,
  arrow = false,
  onPressIn,
  onPressOut,
  ...rest
}: Props) {
  const { colors } = useTheme();
  const isInert = disabled || loading;

  const { style, handlePressIn, handlePressOut } = usePressMotion({
    surface: 'button',
    restOpacity: isInert ? 0.4 : 1,
    onPressIn,
    onPressOut,
  });

  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!isInert, busy: loading }}
      disabled={isInert}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={style}
      className={[
        'flex-row items-center justify-center rounded-[18px]',
        CONTAINER[variant],
        SIZE[size],
        className ?? '',
      ].join(' ')}
      {...rest}>
      {loading ? (
        <ActivityIndicator
          size="small"
          color={variant === 'primary' ? colors.textOnAccent : colors.accentText}
        />
      ) : (
        <View className={arrow ? 'flex-1 flex-row items-center justify-between gap-3' : 'flex-row items-center gap-2'}>
          <Text variant={labelVariant} tone={labelTone ?? LABEL_TONE[variant]}
            className={arrow ? 'min-w-0 flex-1' : 'shrink text-center'}>
            {label}
          </Text>
          {arrow ? (
            <IconSymbol name="arrow.right" size={22}
              color={variant === 'primary' ? colors.textOnAccent : colors.accentText} />
          ) : null}
        </View>
      )}
    </AnimatedPressable>
  );
}

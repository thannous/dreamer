import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { DURATION, EASING } from '@/shared/ui/motion';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { useTheme } from '@/shared/design/ThemeContext';

type ToastProps = {
  message: string;
  mode?: 'success' | 'error' | 'info';
  compact?: boolean;
  durationMs?: number;
  onHide?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

/** How far the toast travels on the way in. */
const TRAVEL = 16;
/** Leaving is quicker than arriving — the user has already read it. */
const EXIT_DURATION = 180;

/**
 * How long a toast stays: long enough to read it. A fixed 2.2 s cut the paywall's
 * « Aucun abonnement actif retrouvé… » off mid-sentence on a phone.
 */
export const readableToastDuration = (message: string): number =>
  Math.min(8000, Math.max(2200, 1500 + 60 * message.length));

/**
 * A toast appears occasionally and is not something the user summoned deliberately, so
 * it earns a real animation: without one it would pop into place, which reads as a
 * glitch rather than as a message.
 *
 * Both directions ease **out**. An ease-in exit would linger at the exact moment the
 * user has stopped caring, and Reanimated's built-in curves are too weak to read at
 * this size.
 */
export const Toast: React.FC<ToastProps> = ({
  message,
  mode: toastMode = 'info',
  compact = false,
  durationMs: durationMsProp,
  onHide,
  style,
  testID,
}) => {
  const { colors, mode: themeMode } = useTheme();
  const noctalia = useMemo(() => getNoctaliaDesignTokens(colors, themeMode), [colors, themeMode]);
  const reduced = useReducedMotion();
  const durationMs = durationMsProp ?? readableToastDuration(message);

  const opacity = useSharedValue(0);
  // Reduced motion keeps the fade — the message still announces itself — but nothing
  // travels across the screen.
  const translateY = useSharedValue(reduced ? 0 : TRAVEL);
  // The latest `onHide`, read when the toast leaves. A caller's inline callback must not
  // restart the entrance or re-arm the timer on every render of its screen.
  const onHideRef = useRef(onHide);
  useEffect(() => {
    onHideRef.current = onHide;
  });
  const handleHide = useCallback(() => onHideRef.current?.(), []);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [{ translateY: translateY.get() }],
  }));

  useEffect(() => {
    // A fade is kept under Reduce Motion; Reanimated would otherwise jump to the end.
    opacity.set(withTiming(1, { duration: DURATION.fast, easing: EASING.out, reduceMotion: ReduceMotion.Never }));
    if (!reduced) {
      translateY.set(withTiming(0, { duration: DURATION.fast, easing: EASING.out }));
    }

    const timeout = setTimeout(() => {
      if (!reduced) {
        translateY.set(withTiming(TRAVEL, { duration: EXIT_DURATION, easing: EASING.out }));
      }
      // The fade owns the completion callback, so `onHide` fires exactly once whether or
      // not motion is reduced.
      opacity.set(
        withTiming(0, { duration: EXIT_DURATION, easing: EASING.out, reduceMotion: ReduceMotion.Never }, (finished) => {
          'worklet';
          if (finished) {
            scheduleOnRN(handleHide);
          }
        })
      );
    }, durationMs);

    return () => clearTimeout(timeout);
  }, [durationMs, handleHide, opacity, reduced, translateY]);

  const backgroundColor =
    toastMode === 'success'
      ? noctalia.status.success.background
      : toastMode === 'error'
        ? noctalia.status.danger.background
        : noctalia.surface.raised;
  const borderColor =
    toastMode === 'success'
      ? noctalia.status.success.border
      : toastMode === 'error'
        ? noctalia.status.danger.border
        : noctalia.surface.border;
  const textColor =
    toastMode === 'success'
      ? noctalia.status.success.text
      : toastMode === 'error'
        ? noctalia.status.danger.text
        : noctalia.text.primary;

  const toast = (
    <Animated.View
      className={
        compact
          ? 'absolute self-start max-w-[248px] rounded-md border px-3 py-[9px] pointer-events-none'
          : 'w-full max-w-[480px] rounded-md border px-4 py-2 pointer-events-none'
      }
      style={[animatedStyle, { backgroundColor, borderColor }, style]}
      pointerEvents="none"
      testID={testID}
    >
      <Text
        className={
          compact
            ? 'text-left text-caption leading-4 font-sans-medium'
            : 'text-center text-body-sm font-sans-medium'
        }
        style={{ color: textColor }}
      >
        {message}
      </Text>
    </Animated.View>
  );
  if (compact) return toast;
  // A row across the page centres it: natively, automatic margins do not centre a pinned view.
  return (
    <View pointerEvents="none" className="absolute bottom-6 left-6 right-6 items-center">
      {toast}
    </View>
  );
};

export default Toast;

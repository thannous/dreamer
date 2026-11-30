import React, { useMemo } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ScreenContainer } from '@/shared/ui/ScreenContainer';
import { GradientText } from '@/apps/dreamer/core/ui/GradientText';
import { ThemeLayout } from '@/shared/design/journalTheme';
import { useTheme } from '@/shared/design/ThemeContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { MotiView } from '@/apps/dreamer/core/ui/moti';
import { DURATION, EASING } from '@/shared/ui/motion';

type PageHeaderProps = {
  titleKey: string;
  /** Extra style on the header View (e.g. headerDesktop) */
  style?: StyleProp<ViewStyle>;
  /** Top spacing added to insets.top. Default: ThemeLayout.spacing.sm */
  topSpacing?: number;
  /** Changes the animation key to replay the entrance animation. */
  animationSeed?: string | number;
};

export function PageHeader({
  titleKey,
  style,
  topSpacing = ThemeLayout.spacing.sm,
  animationSeed,
}: PageHeaderProps) {
  const content = (
    <PageHeaderContent
      titleKey={titleKey}
      style={style}
      topSpacing={topSpacing}
      animationSeed={animationSeed}
    />
  );

  return <ScreenContainer>{content}</ScreenContainer>;
}

export function PageHeaderContent({
  titleKey,
  style,
  topSpacing = ThemeLayout.spacing.sm,
  animationSeed,
}: PageHeaderProps) {
  const { colors, mode } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();

  const seed = animationSeed ?? 'default';

  // `LinearGradient` takes colour values, not styles, so the gradient stays in TS.
  const headerGradientColors = useMemo(
    () =>
      mode === 'dark'
        ? ([colors.accentLight, colors.accent] as const)
        : ([colors.textPrimary, colors.textPrimary] as const),
    [colors.accent, colors.accentLight, colors.textPrimary, mode],
  );

  return (
    <View
      className="items-center px-4 pb-2"
      // The safe-area inset is a runtime measurement; only its value can be inline.
      style={[{ paddingTop: insets.top + topSpacing }, style]}
    >
      <MotiView
        key={`header-${seed}`}
        from={{ opacity: 0, translateY: 12 }}
        animate={{ opacity: 1, translateY: 0 }}
        transition={{ type: 'timing', duration: DURATION.normal, easing: EASING.out }}
      >
        <GradientText colors={headerGradientColors} className="font-display-semibold text-h2">
          {t(titleKey)}
        </GradientText>
      </MotiView>
      <MotiView
        key={`header-rule-${seed}`}
        // Never from nothing: a rule that grows from 0 reads as drawn in, not as arriving.
        from={{ opacity: 0, scaleX: 0.6 }}
        animate={{ opacity: 1, scaleX: 1 }}
        transition={{ type: 'timing', duration: DURATION.normal, easing: EASING.out, delay: 100 }}
      >
        <View className="mt-[10px] h-[2.5px] w-9 self-center rounded-[1.5px] bg-champagne opacity-85" />
      </MotiView>
    </View>
  );
}

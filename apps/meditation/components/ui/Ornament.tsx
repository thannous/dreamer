import React from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useTheme } from '@/context/ThemeContext';

/** The four-pointed star of the Noctalia journal, between two hairlines. Decorative. */
export function Ornament({ className = '' }: { className?: string }) {
  const { colors } = useTheme();
  const hairline = <View className="h-px w-[22px] bg-champagne opacity-40" />;
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
      className={`flex-row items-center justify-center gap-2.5 ${className}`}>
      {hairline}
      <Svg width={10} height={10} viewBox="0 0 10 10">
        <Path d="M5 0Q5.700 4.300 10 5Q5.700 5.700 5 10Q4.300 5.700 0 5Q4.300 4.300 5 0Z" fill={colors.accentText} />
      </Svg>
      {hairline}
    </View>
  );
}

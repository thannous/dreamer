import React from 'react';
import { Pressable, View, type PressableProps } from 'react-native';

import { PressOpacity } from '@/constants/motion';
import { useTheme } from '@/context/ThemeContext';

import { IconSymbol } from './icon-symbol';

type Props = Omit<PressableProps, 'children' | 'style'> & {
  icon: React.ComponentProps<typeof IconSymbol>['name'];
  accessibilityLabel: string;
};

/** A circle of paper with a hairline: legible over any painting, 48 pt to the touch. */
export function RoundButton({ icon, ...rest }: Props) {
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" hitSlop={8} {...rest}
      style={({ pressed }) => ({
        height: 48, width: 48, alignItems: 'center', justifyContent: 'center',
        opacity: pressed ? PressOpacity.link : 1,
      })}>
      <RoundFace icon={icon} background={colors.background} border={colors.textTertiary} ink={colors.textPrimary} />
    </Pressable>
  );
}

export function RoundFace({ icon, background, border, ink }: {
  icon: Props['icon']; background: string; border: string; ink: string;
}) {
  return (
    <View style={{
      height: 44, width: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center',
      justifyContent: 'center', backgroundColor: `${background}B8`, borderColor: border,
    }}>
      <IconSymbol name={icon} size={22} color={ink} />
    </View>
  );
}

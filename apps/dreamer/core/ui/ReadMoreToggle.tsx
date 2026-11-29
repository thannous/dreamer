import React from 'react';
import { Text } from 'react-native';

import { PressableScale } from '@/components/motion';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { useTheme } from '@/shared/design/ThemeContext';
import { useTranslation } from '@/shared/i18n/useTranslation';

/** "Read more / Show less" under a shortened text, in the symbol reading's pill style. */
export function ReadMoreToggle({ expanded, onToggle, testID }: {
  expanded: boolean;
  onToggle: () => void;
  testID?: string;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <PressableScale
      onPress={onToggle}
      accessibilityRole="button"
      accessibilityState={{ expanded }}
      aria-expanded={expanded}
      testID={testID}
      className="mt-3 min-h-11 flex-row items-center gap-1.5 self-start rounded-full border border-line px-4 py-2"
    >
      <Text className="font-sans-medium text-body text-champagne-on">
        {t(expanded ? 'common.read_less' : 'common.read_more')}
      </Text>
      <IconSymbol name={expanded ? 'chevron.up' : 'chevron.down'} size={18} color={colors.accentText} />
    </PressableScale>
  );
}

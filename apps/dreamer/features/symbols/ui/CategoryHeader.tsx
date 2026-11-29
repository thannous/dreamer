import React, { useMemo } from 'react';
import { Text, View } from 'react-native';

import { IconSymbol } from '@/components/ui/icon-symbol';
import { ThemeLayout } from '@/shared/design/journalTheme';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { Fonts } from '@/shared/design/theme';
import { useTheme } from '@/shared/design/ThemeContext';
import type { SymbolCategory, SymbolLanguage } from '@/apps/dreamer/features/symbols/types';
import { getCategoryIcon, getCategoryName } from '@/apps/dreamer/features/symbols/dictionary';
import { TypeScale } from '@/shared/design/typeScale';

interface CategoryHeaderProps {
  category: SymbolCategory;
  count: number;
  language: SymbolLanguage;
}

export function CategoryHeader({ category, count, language }: CategoryHeaderProps) {
  const { colors, mode } = useTheme();
  const noctalia = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);
  const icon = getCategoryIcon(category);
  const name = getCategoryName(category, language);

  return (
    <View
      style={{
        paddingHorizontal: ThemeLayout.spacing.lg20,
        paddingTop: ThemeLayout.spacing.sm,
        paddingBottom: ThemeLayout.spacing.sm,
        gap: 6,
      }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: ThemeLayout.spacing.sm,
        }}>
        <IconSymbol name={icon} size={18} color={noctalia.accent.text} />
        <Text
          accessibilityRole="header"
          style={{
            flex: 1,
            fontFamily: Fonts.fraunces.medium,
            fontSize: TypeScale.h3.fontSize,
            lineHeight: 25,
            color: noctalia.text.primary,
          }}>
          {name}
        </Text>
        <Text
          style={{
            fontFamily: Fonts.outfit.regular,
            fontSize: TypeScale.bodySm.fontSize,
            color: noctalia.text.tertiary,
            fontVariant: ['tabular-nums'],
          }}>
          {count}
        </Text>
      </View>
      <View
        style={{
          height: 1,
          backgroundColor: noctalia.accent.base,
          opacity: 0.3,
        }}
      />
    </View>
  );
}

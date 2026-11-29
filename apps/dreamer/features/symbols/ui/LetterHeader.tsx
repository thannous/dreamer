import React, { useMemo } from "react";
import { Text, View } from "react-native";

import { ThemeLayout } from "@/shared/design/journalTheme";
import { getNoctaliaDesignTokens } from "@/shared/design/noctaliaDesign";
import { Fonts } from "@/shared/design/theme";
import { useTheme } from "@/shared/design/ThemeContext";
import { TypeScale } from '@/shared/design/typeScale';

interface LetterHeaderProps {
  letter: string;
  count: number;
  countLabel?: string;
}

export function LetterHeader({ letter, count, countLabel }: LetterHeaderProps) {
  const { colors, mode } = useTheme();
  const noctalia = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);

  return (
    <View
      style={{
        paddingHorizontal: ThemeLayout.spacing.lg20,
        paddingTop: ThemeLayout.spacing.sm,
        paddingBottom: ThemeLayout.spacing.sm,
        gap: 6,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: ThemeLayout.spacing.sm,
        }}
      >
        <Text
          selectable
          accessibilityRole="header"
          style={{
            fontFamily: Fonts.fraunces.bold,
            fontSize: TypeScale.h2.fontSize,
            lineHeight: 28,
            color: noctalia.text.primary,
          }}
        >
          {letter}
        </Text>
        <View
          style={{
            flex: 1,
            height: 1,
            backgroundColor: noctalia.surface.border,
            opacity: 0.4,
          }}
        />
        <Text
          selectable
          style={{
            fontFamily: Fonts.outfit.regular,
            fontSize: TypeScale.bodySm.fontSize,
            color: noctalia.text.tertiary,
            fontVariant: ["tabular-nums"],
          }}
        >
          {countLabel ?? count}
        </Text>
      </View>
    </View>
  );
}

import { Link } from 'expo-router';
import React, { memo, useMemo } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { SymbolArtwork } from '@/apps/dreamer/features/symbols/ui/SymbolArtwork';
import { SymbolLink, type SymbolDetailSource } from '@/apps/dreamer/features/symbols/ui/SymbolLink';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { ThemeLayout } from '@/shared/design/journalTheme';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { Fonts } from '@/shared/design/theme';
import { useTheme } from '@/shared/design/ThemeContext';
import { useSymbolContent } from '@/apps/dreamer/features/symbols/useSymbolContent';
import type { DreamSymbol, SymbolLanguage } from '@/apps/dreamer/features/symbols/types';
import { TID } from '@/shared/platform/testIDs';
import { TypeScale } from '@/shared/design/typeScale';

interface SymbolCardProps {
  symbol: DreamSymbol;
  language: SymbolLanguage;
  source: SymbolDetailSource;
  variant?: 'card' | 'row' | 'illustrated';
  /** A grid's own cover, its width over its height: taller than the wide strip, and framed on the symbol. */
  coverRatio?: number;
}

// The portraits hold their symbol above their middle: the sheet's title covers their foot.
const SUBJECT_POSITION = '50% 34%';

export const SymbolCard = memo(function SymbolCard({ symbol, language, source, variant = 'card', coverRatio }: SymbolCardProps) {
  const { colors, mode } = useTheme();
  const { fontScale } = useWindowDimensions();
  const isRow = variant === 'row';
  const illustrated = variant === 'illustrated';
  const noctalia = getNoctaliaDesignTokens(colors, mode);
  const name = symbol.names[language] ?? symbol.names.en;
  // Empty for the moment the language's content is first read, keeping the card's height.
  const description = useSymbolContent(language)?.[symbol.id]?.shortDescription ?? '';

  const glassBackground = noctalia.surface.raised;
  const cardStyle = useMemo(
    () => [
      isRow ? styles.row : illustrated ? styles.illustrated : styles.card,
      {
        backgroundColor: isRow ? 'transparent' : glassBackground,
        borderColor: noctalia.surface.border,
      },
    ],
    [glassBackground, isRow, illustrated, noctalia.surface.border],
  );
  const contentStyle = useMemo(() => [illustrated ? styles.caption : styles.content, { gap: 2 }], [illustrated]);
  const titleStyle = useMemo(
    () => [
      styles.title,
      (isRow || illustrated) && styles.rowTitle,
      {
        color: noctalia.text.primary,
      },
    ],
    [isRow, illustrated, noctalia.text.primary],
  );
  const descriptionStyle = useMemo(
    () => [
      styles.description,
      isRow && styles.rowDescription,
      {
        color: noctalia.text.secondary,
      },
    ],
    [isRow, noctalia.text.secondary],
  );
  // A zoom source takes one child with a plain style object.
  const artworkStyle = useMemo(
    () => StyleSheet.flatten([illustrated ? [styles.cover, { aspectRatio: coverRatio ?? 2 }] : styles.thumb, { backgroundColor: noctalia.surface.soft }]),
    [coverRatio, illustrated, noctalia.surface.soft],
  );

  return (
    <SymbolLink
      symbolId={symbol.id}
      language={language}
      source={source}
      accessibilityLabel={name}
      testID={TID.List.SymbolItem(symbol.id)}
      surfaceStyle={cardStyle}
      pressedStyle={isRow ? styles.rowPressed : styles.cardPressed}>
      {isRow || illustrated ? (
        <Link.AppleZoom>
          <View style={artworkStyle}>
            <SymbolArtwork symbolId={symbol.id} size={illustrated ? "poster" : "thumb"} position={coverRatio ? SUBJECT_POSITION : undefined} />
          </View>
        </Link.AppleZoom>
      ) : null}
      <View style={contentStyle}>
        <Text
          style={titleStyle}
          numberOfLines={isRow || illustrated ? undefined : 1}>
          {name}
        </Text>
        <Text
          style={descriptionStyle}
          numberOfLines={isRow ? (fontScale >= 1.6 ? undefined : 2) : 2}>
          {description}
        </Text>
      </View>
      {!illustrated && <IconSymbol name="chevron.right" size={16} color={noctalia.text.tertiary} />}
    </SymbolLink>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 16,
    marginHorizontal: 20,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowTitle: { fontFamily: Fonts.fraunces.medium, fontSize: TypeScale.h3.fontSize, lineHeight: TypeScale.h3.lineHeight },
  rowDescription: { fontSize: TypeScale.bodySm.fontSize, lineHeight: 21 },
  thumb: { width: 56, height: 56, borderRadius: 12, borderCurve: 'continuous', overflow: 'hidden', alignSelf: 'flex-start', marginTop: 2 },
  rowPressed: { opacity: 0.78 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ThemeLayout.spacing.md,
    paddingVertical: 14,
    paddingHorizontal: ThemeLayout.spacing.md,
    marginHorizontal: ThemeLayout.spacing.md,
    marginBottom: ThemeLayout.spacing.sm,
    borderRadius: ThemeLayout.borderRadius.md,
    borderCurve: 'continuous',
    borderWidth: 1,
  },
  illustrated: {
    flexGrow: 1,
    borderRadius: ThemeLayout.borderRadius.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  cover: { width: '100%', overflow: 'hidden' },
  caption: { padding: ThemeLayout.spacing.md },
  cardPressed: {
    opacity: 0.8,
    transform: [{ scale: 0.98 }],
  },
  content: {
    flex: 1,
  },
  title: {
    fontFamily: Fonts.outfit.medium,
    fontSize: TypeScale.body.fontSize,
  },
  description: {
    fontFamily: Fonts.outfit.regular,
    fontSize: TypeScale.bodySm.fontSize,
    lineHeight: TypeScale.bodySm.lineHeight,
  },
});

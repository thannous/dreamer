import React, { memo, useCallback } from 'react';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { PressableScale } from '@/shared/ui/motion';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { Fonts } from '@/shared/design/theme';
import { useTheme } from '@/shared/design/ThemeContext';
import type { DreamGuide, DreamGuideLanguage } from '@/apps/dreamer/features/guides/types';
import type { GuideReadingStatus } from '@/apps/dreamer/features/guides/reading';
import { getDreamGuideContent, getDreamGuideIcon } from '@/apps/dreamer/features/guides/service';
import { TypeScale } from '@/shared/design/typeScale';

interface DreamGuideCardProps {
  guide: DreamGuide;
  language: DreamGuideLanguage;
  metaLabel?: string;
  progressLabel?: string;
  /** Where the reader is in this guide; its label is `progressLabel`. */
  status?: GuideReadingStatus;
  onPress: (id: string) => void;
  showSeparator?: boolean;
  /** The row's place in a grid of guides. */
  style?: ViewStyle;
}

export const DreamGuideCard = memo(function DreamGuideCard({
  guide,
  language,
  metaLabel,
  progressLabel,
  status,
  onPress,
  showSeparator = true,
  style,
}: DreamGuideCardProps) {
  const { colors, mode } = useTheme();
  const noctalia = getNoctaliaDesignTokens(colors, mode);
  const content = getDreamGuideContent(guide, language);
  const handlePress = useCallback(() => onPress(guide.id), [guide.id, onPress]);

  return (
    <PressableScale
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={[content.title, metaLabel, progressLabel].filter(Boolean).join(' · ')}
      accessibilityHint={content.metaDescription}
      testID={`dream-guide-${guide.id}`}
      // Adjacent reading rows already provide a generous, separate touch target.
      hitSlop={0}
      style={[
        styles.row,
        { borderBottomColor: noctalia.surface.border, borderBottomWidth: showSeparator ? 1 : 0 },
        style,
      ]}
    >
      <View accessible={false} style={styles.iconWrap}>
        <IconSymbol name={getDreamGuideIcon(guide.id)} size={24} color={noctalia.accent.text} />
      </View>
      <View style={styles.copy}>
        <View style={styles.titleRow}>
          <Text style={[styles.title, { color: noctalia.text.primary }]}>
            {content.title}
          </Text>
          <View accessible={false} style={styles.chevron}>
            <IconSymbol name="chevron.right" size={18} color={noctalia.text.tertiary} />
          </View>
        </View>
        <Text style={[styles.description, { color: noctalia.text.secondary }]}>
          {content.metaDescription}
        </Text>
        {metaLabel || progressLabel ? (
          <View style={styles.metaRow}>
            {metaLabel ? <Text style={[styles.metadata, { color: noctalia.accent.text }]}>{metaLabel}</Text> : null}
            {progressLabel ? (
              <View style={styles.status}>
                {status === 'completed' ? (
                  <View accessible={false}>
                    <IconSymbol name="checkmark.circle.fill" size={14} color={noctalia.accent.text} />
                  </View>
                ) : status === 'inProgress' ? (
                  <View accessible={false} style={[styles.dot, { backgroundColor: noctalia.accent.base }]} />
                ) : null}
                <Text testID={`guide-progress-${guide.id}`}
                  style={[styles.metadata, {
                    color: status === 'completed' ? noctalia.accent.text
                      : status === 'inProgress' ? noctalia.text.primary : noctalia.text.secondary,
                  }]}>
                  {progressLabel}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}
      </View>
    </PressableScale>
  );
});

const styles = StyleSheet.create({
  row: {
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 16,
  },
  iconWrap: {
    width: 32,
    minHeight: 24,
    paddingTop: 2,
    flexShrink: 0,
    alignItems: 'center',
  },
  copy: {
    flex: 1,
    minWidth: 0,
    gap: 6,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  title: {
    flex: 1,
    minWidth: 0,
    fontFamily: Fonts.fraunces.semiBold,
    fontSize: TypeScale.h3.fontSize,
    lineHeight: 24,
  },
  chevron: {
    paddingTop: 3,
    flexShrink: 0,
  },
  description: {
    fontFamily: Fonts.outfit.regular,
    fontSize: TypeScale.bodySm.fontSize,
    lineHeight: 20,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 14,
    rowGap: 4,
  },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  metadata: {
    fontFamily: Fonts.outfit.medium,
    fontSize: TypeScale.caption.fontSize,
    lineHeight: 17,
  },
});

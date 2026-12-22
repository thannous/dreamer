import { Image, type ImageSource } from 'expo-image';
import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getPictureCachePolicy } from '@/apps/dreamer/core/dream/images';
import { ArtworkStatusBar } from '@/apps/dreamer/core/ui/ArtworkStatusBar';
import { useMessageListContext } from '@/apps/dreamer/features/chat/ChatContext';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { useTheme } from '@/shared/design/ThemeContext';
import { Fonts } from '@/shared/design/theme';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { EASING, PressableScale } from '@/shared/ui/motion';

const BAR_HEIGHT = 60;

type ChatTopBarProps = {
  title: string;
  thumbnail?: ImageSource | null;
  onBack: () => void;
  backLabel: string;
  /** Scroll offset past which the dream's name joins the bar: the bottom of the header painting. */
  revealAfter: number;
  /** Two facing pages: the dream is on the left page, the bar keeps only the way back. */
  backOnly?: boolean;
};

/**
 * The conversation's head: the way back over the dream's painting, then, once the painting
 * has scrolled away, a paper bar that names the dream so the reader always knows which one
 * the conversation is about.
 */
export function ChatTopBar({ title, thumbnail, onBack, backLabel, revealAfter, backOnly = false }: ChatTopBarProps) {
  const insets = useSafeAreaInsets();
  const { colors, mode, shadows } = useTheme();
  const noctalia = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);
  const { scrollY } = useMessageListContext();
  const revealStyle = useAnimatedStyle(() => ({
    opacity: withTiming(!backOnly && scrollY.get() > revealAfter ? 1 : 0, { duration: 180, easing: EASING.out }),
  }), [backOnly, revealAfter, scrollY]);

  return (
    <View pointerEvents="box-none" style={[styles.root, { height: insets.top + BAR_HEIGHT }]}>
      <ArtworkStatusBar inset={insets.top} ground={noctalia.screen.background} />
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.paper, {
        backgroundColor: noctalia.screen.background,
        borderBottomColor: noctalia.surface.border,
      }, revealStyle]} />
      <View pointerEvents="box-none" style={[styles.row, { paddingTop: insets.top + 8 }]}>
        <PressableScale
          onPress={onBack}
          style={[styles.back, shadows.lg, {
            backgroundColor: noctalia.surface.raised,
            borderColor: noctalia.surface.border,
          }]}
          accessibilityRole="button"
          accessibilityLabel={backLabel}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <IconSymbol name="chevron.left" size={22} color={noctalia.accent.text} />
        </PressableScale>
        {backOnly ? null : (
          <Animated.View pointerEvents="none" style={[styles.name, revealStyle]}
            accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {thumbnail ? <Image source={thumbnail} style={styles.thumbnail} contentFit="cover" cachePolicy={getPictureCachePolicy(thumbnail.uri)} /> : null}
            <Text numberOfLines={1} style={[styles.title, { color: noctalia.text.primary }]}>{title}</Text>
          </Animated.View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 50 },
  paper: { borderBottomWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20 },
  back: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10 },
  thumbnail: { width: 32, height: 32, borderRadius: 8 },
  title: { flexShrink: 1, fontFamily: Fonts.fraunces.semiBold, fontSize: 17, lineHeight: 22 },
});

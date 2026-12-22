import { LinearGradient } from 'expo-linear-gradient';
import React, { type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { DreamTheme } from '@/apps/dreamer/core/types';
import { JournalCardSeal } from './JournalCardSeal';
import { JournalPaper } from '@/apps/dreamer/features/journal/ui/JournalPaper';
import { RUNNING_HEAD_GAP, RUNNING_HEAD_HEIGHT } from '@/apps/dreamer/features/journal/ui/JournalRunningHead';
import { useTheme } from '@/shared/design/ThemeContext';
import { journalAppearance, journalPlateLayout, journalStatusBarOpacity, PLATE_FOOT } from './journalAppearance';
import { JournalPaintingEdge } from './JournalPaintingEdge';

/** One fade, fixed over the reading or drawn at rest on the turning page. */
export function JournalStatusBar({ inset, paper, picture, scrollY }: {
  inset: number;
  paper: string;
  picture?: { pictureTop: number; pictureHeight: number };
  scrollY?: SharedValue<number>;
}) {
  const opacity = useAnimatedStyle(() => ({
    opacity: picture
      ? journalStatusBarOpacity(scrollY?.get() ?? 0, inset, picture.pictureTop, picture.pictureHeight)
      : 1,
  }));
  const height = inset + 24;
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, right: 0, top: 0 }, opacity]}>
      <LinearGradient colors={[paper, paper, paper + '00']} locations={[0, inset / height, 1]} style={{ height }} />
    </Animated.View>
  );
}

/** The painting moves around the heading. The reader's scroll and prose never remount. */
export function JournalCoverPlate({ height, titleHeight, picture, sealTheme, head, children, testID, fixedStatusBar }: {
  height: number;
  /** The name's measured height, which the band beneath it follows. */
  titleHeight: number | null;
  /** Without a painting the journal's own seal occupies the same space. */
  picture: ReactNode;
  fixedStatusBar?: boolean;
  sealTheme?: DreamTheme;
  head: ReactNode;
  /** The dream's name, date and details. */
  children: ReactNode;
  testID?: string;
}) {
  const insets = useSafeAreaInsets();
  const { mode, ambience } = useTheme();
  const ink = journalAppearance(mode, ambience);
  const layout = journalPlateLayout(height, titleHeight, insets.top, ink.light);
  const headTop = insets.top + 76 - RUNNING_HEAD_HEIGHT - RUNNING_HEAD_GAP;

  const sealInset = ink.light ? 0 : headTop + RUNNING_HEAD_HEIGHT + RUNNING_HEAD_GAP;

  // The painting takes the room the heading leaves, above it or beneath, and a long heading makes the
  // plate taller: both stand in their place from the first frame, before the heading has been measured.
  return (
    <View testID={testID} className="relative overflow-hidden"
      style={{ minHeight: height, backgroundColor: ink.paper, flexDirection: ink.light ? 'column-reverse' : 'column' }}>
      <View className="flex-1 overflow-hidden" style={{ minHeight: layout.pictureLeast, marginBottom: ink.light ? PLATE_FOOT : 0 }}>
        {picture ? <>
          {picture}
          <JournalPaintingEdge paper={ink.paper} wash={ink.light} bottom={Math.min(146, layout.pictureHeight * 0.38)} />
        </> : (
          <View pointerEvents="none" className="absolute inset-0" style={{ top: sealInset }}>
            <JournalCardSeal theme={sealTheme} coverHeight={layout.pictureHeight - sealInset} />
          </View>
        )}
      </View>
      <JournalPaper />
      {!fixedStatusBar && picture && !ink.light && insets.top > 0 ? (
        <JournalStatusBar inset={insets.top} paper={ink.paper} picture={layout} />
      ) : null}
      <View pointerEvents="box-none" className="absolute left-0 right-0" style={{ top: headTop }}>{head}</View>
      <View pointerEvents="box-none" className="px-4" style={{ marginTop: ink.light ? layout.titleTop : 0 }}>
        {children}
      </View>
    </View>
  );
}

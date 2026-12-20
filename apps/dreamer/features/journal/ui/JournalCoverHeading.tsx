import React from 'react';
import { Text, View } from 'react-native';

import { repeatsOpening } from '@/apps/dreamer/core/lib/textPreview';
import { userTextDirectionStyle } from '@/apps/dreamer/core/dream/textDirection';
import { useTheme } from '@/shared/design/ThemeContext';
import { journalAppearance } from './journalAppearance';

/** The same setting for the live page and the leaf about to turn. */
export function JournalCoverHeading({ title, transcript, date, time, titleScale, dateScale }: {
  title: string; transcript: string; date: string; time: string; titleScale: number; dateScale: number;
}) {
  const { mode, ambience } = useTheme();
  const ink = journalAppearance(mode, ambience);
  // A copied first sentence belongs to the story. Keep both lines without printing the date twice.
  const copied = repeatsOpening(title, transcript);
  const heading = copied ? date : title;
  return (
    <View className="items-center gap-1.5 pb-2">
      <Text allowFontScaling={false} className="text-center font-sans-medium uppercase"
        style={{ color: ink.accent, fontSize: 12 * dateScale, lineHeight: 18 * dateScale, letterSpacing: 1.45 }}>
        {copied ? time : date + ' · ' + time}
      </Text>
      <Text accessibilityRole="header" allowFontScaling={false} className="w-full font-display"
        style={[userTextDirectionStyle(heading), { color: ink.title, fontSize: 35 * titleScale,
          lineHeight: 41 * titleScale, letterSpacing: -0.85, textAlign: 'center' }]}>
        {heading}
      </Text>
    </View>
  );
}

import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';

import { useContentWindow } from '@/shared/design/ContentWindowContext';
import { TABLET_BREAKPOINT } from '@/shared/design/layout';
import { useTheme } from '@/shared/design/ThemeContext';
import { journalAppearance } from './journalAppearance';

/** Fade into the paper at both ends. In a split layout stay inside the current column. */
export function JournalSeparator({ testID, betweenCards = false }: { testID: string; betweenCards?: boolean }) {
  const { mode, ambience } = useTheme();
  const { light } = journalAppearance(mode, ambience);
  const { width } = useContentWindow();
  return (
    <LinearGradient
      testID={testID}
      pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      colors={light ? ['#88482400', '#88482439', '#88482400'] : ['#E4D7FF00', '#E4D7FF32', '#E4D7FF00']}
      start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }}
      style={{
        alignSelf: 'center', width: width < TABLET_BREAKPOINT ? width * 0.9 : '90%',
        maxWidth: '100%', height: 1,
        // A card already leaves 48 pt above the line. Rows have their own vertical padding.
        marginTop: betweenCards ? 11 : 8,
        marginBottom: betweenCards ? (light ? 31 : 30) : 8,
      }}
    />
  );
}

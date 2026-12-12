import { Image } from 'expo-image';
import React from 'react';
import { View } from 'react-native';

import { getSessionArtwork } from '@/constants/catalogArtwork';
import { Themes, type ThemeMode } from '@/constants/theme';
import { PROGRAM_SESSIONS, type ProgramId } from '@/content/programs';

/** The same arch as the player, cropped to a book cover for the shelf. */
export function ProgramCover({ id, appearance, size, index = 0 }: {
  id: ProgramId;
  appearance: ThemeMode;
  size: number;
  index?: number;
}) {
  const shape = {
    borderTopLeftRadius: size / 2,
    borderTopRightRadius: size / 2,
    borderBottomLeftRadius: size / 7,
    borderBottomRightRadius: size / 7,
  };
  return (
    <View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={{ ...shape, width: size, height: size * 1.24, borderWidth: 1,
        borderColor: Themes[appearance].accentBorder, padding: 3 }}>
      <Image
        accessible={false}
        source={getSessionArtwork(PROGRAM_SESSIONS[id][index], appearance)}
        contentFit="cover"
        style={{ ...shape, flex: 1 }}
      />
    </View>
  );
}

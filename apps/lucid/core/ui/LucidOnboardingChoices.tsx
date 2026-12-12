import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { LucidGoal } from '@/apps/lucid/core/lib/model';
import { getLucidPalette, LucidIcon, LucidPress, LucidRadius, LucidSpace, LucidType } from '@/apps/lucid/core/theme';
import { useTheme } from '@/shared/design/ThemeContext';

const GOAL_ICONS = {
  first_lucid_dream: 'eye-outline',
  improve_recall: 'book-outline',
  more_frequent_lucidity: 'sparkles-outline',
  stabilize_lucidity: 'leaf-outline',
} as const satisfies Record<LucidGoal, React.ComponentProps<typeof Ionicons>['name']>;

export function LucidOnboardingChoice({
  title, description, selected, goal, onPress, testID,
}: {
  title: string;
  description: string;
  selected: boolean;
  goal?: LucidGoal;
  onPress: () => void;
  testID: string;
}) {
  const { colors, mode } = useTheme();
  const palette = getLucidPalette(colors, mode);
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={title}
      accessibilityHint={description}
      accessibilityState={{ checked: selected, selected }}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.choice,
        {
          backgroundColor: selected ? palette.accentSoft : palette.surface,
          borderColor: selected ? palette.accent : palette.border,
          opacity: pressed ? LucidPress.opacity : 1,
        },
      ]}
    >
      {goal ? <Ionicons name={GOAL_ICONS[goal]} color={palette.accent} size={LucidIcon.md} /> : null}
      <View style={styles.copy}>
        <Text style={[styles.title, { color: palette.text }]}>{title}</Text>
        {selected ? <Text style={[styles.description, { color: palette.textSecondary }]}>{description}</Text> : null}
      </View>
      <Ionicons
        name={selected ? 'checkmark-circle' : 'ellipse-outline'}
        color={selected ? palette.accent : palette.borderInteractive}
        size={LucidIcon.md}
      />
    </Pressable>
  );
}

export function LucidSegmentedProgress({
  current,
  label,
  total,
}: {
  current: number;
  label: string;
  total: number;
}) {
  const { colors, mode } = useTheme();
  const palette = getLucidPalette(colors, mode);

  return (
    <View
      accessibilityLabel={label}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 1, max: total, now: current }}
      style={styles.progress}
    >
      {Array.from({ length: total }, (_, index) => (
        <View
          key={index}
          style={[
            styles.progressSegment,
            { backgroundColor: index < current ? palette.accent : palette.border },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  choice: {
    minHeight: 48, paddingVertical: LucidSpace.sm, paddingHorizontal: LucidSpace.md,
    borderRadius: LucidRadius.lg, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: LucidSpace.md,
  },
  copy: { flex: 1, gap: LucidSpace.xs },
  title: { fontFamily: 'Outfit_500Medium', fontSize: LucidType.body[0], lineHeight: LucidType.body[1] },
  description: { fontFamily: 'Outfit_400Regular', fontSize: LucidType.bodySm[0], lineHeight: LucidType.bodySm[1] },
  progress: { flex: 1, minWidth: 90, flexDirection: 'row', gap: LucidSpace.sm },
  progressSegment: { flex: 1, height: 4, borderRadius: LucidRadius.full },
});

import { BlurView } from 'expo-blur';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';

import { GrainOverlay } from '@/components/atmosphere/GrainOverlay';
import { Button, Chip, IconSymbol, Text } from '@/components/ui';
import { GlassOpacity, Radius, Themes, type ThemeMode } from '@/constants/theme';
import { useTranslation } from '@/context/LanguageContext';
import type { BreathDurationMinutes } from '@/content/breathing';

type DurationOption = {
  label: string;
  value: BreathDurationMinutes;
};

type Props = {
  actionLabel: string;
  /** While the breath runs, « Pause » steps back to an outline so the ring
   * keeps the eye; the filled button returns whenever there is a decision. */
  actionQuiet?: boolean;
  appearance: ThemeMode;
  compact: boolean;
  durationLabel: string;
  durationMin: BreathDurationMinutes;
  durations: readonly DurationOption[];
  showDurations: boolean;
  soundEnabled: boolean;
  soundLabel: string;
  soundName: string;
  soundTestID: string;
  testID: string;
  onAction: () => void;
  onDurationChange: (minutes: BreathDurationMinutes) => void;
  onToggleSound: () => void;
  hapticEnabled?: boolean;
  hapticLabel?: string;
  hapticName?: string;
  hapticTestID?: string;
  onToggleHaptic?: () => void;
  voiceEnabled?: boolean;
  voiceLabel?: string;
  voiceName?: string;
  voiceTestID?: string;
  onToggleVoice?: () => void;
};

/** The trainer's sole glass surface: setup and transport share one shelf. */
export function TrainerControls({
  actionLabel,
  actionQuiet = false,
  appearance,
  compact,
  durationLabel,
  durationMin,
  durations,
  showDurations,
  soundEnabled,
  soundLabel,
  soundName,
  soundTestID,
  testID,
  onAction,
  onDurationChange,
  onToggleSound,
  hapticEnabled = false,
  hapticLabel,
  hapticName,
  hapticTestID,
  onToggleHaptic,
  voiceEnabled = false,
  voiceLabel,
  voiceName,
  voiceTestID,
  onToggleVoice,
}: Props) {
  const colors = Themes[appearance];
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const assistance = [
    {
      testID: soundTestID,
      label: soundLabel,
      name: soundName,
      enabled: soundEnabled,
      onToggle: onToggleSound,
    },
    voiceTestID && voiceLabel && voiceName && onToggleVoice
      ? {
          testID: voiceTestID,
          label: voiceLabel,
          name: voiceName,
          enabled: voiceEnabled,
          onToggle: onToggleVoice,
        }
      : null,
    hapticTestID && hapticLabel && hapticName && onToggleHaptic
      ? {
          testID: hapticTestID,
          label: hapticLabel,
          name: hapticName,
          enabled: hapticEnabled,
          onToggle: onToggleHaptic,
        }
      : null,
  ].filter((item): item is NonNullable<typeof item> => item !== null);

  return (
    <View
      className={`mx-gutter mb-2 overflow-hidden rounded-xl border border-hairline ${compact ? 'shrink' : ''}`}
      style={{ borderRadius: Radius.xl }}>
      <BlurView
        intensity={appearance === 'dark' ? 24 : 16}
        tint={appearance}
        style={{
          backgroundColor: colors.glassTint + toHex(GlassOpacity[appearance]),
        }}>
        <GrainOverlay opacity={appearance === 'dark' ? 0.035 : 0.022} />
        <View className={`gap-2 ${compact ? 'p-3' : 'p-4'}`} style={{ zIndex: 1 }}>
          {showDurations ? (
            <View className="gap-2 pb-2">
              <Text variant="overline" className="text-center">{durationLabel}</Text>
              <View className="flex-row flex-wrap items-center justify-center gap-2">
                {durations.map(({ label, value }) => (
                  <Chip
                    compact={compact}
                    key={value}
                    className="shrink-0"
                    label={label}
                    selected={durationMin === value}
                    onPress={() => onDurationChange(value)}
                  />
                ))}
              </View>
            </View>
          ) : null}

          <Button
            testID={testID}
            luminous
            label={actionLabel}
            variant={actionQuiet ? 'secondary' : 'primary'}
            onPress={() => {
              setExpanded(false);
              onAction();
            }}
          />

          {assistance.length > 1 ? (
            <Pressable
              testID="btn.breathe.guidance"
              accessibilityRole="button"
              accessibilityLabel={t('trainer.guidance')}
              accessibilityState={{ expanded }}
              onPress={() => setExpanded((open) => !open)}
              className="min-h-12 flex-row items-center justify-center gap-2 active:opacity-70">
              <IconSymbol name="waveform" color={colors.accentText} size={19} />
              <Text variant="label">{t('trainer.guidance')}</Text>
              <IconSymbol
                name={expanded ? 'chevron.up' : 'chevron.down'}
                color={colors.accentText}
                size={18}
              />
            </Pressable>
          ) : null}
          {expanded || assistance.length === 1 ? (
            <View className="flex-row flex-wrap items-center justify-center gap-2">
              {assistance.map((item) => (
                <AssistanceSwitch
                  key={item.testID}
                  {...item}
                  onColor={colors.textOnAccent}
                />
              ))}
            </View>
          ) : null}
        </View>
      </BlurView>
    </View>
  );
}

function AssistanceSwitch({
  enabled,
  label,
  name,
  onColor,
  onToggle,
  testID,
}: {
  enabled: boolean;
  label: string;
  name: string;
  onColor: string;
  onToggle: () => void;
  testID: string;
}) {
  // Both states are drawn: an outlined pill with a check when on, a quieter
  // pill with an empty mark when off. A lone trailing check left the « off »
  // options looking like plain labels.
  return (
    <Pressable
      testID={testID}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: enabled }}
      hitSlop={8}
      onPress={onToggle}
      className={`min-h-12 shrink-0 flex-row items-center justify-center gap-2 rounded-full border px-2.5 py-2 active:opacity-70 ${
        enabled ? 'border-champagne-text' : 'border-hairline'
      }`}>
      <Text variant="caption" tone={enabled ? 'default' : 'muted'}>
        {name}
      </Text>
      <View
        testID={`${testID}.state`}
        className={`h-4 w-4 items-center justify-center rounded-full border ${
          enabled ? 'border-champagne bg-champagne' : 'border-ivory-muted'
        }`}>
        {enabled ? <IconSymbol name="checkmark" color={onColor} size={11} /> : null}
      </View>
    </Pressable>
  );
}

const toHex = (opacity: number): string =>
  Math.round(opacity * 255)
    .toString(16)
    .padStart(2, '0');

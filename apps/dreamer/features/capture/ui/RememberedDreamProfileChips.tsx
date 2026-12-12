import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { IconSymbol } from '@/shared/ui/icon-symbol';
import { DURATION, Reveal } from '@/shared/ui/motion';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { Fonts } from '@/shared/design/theme';
import { useTheme } from '@/shared/design/ThemeContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { TID } from '@/shared/platform/testIDs';
import type {
  DreamApproximatePeriod,
  DreamStrongestFragment,
  RememberedDreamKind,
} from '@/apps/dreamer/core/types';

type RememberedOption<T extends string> = {
  value: T;
  labelKey: string;
};

const KIND_OPTIONS: RememberedOption<RememberedDreamKind>[] = [
  { value: 'old', labelKey: 'recording.remembered_profile.kind.old' },
  { value: 'recurring', labelKey: 'recording.remembered_profile.kind.recurring' },
  { value: 'nightmare', labelKey: 'recording.remembered_profile.kind.nightmare' },
  { value: 'lucid', labelKey: 'recording.remembered_profile.kind.lucid' },
  { value: 'meaningful', labelKey: 'recording.remembered_profile.kind.meaningful' },
  { value: 'person', labelKey: 'recording.remembered_profile.kind.person' },
];

const PERIOD_OPTIONS: RememberedOption<DreamApproximatePeriod>[] = [
  { value: 'recent', labelKey: 'recording.remembered_profile.period.recent' },
  { value: 'months_ago', labelKey: 'recording.remembered_profile.period.months_ago' },
  { value: 'years_ago', labelKey: 'recording.remembered_profile.period.years_ago' },
  { value: 'childhood', labelKey: 'recording.remembered_profile.period.childhood' },
  { value: 'unknown', labelKey: 'recording.remembered_profile.period.unknown' },
];

const FRAGMENT_OPTIONS: RememberedOption<DreamStrongestFragment>[] = [
  { value: 'place', labelKey: 'recording.remembered_profile.fragment.place' },
  { value: 'person', labelKey: 'recording.remembered_profile.fragment.person' },
  { value: 'sensation', labelKey: 'recording.remembered_profile.fragment.sensation' },
  { value: 'image', labelKey: 'recording.remembered_profile.fragment.image' },
  { value: 'fear', labelKey: 'recording.remembered_profile.fragment.fear' },
  { value: 'color', labelKey: 'recording.remembered_profile.fragment.color' },
];

type RememberedDreamProfileChipsProps = {
  presentation?: 'accordion' | 'form';
  rememberedKind?: RememberedDreamKind;
  approximatePeriod?: DreamApproximatePeriod;
  strongestFragment?: DreamStrongestFragment;
  disabled?: boolean;
  onRememberedKindChange: (value: RememberedDreamKind | undefined) => void;
  onApproximatePeriodChange: (value: DreamApproximatePeriod | undefined) => void;
  onStrongestFragmentChange: (value: DreamStrongestFragment | undefined) => void;
};

export function RememberedDreamSummary({
  rememberedKind, approximatePeriod, strongestFragment, disabled, onOpen, singleRow,
  onRememberedKindChange, onApproximatePeriodChange, onStrongestFragmentChange,
}: RememberedDreamProfileChipsProps & { onOpen: () => void; singleRow?: boolean }) {
  const { colors, mode } = useTheme();
  const tokens = getNoctaliaDesignTokens(colors, mode);
  const { t } = useTranslation();
  const choices = [
    { field: 'kind', option: KIND_OPTIONS.find(item => item.value === rememberedKind), remove: () => onRememberedKindChange(undefined) },
    { field: 'period', option: PERIOD_OPTIONS.find(item => item.value === approximatePeriod), remove: () => onApproximatePeriodChange(undefined) },
    { field: 'fragment', option: FRAGMENT_OPTIONS.find(item => item.value === strongestFragment), remove: () => onStrongestFragmentChange(undefined) },
  ];
  const controls = (
    <View style={[styles.chipRow, styles.summary, singleRow && styles.singleRow]} testID={TID.Component.RememberedDreamMetadata}>
      <Pressable accessibilityRole="button" disabled={disabled} onPress={onOpen}
        accessibilityLabel={t('recording.remembered_profile.accordion_title')}
        accessibilityHint={t('recording.remembered_profile.expand_hint')}
        testID={TID.Button.RememberedDreamMetadataToggle}
        style={[styles.summaryButton, { borderColor: tokens.surface.borderStrong }]}>
        <IconSymbol name="slider.horizontal.3" size={18} color={tokens.accent.text} />
        {!choices.some(({ option }) => option) ? (
          <Text style={[styles.chipText, { color: tokens.accent.text }]}>{t('recording.remembered_profile.edit')}</Text>
        ) : null}
      </Pressable>
      {choices.map(({ field, option, remove }) => option ? (
        <Pressable key={field} disabled={disabled} accessibilityRole="button" onPress={remove}
          accessibilityLabel={t('recording.remembered_profile.remove', { detail: t(option.labelKey) })}
          testID={`btn.recording.remembered.remove.${field}`}
          style={[styles.summaryButton, singleRow && styles.compactButton, { backgroundColor: tokens.surface.active, borderColor: tokens.surface.border }]}>
          <Text style={[styles.chipText, singleRow && styles.compactLabel, { color: tokens.text.primary, flexShrink: 1 }]}>{t(option.labelKey)}</Text>
          <IconSymbol name="xmark" size={12} color={tokens.text.secondary} />
        </Pressable>
      ) : null)}
    </View>
  );
  return singleRow ? (
    <ScrollView horizontal keyboardShouldPersistTaps="handled" style={styles.summaryScroll}>
      {controls}
    </ScrollView>
  ) : controls;
}

export function RememberedDreamProfileChips({
  presentation = 'accordion',
  rememberedKind,
  approximatePeriod,
  strongestFragment,
  disabled = false,
  onRememberedKindChange,
  onApproximatePeriodChange,
  onStrongestFragmentChange,
}: RememberedDreamProfileChipsProps) {
  const { colors, mode } = useTheme();
  const noctalia = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);

  const renderChip = <T extends string>({
    option,
    selected,
    onPress,
    testID,
  }: {
    option: RememberedOption<T>;
    selected: boolean;
    onPress: () => void;
    testID: string;
  }) => (
    <Pressable
      key={option.value}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? noctalia.action.primary : noctalia.surface.soft,
          borderColor: selected ? noctalia.action.primaryBorder : noctalia.surface.border,
          opacity: disabled ? 0.62 : pressed ? 0.78 : 1,
        },
      ]}
      testID={testID}
    >
      <Text
        style={[
          styles.chipText,
          { color: selected ? noctalia.action.primaryText : noctalia.text.secondary },
        ]}
      >
        {t(option.labelKey)}
      </Text>
    </Pressable>
  );

  const profileFields = (
    <View style={styles.expandedContent} testID={TID.Component.RememberedDreamProfileChips}>
      <ChipGroup label={t('recording.remembered_profile.kind_label')}>
        {KIND_OPTIONS.map((option) =>
          renderChip({
            option,
            selected: rememberedKind === option.value,
            onPress: () => onRememberedKindChange(rememberedKind === option.value ? undefined : option.value),
            testID: TID.Button.RememberedDreamKind(option.value),
          })
        )}
      </ChipGroup>

      <ChipGroup label={t('recording.remembered_profile.period_label')}>
        {PERIOD_OPTIONS.map((option) =>
          renderChip({
            option,
            selected: approximatePeriod === option.value,
            onPress: () => onApproximatePeriodChange(approximatePeriod === option.value ? undefined : option.value),
            testID: TID.Button.RememberedDreamPeriod(option.value),
          })
        )}
      </ChipGroup>

      <ChipGroup label={t('recording.remembered_profile.fragment_label')}>
        {FRAGMENT_OPTIONS.map((option) =>
          renderChip({
            option,
            selected: strongestFragment === option.value,
            onPress: () => onStrongestFragmentChange(strongestFragment === option.value ? undefined : option.value),
            testID: TID.Button.RememberedDreamFragment(option.value),
          })
        )}
      </ChipGroup>
    </View>
  );

  if (presentation === 'form') {
    return profileFields;
  }

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: noctalia.surface.soft,
          borderColor: noctalia.surface.border,
        },
      ]}
      testID={TID.Component.RememberedDreamMetadata}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded, disabled }}
        accessibilityHint={t(
          expanded
            ? 'recording.remembered_profile.collapse_hint'
            : 'recording.remembered_profile.expand_hint'
        )}
        disabled={disabled}
        onPress={() => setExpanded((current) => !current)}
        style={styles.toggle}
        testID={TID.Button.RememberedDreamMetadataToggle}
      >
        <View style={styles.toggleCopy}>
          <View style={styles.titleRow}>
            <Text style={[styles.title, { color: noctalia.text.secondary }]}>
              {t('recording.remembered_profile.accordion_title')}
            </Text>
            <View
              style={[
                styles.optionalBadge,
                {
                  backgroundColor: 'transparent',
                  borderColor: noctalia.surface.border,
                },
              ]}
            >
              <Text style={[styles.optionalBadgeText, { color: noctalia.text.tertiary }]}>
                {t('recording.remembered_profile.optional_badge')}
              </Text>
            </View>
          </View>
          <Text style={[styles.toggleDescription, { color: noctalia.text.tertiary }]}>
            {t('recording.remembered_profile.title')}
          </Text>
        </View>
        <IconSymbol
          name={expanded ? 'chevron.up' : 'chevron.down'}
          size={18}
          color={noctalia.text.tertiary}
        />
      </Pressable>

      {expanded ? <Reveal distance={-4} duration={DURATION.fast}>{profileFields}</Reveal> : null}
    </View>
  );
}

function ChipGroup({ label, children }: { label: string; children: React.ReactNode }) {
  const { colors, mode } = useTheme();
  const noctalia = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);
  return (
    <View style={styles.group}>
      <Text style={[styles.groupLabel, { color: noctalia.text.secondary }]}>{label}</Text>
      <View style={styles.chipRow}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  summary: { width: '100%', maxWidth: 512, alignSelf: 'center', paddingBottom: 8, gap: 4 },
  summaryScroll: { flexGrow: 0, flexShrink: 0, maxWidth: 512, marginHorizontal: -8 },
  singleRow: { flexWrap: 'nowrap', width: 'auto', maxWidth: undefined, gap: 2 },
  compactButton: { paddingHorizontal: 3, gap: 2 },
  compactLabel: { fontSize: 12 },
  summaryButton: {
    flexDirection: 'row', gap: 3, maxWidth: '100%', minHeight: 44, minWidth: 44, paddingHorizontal: 6,
    justifyContent: 'center', alignItems: 'center', borderRadius: 22, borderWidth: StyleSheet.hairlineWidth,
  },
  card: {
    width: '100%',
    maxWidth: 512,
    alignSelf: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    borderCurve: 'continuous',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  toggle: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  toggleCopy: {
    flex: 1,
    gap: 5,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  optionalBadge: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  optionalBadgeText: {
    fontFamily: Fonts.outfit.medium,
    fontSize: 12,
    lineHeight: 16,
  },
  toggleDescription: {
    fontFamily: Fonts.outfit.regular,
    fontSize: 12,
    lineHeight: 17,
  },
  expandedContent: {
    gap: 14,
    paddingTop: 14,
  },
  title: {
    fontFamily: Fonts.outfit.medium,
    fontSize: 14,
    lineHeight: 19,
  },
  group: {
    gap: 8,
  },
  groupLabel: {
    fontFamily: Fonts.outfit.medium,
    fontSize: 12,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    minHeight: 44,
    minWidth: 44,
    borderWidth: 1,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipText: {
    fontFamily: Fonts.outfit.medium,
    fontSize: 13,
    textAlign: 'center',
  },
});

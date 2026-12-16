import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { DreamAnalysis } from '@/apps/dreamer/core/types';
import { Fonts } from '@/shared/design/theme';
import { getNoctaliaPalette } from '@/shared/design/noctaliaPalette';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { PressableScale } from '@/shared/ui/motion';
import type { SkyText, SkyWorld } from './skyWorlds';

export type SkyScene = SkyText & {
  world: SkyWorld;
  selected: DreamAnalysis;
  select: (dream: DreamAnalysis, replay?: boolean) => void;
  replay: boolean;
  moving: boolean;
  reduced: boolean;
  onOpenDream: (dream: DreamAnalysis) => void;
};

const night = getNoctaliaPalette('dark');
export const skyInk = {
  ivory: night.title, gold: night.accent, silver: night.fullMoon.rim, glass: night.navGlass.tint,
  rule: night.navGlass.highlight[0], shadow: night.background, blue: '#080d20',
  paper: '#f4e6cc', navy: '#152845', ochre: '#79502a',
};

export function SkyPager({ count, index, select, id, label, t, paper = false, heading }: {
  count: number;
  index: number;
  select: (next: number) => void;
  id: string;
  label: string;
  t: SkyText['t'];
  paper?: boolean;
  heading?: string;
}) {
  const color = paper ? skyInk.ochre : skyInk.gold;
  const arrow = (previous: boolean) => {
    const action = previous ? 'previous' : 'next';
    return count > 1 ? (
      <PressableScale accessibilityRole="button" accessibilityLabel={t(`trends.voyage.${action}`)} hitSlop={0}
        testID={`${id}.${action}`} style={[styles.arrow, { borderColor: paper ? skyInk.ochre : skyInk.rule }]}
        onPress={() => select((index + (previous ? -1 : 1) + count) % count)}>
        <IconSymbol name={previous ? 'chevron.left' : 'chevron.right'} size={18} color={color} />
      </PressableScale>
    ) : null;
  };
  return (
    <View style={styles.pager}>
      {arrow(true)}
      <View style={styles.center}>
        {heading ? <Text style={[skyType.kicker, { color }]}>{heading}</Text> : null}
        <Text testID={id} accessibilityLiveRegion="polite" style={[styles.caption, { color }]}>{label}</Text>
      </View>
      {arrow(false)}
    </View>
  );
}

export const skyType = StyleSheet.create({
  title: { color: skyInk.ivory, fontFamily: Fonts.fraunces.medium, fontSize: 26, lineHeight: 32, textAlign: 'center' },
  lead: { color: skyInk.ivory, fontFamily: Fonts.fraunces.medium, fontSize: 21, lineHeight: 26, textAlign: 'center' },
  kicker: { color: skyInk.gold, fontFamily: Fonts.outfit.medium, textTransform: 'uppercase', fontSize: 11,
    letterSpacing: 1.5, lineHeight: 16, textAlign: 'center' },
  caption: { color: skyInk.silver, fontFamily: Fonts.outfit.regular, fontSize: 14, lineHeight: 20, textAlign: 'center' },
  hint: { color: skyInk.gold, fontFamily: Fonts.outfit.medium, fontSize: 13, lineHeight: 18, textAlign: 'center' },
});

const styles = StyleSheet.create({
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 16 },
  arrow: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  center: { flexShrink: 1, minWidth: '46%', alignItems: 'center' },
  caption: { ...skyType.caption },
});

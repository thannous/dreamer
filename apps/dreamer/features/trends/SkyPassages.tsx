import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { getNoctaliaPalette } from '@/shared/design/noctaliaPalette';
import { Fonts } from '@/shared/design/theme';
import { useTheme } from '@/shared/design/ThemeContext';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { PressableScale } from '@/shared/ui/motion';
import { skyType, type SkyScene } from './SkyControls';
import { nightGap, passages, passageText } from './skyWorlds';

export function SkyPassages({ world, selected, select, onOpenDream, t, formatDate, formatNumber }: SkyScene) {
  const { mode } = useTheme();
  const ink = getNoctaliaPalette(mode);
  const pairs = useMemo(() => passages(world.stars), [world]);
  // A dream can occur in two pairs. Keep an explicit comparison when it
  // contains the selection, otherwise follow the moon or emotion date.
  const [preferred, setPreferred] = useState(0);
  const includesSelection = (pair: typeof pairs[number]) => pair.some(dream => dream.id === selected.id);
  const index = pairs[preferred] && includesSelection(pairs[preferred]) ? preferred : pairs.findIndex(includesSelection);
  const pair = pairs[index];
  if (!pair) return null;
  const gap = nightGap(pair[0].id, pair[1].id);
  const caption = gap === 0 ? t('trends.voyage.same') : t(gap === 1 ? 'trends.voyage.gap_one' : 'trends.voyage.gap', {
    count: formatNumber(gap),
  });
  const arrow = (previous: boolean) => {
    const action = previous ? 'previous' : 'next';
    return (
      <PressableScale accessibilityRole="button" hitSlop={0} accessibilityLabel={t(`trends.voyage.${action}`)}
        testID={`trends.passages.gap.${action}`} style={styles.arrow}
        onPress={() => {
          const next = (index + (previous ? -1 : 1) + pairs.length) % pairs.length;
          setPreferred(next);
          select(pairs[next][1].id);
        }}>
        <View style={[styles.circle, { borderColor: ink.line }]}>
          <IconSymbol name={previous ? 'chevron.left' : 'chevron.right'} size={16} color={ink.accent} />
        </View>
      </PressableScale>
    );
  };
  return (
    <View testID="trends.passages" style={styles.stage}>
      <View style={styles.row}>
        <Text accessibilityRole="header" style={[styles.heading, { color: ink.title }]}>{t('trends.voyage.passages_title')}</Text>
        {pairs.length > 1 ? <>{arrow(true)}{arrow(false)}</> : null}
      </View>
      <View style={styles.row}>
        {pair.map((dream, side) => {
          const date = formatDate(dream.id, { month: 'short', day: 'numeric', year: 'numeric' });
          const quote = passageText(dream, world.id === 'all' ? '' : world.label);
          const title = dream.title?.trim() || t('trends.nights.untitled');
          return (
            <PressableScale key={side} testID={`trends.passages.dream.${side}`} accessibilityRole="button" hitSlop={0}
              accessibilityLabel={`${title}, ${date}`} onPress={() => { setPreferred(index); select(dream.id); onOpenDream(dream); }}
              style={[styles.excerpt, side === 0 ? styles.left : [styles.right, { borderColor: ink.line }]]}>
              <Text style={[skyType.hint, { color: ink.accent, textAlign: 'left' }]}>{date}</Text>
              <Text numberOfLines={5} style={[styles.quote, { color: ink.title }]} testID={`trends.passages.quote.${side}`}>
                {quote ? t('trends.voyage.excerpt', { quote }) : title}
              </Text>
            </PressableScale>
          );
        })}
      </View>
      <View style={[styles.row, { alignItems: 'center', gap: 10 }]}>
        <View style={[styles.rule, { backgroundColor: ink.line }]} />
        <Text testID="trends.passages.gap" accessibilityLiveRegion="polite" style={[skyType.hint, { color: ink.accent, flexShrink: 1 }]}>
          {caption}
        </Text>
        <View style={[styles.rule, { backgroundColor: ink.line }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { paddingTop: 14, paddingHorizontal: 16, gap: 10 },
  row: { flexDirection: 'row' },
  heading: { ...skyType.lead, textAlign: 'left', fontSize: 20, alignSelf: 'center', flex: 1 },
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  circle: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  excerpt: { flex: 1, gap: 6, minHeight: 44, paddingVertical: 3 },
  left: { paddingRight: 13 },
  right: { paddingLeft: 13, borderLeftWidth: 1 },
  rule: { flex: 1, height: StyleSheet.hairlineWidth },
  quote: { fontFamily: Fonts.lora.regular, fontSize: 15, lineHeight: 22 },
});

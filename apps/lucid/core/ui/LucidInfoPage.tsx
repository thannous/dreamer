import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';

import { LucidCard, LucidIconAction, LucidIconTile, LucidScreen } from '@/apps/lucid/core/ui/LucidUI';
import { getLucidPalette, LucidRadius, LucidSpace, LucidType } from '@/apps/lucid/core/theme';
import { useLucidTrainer } from '@/apps/lucid/core/context/LucidTrainerContext';
import { useTheme } from '@/shared/design/ThemeContext';
import { closeLucidRoute } from '@/apps/lucid/core/lib/routes';

export type LucidInfoSection = { title: string; body?: string; bullets?: readonly string[]; link?: { label: string; url: string } };

export function LucidInfoPage({ eyebrow, title, subtitle, icon, sections }: { eyebrow?: string; title: string; subtitle?: string; icon: keyof typeof Ionicons.glyphMap; sections: readonly LucidInfoSection[] }) {
  const { colors, mode } = useTheme(); const palette = getLucidPalette(colors, mode); const { content } = useLucidTrainer();
  return <LucidScreen eyebrow={eyebrow} title={title} subtitle={subtitle} trailing={<LucidIconAction label={content.chrome.common.back} icon="close" onPress={() => closeLucidRoute(router, '/lucid/(tabs)/settings')} />}>
    <LucidCard accent="accent"><View style={styles.hero}><LucidIconTile icon={icon} tone="accent" size="lg" /></View></LucidCard>
    {sections.map((section) => <LucidCard key={section.title}><Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>{section.title}</Text>{section.body ? <Text style={[styles.body, { color: palette.textSecondary }]}>{section.body}</Text> : null}{section.bullets?.map((bullet) => <View key={bullet} style={styles.bullet}><View style={[styles.dot, { backgroundColor: palette.accent }]} /><Text style={[styles.bulletText, { color: palette.textSecondary }]}>{bullet}</Text></View>)}{section.link ? <Text accessibilityRole="link" onPress={() => void Linking.openURL(section.link!.url)} style={[styles.link, { color: palette.accent }]}>{section.link.label} ↗</Text> : null}</LucidCard>)}
  </LucidScreen>;
}
const styles = StyleSheet.create({ hero: { alignItems: 'center' }, title: { fontFamily: 'Outfit_700Bold', fontSize: LucidType.h3[0], lineHeight: LucidType.h3[1] }, body: { fontFamily: 'Outfit_400Regular', fontSize: LucidType.bodySm[0], lineHeight: LucidType.bodySm[1] }, bullet: { flexDirection: 'row', alignItems: 'flex-start', gap: LucidSpace.md }, dot: { width: 6, height: 6, borderRadius: LucidRadius.full, marginTop: LucidSpace.sm }, bulletText: { flex: 1, fontFamily: 'Outfit_400Regular', fontSize: LucidType.caption[0], lineHeight: LucidType.caption[1] }, link: { fontFamily: 'Outfit_700Bold', fontSize: LucidType.caption[0], lineHeight: LucidType.caption[1] } });

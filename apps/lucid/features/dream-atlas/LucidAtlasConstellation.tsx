import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Line } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { lucidArtworkFade } from '@/apps/lucid/core/ui/artworkFade';
import { LucidIcon, LucidPress, LucidRadius, LucidScene, LucidSpace, LucidType } from '@/apps/lucid/core/theme';
import type { LucidDreamAtlasNode } from './model';

const SKY = require('@/assets/images/lucid/progress-constellation.webp');
const PORTAL = require('@/assets/images/lucid/today-dream-atlas.webp');

type Star = {
  node: LucidDreamAtlasNode;
  summary: string;
  // Horizontal positions in percent, vertical positions in logical pixels.
  x: number;
  y: number;
  width: number;
};

function position(index: number, count: number) {
  if (count === 1) return { x: 50, y: 82, width: 80 };
  if (count === 2) return { x: index === 0 ? 22 : 78, y: index === 0 ? 180 : 34, width: 42 };
  const row = Math.floor(index / 3);
  const column = index % 3;
  const rowSize = Math.min(3, count - row * 3);
  return {
    x: (column + 0.5) * 100 / rowSize,
    y: 40 + row * 96 + ((row + column) % 2 === 0 ? 22 : 0),
    width: 96 / rowSize,
  };
}

export function LucidAtlasConstellation({
  nodes, selectedId, linkedIds, title, heading, close, onClose, selectNode, summary,
  fadeColor, pairAction,
}: {
  nodes: readonly LucidDreamAtlasNode[];
  selectedId?: string;
  linkedIds: ReadonlySet<string>;
  title: string;
  heading: string;
  close: string;
  onClose: () => void;
  selectNode: (id: string) => void;
  summary: (node: LucidDreamAtlasNode) => string;
  fadeColor: string;
  pairAction?: ReactNode;
}) {
  const { top } = useSafeAreaInsets();
  const stars: Star[] = nodes.map((node, index) => ({
    node, summary: summary(node), ...position(index, nodes.length),
  }));
  const origin = stars.find(({ node }) => node.id === selectedId);
  // Keep the last star's label above the mist regardless of the row count.
  const light = fadeColor !== LucidScene.shadow;
  const edgeHeight = !stars.length ? 184 : light ? 148 : 112;
  const labelClearance = light && stars.length ? 44 : 0;
  const height = stars.length < 2 ? 200 : stars.length === 2 ? 288 : 96 * Math.ceil(stars.length / 3) + 80;
  return (
    <View style={[styles.sky, { paddingTop: Math.max(top, LucidSpace.gutter), paddingBottom: labelClearance }]}>
      <Image
        accessible={false}
        pointerEvents="none"
        contentFit="cover"
        contentPosition="center"
        source={nodes.length ? SKY : PORTAL}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        pointerEvents="none"
        colors={[LucidScene.scrim, LucidScene.shadow + '22', LucidScene.shadow + '55']}
        locations={[0, 0.42, 0.8]}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        pointerEvents="none"
        {...lucidArtworkFade(fadeColor, 'edge')}
        style={[styles.edge, { height: edgeHeight }]}
      />
      <View style={styles.bar}>
        <Ionicons name="git-network-outline" size={LucidIcon.sm} color={LucidScene.accent} />
        <Text style={styles.title}>{title}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={close}
          onPress={onClose}
          style={({ pressed }) => [styles.close, pressed && styles.pressed]}
        >
          <Ionicons name="close" size={LucidIcon.lg} color={LucidScene.text} />
        </Pressable>
      </View>
      <Text accessibilityRole="header" style={styles.heading}>{heading}</Text>
      <View style={{ height }} testID={nodes.length ? 'lucid-dream-atlas-map' : undefined}>
        {origin && linkedIds.size > 0 ? (
          <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Svg width="100%" height="100%">
              {stars.filter(({ node }) => linkedIds.has(node.id)).map(({ x, y, node }) => (
                <Line
                  key={node.id}
                  x1={`${origin.x}%`} y1={origin.y}
                  x2={`${x}%`} y2={y}
                  stroke={LucidScene.text} strokeOpacity={0.85}
                  strokeWidth={1.5} strokeDasharray="3 5" strokeLinecap="round"
                />
              ))}
            </Svg>
          </View>
        ) : null}
        {stars.map(({ node, x, y, width, summary: label }) => {
          const active = selectedId === node.id;
          const color = active ? LucidScene.accent : LucidScene.text;
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={label}
              aria-pressed={active}
              accessibilityState={{ selected: active }}
              key={node.id}
              onPress={() => selectNode(node.id)}
              style={({ pressed }) => [
                styles.star,
                { top: y - 20, left: `${x - width / 2}%`, width: `${width}%` },
                pressed && styles.pressed,
              ]}
              testID={`lucid-dream-atlas-map-node-${node.id}`}
            >
              <View style={[styles.halo, { backgroundColor: color + '44' }, active && styles.focus]}>
                <View style={[styles.core, { backgroundColor: color, shadowColor: color }]} />
              </View>
              <Text numberOfLines={1} style={[styles.starTitle, { color }]}>{node.label}</Text>
            </Pressable>
          );
        })}
        {pairAction ? <View pointerEvents="box-none" style={styles.pair}>{pairAction}</View> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sky: { backgroundColor: LucidScene.shadow },
  edge: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: LucidSpace.sm, paddingHorizontal: LucidSpace.gutter },
  close: {
    width: 44, height: 44, borderRadius: LucidRadius.full, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center', borderColor: LucidScene.border, backgroundColor: LucidScene.surface,
  },
  title: {
    flex: 1, color: LucidScene.text, textTransform: 'uppercase', letterSpacing: 1.3,
    fontFamily: 'Outfit_700Bold', fontSize: LucidType.overline[0], lineHeight: LucidType.overline[1],
  },
  heading: {
    paddingHorizontal: LucidSpace.gutter, paddingTop: LucidSpace.xl, color: LucidScene.text,
    fontFamily: 'Fraunces_400Regular', fontSize: LucidType.display[0], lineHeight: LucidType.display[1],
  },
  star: { position: 'absolute', alignItems: 'center', gap: LucidSpace.xs },
  starTitle: {
    maxWidth: '100%', fontFamily: 'Outfit_700Bold', fontSize: LucidType.body[0], lineHeight: LucidType.body[1],
    textShadowColor: LucidScene.shadow, textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4,
  },
  halo: {
    alignItems: 'center', justifyContent: 'center', width: 40, height: 40, borderRadius: LucidRadius.full,
  },
  focus: { borderWidth: 2, borderColor: LucidScene.accent },
  core: {
    width: 16, height: 16, borderRadius: LucidRadius.full, shadowOpacity: 1, shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
  },
  pair: { position: 'absolute', top: 90, left: 0, right: 0, alignItems: 'center' },
  pressed: { opacity: LucidPress.opacity },
});

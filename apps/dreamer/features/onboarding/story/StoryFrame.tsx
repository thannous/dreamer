import React, { useMemo, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import type { NoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { Fonts } from '@/shared/design/theme';
import { StorySwap } from './StorySwap';
import { WordReveal } from './StoryText';
import { TypeScale } from '@/shared/design/typeScale';

/** Room kept under the scene for its subtitle. */
export const SUBTITLE_SPACE = 68;
/** The subtitle's word rhythm, shared with whoever waits for it to finish. */
export const SUBTITLE_STAGGER = 70;

/**
 * Where a scene plays: no frame of its own, it floats in the sheet's night. The
 * subtitle arrives once the scene has said its part.
 */
export function StoryFrame({ height, expand, tokens, subtitle, subtitleDelay, sceneKey, children }: {
  height: number; expand?: boolean; tokens: NoctaliaDesignTokens; subtitle: string; subtitleDelay: number;
  sceneKey: string | number; children: ReactNode;
}) {
  // Kept with its own delay while it leaves: the next scene's must not replay it.
  const line = useMemo(() => ({ text: subtitle, delay: subtitleDelay }), [subtitle, subtitleDelay]);
  // An inspected symbol needs room for its associated nights below the map.
  return <View style={expand ? { minHeight: height } : { height }}>
    <View style={[styles.scene, expand ? { flexGrow: 1 } : { flex: 1 }, { paddingBottom: SUBTITLE_SPACE }]}>{children}</View>
    {/* The sentence that was there fades as the scene changes; the next one waits for its scene. */}
    <StorySwap swapKey={sceneKey} value={line} style={styles.subtitle} anchor="bottom" leave={{ translateY: -6 }}
      render={(sentence) => !sentence.text ? null : <WordReveal text={sentence.text} delay={sentence.delay} stagger={SUBTITLE_STAGGER}
        style={[styles.subtitleText, { color: tokens.illustration.text, textShadowColor: tokens.illustration.scrim }]} />} />
  </View>;
}

const styles = StyleSheet.create({
  scene: { alignItems: 'center', justifyContent: 'center' },
  subtitle: { position: 'absolute', left: 12, right: 12, bottom: 14 },
  subtitleText: {
    fontFamily: Fonts.outfit.medium, fontSize: TypeScale.body.fontSize, lineHeight: TypeScale.body.lineHeight, textAlign: 'center',
    textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 12,
  },
});

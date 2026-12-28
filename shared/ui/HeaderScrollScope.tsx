import { LinearGradient } from 'expo-linear-gradient';
import React, { createContext, useContext } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { Extrapolation, interpolate, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { SafeAreaInsetsContext, type EdgeInsets } from 'react-native-safe-area-context';

import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import type { ThemeAmbience } from '@/shared/design/themeAmbience';
import { useTheme } from '@/shared/design/ThemeContext';
import type { ThemeMode } from '@/shared/design/types';
import { HeaderScrollContext, useScreenScrollValue } from './scrollDepth';

// Read without requiring a provider: a screen rendered outside one simply has no veil.
// Test doubles of the safe-area module may omit the context.
const InsetsContext: React.Context<EdgeInsets | null> = SafeAreaInsetsContext ?? createContext<EdgeInsets | null>(null);

/** A page's ground, where it is not the theme's own. */
type PageGround = (mode: ThemeMode, ambience: ThemeAmbience) => string;

/**
 * Once the page leaves the top, whatever scrolls under the clock and battery melts into
 * the page's ground instead of running into them.
 */
function StatusBarVeil({ scrollY, pageGround }: { scrollY: SharedValue<number>; pageGround?: PageGround }) {
  const { colors, mode, ambience } = useTheme();
  const top = useContext(InsetsContext)?.top ?? 0;
  // Test doubles of the design tokens may omit the screen ground; there is then no veil.
  const ground = pageGround?.(mode, ambience) ?? getNoctaliaDesignTokens(colors, mode)?.screen?.background;
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.get(), [8, 64], [0, 1], Extrapolation.CLAMP),
  }));
  if (top <= 0 || !ground) return null;
  const height = top + 28;
  return (
    <Animated.View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants"
      style={[styles.veil, { height }, style]}>
      <LinearGradient colors={[ground, `${ground}F2`, `${ground}00`]} locations={[0, top / height, 1]}
        style={StyleSheet.absoluteFill} />
    </Animated.View>
  );
}

/**
 * A screen that scrolls owns its scroll: its header fades, its paintings drift and its
 * cards move with it, and with `veil` the status bar stays clear of what passes under it.
 * Screens outside such a scope rest at the top whatever another screen did.
 */
export function withHeaderScroll<P extends object>(Screen: React.ComponentType<P>, { veil = true, ground }: {
  veil?: boolean;
  ground?: PageGround;
} = {}) {
  function ScrollScopedScreen(props: P) {
    const scrollY = useScreenScrollValue();
    return (
      <HeaderScrollContext.Provider value={scrollY}>
        <Screen {...props} />
        {veil ? <StatusBarVeil scrollY={scrollY} pageGround={ground} /> : null}
      </HeaderScrollContext.Provider>
    );
  }
  ScrollScopedScreen.displayName = `withHeaderScroll(${Screen.displayName ?? Screen.name ?? 'Screen'})`;
  return ScrollScopedScreen;
}

const styles = StyleSheet.create({
  veil: { position: 'absolute', top: 0, left: 0, right: 0 },
});

import { Link, type Href } from 'expo-router';
import React, { useMemo, type ReactNode } from 'react';
import { Platform, Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import { loadExtendedSymbolContent } from '../extendedContent';
import type { SymbolLanguage } from '../types';

/** Where a symbol's sheet was opened from, for its view event. */
export type SymbolDetailSource = 'dictionary' | 'search' | 'onboarding' | 'guide';

interface SymbolLinkProps extends Omit<PressableProps, 'style' | 'onPress' | 'children' | 'role' | 'accessibilityRole'> {
  symbolId: string;
  language: SymbolLanguage;
  source: SymbolDetailSource;
  surfaceStyle: StyleProp<ViewStyle>;
  pressedStyle: StyleProp<ViewStyle>;
  children: ReactNode;
}

/**
 * Opens a symbol's sheet. Wrap the painting the sheet grows out of in `Link.AppleZoom`
 * (one child with a plain style object): on iOS 18 and later the system zoom carries it
 * into the sheet's painting and back. Elsewhere the sheet opens as before.
 */
export function SymbolLink({ symbolId, language, source, children, ...surface }: SymbolLinkProps) {
  const href = useMemo<Href>(
    () => ({ pathname: '/symbol-detail/[id]', params: { id: symbolId, source } }),
    [source, symbolId],
  );
  // Start the web reading alongside the destination chunk, only on navigation.
  // The reader joins the same request and owns failure/reconnect handling.
  const startReading = Platform.OS === 'web' && process.env.EXPO_PUBLIC_SYMBOL_READINGS_VERSION
    ? () => { void loadExtendedSymbolContent(language, symbolId).catch(() => undefined); }
    : undefined;
  return (
    <Link href={href} asChild>
      <LinkSurface {...surface} startReading={startReading}>{children}</LinkSurface>
    </Link>
  );
}

// On the web the href makes this an anchor, opened by Enter as links are; a button role
// there would swallow Space without opening it. The apps keep announcing a button.
const SURFACE_ROLE = Platform.OS === 'web' ? 'link' : 'button';

// The Link hands its press and href to this child. Its prop merge spreads `style` as an
// object, which would drop a Pressable style function, so the pressed look lives here
// under another name.
type LinkSurfaceProps = Omit<SymbolLinkProps, 'symbolId' | 'language' | 'source'>
  & Pick<PressableProps, 'onPress'> & { startReading?: () => void };

function LinkSurface({ surfaceStyle, pressedStyle, startReading, onPress, ...props }: LinkSurfaceProps) {
  // Compose with the handler supplied by Link. An onPress directly on
  // Link would replace its web router action and reload the whole app.
  return <Pressable {...props} role={SURFACE_ROLE}
    onPress={startReading ? event => { onPress?.(event); startReading(); } : onPress}
    style={({ pressed }) => [surfaceStyle, pressed && pressedStyle]} />;
}

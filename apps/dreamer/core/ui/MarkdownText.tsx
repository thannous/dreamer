import React, { useCallback, useMemo, type ErrorInfo, type ReactNode } from 'react';
import { Linking, Platform, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewProps, type ViewStyle } from 'react-native';
import { EnrichedMarkdownText } from 'react-native-enriched-markdown';
import remend from 'remend';
import { useTheme } from '@/shared/design/ThemeContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { createMarkdownStyles } from '@/apps/dreamer/core/ui/markdownStyles';
import { sanitizeMarkdown, sanitizeTypedMarkdown, isAllowedMarkdownUrl, shouldRenderMarkdown } from '@/apps/dreamer/core/ui/markdownSecurity';
import { TypeScale } from '@/shared/design/typeScale';

interface MarkdownTextProps extends Pick<ViewProps, 'testID' | 'accessibilityLiveRegion'> {
  children: string;
  style?: StyleProp<TextStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  variant?: 'body' | 'reading';
  tone?: 'default' | 'onAccent';
  isStreaming?: boolean;
  selectable?: boolean;
  /** For a message a person typed: a word between < and > stays readable instead of being dropped as HTML. */
  typed?: boolean;
}

interface MarkdownErrorBoundaryProps {
  children: ReactNode;
  fallback: ReactNode;
  resetKey: string;
}

interface MarkdownErrorBoundaryState {
  failed: boolean;
  resetKey: string;
}

class MarkdownErrorBoundary extends React.Component<
  MarkdownErrorBoundaryProps,
  MarkdownErrorBoundaryState
> {
  state: MarkdownErrorBoundaryState = {
    failed: false,
    resetKey: this.props.resetKey,
  };

  static getDerivedStateFromError(): Partial<MarkdownErrorBoundaryState> {
    return { failed: true };
  }

  static getDerivedStateFromProps(
    props: MarkdownErrorBoundaryProps,
    state: MarkdownErrorBoundaryState
  ): Partial<MarkdownErrorBoundaryState> | null {
    if (props.resetKey !== state.resetKey) {
      return { failed: false, resetKey: props.resetKey };
    }
    return null;
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (__DEV__) {
      console.error('[MarkdownText] Markdown rendering error', {
        error,
        componentStack: info.componentStack,
      });
    }
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}


const NATIVE_MD4C_FLAGS = { latexMath: false } as const;

// Callers can pass fresh inline styles. Compare their effective values so
// unrelated parent updates do not rerender unchanged Markdown blocks.
function concreteStyle(style: StyleProp<TextStyle> | StyleProp<ViewStyle> | undefined): Record<string, unknown> {
  // RN 0.88's generated flatten signature is narrower than its public style
  // aliases (notably transitionDuration). The runtime accepts both aliases.
  return (StyleSheet.flatten(style as Parameters<typeof StyleSheet.flatten>[0]) ?? {}) as Record<string, unknown>;
}

function stylesEqual(
  left: StyleProp<TextStyle> | StyleProp<ViewStyle> | undefined,
  right: StyleProp<TextStyle> | StyleProp<ViewStyle> | undefined,
): boolean {
  if (left === right) return true;
  const a = concreteStyle(left);
  const b = concreteStyle(right);
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every((key) => Object.is(a[key], b[key]));
}

function markdownPropsEqual(prev: MarkdownTextProps, next: MarkdownTextProps): boolean {
  return prev.children === next.children
    && prev.variant === next.variant
    && prev.tone === next.tone
    && prev.isStreaming === next.isStreaming
    && prev.typed === next.typed
    && (prev.selectable ?? true) === (next.selectable ?? true)
    && prev.testID === next.testID
    && prev.accessibilityLiveRegion === next.accessibilityLiveRegion
    && stylesEqual(prev.style, next.style)
    && stylesEqual(prev.containerStyle, next.containerStyle);
}

// A pasted URL has no break opportunity: without this the web keeps it on one line,
// wider than its bubble, and the whole conversation scrolls sideways. Native wraps it.
const WEB_WRAP_ANYWHERE = Platform.OS === 'web' ? ({ overflowWrap: 'anywhere' } as unknown as ViewStyle) : null;

/** Shared native/Web renderer. Never write repaired streaming text back to the dream. */
export const MarkdownText = React.memo(function MarkdownText({
  children, style, containerStyle, variant = 'body', tone = 'default', isStreaming = false, selectable = true, typed = false, ...rest
}: MarkdownTextProps) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const palette = useMemo(() => tone === 'onAccent' ? { ...colors, textPrimary: colors.textOnAccentSurface, accentText: colors.textOnAccentSurface, backgroundSecondary: colors.accentLight, backgroundCard: colors.accent, divider: colors.accentDark } : colors, [colors, tone]);
  const textStyle = useMemo(() => concreteStyle(style) as TextStyle, [style]);
  const markdownStyle = useMemo(() => createMarkdownStyles(palette, textStyle, variant), [palette, textStyle, variant]);
  const copyLabel = t('common.copy');
  const selectionMenuConfig = useMemo(() => ({
    copy: { label: copyLabel },
    copyAsMarkdown: { enabled: false as const },
    copyImageUrl: { enabled: false as const },
  }), [copyLabel]);
  const canRender = shouldRenderMarkdown(children);
  const markdown = useMemo(() => {
    if (!canRender) return null;
    try {
      if (typed) return sanitizeTypedMarkdown(children);
      return sanitizeMarkdown(isStreaming ? remend(children, { linkMode: 'text-only', htmlTags: false, images: false, katex: false }) : children);
    } catch {
      return null;
    }
  }, [canRender, children, isStreaming, typed]);
  const onLinkPress = useCallback(({ url }: { url: string }) => {
    if (!isAllowedMarkdownUrl(url)) return;
    void Linking.canOpenURL(url).then((allowed) => allowed ? Linking.openURL(url) : undefined)
      .catch(() => { /* A link failure must not interrupt reading or expose its URL in logs. */ });
  }, []);
  const fallback = <Text selectable={selectable} style={[{ color: palette.textPrimary, fontSize: TypeScale.body.fontSize, lineHeight: 24 }, style]}>{children}</Text>;
  return (
    <View {...rest} style={[{ alignSelf: 'stretch' }, WEB_WRAP_ANYWHERE, containerStyle]}>
      {markdown === null ? fallback : (
        <MarkdownErrorBoundary fallback={fallback} resetKey={children}>
          <EnrichedMarkdownText
            markdown={markdown}
            markdownStyle={markdownStyle}
            selectable={selectable}
            enableTaskListItemToggle={false}
            onLinkPress={onLinkPress}
            onLinkLongPress={onLinkPress}
            md4cFlags={NATIVE_MD4C_FLAGS}
            // The web renderer spreads unsupported native options onto its DOM element.
            {...(Platform.OS === 'web' ? {} : {
              flavor: 'github',
              allowFontScaling: true,
              enableLinkPreview: false,
              spoilerOverlay: 'solid',
              selectionMenuConfig,
            })}
          />
        </MarkdownErrorBoundary>
      )}
    </View>
  );
}, markdownPropsEqual);

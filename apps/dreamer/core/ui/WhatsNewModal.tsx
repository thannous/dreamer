import { BlurView } from 'expo-blur';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  findNodeHandle,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  type TextStyle,
  type ViewInstance,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IconSymbol } from '@/shared/ui/icon-symbol';
import { PressableScale } from '@/shared/ui/motion/PressableScale';
import { ThemeLayout } from '@/shared/design/journalTheme';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { Fonts } from '@/shared/design/theme';
import { useOnboarding } from '@/apps/dreamer/features/onboarding/OnboardingContext';
import { useTheme } from '@/shared/design/ThemeContext';
import { usePrefersReducedMotion } from '@/shared/design/usePrefersReducedMotion';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { isMockDogfoodPersistenceEnabled } from '@/shared/platform/env';
import { isOnboardingTerminal } from '@/apps/dreamer/features/onboarding/state';
import { onReleaseNotesQaReplay } from '@/apps/dreamer/core/qa/releaseNotesQaReplay';
import {
  compareVersions,
  installedReleaseNotes,
  RELEASES,
  releaseNotesFor,
  type ReleaseNotes,
} from '@/apps/dreamer/core/releaseNotes';
import { TID } from '@/shared/platform/testIDs';
import {
  getLastSeenReleaseNotesVersion,
  saveLastSeenReleaseNotesVersion,
} from '@/apps/dreamer/core/preferences';
import { TypeScale } from '@/shared/design/typeScale';

const webTitleFocusResetStyle: TextStyle | null = process.env.EXPO_OS === 'web'
  ? ({
      outlineColor: 'transparent',
      outlineStyle: 'none',
      outlineWidth: 0,
    } as unknown as TextStyle)
  : null;

type WhatsNewModalProps = {
  releases: readonly ReleaseNotes[];
  onClose: () => void;
  /** Only the after-update introduction offers a shortcut to the journal. */
  onPrimary?: () => void;
};

export function WhatsNewModal({ releases, onClose, onPrimary }: WhatsNewModalProps) {
  const [historyIndex, setHistoryIndex] = useState<number | null>(onPrimary ? null : 0);
  const history = historyIndex !== null;
  const release = releases[historyIndex ?? 0];
  const { colors, mode, shadows } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const prefersReducedMotion = usePrefersReducedMotion();
  const noctalia = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);
  const titleRef = useRef<ViewInstance | null>(null);
  const isDark = mode === 'dark';
  const decorativeAccent = isDark ? noctalia.accent.soft : noctalia.accent.strong;
  const maxCardHeight = height - insets.top - insets.bottom - 32;

  useEffect(() => {
    const timer = setTimeout(() => {
      if (Platform.OS === 'web') {
        titleRef.current?.focus();
        return;
      }

      const titleNode = findNodeHandle(titleRef.current);
      if (titleNode) AccessibilityInfo.setAccessibilityFocus(titleNode);
    }, 180);

    return () => clearTimeout(timer);
  }, [history]);

  if (!release) return null;
  const { version } = release;
  const features = history ? release.features : release.features.slice(0, 3);
  const series = version.endsWith('.0') ? version.slice(0, -2) : version;

  return (
    <Modal
      animationType={prefersReducedMotion ? 'none' : 'fade'}
      hardwareAccelerated
      navigationBarTranslucent
      onRequestClose={onClose}
      statusBarTranslucent
      transparent
      visible
    >
      <View
        accessibilityViewIsModal
        // Clear of the side safe areas too: the iPhone Duo's status bar column, a phone's camera on its side.
        style={[styles.overlay, {
          paddingLeft: 20 + insets.left,
          paddingRight: 20 + insets.right,
          paddingTop: 16 + insets.top,
          paddingBottom: 16 + insets.bottom,
        }]}
        testID={TID.Modal.WhatsNew}
      >
        <BlurView
          intensity={isDark ? 34 : 18}
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
          tint={isDark ? 'dark' : 'light'}
        />
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundColor: isDark
                ? 'rgba(3, 4, 13, 0.78)'
                : 'rgba(42, 40, 56, 0.28)',
            },
          ]}
        />
        <Pressable
          accessible={false}
          accessibilityLabel={t('release_notes.close')}
          accessibilityRole="button"
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />

        <View
          style={[
            styles.card,
            {
              backgroundColor: noctalia.surface.raised,
              borderColor: isDark ? noctalia.accent.strong : noctalia.accent.soft,
              maxHeight: maxCardHeight,
            },
            shadows.xl,
          ]}
          testID={TID.Component.WhatsNewCard}
        >
          <Pressable
            accessibilityLabel={t('release_notes.close')}
            accessibilityRole="button"
            hitSlop={10}
            onPress={onClose}
            style={({ pressed }) => [
              styles.closeButton,
              {
                backgroundColor: noctalia.surface.soft,
                borderColor: noctalia.surface.borderStrong,
                opacity: pressed ? 0.72 : 1,
              },
            ]}
            testID={TID.Button.WhatsNewClose}
          >
            <IconSymbol name="xmark" size={21} color={noctalia.text.secondary} />
          </Pressable>

          {history && (
            <View style={styles.historyHeader}>
              <Text
                ref={titleRef}
                {...(Platform.OS === 'web' ? { tabIndex: -1 as const } : {})}
                accessibilityRole="header"
                style={[styles.historyTitle, { color: noctalia.text.primary }, webTitleFocusResetStyle]}
              >
                {t('release_notes.history')}
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.versions}
                accessibilityRole="tablist"
              >
                {releases.map((item, index) => {
                  const selected = index === historyIndex;
                  return (
                    <Pressable
                      key={item.version}
                      accessibilityLabel={t('settings.app_version', { version: item.version })}
                      accessibilityRole="tab"
                      accessibilityState={{ selected }}
                      aria-selected={selected}
                      onPress={() => setHistoryIndex(index)}
                      style={({ pressed }) => [
                        styles.version,
                        {
                          backgroundColor: selected ? noctalia.action.primary : noctalia.surface.soft,
                          borderColor: selected ? noctalia.action.primaryBorder : noctalia.surface.borderStrong,
                        },
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text style={[styles.versionLabel, {
                        color: selected ? noctalia.action.primaryText : noctalia.text.secondary,
                      }]}>
                        {item.version}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          )}
          <ScrollView
            key={history ? version : 'intro'}
            bounces={false}
            contentContainerStyle={[styles.content, !history && styles.intro]}
            showsVerticalScrollIndicator={history}
          >
            {!history && (
              <>
                <View
                  style={[
                    styles.badge,
                    {
                      backgroundColor: noctalia.surface.soft,
                      borderColor: noctalia.accent.base,
                    },
                  ]}
                >
                  <Text style={[styles.badgeText, { color: decorativeAccent }]}>
                    {t('release_notes.badge', { version })}
                  </Text>
                </View>

                <Text
                  ref={titleRef}
                  {...(Platform.OS === 'web' ? { tabIndex: -1 as const } : {})}
                  accessibilityRole="header"
                  style={[
                    styles.title,
                    { color: noctalia.text.primary },
                    webTitleFocusResetStyle,
                  ]}
                >
                  {t('release_notes.title', { version: series })}
                </Text>
              </>
            )}
            <View style={!history && styles.features}>
              {features.map((feature, index) => (
                <View
                  key={feature.key}
                  style={[
                    styles.feature,
                    index > 0 && {
                      borderTopColor: noctalia.surface.border,
                      borderTopWidth: StyleSheet.hairlineWidth,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.featureIcon,
                      {
                        backgroundColor: noctalia.surface.soft,
                        borderColor: noctalia.accent.base,
                      },
                    ]}
                  >
                    <IconSymbol name={feature.icon} size={22} color={decorativeAccent} />
                  </View>
                  <View style={styles.featureCopy}>
                    <Text style={[styles.featureTitle, { color: noctalia.text.primary }]}>
                      {t(`release_notes.${feature.key}.title`)}
                    </Text>
                    <Text style={[styles.featureBody, { color: noctalia.text.secondary }]}>
                      {t(`release_notes.${feature.key}.body`)}
                    </Text>
                  </View>
                </View>
              ))}
            </View>

            {!history && (
              <>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setHistoryIndex(0)}
                  style={({ pressed }) => [styles.laterButton, pressed && styles.pressed]}
                  testID={TID.Button.WhatsNewHistory}
                >
                  <Text style={[styles.laterText, { color: decorativeAccent }]}>
                    {t('release_notes.all')}
                  </Text>
                </Pressable>
                <PressableScale
                  accessibilityRole="button"
                  onPress={onPrimary}
                  style={[
                    styles.primaryButton,
                    {
                      backgroundColor: noctalia.action.primary,
                      borderColor: noctalia.action.primaryBorder,
                    },
                  ]}
                  testID={TID.Button.WhatsNewPrimary}
                >
                  <Text style={[styles.primaryButtonText, { color: noctalia.action.primaryText }]}>
                    {t('release_notes.primary')}
                  </Text>
                  <IconSymbol name="arrow.right" size={19} color={noctalia.action.primaryText} />
                </PressableScale>

                <Pressable
                  accessibilityRole="button"
                  hitSlop={8}
                  onPress={onClose}
                  style={({ pressed }) => [styles.laterButton, pressed && styles.pressed]}
                  testID={TID.Button.WhatsNewLater}
                >
                  <Text style={[styles.laterText, { color: noctalia.text.tertiary }]}>
                    {t('release_notes.later')}
                  </Text>
                </Pressable>
              </>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

export function WhatsNewModalHost({ ready }: { ready: boolean }) {
  const { state, loading, scope } = useOnboarding();
  const [mode, setMode] = useState<'automatic' | 'preview' | null>(null);
  const releases = installedReleaseNotes();
  const version = releases[0]?.version;
  const nonTerminalScopesRef = useRef(new Set<string>());
  const scopeKey = scope ?? 'default';
  const eligible = ready && !loading && isOnboardingTerminal(state) && !isMockDogfoodPersistenceEnabled();

  useEffect(() => {
    if (!loading && !isOnboardingTerminal(state)) {
      nonTerminalScopesRef.current.add(scopeKey);
    }
  }, [loading, scopeKey, state]);

  useEffect(() => {
    if (!eligible || !version) return;

    let active = true;
    if (nonTerminalScopesRef.current.has(scopeKey)) {
      void saveLastSeenReleaseNotesVersion(version).catch((error) => {
        if (__DEV__) {
          console.warn('[WhatsNewModal] Unable to mark release notes seen after onboarding', error);
        }
      });
      return () => {
        active = false;
      };
    }

    void getLastSeenReleaseNotesVersion().then((lastSeenVersion) => {
      if (active && (!lastSeenVersion || compareVersions(lastSeenVersion, version) < 0)) {
        setMode('automatic');
      }
    });

    return () => {
      active = false;
    };
  }, [eligible, scopeKey, version]);

  useEffect(() => onReleaseNotesQaReplay(() => setMode('preview')), []);

  const persistDismissal = useCallback(() => {
    setMode(null);
    if (mode !== 'automatic' || !version) return;
    void saveLastSeenReleaseNotesVersion(version).catch((error) => {
      if (__DEV__) {
        console.warn('[WhatsNewModal] Unable to persist dismissal', error);
      }
    });
  }, [mode, version]);

  const handlePrimary = useCallback(() => {
    persistDismissal();
    router.navigate('/(tabs)/journal');
  }, [persistDismissal]);

  if (!mode) return null;
  return (
    <WhatsNewModal
      releases={mode === 'preview' ? releaseNotesFor(RELEASES[0].version, Platform.OS) : releases}
      onClose={persistDismissal}
      onPrimary={handlePrimary}
    />
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    width: '100%',
    maxWidth: 520,
    borderRadius: 30,
    borderCurve: 'continuous',
    borderWidth: 1,
    overflow: 'hidden',
  },
  content: {
    paddingHorizontal: 24,
    paddingBottom: 22,
  },
  intro: {
    paddingTop: 52,
  },
  historyHeader: {
    paddingTop: 20,
    paddingHorizontal: 24,
    paddingBottom: 8,
    gap: 16,
    flexShrink: 0,
  },
  historyTitle: {
    fontFamily: Fonts.fraunces.bold,
    fontSize: TypeScale.h2.fontSize,
    lineHeight: TypeScale.h2.lineHeight,
    paddingRight: 48,
  },
  versions: {
    gap: 8,
  },
  version: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderRadius: 22,
    borderWidth: 1,
  },
  versionLabel: {
    fontFamily: Fonts.outfit.bold,
    fontSize: TypeScale.bodySm.fontSize,
    fontVariant: ['tabular-nums'],
  },
  closeButton: {
    position: 'absolute',
    top: 16,
    right: 16,
    zIndex: 2,
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    alignSelf: 'center',
    minHeight: 32,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: ThemeLayout.spacing.md,
  },
  badgeText: {
    fontFamily: Fonts.outfit.bold,
    fontSize: TypeScale.caption.fontSize,
    lineHeight: 16,
    letterSpacing: 1.3,
    textTransform: 'uppercase',
  },
  title: {
    fontFamily: Fonts.fraunces.bold,
    fontSize: TypeScale.h1.fontSize,
    lineHeight: TypeScale.h1.lineHeight,
    textAlign: 'center',
  },
  features: {
    marginTop: 20,
  },
  feature: {
    minHeight: 74,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 12,
  },
  featureIcon: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureCopy: {
    flex: 1,
    gap: 2,
  },
  featureTitle: {
    fontFamily: Fonts.outfit.bold,
    fontSize: TypeScale.body.fontSize,
    lineHeight: 21,
  },
  featureBody: {
    fontFamily: Fonts.outfit.regular,
    fontSize: TypeScale.bodySm.fontSize,
    lineHeight: TypeScale.bodySm.lineHeight,
  },
  primaryButton: {
    minHeight: 54,
    borderRadius: 17,
    borderWidth: 1,
    marginTop: 14,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  primaryButtonText: {
    fontFamily: Fonts.outfit.bold,
    fontSize: TypeScale.body.fontSize,
    lineHeight: 21,
    textAlign: 'center',
  },
  laterButton: {
    alignSelf: 'center',
    minHeight: 44,
    paddingHorizontal: 20,
    marginTop: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  laterText: {
    fontFamily: Fonts.outfit.bold,
    fontSize: TypeScale.bodySm.fontSize,
    lineHeight: 19,
  },
  pressed: {
    opacity: 0.68,
  },
});

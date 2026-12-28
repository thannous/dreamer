import { IconSymbol } from '@/shared/ui/icon-symbol';
import { ArtworkStatusBar } from '@/apps/dreamer/core/ui/ArtworkStatusBar';
import { NightSkyBand } from '@/apps/dreamer/core/ui/NightSkyBand';
import { useGuestSignIn } from '@/apps/dreamer/core/navigation/GuestSignInContext';
import type { DreamerScene } from '@/shared/design/dreamerArtwork';
import { DarkTheme, ThemeLayout } from '@/shared/design/journalTheme';
import { DESKTOP_BREAKPOINT } from '@/shared/design/layout';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { Fonts } from '@/shared/design/theme';
import { useContentWindow } from '@/shared/design/ContentWindowContext';
import { useTheme } from '@/shared/design/ThemeContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import React, { type ReactNode, memo, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated from 'react-native-reanimated';
import { useHeaderFadeStyle } from '@/shared/ui/headerStretch';
import { TypeScale } from '@/shared/design/typeScale';

type IconName = Parameters<typeof IconSymbol>[0]['name'];

// A dream's own image is painted once for both themes: what sits on it keeps the night's ink.
const NIGHT = getNoctaliaDesignTokens(DarkTheme, 'dark');

export interface NoctaliaHeaderAction {
  icon: IconName;
  onPress: () => void;
  accessibilityLabel: string;
  active?: boolean;
  testID?: string;
}

export interface NoctaliaHeaderChip {
  id: string;
  label: string;
  icon: IconName;
  active: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
  testID?: string;
}

interface NoctaliaScreenHeaderProps {
  scene?: DreamerScene;
  titleKey: string;
  prominentTitle?: boolean;
  /**
   * `tab` is the shared header of the main destinations: wordmark and actions on
   * one row, the page title below, the night sky behind it in the dark theme.
   */
  variant?: 'standard' | 'editorial' | 'tab';
  /** Paint the night sky behind the `tab` header. Off when the screen draws its own artwork. */
  backdrop?: boolean;
  /** The header floats over its scrolling content instead of scrolling with it. */
  pinned?: boolean;
  /**
   * `tab` only: the painting opens over the top third of the screen and the title rests at
   * its foot, whether the header paints it or the screen does. Compact with very large text.
   */
  immersive?: boolean;
  /** `immersive` only: a taller opening than the top third, for a screen that paints a bigger image. */
  immersiveHeight?: number;
  /**
   * The screen paints the artwork behind the controls. On tabs with an image the theme
   * never changes (the day's dream), the wordmark and actions also keep the night's ink.
   */
  overArtwork?: boolean;
  /** `tab` only: the screen's own headline in place of the page title. */
  titleSlot?: ReactNode;
  includeTopInset?: boolean;
  /** `tab` only: false leaves the wordmark out. Its row stays, so the title keeps its height. */
  brand?: boolean;
  /** A contextual way back in place of the tab wordmark. */
  leadingSlot?: ReactNode;
  /** Main tabs offer sign-in. Capture also has a compact layout and may be recording. */
  showSignIn?: boolean;
  actions?: NoctaliaHeaderAction[];
  chips?: NoctaliaHeaderChip[];
  slot?: ReactNode;
  /** Search or another compact control beside the title when space permits. */
  inlineSlot?: ReactNode;
  /** `standard` only: the page's own column, so the title and actions line up with it on a wide window. */
  contentMaxWidth?: number;
}

export function HeaderSignInLink({ onPress, textStyle }: { onPress: () => void; textStyle: TextStyle }) {
  const { t } = useTranslation();
  return (
    <Pressable accessibilityRole="link" onPress={onPress}
      style={({ pressed }) => [styles.actionLink, pressed && styles.pressed]}>
      <Text maxFontSizeMultiplier={1.3} style={[styles.actionLinkText, textStyle]}>
        {t('settings.account.button.sign_in')}
      </Text>
    </Pressable>
  );
}

export const NoctaliaScreenHeader = memo(function NoctaliaScreenHeader({
  scene,
  titleKey,
  prominentTitle = false,
  variant = 'standard',
  includeTopInset = true,
  brand = true,
  leadingSlot,
  showSignIn,
  actions = [],
  chips = [],
  slot,
  inlineSlot,
  backdrop = true,
  pinned = false,
  immersive = false,
  immersiveHeight,
  overArtwork = false,
  titleSlot,
  contentMaxWidth,
}: NoctaliaScreenHeaderProps) {
  const { colors, mode } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const signIn = useGuestSignIn();
  const onSignIn = (showSignIn ?? variant === 'tab') ? signIn : undefined;
  const { width, height: windowHeight, fontScale } = useContentWindow();
  const isNarrow = width < 480;
  // Beside the desktop sidebar the wordmark is already on screen.
  const besideSidebar = Platform.OS === 'web' && width >= DESKTOP_BREAKPOINT;
  const showBrand = brand && !besideSidebar;
  // Without the wordmark's row above it, the page title carries the header alone.
  const isProminent = prominentTitle || besideSidebar;
  const titleFontScale = Math.min(fontScale, 1.4);
  const brandFontScale = Math.min(fontScale, 1.3);
  const brandTypography = variant === 'editorial' ? styles.editorialBrand : isProminent ? styles.quietBrand : styles.brand;
  const titleTypography = variant === 'editorial' ? styles.editorialTitle : isProminent ? styles.prominentTitle : styles.subtitle;
  // Keep actions beside the title, including enlarged text, whenever both fit.
  const actionWidth = actions.length * 52 + (onSignIn ? 100 * brandFontScale : 0);
  const availableTitleWidth = width - (isNarrow ? 32 : 48) - actionWidth;
  const stackActions = actionWidth > 0 && availableTitleWidth < 110 * titleFontScale;
  const inlineTitleWidth = 120 * titleFontScale;
  // Keep mobile search full-width and stable across native text-size changes.
  const canInlineSlot = Boolean(inlineSlot) && !isNarrow && availableTitleWidth - 32
    >= inlineTitleWidth + 140 * titleFontScale;
  const wrapInlineSlot = Boolean(inlineSlot) && !canInlineSlot;
  const wrapTitle = stackActions || titleFontScale >= 1.3;
  const noctalia = getNoctaliaDesignTokens(colors, mode);
  const iconButtonBg = noctalia.surface.soft;
  const quietIconColor = noctalia.text.secondary;
  const [measuredHeight, setMeasuredHeight] = useState(0);
  const [titleTop, setTitleTop] = useState<number>();
  // Scrolling down, the header fades away to give the page its room.
  const fadeStyle = useHeaderFadeStyle(measuredHeight);
  // Header copy over a painting keeps its contrast through a soft halo of the page's ground,
  // so no veil has to cover the painting.
  const paintedTextShadow = {
    textShadowColor: `${noctalia.screen.background}D9`,
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 14,
  } as const;

  // Floating over its list, only the controls catch touches: a drag anywhere else on the
  // header reaches the list beneath and scrolls it natively, momentum included.
  const passThrough = pinned ? 'box-none' as const : undefined;
  const chrome = overArtwork ? NIGHT : noctalia;
  const chromeTextShadow = overArtwork
    ? { ...paintedTextShadow, textShadowColor: `${NIGHT.screen.background}CC` }
    : paintedTextShadow;
  const link = onSignIn ? (
    <HeaderSignInLink onPress={onSignIn} textStyle={{ ...chromeTextShadow, color: chrome.text.primary }} />
  ) : null;

  if (variant === 'tab') {
    const tabTitleScale = Math.min(fontScale, 1.3);
    // Same gutter as the Today hero; only the narrowest phones tighten it.
    const horizontalPadding = width <= 360 ? ThemeLayout.spacing.md : ThemeLayout.spacing.lg;
    const stageHeight = immersive && fontScale < 1.5
      ? Math.round(immersiveHeight ?? Math.min(420, windowHeight * 0.33)) - (includeTopInset ? 0 : insets.top)
      : undefined;
    return (
      <Animated.View
        pointerEvents={passThrough}
        onLayout={(event) => setMeasuredHeight(event.nativeEvent.layout.height)}
        style={[styles.tabContainer, { paddingTop: (includeTopInset ? insets.top : 0) + ThemeLayout.spacing.md, minHeight: stageHeight }, fadeStyle]}
      >
        {/* One treatment on every tab: the screen's painting (or the night sky) fills the whole
            header from the top of the screen, status bar included, and fades into the page. */}
        {/* A screen that paints its own top (backdrop={false}) passes the scene to that painting instead. */}
        {backdrop ? (
          // Pure ground by the bottom of the header, whatever is drawn below it. Floating over
          // its content, it ends with the header so it never covers what scrolls beneath.
          <NightSkyBand height={(measuredHeight || insets.top + 160) + (pinned ? 0 : 40)} background={noctalia.screen.background}
            scene={scene} pinned={pinned} fadeEnd={measuredHeight || undefined} fadeOnScroll={false}
            immersive={Boolean(stageHeight)} titleTop={titleTop} />
        ) : null}
        <View pointerEvents={passThrough} style={[styles.tabBrandRow, { paddingHorizontal: horizontalPadding }]}>
          {leadingSlot ?? (showBrand ? (
            <View pointerEvents={pinned ? 'none' : undefined} style={styles.tabBrand} accessible accessibilityLabel="Noctalia">
              <IconSymbol name="moon.stars.fill" size={22} color={chrome.accent.text} />
              <Text
                allowFontScaling={false}
                numberOfLines={1}
                style={[styles.tabBrandText, chromeTextShadow, {
                  color: chrome.text.primary,
                  fontSize: styles.tabBrandText.fontSize * brandFontScale,
                  lineHeight: styles.tabBrandText.lineHeight * brandFontScale,
                }]}
              >
                Noctalia
              </Text>
            </View>
          ) : <View pointerEvents={pinned ? 'none' : undefined} style={styles.tabBrand} />)}
          {link || actions.length > 0 ? (
            <View pointerEvents={passThrough} style={styles.headerActions}>
              {link}
              {actions.map((action) => (
                <Pressable
                  key={action.accessibilityLabel}
                  onPress={action.onPress}
                  style={({ pressed }) => [
                    styles.tabIconButton,
                    {
                      // A dark scrim and a hairline keep the button legible over any painting.
                      backgroundColor: action.active ? chrome.action.primary : `${chrome.screen.background}B8`,
                      borderColor: action.active ? chrome.action.primaryBorder : chrome.text.tertiary,
                    },
                    pressed && styles.pressed,
                  ]}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={action.accessibilityLabel}
                  testID={action.testID}
                >
                  <IconSymbol
                    name={action.icon}
                    size={32}
                    color={action.active ? chrome.action.primaryText : chrome.text.primary}
                  />
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
        {/* The open painting between the wordmark and the title. */}
        {stageHeight ? <View pointerEvents={passThrough} style={styles.stageSpace} /> : null}
        <View pointerEvents={pinned ? 'none' : undefined} style={{ paddingHorizontal: horizontalPadding }}
          onLayout={stageHeight ? (event) => setTitleTop(event.nativeEvent.layout.y) : undefined}>
          {titleSlot ?? (
            <Text
              accessibilityRole="header"
              allowFontScaling={false}
              style={[styles.tabTitle, paintedTextShadow, {
                color: noctalia.text.primary,
                fontSize: styles.tabTitle.fontSize * tabTitleScale,
                lineHeight: styles.tabTitle.lineHeight * tabTitleScale,
              }]}
              numberOfLines={tabTitleScale >= 1.3 ? undefined : 1}
              adjustsFontSizeToFit={tabTitleScale < 1.3}
              minimumFontScale={0.8}
            >
              {t(titleKey)}
            </Text>
          )}
        </View>
        {inlineSlot ? <View pointerEvents={passThrough} style={{ paddingHorizontal: horizontalPadding }}>{inlineSlot}</View> : null}
        {slot ? <View pointerEvents={passThrough} style={styles.slot}>{slot}</View> : null}
      </Animated.View>
    );
  }

  // Over its painting the header reads like the tab header: full ink, and buttons on a scrim
  // of the page's ground with a hairline, legible wherever the painting is bright.
  const painted = overArtwork || Boolean(scene && backdrop);
  const column = contentMaxWidth
    ? { width: '100%' as const, maxWidth: contentMaxWidth, alignSelf: 'center' as const } : undefined;

  return (
    <Animated.View onLayout={(event) => setMeasuredHeight(event.nativeEvent.layout.height)}
      style={[fadeStyle, styles.container, isProminent && styles.prominentContainer, variant === 'editorial' && styles.editorialContainer, { paddingTop: (includeTopInset ? insets.top : 0) + ThemeLayout.spacing.sm, borderBottomColor: noctalia.surface.border }]}>
      {/* Same as the tab header: the painting fills the header from the top of the screen. */}
      {scene && backdrop ? <NightSkyBand height={(measuredHeight || insets.top + 160) + 40} background={noctalia.screen.background} scene={scene} fadeEnd={measuredHeight || undefined} fadeOnScroll={false} /> : null}
      {scene && backdrop && includeTopInset ? (
        <ArtworkStatusBar inset={insets.top} ground={noctalia.screen.background} />
      ) : null}
      <View style={[styles.titleRow, column, isNarrow && styles.titleRowNarrow, stackActions && styles.titleRowStacked, wrapInlineSlot && styles.searchRowWrapped]}>
        <View style={[styles.titleBlock, stackActions && styles.titleBlockStacked,
          Boolean(inlineSlot) && (canInlineSlot
            ? { flex: 0, flexBasis: 'auto', width: inlineTitleWidth }
            : { flex: 0, flexBasis: 'auto', width: '100%', paddingRight: stackActions ? 0 : actionWidth }),
        ]}>
          {showBrand ? <Text
            style={[styles.brand, isProminent && styles.quietBrand, variant === 'editorial' && styles.editorialBrand, scene && paintedTextShadow, {
              color: noctalia.text.primary,
              fontSize: brandTypography.fontSize * brandFontScale,
              lineHeight: brandTypography.lineHeight * brandFontScale,
            }]}
            allowFontScaling={false}
            numberOfLines={wrapTitle ? undefined : 1}
            adjustsFontSizeToFit={!wrapTitle}
            minimumFontScale={0.84}
          >
            Noctalia
          </Text> : null}
          <Text
            accessibilityRole={isProminent || variant === 'editorial' ? 'header' : undefined}
            allowFontScaling={false}
            style={[styles.subtitle, isProminent && styles.prominentTitle, variant === 'editorial' && styles.editorialTitle, scene && paintedTextShadow, {
              color: isProminent || variant === 'editorial' || painted ? noctalia.text.primary : noctalia.text.secondary,
              fontSize: titleTypography.fontSize * titleFontScale,
              lineHeight: titleTypography.lineHeight * titleFontScale,
            }]}
            numberOfLines={wrapTitle ? undefined : 1}
            adjustsFontSizeToFit={!wrapTitle}
            minimumFontScale={0.84}
          >
            {t(titleKey)}
          </Text>
        </View>
        {inlineSlot ? (
          <View style={[styles.inlineSlot, wrapInlineSlot && styles.inlineSlotWrapped]}>
            {inlineSlot}
          </View>
        ) : null}
        {link || actions.length > 0 ? (
          <View style={[styles.headerActions, variant === 'editorial' && styles.editorialActions, isNarrow && styles.headerActionsNarrow, stackActions && styles.headerActionsStacked,
            wrapInlineSlot && !stackActions && { position: 'absolute', top: 0, right: isNarrow ? 16 : 24 },
          ]}>
            {link}
            {actions.map((action) => (
              <Pressable
                key={action.accessibilityLabel}
                onPress={action.onPress}
                style={[
                  styles.iconButton,
                  {
                    backgroundColor: action.active ? noctalia.action.primary
                      : painted ? `${noctalia.screen.background}B8` : iconButtonBg,
                    borderColor: action.active ? noctalia.action.primaryBorder
                      : painted ? noctalia.text.tertiary : noctalia.surface.border,
                  },
                ]}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={action.accessibilityLabel}
                testID={action.testID}
              >
                <IconSymbol
                  name={action.icon}
                  size={20}
                  color={action.active ? noctalia.action.primaryText : painted ? noctalia.text.primary : quietIconColor}
                />
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>

      {slot ? <View style={[styles.slot, column]}>{slot}</View> : null}

      {chips.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsScroll}
        >
          <View style={[styles.chipsRow, Platform.OS === 'web' ? webMaxContentStyle : null]}>
            {chips.map((chip) => (
              <Pressable
                key={chip.id}
                onPress={chip.onPress}
                style={({ pressed }) => [
                  styles.chip,
                  {
                    backgroundColor: chip.active ? noctalia.action.primary : iconButtonBg,
                    borderColor: chip.active ? noctalia.action.primaryBorder : noctalia.surface.border,
                  },
                  pressed && styles.pressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel={chip.accessibilityLabel ?? chip.label}
                testID={chip.testID}
              >
                <IconSymbol
                  name={chip.icon}
                  size={17}
                  color={chip.active ? noctalia.action.primaryText : quietIconColor}
                />
                <Text
                  allowFontScaling={false}
                  style={[
                    styles.chipText,
                    {
                      color: chip.active ? noctalia.action.primaryText : noctalia.text.secondary,
                      fontSize: styles.chipText.fontSize * brandFontScale,
                      lineHeight: styles.chipText.lineHeight * brandFontScale,
                    },
                    Platform.OS === 'web' ? webNowrapStyle : null,
                  ]}
                >
                  {chip.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </ScrollView>
      ) : null}
    </Animated.View>
  );
});

const webMaxContentStyle = { width: 'max-content' } as unknown as ViewStyle;
const webNowrapStyle = { whiteSpace: 'nowrap' } as unknown as TextStyle;

const styles = StyleSheet.create({
  tabContainer: {
    gap: ThemeLayout.spacing.sm,
    paddingBottom: ThemeLayout.spacing.md,
  },
  stageSpace: { flexGrow: 1 },
  tabBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: ThemeLayout.spacing.md,
  },
  tabBrand: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: ThemeLayout.spacing.sm,
  },
  tabBrandText: {
    flexShrink: 1,
    fontFamily: Fonts.fraunces.medium,
    fontSize: TypeScale.h3.fontSize,
    lineHeight: 24,
  },
  tabIconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabTitle: {
    fontFamily: Fonts.fraunces.semiBold,
    fontSize: TypeScale.hero.fontSize,
    lineHeight: TypeScale.hero.lineHeight,
  },
  editorialContainer: { borderBottomWidth: 0 },
  editorialBrand: { fontSize: TypeScale.h3.fontSize, lineHeight: 24, marginBottom: 8 },
  editorialTitle: { fontFamily: Fonts.fraunces.semiBold, fontSize: TypeScale.h1.fontSize, lineHeight: 36, opacity: 1 },
  editorialActions: { alignSelf: 'flex-start' },
  container: {
    gap: ThemeLayout.spacing.md,
    paddingBottom: ThemeLayout.spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  prominentContainer: { borderBottomWidth: 0 },
  quietBrand: { fontSize: TypeScale.h3.fontSize, lineHeight: 24 },
  prominentTitle: {
    fontFamily: Fonts.fraunces.semiBold,
    fontSize: TypeScale.h1.fontSize,
    lineHeight: 36,
    opacity: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: ThemeLayout.spacing.md,
    paddingHorizontal: ThemeLayout.spacing.lg,
  },
  titleRowNarrow: {
    gap: ThemeLayout.spacing.sm,
    paddingHorizontal: ThemeLayout.spacing.md,
  },
  titleBlock: {
    flex: 1,
    minWidth: 0,
  },
  titleRowStacked: {
    flexDirection: 'column',
    alignItems: 'stretch',
  },
  titleBlockStacked: {
    flex: 0,
    width: '100%',
  },
  brand: {
    fontFamily: Fonts.fraunces.semiBold,
    fontSize: TypeScale.h2.fontSize,
    lineHeight: TypeScale.h2.lineHeight,
  },
  subtitle: {
    fontFamily: Fonts.outfit.bold,
    fontSize: TypeScale.body.fontSize,
    lineHeight: TypeScale.body.lineHeight,
  },
  actionLink: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'center' },
  actionLinkText: { fontFamily: Fonts.outfit.medium, fontSize: TypeScale.bodySm.fontSize, textDecorationLine: 'underline' },
  headerActions: {
    flexDirection: 'row',
    gap: ThemeLayout.spacing.md,
    flexShrink: 0,
  },
  headerActionsNarrow: {
    gap: ThemeLayout.spacing.sm,
  },
  headerActionsStacked: {
    flexWrap: 'wrap',
  },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchRowWrapped: {
    flexWrap: 'wrap',
  },
  inlineSlot: {
    flex: 1,
    minWidth: 0,
  },
  inlineSlotWrapped: {
    flexBasis: '100%',
    width: '100%',
  },
  slot: {
    paddingHorizontal: ThemeLayout.spacing.md,
  },
  chipsScroll: {
    flexGrow: 0,
    paddingHorizontal: ThemeLayout.spacing.lg,
    paddingBottom: ThemeLayout.spacing.xs,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    gap: ThemeLayout.spacing.sm,
  },
  chip: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    flexGrow: 0,
    flexShrink: 0,
    gap: 7,
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: ThemeLayout.spacing.md,
    paddingVertical: 10,
  },
  chipText: {
    fontFamily: Fonts.outfit.medium,
    fontSize: TypeScale.bodySm.fontSize,
    lineHeight: 20,
    flexGrow: 0,
    flexShrink: 0,
  },
  pressed: {
    opacity: 0.76,
  },
});

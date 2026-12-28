import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BackHandler, Keyboard, Platform, Pressable as NativePressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { Drawer } from 'react-native-drawer-layout';
import { Pressable as GesturePressable } from 'react-native-gesture-handler';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, usePathname } from 'expo-router';
import { withUniwind } from 'uniwind';

import { IconSymbol } from '@/shared/ui/icon-symbol';
import { QuickSettingsContext } from '@/apps/dreamer/features/settings/QuickSettingsContext';
import { GuestSignInContext } from '@/apps/dreamer/core/navigation/GuestSignInContext';
import { SIGN_IN_ROUTE } from '@/apps/dreamer/features/settings/accountRoutes';
import { useAuth } from '@/shared/auth/AuthContext';
import { useSubscription } from '@/shared/subscription/useSubscription';
import { isSilentAccount } from '@/shared/subscription/silentAccount';
import { buildPaywallHref } from '@/apps/dreamer/features/paywall/route';
import { isMockDogfoodPersistenceEnabled } from '@/shared/platform/env';
import { useTheme } from '@/shared/design/ThemeContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { preloadJournalLayoutPreference } from '@/apps/dreamer/features/journal/useJournalLayoutPreference';
import { FeedbackModal } from './FeedbackModal';
import { useAutomaticThemeIcon } from './useAutomaticThemeIcon';
import {
  useJournalLayoutSettingsPreference,
  useLanguageSettingsPreference,
  useThemeSettingsPreference,
  type SettingsPreferenceController,
} from './useSettingsPreferences';

type PreferenceGroup = 'theme' | 'journal' | 'language';
type IconName = React.ComponentProps<typeof IconSymbol>['name'];
// Native gesture hit testing follows the drawer's animated iOS transform.
// The web responder must still dispatch preference selections on click.
const Pressable = Platform.OS === 'web' ? NativePressable : withUniwind(GesturePressable);
const ROW_HIT_SLOP = { top: 8, bottom: 8, left: 12, right: 12 };
const CHIP_HIT_SLOP = 4;
const PRESS_RETENTION = { top: 16, bottom: 16, left: 16, right: 16 };
const GROUP_ICONS: Record<PreferenceGroup, IconName> = { theme: 'paintpalette', journal: 'book', language: 'globe' };
const OPTION_ICONS: Record<string, IconName> = {
  dynamic: 'clock', light: 'sun.max.fill', dark: 'moon.stars.fill',
  cards: 'rectangle.stack.fill', compact: 'list.bullet.rectangle.fill',
};

function PreferenceChoices<T extends string>({ preference, id, showTitle = true }: {
  preference: SettingsPreferenceController<T>; id: PreferenceGroup; showTitle?: boolean;
}) {
  const { t } = useTranslation();
  const { colors, mode } = useTheme();
  const tokens = getNoctaliaDesignTokens(colors, mode);
  const optionIcons: typeof OPTION_ICONS = { ...OPTION_ICONS, auto: useAutomaticThemeIcon() };
  return (
    <View className="gap-3">
      {showTitle ? <View className="flex-row items-center gap-3">
        <IconSymbol name={GROUP_ICONS[id]} size={20} color={tokens.text.secondary} />
        <Text accessibilityRole="header" className="min-w-0 flex-1 font-sans-medium text-body text-ivory">{preference.title}</Text>
      </View> : null}
      <View className="flex-row flex-wrap gap-2">
        {preference.options.map((option) => (
          <Pressable key={option.value} onPress={() => void preference.select(option.value)}
            hitSlop={CHIP_HIT_SLOP} pressRetentionOffset={PRESS_RETENTION}
            disabled={preference.loading || preference.saving}
            accessibilityRole="radio" accessibilityLabel={option.label}
            accessibilityState={{ checked: option.current, disabled: preference.loading || preference.saving }}
            {...(Platform.OS === 'web' ? { 'aria-checked': option.current } : {})}
            testID={`quick-settings.${id}.${option.value}`}
            className={`min-h-12 max-w-full flex-row items-center justify-center gap-2 rounded-xl border px-4 py-3 ${option.current ? 'border-champagne-soft bg-champagne' : 'border-line bg-ink-soft'}`}>
            <IconSymbol name={id === 'language' ? 'globe' : optionIcons[option.value] ?? GROUP_ICONS[id]} size={18}
              color={option.current ? tokens.action.primaryText : tokens.text.secondary} />
            <Text className={`min-w-0 shrink font-sans-medium text-body-sm ${option.current ? 'text-on-champagne' : 'text-ivory'}`}>{option.label}</Text>
          </Pressable>
        ))}
      </View>
      {id === 'language' && Platform.OS === 'android' && isMockDogfoodPersistenceEnabled()
        && preference.offlineModelCheckedFor ? (
          <View accessible accessibilityLabel="QA speech model check complete" pointerEvents="none"
            testID={`qa.language-offline-model.${preference.offlineModelCheckedFor}.ready`}
            style={{ position: 'absolute', width: 1, height: 1 }} />
        ) : null}
      {preference.error ? <Text accessibilityRole="alert" className="font-sans text-body-sm text-ivory">{t('error.unknown')}</Text> : null}
    </View>
  );
}

// Outside the component: React Compiler cannot compile an optional call chain followed
// by `||`, and the drawer content stays mounted once opened.
function getProfileName(user: ReturnType<typeof useAuth>['user']): string | undefined {
  const metadata = user?.user_metadata;
  const named = [metadata?.full_name, metadata?.name, metadata?.display_name]
    .find((value): value is string => typeof value === 'string' && value.trim().length > 0);
  if (named) return named.trim();
  return user?.email?.split('@')[0] || undefined;
}

export function QuickSettingsContent({ onClose, onSettings, onAccount, onPlus, onFeedback }: {
  onClose: () => void;
  onSettings: () => void;
  onAccount: () => void;
  onPlus: () => void;
  onFeedback?: () => void;
}) {
  const { t } = useTranslation();
  const theme = useThemeSettingsPreference();
  const language = useLanguageSettingsPreference();
  const journalLayout = useJournalLayoutSettingsPreference();
  const { colors, mode } = useTheme();
  const tokens = getNoctaliaDesignTokens(colors, mode);
  const insets = useSafeAreaInsets();
  const [showLanguage, setShowLanguage] = useState(false);
  const { user, loading: authLoading } = useAuth();
  const { isActive, loading: subscriptionLoading } = useSubscription();
  // No email to show and nothing to sign in with yet: the drawer still offers the account.
  const silentAccount = isSilentAccount(user);
  const profileName = getProfileName(user)
    || t(silentAccount ? 'settings.account.status.silent' : user ? 'settings.quick.profile' : 'settings.account.status.guest');
  const initials = profileName.split(/\s+/).slice(0, 2).map((part) => Array.from(part)[0]).join('').toLocaleUpperCase();
  const plusActive = Boolean(user) && isActive;

  return (
    <ScrollView className="flex-1 bg-ink" testID="quick-settings.drawer" accessibilityViewIsModal
      keyboardShouldPersistTaps="handled"
      // The drawer opens from the right edge, where the iPhone Duo keeps its status bar column.
      contentContainerStyle={{ paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24, paddingLeft: 20, paddingRight: 20 + insets.right, gap: 28 }}>
      <View className="flex-row items-center justify-between gap-3">
        <Text accessibilityRole="header" className="min-w-0 flex-1 font-display text-h2 leading-[30px] text-ivory">{t('settings.quick.title')}</Text>
        <Pressable onPress={onClose} testID="quick-settings.close" accessibilityRole="button" accessibilityLabel={t('settings.quick.close')}
          hitSlop={8} pressRetentionOffset={PRESS_RETENTION}
          className="h-12 w-12 items-center justify-center rounded-full bg-ink-soft">
          <IconSymbol name="xmark" size={20} color={tokens.text.primary} />
        </Pressable>
      </View>
      <View className="gap-4">
        <Pressable onPress={onAccount} disabled={authLoading} accessibilityRole="button"
          hitSlop={ROW_HIT_SLOP} pressRetentionOffset={PRESS_RETENTION}
          accessibilityState={{ disabled: authLoading }} testID="quick-settings.profile"
          className="min-h-16 flex-row items-center gap-3">
          <View className="h-14 w-14 items-center justify-center rounded-full bg-ink-soft" accessible={false}>
            {user && !silentAccount ? <Text className="font-sans-medium text-h2 text-ivory">{initials}</Text>
              : <IconSymbol name="person.fill" size={24} color={tokens.text.secondary} />}
          </View>
          <View className="min-w-0 flex-1 gap-1">
            <Text testID="quick-settings.name" numberOfLines={2} className="font-sans-medium text-h3 text-ivory">{authLoading ? t('settings.quick.loading') : profileName}</Text>
            {!silentAccount && user?.email ? <AccountEmail email={user.email} /> : (
              <Text numberOfLines={2} className="font-sans text-body-sm text-ivory-muted">
                {silentAccount ? t('settings.account.silent_hint') : user ? t('settings.account.status.signed_in') : t('settings.account.local_hint')}
              </Text>
            )}
          </View>
          <IconSymbol name="chevron.right" size={18} color={tokens.text.secondary} />
        </Pressable>
        {!user || silentAccount ? (
          <Pressable onPress={onAccount} disabled={authLoading} accessibilityRole="button"
            hitSlop={ROW_HIT_SLOP} pressRetentionOffset={PRESS_RETENTION}
            accessibilityState={{ disabled: authLoading }} testID="quick-settings.signin"
            className="w-full min-h-14 flex-row items-center justify-center gap-3 rounded-xl border border-line bg-ink-soft px-4 py-3">
            <IconSymbol name="person.fill" size={20} color={tokens.text.secondary} />
            <Text className="font-sans-medium text-body text-ivory">{t('settings.account.button.sign_in')}</Text>
          </Pressable>
        ) : null}
        <Pressable onPress={onPlus} disabled={authLoading || subscriptionLoading} accessibilityRole="button"
          hitSlop={ROW_HIT_SLOP} pressRetentionOffset={PRESS_RETENTION}
          accessibilityState={{ disabled: authLoading || subscriptionLoading }} testID="quick-settings.plus"
          className="min-h-16 flex-row items-center gap-3 rounded-2xl border border-champagne-soft bg-champagne px-4 py-4">
          <IconSymbol name="sparkles" size={24} color={tokens.action.primaryText} />
          <View className="min-w-0 flex-1 gap-1">
            <Text className="font-sans-medium text-body text-on-champagne">
              {t(plusActive ? 'subscription.settings.title.plus' : 'settings.quick.upgrade')}
            </Text>
            <Text className="font-sans text-body-sm text-on-champagne">
              {t(plusActive ? 'settings.quick.subscription' : 'settings.quick.plus_details')}
            </Text>
          </View>
          <IconSymbol name="chevron.right" size={18} color={tokens.action.primaryText} />
        </Pressable>
      </View>
      <View className="h-px bg-line" />
      {onFeedback ? (
        <Pressable onPress={onFeedback} testID="quick-settings.feedback" accessibilityRole="button"
          hitSlop={ROW_HIT_SLOP} pressRetentionOffset={PRESS_RETENTION}
          className="min-h-12 flex-row items-center gap-3">
          <IconSymbol name="bubble.left.and.bubble.right" size={20} color={tokens.text.secondary} />
          <Text className="min-w-0 flex-1 font-sans-medium text-body text-ivory">{t('settings.feedback.open')}</Text>
          <IconSymbol name="chevron.right" size={18} color={tokens.text.secondary} />
        </Pressable>
      ) : null}
      <View className="gap-3">
        <Pressable onPress={() => setShowLanguage((current) => !current)} accessibilityRole="button"
          hitSlop={ROW_HIT_SLOP} pressRetentionOffset={PRESS_RETENTION}
          accessibilityState={{ expanded: showLanguage }} testID="quick-settings.language"
          className="min-h-12 flex-row items-center justify-between gap-3">
          <IconSymbol name="globe" size={20} color={tokens.text.secondary} />
          <View className="min-w-0 flex-1 gap-1">
            <Text className="font-sans-medium text-body text-ivory">{language.title}</Text>
            <Text className="font-sans text-body-sm text-ivory-muted">{language.currentLabel}</Text>
          </View>
          <IconSymbol name={showLanguage ? 'chevron.up' : 'chevron.down'} size={18} color={tokens.text.secondary} />
        </Pressable>
        {showLanguage ? <PreferenceChoices id="language" preference={language} showTitle={false} /> : null}
      </View>
      <PreferenceChoices id="theme" preference={theme} />
      <PreferenceChoices id="journal" preference={journalLayout} />
      <View className="h-px bg-line" />
      <Pressable onPress={onSettings} testID="quick-settings.all" accessibilityRole="button"
        hitSlop={ROW_HIT_SLOP} pressRetentionOffset={PRESS_RETENTION}
        className="min-h-14 flex-row items-center justify-between gap-3 rounded-xl bg-ink-soft px-4 py-4">
        <IconSymbol name="gear" size={20} color={tokens.text.secondary} />
        <Text className="min-w-0 flex-1 font-sans-medium text-body text-ivory">{t('settings.quick.all')}</Text>
        <IconSymbol name="chevron.right" size={18} color={tokens.text.primary} />
      </Pressable>
    </ScrollView>
  );
}

/** An overlay, not a second navigator: tab/search state stays mounted beneath it. */
export function QuickSettingsProvider({ children }: React.PropsWithChildren) {
  const [open, setOpen] = useState(false);
  const [feedback, setFeedback] = useState(false);
  // Each opening mounts a new drawer: the native drawer keeps its content while closed, and
  // reopened where it was scrolled it hid its close button under the iOS status bar.
  const [opening, setOpening] = useState(0);
  const [origin, setOrigin] = useState('');
  const pathname = usePathname();
  // The welcome owns its controls; a closed web drawer can overflow its viewport.
  const drawerDisabled = pathname === '/onboarding';
  const { user, loading: authLoading } = useAuth();
  const reducedMotion = useReducedMotion();
  const { width } = useWindowDimensions();
  const { colors, mode } = useTheme();
  const { t } = useTranslation();
  const tokens = getNoctaliaDesignTokens(colors, mode);
  const { right: rightInset } = useSafeAreaInsets();
  const drawerWidth = Math.min(380 + rightInset, Math.max(280, width - 24));
  const visible = open && origin === pathname && !drawerDisabled;
  if (feedback && origin !== pathname) setFeedback(false);
  const close = useCallback(() => setOpen(false), []);
  // `show` is the context value: read the route when the drawer opens, so a navigation
  // does not hand every screen that offers the drawer a new function to render again.
  const pathnameRef = useRef(pathname);
  useLayoutEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);
  const show = useCallback(() => {
    Keyboard.dismiss();
    setOrigin(pathnameRef.current);
    setOpening((count) => count + 1);
    setOpen(true);
  }, []);
  const showSettings = useCallback(() => {
    setOpen(false);
    router.push('/settings');
  }, []);

  const showAccount = useCallback(() => {
    setOpen(false);
    router.push(user ? '/settings?section=account' : SIGN_IN_ROUTE);
  }, [user]);
  const showPlus = useCallback(() => {
    setOpen(false);
    router.push(buildPaywallHref('settings'));
  }, []);

  useEffect(() => { void preloadJournalLayoutPreference(); }, []);

  useEffect(() => {
    if (!visible) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => { close(); return true; });
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); close(); } };
    if (Platform.OS === 'web') window.addEventListener('keydown', escape);
    return () => {
      subscription.remove();
      if (Platform.OS === 'web') window.removeEventListener('keydown', escape);
    };
  }, [visible, close]);

  const showFeedback = useCallback(() => {
    setOpen(false);
    setFeedback(true);
  }, []);
  // Nothing before the first opening, which mounts its own content anyway.
  const content = () => opening ? <QuickSettingsContent key={opening} onClose={close} onSettings={showSettings}
    onAccount={showAccount} onPlus={showPlus} onFeedback={Platform.OS === 'android' ? showFeedback : undefined} /> : null;
  return (
    <QuickSettingsContext.Provider value={show}>
      <View className="flex-1">
        <View className="flex-1" pointerEvents={visible ? 'none' : 'auto'}
          {...(Platform.OS === 'web' ? { 'aria-hidden': visible, inert: visible } : {})}
          accessibilityElementsHidden={visible} importantForAccessibility={visible ? 'no-hide-descendants' : 'auto'}>
          <GuestSignInContext.Provider value={!user && !authLoading ? showAccount : undefined}>
            {children}
          </GuestSignInContext.Provider>
        </View>
        {!drawerDisabled ? (
          // The web drawer is positioned beyond the viewport while closed.
          // Clip its container so focus/scroll cannot reveal inert content or
          // add a drawer-width strip of horizontal document overflow. Unlike hidden,
          // clip cannot be scrolled when the browser restores focus during resize.
          <View className={Platform.OS === 'web' ? 'absolute inset-0 overflow-clip' : 'absolute inset-0'} pointerEvents={visible ? 'auto' : 'none'}
            {...(Platform.OS === 'web' ? { 'aria-hidden': !visible, inert: !visible } : {})}>
            {reducedMotion ? (visible ? (
              <View className="absolute inset-0 flex-row justify-end">
                <Pressable className="absolute inset-0 bg-black/40" style={{ right: drawerWidth }} onPress={close} accessibilityRole="button" accessibilityLabel={t('settings.quick.close')} />
                <View style={{ width: drawerWidth }} className="h-full">{content()}</View>
              </View>
            ) : null) : (
              <Drawer open={visible} onOpen={show} onClose={close} drawerPosition="right" drawerType="front"
                swipeEnabled={false} overlayAccessibilityLabel={t('settings.quick.close')}
                // The backdrop must never receive a tap inside the visible drawer.
                overlayStyle={{ right: drawerWidth }}
                drawerStyle={{ width: drawerWidth, backgroundColor: tokens.screen.background }}
                renderDrawerContent={content}>
                <View className="flex-1" />
              </Drawer>
            )}
          </View>
        ) : null}
      </View>
      {feedback && origin === pathname ? <FeedbackModal onClose={() => setFeedback(false)} /> : null}
    </QuickSettingsContext.Provider>
  );
}

/**
 * An address on one line, shortened in the middle: the start names the person and the end
 * names the provider, and addresses that share a long domain differ at their start.
 * Native Text does this itself; the web keeps the local part's start and the domain's end.
 */
function AccountEmail({ email }: { email: string }) {
  const className = 'font-sans text-body-sm text-ivory-muted';
  const at = email.lastIndexOf('@');
  if (Platform.OS !== 'web' || at <= 0) {
    return <Text testID="quick-settings.email" numberOfLines={1} ellipsizeMode="middle" className={className}>{email}</Text>;
  }
  return (
    <View testID="quick-settings.email" className="min-w-0 flex-row">
      <Text numberOfLines={1} className={`min-w-0 shrink ${className}`}>{email.slice(0, at)}</Text>
      <Text className={`shrink-0 ${className}`}>@</Text>
      {/* Right-to-left only moves the ellipsis to the start: the domain's letters stay in order. */}
      <Text numberOfLines={1} className={`min-w-0 shrink-0 ${className}`} style={WEB_DOMAIN}>{email.slice(at + 1)}</Text>
    </View>
  );
}

// The domain keeps its end and at most 60% of the line, leaving the local part its start.
const WEB_DOMAIN = { direction: 'rtl', maxWidth: '60%' } as const;

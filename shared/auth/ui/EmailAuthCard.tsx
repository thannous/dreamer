import { LucidRadius } from '@/shared/design/lucidPalette';
import { isLucidTrainer } from '@/shared/platform/appVariant';
import React, { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { router, type Href } from 'expo-router';
import { AuthApiError, isAuthApiError } from '@supabase/auth-js';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';

import { useAuth } from '@/shared/auth/AuthContext';
import { useHostDataReload } from '@/shared/platform/HostDataReloadContext';
import { useTheme } from '@/shared/design/ThemeContext';
import { useLanguage } from '@/shared/i18n/LanguageContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { ThemeLayout } from '@/shared/design/journalTheme';
import { isTabletWindow } from '@/shared/design/layout';
import { getAuthDesignTokens } from '@/shared/auth/ui/theme';
import { Fonts } from '@/shared/design/theme';
import { IoniconGlyph } from '@/shared/ui/IoniconGlyph';
import { EmailVerificationPendingDialog, EmailVerificationSuccessDialog } from '@/shared/auth/ui/EmailVerificationDialog';
import AppleSignInButton from '@/shared/auth/ui/AppleSignInButton';
import GoogleSignInButton from '@/shared/auth/ui/GoogleSignInButton';
import EmailVerificationBanner from '@/shared/auth/ui/EmailVerificationBanner';
import { askAccountSwitch } from '@/shared/auth/ui/accountSwitch';
import { getPendingAccountEmail, isSilentAccount } from '@/shared/subscription/silentAccount';
import { EyeIcon, EyeOffIcon } from '@/shared/ui/DreamIcons';
import {
  requestPasswordReset,
  resetMockTestState,
  resendVerificationEmail,
  signInMock,
  signInWithEmailPassword,
  signOut,
  signUpWithEmailPassword,
} from '@/shared/auth/auth';
import { attempt } from '@/shared/platform/attempt';
import { EMAIL_REGEX, PASSWORD_MIN_LENGTH } from '@/shared/auth/validation';
import { TID } from '@/shared/platform/testIDs';
import type { MockProfile } from '@/shared/auth/auth';
import {
  clearStayOnSettingsIntent,
  requestStayOnSettingsIntent,
  type AuthReturnDestination,
} from '@/shared/auth/navigationIntents';
import { isSupabaseConfigured } from '@/shared/network/supabase';
import { isMockModeEnabled as isMockModeEnabledEnv } from '@/shared/platform/env';
import { AuthBottomSheet as StandardBottomSheet } from '@/shared/auth/ui/AuthBottomSheet';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { PRESS_SCALE } from '@/shared/ui/motion/motion';
import { TypeScale } from '@/shared/design/typeScale';

const isMockModeEnabled = isMockModeEnabledEnv();
const VERIFICATION_POLL_INTERVAL_MS = 15000;
const RESEND_COOLDOWN_MS = 60000;
const PASSWORD_RESET_COOLDOWN_MS = 60000;

const mockProfiles: { profile: MockProfile; titleKey: string; subtitleKey: string }[] = [
  {
    profile: 'new',
    titleKey: 'settings.account.mock.profile.new',
    subtitleKey: 'settings.account.mock.profile.new_hint',
  },
  {
    profile: 'existing',
    titleKey: 'settings.account.mock.profile.existing',
    subtitleKey: 'settings.account.mock.profile.existing_hint',
  },
  {
    profile: 'plus',
    titleKey: 'settings.account.mock.profile.plus',
    subtitleKey: 'settings.account.mock.profile.plus_hint',
  },
];

const isUnverifiedEmailError = (error: unknown): error is AuthApiError => {
  if (!isAuthApiError(error)) {
    return false;
  }

  const code = error.code;
  const message = (error.message ?? '').toLowerCase();
  const mentionsConfirmation = message.includes('confirm') || message.includes('verification');

  return error.status === 400 && (code === 'email_not_confirmed' || mentionsConfirmation);
};

/**
 * What the host app does when the mock-mode "reset test state" action has reset the mock
 * account and reloaded the host's data: reload its guest state (only when no user is signed
 * in), then, once the card has closed, go to `destination`.
 */
export type EmailAuthCardMockReset = {
  reloadGuest: () => Promise<unknown>;
  destination: Href;
};

type Props = {
  isCompact?: boolean;
  presentation?: 'card' | 'embedded';
  /** Where the host app returns after a sign-in from this card; null records no return. */
  returnTo: AuthReturnDestination | null;
  showGoogleSignIn?: boolean;
  initialAccountSheetOpen?: boolean;
  initialMode?: 'signin' | 'signup';
  showSignOut?: boolean;
  /** Mock mode only. Without it the reset stays on this card. */
  mockReset?: EmailAuthCardMockReset;
};

export const EmailAuthCard: React.FC<Props> = ({
  isCompact = false,
  presentation = 'card',
  returnTo,
  showGoogleSignIn = true,
  initialAccountSheetOpen = false,
  initialMode,
  showSignOut = true,
  mockReset,
}) => {
  const { colors, mode } = useTheme();
  const noctalia = useMemo(() => getAuthDesignTokens(colors, mode), [colors, mode]);
  const isEmbedded = presentation === 'embedded';
  const cardBg = noctalia.surface.raised;
  const { width, height } = useWindowDimensions();
  const { t } = useTranslation();
  const { user: sessionUser, loading: authLoading } = useAuth();
  // A silent account (made by a purchase without registering) has no way to sign in yet:
  // this card keeps offering to create an account or sign in, which upgrades it in place.
  const silentAccount = isSilentAccount(sessionUser);
  const user = silentAccount ? null : sessionUser;
  const reloadHostData = useHostDataReload();
  const { language } = useLanguage();
  const lucidDescription = {
    en: 'Local training works without an account. Sync remains optional; guest training is imported only with your agreement.',
    fr: 'L’entraînement local fonctionne sans compte. La synchronisation reste facultative ; l’import des données invitées demande votre accord.',
    es: 'El entrenamiento local funciona sin cuenta. La sincronización es opcional; importar datos de invitado requiere tu consentimiento.',
    de: 'Lokales Training funktioniert ohne Konto. Synchronisierung ist optional; Gastdaten werden nur mit deiner Zustimmung importiert.',
    it: 'Il training locale funziona senza account. La sincronizzazione è facoltativa; i dati ospite vengono importati solo con il tuo consenso.',
    pt: 'O treino local funciona sem conta. A sincronização é opcional; importar dados de convidado exige o seu consentimento.',
  }[language];

  const [formMode, setFormMode] = useState(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [touched, setTouched] = useState({ email: false, password: false });
  const [submitting, setSubmitting] = useState<'signin' | 'signup' | 'signout' | null>(null);
  const [mockProfileLoading, setMockProfileLoading] = useState<MockProfile | null>(null);
  const [typedUnverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  // An address given to a silent account and not confirmed yet is still waiting after a relaunch.
  const unverifiedEmail = typedUnverifiedEmail ?? getPendingAccountEmail(sessionUser);
  const [resendStatus, setResendStatus] = useState<'idle' | 'sending' | 'success' | 'error'>('idle');
  const [pendingVerification, setPendingVerification] = useState<{
    email: string;
    password: string;
    visible: boolean;
    purpose: 'signup' | 'add_email';
  } | null>(null);
  const [verificationPolling, setVerificationPolling] = useState(false);
  const [lastVerificationEmailSentAt, setLastVerificationEmailSentAt] = useState<number | null>(null);
  const [cooldownTick, setCooldownTick] = useState(() => Date.now());
  const [verificationSuccess, setVerificationSuccess] = useState(false);
  const [authErrorSheet, setAuthErrorSheet] = useState<{
    visible: boolean;
    titleKey: string;
    messageKey: string | null;
  }>({ visible: false, titleKey: '', messageKey: null });
  const [accountSheetVisible, setAccountSheetVisible] = useState(initialAccountSheetOpen && !user);
  const [formUserId, setFormUserId] = useState(user?.id ?? null);
  const [forgotPasswordOpen, setForgotPasswordOpen] = useState(false);
  const [forgotPasswordEmail, setForgotPasswordEmail] = useState('');
  const [forgotPasswordStatus, setForgotPasswordStatus] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [lastPasswordResetSentAt, setLastPasswordResetSentAt] = useState<number | null>(null);

  const trimmedEmail = useMemo(() => email.trim(), [email]);
  const emailValid = useMemo(() => EMAIL_REGEX.test(trimmedEmail), [trimmedEmail]);
  const passwordValid = useMemo(() => password.length >= PASSWORD_MIN_LENGTH, [password]);
  const trimmedForgotPasswordEmail = useMemo(() => forgotPasswordEmail.trim(), [forgotPasswordEmail]);
  const forgotPasswordEmailValid = useMemo(
    () => EMAIL_REGEX.test(trimmedForgotPasswordEmail),
    [trimmedForgotPasswordEmail]
  );

  const showEmailError = touched.email && trimmedEmail.length > 0 && !emailValid;
  const showPasswordError = touched.password && password.length > 0 && !passwordValid;

  const isMockBusy = mockProfileLoading !== null;
  const isBusy = submitting !== null || authLoading || isMockBusy;
  const emailActionsDisabled = isBusy || !emailValid || !passwordValid;
  const showSupabaseConfigHint = !isSupabaseConfigured && !isMockModeEnabled;
  const resendCooldownRemainingMs = useMemo(() => {
    if (!lastVerificationEmailSentAt) {
      return 0;
    }
    return Math.max(0, RESEND_COOLDOWN_MS - (cooldownTick - lastVerificationEmailSentAt));
  }, [cooldownTick, lastVerificationEmailSentAt]);
  const resendCooldownSeconds = Math.ceil(resendCooldownRemainingMs / 1000);
  const passwordResetCooldownRemainingMs = useMemo(() => {
    if (!lastPasswordResetSentAt) {
      return 0;
    }
    return Math.max(0, PASSWORD_RESET_COOLDOWN_MS - (cooldownTick - lastPasswordResetSentAt));
  }, [cooldownTick, lastPasswordResetSentAt]);
  const passwordResetCooldownSeconds = Math.ceil(passwordResetCooldownRemainingMs / 1000);

  const resetSensitiveInputs = useCallback(() => {
    setPassword('');
    setPasswordVisible(false);
  }, []);

  const requestAuthReturn = useCallback(() => {
    if (returnTo) {
      requestStayOnSettingsIntent({ destination: returnTo });
    }
  }, [returnTo]);

  const clearPendingVerification = useCallback(() => {
    setPendingVerification(null);
    setUnverifiedEmail(null);
    setResendStatus('idle');
    setLastVerificationEmailSentAt(null);
    setVerificationSuccess(false);
  }, []);

  // An authenticated owner starts a fresh form before any old dialogs render.
  if (formUserId !== (user?.id ?? null)) {
    setFormUserId(user?.id ?? null);
    if (user) {
      clearPendingVerification();
      setAccountSheetVisible(false);
      setForgotPasswordOpen(false);
      setForgotPasswordStatus('idle');
    }
  }

  const startVerificationFlow = useCallback(
    (
      emailForVerification: string,
      passwordForVerification: string,
      showDialog = true,
      lastSentAt: number | null = null,
      purpose: 'signup' | 'add_email' = 'signup',
    ) => {
      const normalizedEmail = emailForVerification.trim();
      const lastSentTimestamp = lastSentAt ?? Date.now();
      setPendingVerification({
        email: normalizedEmail,
        password: passwordForVerification,
        visible: showDialog,
        purpose,
      });
      setUnverifiedEmail(normalizedEmail);
      setResendStatus('idle');
      setLastVerificationEmailSentAt(lastSentTimestamp);
      setCooldownTick(lastSentTimestamp);
    },
    []
  );

  const handleSupabaseError = (error: unknown, titleKey: string) => {
    if (isUnverifiedEmailError(error)) {
      startVerificationFlow(trimmedEmail, password, true, lastVerificationEmailSentAt);
      return;
    }
    if (__DEV__) {
      console.log('[EmailAuthCard] handleSupabaseError', {
        titleKey,
        error,
      });
    }
    // For sign-in and reset-request errors, use a user-friendly message key; for others, show generic message
    const messageKey = titleKey === 'settings.account.alert.signin_failed.title'
      ? 'settings.account.alert.signin_failed.message'
      : titleKey === 'auth.forgot_password.error_title'
        ? 'auth.forgot_password.error_message'
        // An account without an email takes the address in place: one that already has an
        // account is refused by the server, and signing in is the way to that account.
        : (error as { code?: unknown } | null)?.code === 'email_exists'
          ? 'settings.account.alert.signup_failed.email_exists'
          : null;
    setAuthErrorSheet({ visible: true, titleKey, messageKey });
  };

  const closeAuthErrorSheet = useCallback(() => {
    setAuthErrorSheet((prev) => ({ ...prev, visible: false }));
  }, []);

  const attemptSignIn = async () => {
    setTouched({ email: true, password: true });
    if (emailActionsDisabled) return;
    if (__DEV__) {
      console.log('[EmailAuthCard] attemptSignIn', {
        email: trimmedEmail,
      });
    }
    // Leaving a silent account strands its journal: the person decides, knowing it.
    if (silentAccount && !await askAccountSwitch(t)) return;
    setSubmitting('signin');
    requestAuthReturn();
    await attempt(async () => {
      await signInWithEmailPassword(trimmedEmail, password);
      if (__DEV__) {
        console.log('[EmailAuthCard] signInWithEmailPassword success', {
          email: trimmedEmail,
        });
      }
      clearPendingVerification();
      if (__DEV__) {
        console.log('[EmailAuthCard] requested stay-on-settings intent');
      }
      resetSensitiveInputs();
    }, {
      catch: (error) => {
        clearStayOnSettingsIntent();
        handleSupabaseError(error, 'settings.account.alert.signin_failed.title');
      },
      finally: () => { setSubmitting(null); },
    });
  };

  const attemptSignUp = async () => {
    setTouched({ email: true, password: true });
    if (emailActionsDisabled) return;
    const passwordForVerification = password;
    setSubmitting('signup');
    requestAuthReturn();
    await attempt(async () => {
      const newUser = await signUpWithEmailPassword(trimmedEmail, passwordForVerification, language);
      const needsVerification = !newUser?.email_confirmed_at;
      if (needsVerification) {
        clearStayOnSettingsIntent();
        startVerificationFlow(trimmedEmail, passwordForVerification, true, Date.now(), silentAccount ? 'add_email' : 'signup');
      } else {
        clearPendingVerification();
      }
      resetSensitiveInputs();
    }, {
      catch: (error) => {
        clearStayOnSettingsIntent();
        handleSupabaseError(error, 'settings.account.alert.signup_failed.title');
      },
      finally: () => { setSubmitting(null); },
    });
  };

  const attemptSignOut = async () => {
    if (isBusy) return;
    setSubmitting('signout');
    await attempt(async () => {
      await signOut();
      clearPendingVerification();
    }, {
      catch: (error) => { handleSupabaseError(error, 'settings.account.alert.signout_failed.title'); },
      finally: () => { setSubmitting(null); },
    });
  };

  const handleMockSignIn = async (profile: MockProfile) => {
    if (!isMockModeEnabled) return;
    if (silentAccount && !await askAccountSwitch(t)) return;
    setMockProfileLoading(profile);
    requestAuthReturn();
    await attempt(async () => {
      await signInMock(profile);
    }, {
      catch: (error) => {
        clearStayOnSettingsIntent();
        handleSupabaseError(error, 'settings.account.alert.signin_failed.title');
      },
      finally: () => { setMockProfileLoading((current) => (current === profile ? null : current)); },
    });
  };

  const handleMockReset = async () => {
    if (!isMockModeEnabled || isBusy) return;
    setSubmitting('signout');
    await attempt(async () => {
      await resetMockTestState();
      await reloadHostData?.();
      // Dreamer's guest onboarding needs an explicit reload. Lucid passes no
      // mockReset, so its account card stays in Lucid.
      if (mockReset && !user) await mockReset.reloadGuest();
      clearPendingVerification();
      clearStayOnSettingsIntent();
      setAccountSheetVisible(false);
      if (mockReset) router.replace(mockReset.destination);
    }, {
      catch: (error) => { handleSupabaseError(error, 'settings.account.alert.signout_failed.title'); },
      finally: () => { setSubmitting(null); },
    });
  };

  const pollForVerification = useCallback(async () => {
    if (
      !pendingVerification ||
      verificationPolling ||
      submitting !== null ||
      authLoading ||
      isMockBusy ||
      user ||
      verificationSuccess
    ) {
      return;
    }

    setVerificationPolling(true);
    requestAuthReturn();
    await attempt(async () => {
      await signInWithEmailPassword(pendingVerification.email, pendingVerification.password);
      // Show success state briefly before closing
      setVerificationSuccess(true);
      resetSensitiveInputs();
      // Close dialog after showing success animation
      setTimeout(() => {
        clearPendingVerification();
      }, 1500);
    }, {
      catch: (error) => {
        clearStayOnSettingsIntent();
        if (!isUnverifiedEmailError(error) && __DEV__) {
          console.warn('[EmailAuthCard] verification poll failed', error);
        }
      },
      finally: () => { setVerificationPolling(false); },
    });
  }, [
    authLoading,
    clearPendingVerification,
    isMockBusy,
    pendingVerification,
    requestAuthReturn,
    resetSensitiveInputs,
    submitting,
    user,
    verificationPolling,
    verificationSuccess,
  ]);

  const handleFormSubmit = (event?: FormEvent<HTMLFormElement>) => {
    if (event) {
      event.preventDefault();
    }
    if (forgotPasswordOpen) {
      // Enter inside the reset panel is handled by its own onSubmitEditing.
      return;
    }
    if (formMode === 'signup') void attemptSignUp();
    else void attemptSignIn();
  };

  const resendStatusMessage = useMemo(() => {
    if (resendStatus === 'success') {
      return t('settings.account.banner.unverified.success');
    }
    if (resendStatus === 'error') {
      return t('settings.account.banner.unverified.error');
    }
    return null;
  }, [resendStatus, t]);
  const resendCooldownMessage = useMemo(() => {
    if (resendCooldownRemainingMs > 0) {
      return t('settings.account.verification.resend_in', { seconds: resendCooldownSeconds });
    }
    return null;
  }, [resendCooldownRemainingMs, resendCooldownSeconds, t]);
  const resendDisabled = resendStatus === 'sending' || resendCooldownRemainingMs > 0;

  const handleResendVerification = async () => {
    const targetEmail = unverifiedEmail ?? pendingVerification?.email;
    if (!targetEmail || resendDisabled) {
      return;
    }
    const purpose = pendingVerification?.purpose ?? (getPendingAccountEmail(sessionUser) ? 'add_email' : 'signup');
    setResendStatus('sending');
    try {
      await resendVerificationEmail(targetEmail, purpose);
      const now = Date.now();
      setLastVerificationEmailSentAt(now);
      setCooldownTick(now);
      setResendStatus('success');
    } catch (error) {
      if (__DEV__) {
        console.warn('[EmailAuthCard] resend verification failed', error);
      }
      setResendStatus('error');
    }
  };

  const passwordResetCooldownMessage = useMemo(() => {
    if (passwordResetCooldownRemainingMs > 0) {
      return t('settings.account.verification.resend_in', { seconds: passwordResetCooldownSeconds });
    }
    return null;
  }, [passwordResetCooldownRemainingMs, passwordResetCooldownSeconds, t]);
  const passwordResetDisabled =
    forgotPasswordStatus === 'sending' ||
    passwordResetCooldownRemainingMs > 0 ||
    !forgotPasswordEmailValid;

  const openForgotPassword = () => {
    setForgotPasswordEmail(trimmedEmail);
    setForgotPasswordStatus('idle');
    setForgotPasswordOpen(true);
  };

  const closeForgotPassword = () => {
    setForgotPasswordOpen(false);
    setForgotPasswordStatus('idle');
  };

  const handleRequestPasswordReset = async () => {
    if (passwordResetDisabled) {
      return;
    }
    setForgotPasswordStatus('sending');
    try {
      await requestPasswordReset(trimmedForgotPasswordEmail);
      // Neutral confirmation: the copy never reveals whether the address has an account.
      const now = Date.now();
      setLastPasswordResetSentAt(now);
      setCooldownTick(now);
      setForgotPasswordStatus('sent');
    } catch (error) {
      if (__DEV__) {
        console.warn('[EmailAuthCard] password reset request failed', error);
      }
      setForgotPasswordStatus('idle');
      handleSupabaseError(error, 'auth.forgot_password.error_title');
    }
  };

  useEffect(() => {
    if (!pendingVerification && !lastVerificationEmailSentAt && !lastPasswordResetSentAt) {
      return;
    }
    const tick = setInterval(() => {
      setCooldownTick(Date.now());
    }, 1000);
    return () => clearInterval(tick);
  }, [lastPasswordResetSentAt, lastVerificationEmailSentAt, pendingVerification]);

  useEffect(() => {
    if (!pendingVerification || user) {
      return;
    }
    const interval = setInterval(() => {
      pollForVerification();
    }, VERIFICATION_POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [pendingVerification, pollForVerification, user]);

  const resendStatusColor = resendStatus === 'error' ? noctalia.status.danger.text : noctalia.text.secondary;
  const verificationEmail = pendingVerification?.email ?? unverifiedEmail ?? trimmedEmail;
  const verificationVisible = Boolean(pendingVerification?.visible && !user);
  const resendButtonLabel = t('settings.account.banner.unverified.action');
  const passwordToggleLabel = passwordVisible ? t('auth.password.hide') : t('auth.password.show');
  const passwordToggleColor = passwordVisible ? noctalia.text.primary : noctalia.text.secondary;
  const handleCloseVerificationDialog = useCallback(() => {
    setPendingVerification((current) => (current ? { ...current, visible: false } : null));
  }, []);

  const emailPasswordForm = (
    <>
      <TextInput
        testID={TID.Input.AuthEmail}
        style={[
          styles.input,
          {
            backgroundColor: isEmbedded ? noctalia.surface.soft : noctalia.surface.active,
            borderColor: noctalia.surface.border,
            color: noctalia.text.primary,
          },
        ]}
        placeholder={t('settings.account.placeholder.email')}
        placeholderTextColor={noctalia.text.secondary}
        value={email}
        onChangeText={(value) => {
          setEmail(value);
          if (unverifiedEmail && value.trim() !== unverifiedEmail) {
            setUnverifiedEmail(null);
            setResendStatus('idle');
          }
          if (pendingVerification && value.trim() !== pendingVerification.email) {
            clearPendingVerification();
          }
          if (!touched.email) {
            setTouched((prev) => ({ ...prev, email: true }));
          }
        }}
        onBlur={() => setTouched((prev) => ({ ...prev, email: true }))}
        autoCapitalize="none"
        keyboardType="email-address"
        inputMode="email"
        textContentType="emailAddress"
      />
      {showEmailError && (
        <Text style={[styles.errorText, { color: noctalia.status.danger.text }]}>
          {t('auth.email.invalid')}
        </Text>
      )}

      <View style={styles.inputWithToggle}>
        <TextInput
          testID={TID.Input.AuthPassword}
          style={[
            styles.input,
            styles.inputWithToggleField,
            {
              backgroundColor: isEmbedded ? noctalia.surface.soft : noctalia.surface.active,
              borderColor: noctalia.surface.border,
              color: noctalia.text.primary,
            },
          ]}
          placeholder={t('settings.account.placeholder.password')}
          placeholderTextColor={noctalia.text.secondary}
          value={password}
          onChangeText={(value) => {
            setPassword(value);
            if (!touched.password) {
              setTouched((prev) => ({ ...prev, password: true }));
            }
          }}
          onBlur={() => setTouched((prev) => ({ ...prev, password: true }))}
          secureTextEntry={!passwordVisible}
          textContentType="password"
          onSubmitEditing={formMode === 'signup' ? attemptSignUp : attemptSignIn}
        />
        <Pressable
          testID={TID.Button.AuthTogglePassword}
          accessibilityRole="button"
          accessibilityLabel={passwordToggleLabel}
          hitSlop={8}
          onPress={() => setPasswordVisible((prev) => !prev)}
          style={({ pressed }) => [styles.passwordToggle, pressed && styles.passwordTogglePressed]}
        >
          {passwordVisible ? (
            <EyeIcon size={18} color={passwordToggleColor} />
          ) : (
            <EyeOffIcon
              size={18}
              color={passwordToggleColor}
              slashColor={isEmbedded ? noctalia.surface.base : noctalia.surface.active}
            />
          )}
        </Pressable>
      </View>
      {showPasswordError && (
        <Text style={[styles.errorText, { color: noctalia.status.danger.text }]}>
          {t('auth.password.too_short', { count: PASSWORD_MIN_LENGTH })}
        </Text>
      )}

      {formMode ? (
        <View style={{ gap: 12 }}>
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: emailActionsDisabled }}
            testID={formMode === 'signup' ? TID.Button.AuthSignUp : TID.Button.AuthSignIn}
            disabled={emailActionsDisabled}
            onPress={formMode === 'signup' ? attemptSignUp : attemptSignIn}
            style={[styles.btn, { minHeight: isLucidTrainer ? 52 : 48, backgroundColor: emailActionsDisabled ? noctalia.action.disabled : noctalia.action.primary, borderColor: emailActionsDisabled ? noctalia.action.disabledBorder : noctalia.action.primaryBorder }]}>
            {submitting ? <ActivityIndicator color={noctalia.action.primaryText} /> : (
              <Text style={[styles.btnText, { color: emailActionsDisabled ? noctalia.action.disabledText : noctalia.action.primaryText, textAlign: 'center' }]}>
                {t(formMode === 'signup' ? 'settings.account.button.sign_up' : 'settings.account.button.sign_in')}
              </Text>
            )}
          </Pressable>
          <Pressable accessibilityRole="button" disabled={isBusy} testID="auth.switchMode"
            onPress={() => { setFormMode(formMode === 'signup' ? 'signin' : 'signup'); closeForgotPassword(); }}
            style={{ minHeight: isLucidTrainer ? 52 : 48, justifyContent: 'center', alignItems: 'center' }}>
            <Text style={{ color: noctalia.text.secondary, textAlign: 'center' }}>
              {t(formMode === 'signup' ? 'settings.account.already_registered' : 'settings.account.button.sign_up')}
            </Text>
          </Pressable>
        </View>
      ) : (
      <View style={[styles.row, isCompact && styles.rowCompact]}>
        <Pressable
          testID={TID.Button.AuthSignIn}
          style={[
            styles.btn,
            isCompact && styles.btnCompact,
            {
              backgroundColor: emailActionsDisabled || submitting === 'signup'
                ? noctalia.action.disabled
                : noctalia.action.primary,
              borderColor: emailActionsDisabled || submitting === 'signup'
                ? noctalia.action.disabledBorder
                : noctalia.action.primaryBorder,
            },
            (emailActionsDisabled || submitting === 'signup') && styles.emailBtnDisabled,
          ]}
          onPress={attemptSignIn}
          disabled={emailActionsDisabled}
        >
          {submitting === 'signin' ? (
            <ActivityIndicator color={noctalia.action.primaryText} />
          ) : (
            <Text
              style={[
                styles.btnText,
                isCompact && styles.btnTextCompact,
                {
                  color: emailActionsDisabled || submitting === 'signup'
                    ? noctalia.action.disabledText
                    : noctalia.action.primaryText,
                },
              ]}
              numberOfLines={1}
            >
              {t('settings.account.button.sign_in')}
            </Text>
          )}
        </Pressable>

        <Pressable
          testID={TID.Button.AuthSignUp}
          style={[
            styles.btn,
            isCompact && styles.btnCompact,
            {
              backgroundColor: isEmbedded ? noctalia.surface.soft : noctalia.surface.active,
              borderColor: isEmbedded ? noctalia.surface.borderStrong : noctalia.surface.border,
            },
            (emailActionsDisabled || submitting === 'signin') && styles.emailBtnDisabled,
          ]}
          onPress={attemptSignUp}
          disabled={emailActionsDisabled}
        >
          {submitting === 'signup' ? (
            <ActivityIndicator color={noctalia.text.primary} />
          ) : (
            <Text
              style={[
                styles.btnTextSecondary,
                isCompact && styles.btnTextCompact,
                {
                  color: emailActionsDisabled || submitting === 'signin'
                    ? noctalia.action.disabledText
                    : noctalia.text.primary,
                },
              ]}
              numberOfLines={1}
            >
              {t('settings.account.button.sign_up')}
            </Text>
          )}
        </Pressable>
      </View>
      )}

      {formMode === 'signup' ? null : forgotPasswordOpen ? (
        <View
          style={[
            styles.forgotPasswordPanel,
            isCompact && styles.unverifiedBannerCompact,
            { backgroundColor: noctalia.surface.active, borderColor: noctalia.surface.border },
          ]}
          testID={TID.Component.AuthForgotPasswordPanel}
        >
          <Text style={[styles.unverifiedTitle, { color: noctalia.text.primary }]}>
            {t('auth.forgot_password.title')}
          </Text>
          {forgotPasswordStatus === 'sent' ? (
            <Text
              style={[styles.unverifiedMessage, { color: noctalia.text.secondary }]}
              testID={TID.Text.AuthForgotPasswordStatus}
            >
              {t('auth.forgot_password.sent')}
            </Text>
          ) : (
            <>
              <Text style={[styles.unverifiedMessage, { color: noctalia.text.secondary }]}>
                {t('auth.forgot_password.message')}
              </Text>
              <TextInput
                testID={TID.Input.AuthForgotPasswordEmail}
                style={[
                  styles.input,
                  {
                    backgroundColor: isEmbedded ? noctalia.surface.soft : noctalia.surface.raised,
                    borderColor: noctalia.surface.border,
                    color: noctalia.text.primary,
                  },
                ]}
                placeholder={t('settings.account.placeholder.email')}
                placeholderTextColor={noctalia.text.secondary}
                value={forgotPasswordEmail}
                onChangeText={setForgotPasswordEmail}
                autoCapitalize="none"
                keyboardType="email-address"
                inputMode="email"
                textContentType="emailAddress"
                onSubmitEditing={handleRequestPasswordReset}
              />
            </>
          )}
          <View style={styles.forgotPasswordActions}>
            {forgotPasswordStatus !== 'sent' ? (
              <Pressable
                style={({ pressed }) => [
                  styles.unverifiedAction,
                  pressed && styles.unverifiedActionPressed,
                  passwordResetDisabled && styles.unverifiedActionDisabled,
                  {
                    borderColor: noctalia.action.primaryBorder,
                    backgroundColor: noctalia.surface.raised,
                  },
                ]}
                onPress={handleRequestPasswordReset}
                disabled={passwordResetDisabled}
                testID={TID.Button.AuthSendPasswordReset}
              >
                {forgotPasswordStatus === 'sending' ? (
                  <ActivityIndicator color={noctalia.text.primary} />
                ) : (
                  <Text style={[styles.unverifiedActionText, { color: noctalia.text.primary }]}>
                    {t('auth.forgot_password.send')}
                  </Text>
                )}
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              onPress={closeForgotPassword}
              style={({ pressed }) => [styles.forgotPasswordClose, pressed && styles.unverifiedActionPressed]}
              testID={TID.Button.AuthCloseForgotPassword}
            >
              <Text style={[styles.unverifiedActionText, { color: noctalia.text.secondary }]}>
                {forgotPasswordStatus === 'sent' ? t('common.done') : t('common.cancel')}
              </Text>
            </Pressable>
          </View>
          {passwordResetCooldownMessage && forgotPasswordStatus !== 'sent' ? (
            <Text style={[styles.unverifiedStatus, { color: noctalia.text.secondary }]}>
              {passwordResetCooldownMessage}
            </Text>
          ) : null}
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={openForgotPassword}
          disabled={isBusy}
          style={({ pressed }) => [styles.forgotPasswordLink, pressed && styles.unverifiedActionPressed]}
          testID={TID.Button.AuthForgotPassword}
        >
          <Text style={[styles.forgotPasswordLinkText, { color: noctalia.accent.text }]}>
            {t('auth.forgot_password.link')}
          </Text>
        </Pressable>
      )}

      {showSupabaseConfigHint && (
        <Text style={[styles.hint, { color: noctalia.text.secondary }]}>
          {t('settings.account.hint.auth_unavailable')}
        </Text>
      )}
    </>
  );

  const authForm = Platform.OS === 'web'
    ? React.createElement(
        'form',
        { style: { width: '100%' }, onSubmit: handleFormSubmit },
        emailPasswordForm
      )
    : emailPasswordForm;

  const expandedCardContent = user ? (
    <View
      style={[
        styles.card,
        isCompact && styles.cardCompact,
        presentation === 'embedded'
          ? styles.embedded
          : { backgroundColor: cardBg, borderColor: noctalia.surface.border },
      ]}
    >
      {presentation !== 'embedded' ? (
        <Text style={[styles.cardTitle, { color: noctalia.text.primary }]}>
          {t('settings.account.title')}
        </Text>
      ) : null}
      <Text
        style={[
          styles.cardDescription,
          isEmbedded && styles.embeddedDescription,
          { color: noctalia.text.secondary },
        ]}
      >
        {isLucidTrainer ? lucidDescription : t('settings.account.description_signed_in')}
      </Text>

      <EmailVerificationBanner isCompact={isCompact} />

      <View
        style={[styles.userInfo, isCompact && styles.userInfoCompact, { backgroundColor: noctalia.surface.active }]}
      >
        <Text style={[styles.userLabel, { color: noctalia.text.secondary }]}>
          {t('settings.account.label.email')}
        </Text>
        <Text
          testID={TID.Text.AuthEmail}
          style={[styles.userEmail, { color: noctalia.text.primary }]}
        >
          {user.email}
        </Text>
      </View>

      <Pressable
        style={[
          styles.btn,
          styles.danger,
          {
            backgroundColor: noctalia.status.danger.icon,
            borderColor: noctalia.status.danger.border,
          },
          isCompact && styles.btnCompact,
          isBusy && styles.btnDisabled,
        ]}
        onPress={attemptSignOut}
        disabled={isBusy}
        testID={TID.Button.AuthSignOut}
      >
        {submitting === 'signout' ? (
          <ActivityIndicator color={noctalia.action.primaryText} />
        ) : (
          <Text
            style={[styles.btnText, isCompact && styles.btnTextCompact, { color: noctalia.action.primaryText }]}
            numberOfLines={1}
          >
            {t('settings.account.button.sign_out')}
          </Text>
        )}
      </Pressable>
    </View>
  ) : (
    <View
      style={[
        styles.card,
        isCompact && styles.cardCompact,
        presentation === 'embedded'
          ? styles.embedded
          : { backgroundColor: cardBg, borderColor: noctalia.surface.border },
      ]}
    >
      {presentation !== 'embedded' ? (
        <Text style={[styles.cardTitle, { color: noctalia.text.primary }]}>
          {t(formMode === 'signup' ? 'settings.account.button.sign_up' : formMode === 'signin' ? 'settings.account.button.sign_in' : 'settings.account.title')}
        </Text>
      ) : null}
      <Text
        style={[
          styles.cardDescription,
          isEmbedded && styles.embeddedDescription,
          { color: noctalia.text.secondary },
        ]}
        testID={isEmbedded ? undefined : 'settings-account-migration-hint'}
      >
        {isLucidTrainer ? lucidDescription : t(silentAccount ? 'settings.account.description_silent' : 'settings.account.description_signed_out')}
      </Text>

      {unverifiedEmail ? (
        <View
          style={[
            styles.unverifiedBanner,
            isCompact && styles.unverifiedBannerCompact,
            { backgroundColor: noctalia.surface.active, borderColor: noctalia.surface.border },
          ]}
        >
          <Text style={[styles.unverifiedTitle, { color: noctalia.text.primary }]}>
            {t('settings.account.banner.unverified.title')}
          </Text>
          <Text style={[styles.unverifiedMessage, { color: noctalia.text.secondary }]}>
            {t('settings.account.banner.unverified.message')}
          </Text>
          <Pressable
            style={({ pressed }) => [
              styles.unverifiedAction,
              pressed && styles.unverifiedActionPressed,
              resendDisabled && styles.unverifiedActionDisabled,
              {
                borderColor: noctalia.action.primaryBorder,
                backgroundColor: noctalia.surface.raised,
              },
            ]}
            onPress={handleResendVerification}
            disabled={resendDisabled}
            testID={TID.Button.AuthResendVerification}
          >
            {resendStatus === 'sending' ? (
              <ActivityIndicator color={noctalia.text.primary} />
            ) : (
              <Text style={[styles.unverifiedActionText, { color: noctalia.text.primary }]}>
                {resendButtonLabel}
              </Text>
            )}
          </Pressable>
          {resendStatusMessage ? (
            <Text style={[styles.unverifiedStatus, { color: resendStatusColor }]} testID={TID.Text.AuthEmailVerificationStatus}>
              {resendStatusMessage}
            </Text>
          ) : null}
          {resendCooldownMessage ? (
            <Text style={[styles.unverifiedStatus, { color: noctalia.text.secondary }]}>
              {resendCooldownMessage}
            </Text>
          ) : null}
        </View>
      ) : null}

      {isMockModeEnabled ? (
        <>
          <View
            style={[
              styles.mockSection,
              isEmbedded ? styles.mockSectionEmbedded : { backgroundColor: noctalia.surface.active },
            ]}
          >
            <Text style={[styles.mockSectionTitle, { color: noctalia.text.primary }]}>
              {t('settings.account.mock.quick_title')}
            </Text>
            <Text style={[styles.mockSectionSubtitle, { color: noctalia.text.secondary }]}>
              {t('settings.account.mock.quick_description')}
            </Text>
            <View style={styles.mockButtonsColumn}>
              {mockProfiles.map(({ profile, titleKey, subtitleKey }) => {
                const loading = mockProfileLoading === profile;
                return (
                  <Pressable
                    key={profile}
                    accessibilityLabel={t(titleKey)}
                    accessibilityRole="button"
                    testID={TID.Button.MockProfile(profile)}
                    style={({ pressed }) => [
                      styles.mockButton,
                      {
                        borderColor: isEmbedded
                          ? 'transparent'
                          : noctalia.surface.border,
                        backgroundColor: isEmbedded
                          ? noctalia.surface.soft
                          : noctalia.surface.raised,
                      },
                      pressed && styles.mockButtonPressed,
                      (loading || isBusy) && styles.mockButtonDisabled,
                    ]}
                    onPress={() => handleMockSignIn(profile)}
                    disabled={loading || isBusy}
                  >
                    {loading ? (
                      <ActivityIndicator color={noctalia.text.primary} size="small" />
                    ) : (
                      <>
                        <Text style={[styles.mockButtonTitle, { color: noctalia.text.primary }]}>
                          {t(titleKey)}
                        </Text>
                        <Text style={[styles.mockButtonSubtitle, { color: noctalia.text.secondary }]}>
                          {t(subtitleKey)}
                        </Text>
                      </>
                    )}
                  </Pressable>
                );
              })}
              <Pressable
                accessibilityLabel={t('settings.account.mock.reset')}
                accessibilityRole="button"
                testID={TID.Button.MockResetState}
                style={({ pressed }) => [
                  styles.mockButton,
                  isEmbedded && styles.mockResetButton,
                  {
                    borderColor: isEmbedded
                      ? noctalia.surface.borderStrong
                      : noctalia.surface.border,
                    backgroundColor: isEmbedded
                      ? 'transparent'
                      : noctalia.surface.raised,
                  },
                  pressed && styles.mockButtonPressed,
                  isBusy && styles.mockButtonDisabled,
                ]}
                onPress={handleMockReset}
                disabled={isBusy}
              >
                {submitting === 'signout' ? (
                  <ActivityIndicator color={noctalia.text.primary} size="small" />
                ) : (
                  <>
                    <Text style={[styles.mockButtonTitle, { color: noctalia.text.primary }]}>
                      {t('settings.account.mock.reset')}
                    </Text>
                    <Text style={[styles.mockButtonSubtitle, { color: noctalia.text.secondary }]}>
                      {t('settings.account.mock.reset_hint')}
                    </Text>
                  </>
                )}
              </Pressable>
            </View>
          </View>

          <View style={[styles.divider, isEmbedded && styles.dividerEmbedded]}>
            <View style={[styles.dividerLine, { backgroundColor: noctalia.surface.border }]} />
            <Text style={[styles.dividerText, { color: noctalia.text.secondary }]}>{t('common.or')}</Text>
            <View style={[styles.dividerLine, { backgroundColor: noctalia.surface.border }]} />
          </View>
        </>
      ) : showGoogleSignIn ? (
        <>
          <GoogleSignInButton returnTo={returnTo} />
          {Platform.OS === 'ios' ? <AppleSignInButton returnTo={returnTo} /> : null}

          <View style={[styles.divider, isEmbedded && styles.dividerEmbedded]}>
            <View style={[styles.dividerLine, { backgroundColor: noctalia.surface.border }]} />
            <Text style={[styles.dividerText, { color: noctalia.text.secondary }]}>{t('common.or')}</Text>
            <View style={[styles.dividerLine, { backgroundColor: noctalia.surface.border }]} />
          </View>
        </>
      ) : null}

      {authForm}
    </View>
  );

  const embeddedSummary = (
    <View style={styles.embeddedSummary} testID="settings-account-summary">
      <View style={styles.summaryHeader}>
        <View
          style={[
            styles.summaryIcon,
            {
              backgroundColor: noctalia.surface.soft,
              borderColor: noctalia.accent.base,
            },
          ]}
        >
          {isLucidTrainer ? (
            <IoniconGlyph name="person-outline" size={24} color={noctalia.accent.text} />
          ) : (
            <IconSymbol name="moon.stars.fill" size={24} color={noctalia.accent.soft} />
          )}
        </View>
        <View style={styles.summaryCopy}>
          <View
            style={[
              styles.statusPill,
              {
                backgroundColor: noctalia.surface.soft,
                borderColor: noctalia.surface.border,
              },
            ]}
          >
            <Text style={[styles.statusPillText, { color: noctalia.text.secondary }]}>
              {user
                ? t('settings.account.status.signed_in')
                : t(silentAccount ? 'settings.account.status.silent' : 'settings.account.status.guest')}
            </Text>
          </View>
          {user?.email ? (
            <Text
              numberOfLines={1}
              style={[styles.summaryEmail, { color: noctalia.text.primary }]}
              testID={TID.Text.AuthEmail}
            >
              {user.email}
            </Text>
          ) : null}
          {user ? (
            <Text style={[styles.summaryDescription, { color: noctalia.text.secondary }]}>
              {isLucidTrainer ? lucidDescription : t('settings.account.description_signed_in')}
            </Text>
          ) : (
            <Text
              style={[styles.summaryDescription, { color: noctalia.text.secondary }]}
              testID="settings-account-migration-hint"
            >
              {isLucidTrainer ? lucidDescription : t(silentAccount ? 'settings.account.description_silent' : 'settings.account.description_signed_out')}
            </Text>
          )}
        </View>
      </View>

      {!user || showSignOut ? (
        <View style={[styles.summaryDivider, { backgroundColor: noctalia.surface.border }]} />
      ) : null}

      {user && showSignOut ? (
        <Pressable
          accessibilityRole="button"
          disabled={isBusy}
          onPress={attemptSignOut}
          style={({ pressed }) => [
            styles.summarySingleAction,
            {
              backgroundColor: noctalia.status.danger.background,
              borderColor: noctalia.status.danger.border,
            },
            pressed && styles.summaryActionPressed,
            isBusy && styles.btnDisabled,
          ]}
          testID={TID.Button.AuthSignOut}
        >
          {submitting === 'signout' ? (
            <ActivityIndicator color={noctalia.status.danger.text} />
          ) : (
            <Text style={[styles.summarySecondaryLabel, { color: noctalia.status.danger.text }]}>
              {t('settings.account.button.sign_out')}
            </Text>
          )}
        </Pressable>
      ) : !user ? (
        <View style={styles.summaryActions}>
          <Pressable
            accessibilityRole="button"
            onPress={() => { if (isLucidTrainer) setFormMode('signup'); setAccountSheetVisible(true); }}
            style={({ pressed }) => [
              styles.summaryPrimaryAction,
              {
                backgroundColor: noctalia.action.primary,
                borderColor: noctalia.action.primaryBorder,
              },
              pressed && styles.summaryActionPressed,
            ]}
            testID="settings-account-open-signup"
          >
            <Text style={[styles.summaryPrimaryLabel, { color: noctalia.action.primaryText }]}>
              {t('settings.account.button.sign_up')}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => { if (isLucidTrainer) setFormMode('signin'); setAccountSheetVisible(true); }}
            style={({ pressed }) => [
              styles.summarySecondaryAction,
              {
                backgroundColor: 'transparent',
                borderColor: 'transparent',
              },
              pressed && styles.summaryActionPressed,
            ]}
            testID="settings-account-open-signin"
          >
            <Text style={[styles.summarySecondaryLabel, { color: noctalia.text.primary }]}>
              {t('settings.account.button.sign_in')}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );

  return (
    <>
      {isEmbedded ? embeddedSummary : expandedCardContent}
      {verificationSuccess ? (
        <EmailVerificationSuccessDialog
          visible={verificationVisible}
          onClose={handleCloseVerificationDialog}
        />
      ) : (
        <EmailVerificationPendingDialog
          visible={verificationVisible}
          email={verificationEmail || ''}
          onClose={handleCloseVerificationDialog}
          resend={{
            label: resendButtonLabel,
            onPress: handleResendVerification,
            state: resendStatus === 'sending'
              ? 'loading'
              : resendDisabled
                ? 'disabled'
                : 'enabled',
          }}
          statusMessage={resendStatusMessage}
          cooldownMessage={resendCooldownMessage}
        />
      )}
      <StandardBottomSheet
        visible={authErrorSheet.visible}
        onClose={closeAuthErrorSheet}
        title={t(authErrorSheet.titleKey)}
        subtitle={authErrorSheet.messageKey ? t(authErrorSheet.messageKey) : undefined}
        actions={{
          primaryLabel: t('common.ok'),
          onPrimary: closeAuthErrorSheet,
        }}
      />
      <StandardBottomSheet
        visible={isEmbedded && accountSheetVisible}
        bodyScrollEnabled={false}
        onClose={() => setAccountSheetVisible(false)}
        title={t('settings.account.title')}
        actions={{
          primaryLabel: t('common.done'),
          onPrimary: () => setAccountSheetVisible(false),
        }}
        snapPoints={['full']}
        testID="settings-account-sheet"
      >
        <ScrollView
          automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
          contentContainerStyle={styles.accountSheetContent}
          contentInsetAdjustmentBehavior="automatic"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          keyboardShouldPersistTaps="handled"
          nestedScrollEnabled
          showsVerticalScrollIndicator={false}
          // On a tablet the form takes what the full-height sheet leaves above its footer. The Lucid
          // sheet has no bound of its own: there the cap is what lets the form scroll.
          style={[styles.accountSheetScroll, (isLucidTrainer || !isTabletWindow(width, height)) && styles.accountSheetScrollCapped]}
        >
          {expandedCardContent}
        </ScrollView>
      </StandardBottomSheet>
    </>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: ThemeLayout.borderRadius.xl,
    padding: ThemeLayout.spacing.md,
    marginBottom: ThemeLayout.spacing.md,
    borderWidth: 1,
  },
  cardCompact: {
    padding: ThemeLayout.spacing.sm,
  },
  embedded: {
    backgroundColor: 'transparent',
    borderRadius: 0,
    borderWidth: 0,
    marginBottom: 0,
    padding: 0,
  },
  embeddedSummary: {
    gap: ThemeLayout.spacing.sm,
    paddingVertical: ThemeLayout.spacing.sm,
  },
  summaryHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: ThemeLayout.spacing.md,
  },
  summaryIcon: {
    alignItems: 'center',
    borderRadius: 24,
    borderWidth: 1,
    height: 48,
    justifyContent: 'center',
    width: 48,
  },
  summaryCopy: {
    flex: 1,
    gap: 4,
  },
  statusPill: {
    alignSelf: 'flex-start',
    borderRadius: ThemeLayout.borderRadius.full,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  statusPillText: {
    fontFamily: Fonts.outfit.bold,
    fontSize: TypeScale.caption.fontSize,
    lineHeight: 16,
  },
  summaryDescription: {
    fontFamily: Fonts.outfit.regular,
    fontSize: TypeScale.bodySm.fontSize,
    lineHeight: TypeScale.bodySm.lineHeight,
  },
  summaryEmail: {
    fontFamily: Fonts.outfit.medium,
    fontSize: TypeScale.body.fontSize,
    lineHeight: TypeScale.body.lineHeight,
  },
  summaryDivider: {
    height: 1,
    opacity: 0.85,
    width: '100%',
  },
  summaryActions: {
    flexDirection: 'row',
    gap: ThemeLayout.spacing.sm,
  },
  summaryPrimaryAction: {
    alignItems: 'center',
    borderRadius: isLucidTrainer ? LucidRadius.lg : ThemeLayout.borderRadius.sm,
    borderWidth: 1,
    flex: 1.4,
    justifyContent: 'center',
    minHeight: 54,
    paddingHorizontal: ThemeLayout.spacing.sm,
  },
  summarySecondaryAction: {
    alignItems: 'center',
    borderRadius: isLucidTrainer ? LucidRadius.lg : ThemeLayout.borderRadius.sm,
    borderWidth: 0,
    flex: 1,
    justifyContent: 'center',
    minHeight: 54,
    paddingHorizontal: ThemeLayout.spacing.sm,
  },
  summarySingleAction: {
    alignItems: 'center',
    borderRadius: isLucidTrainer ? LucidRadius.lg : ThemeLayout.borderRadius.sm,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 54,
    paddingHorizontal: ThemeLayout.spacing.md,
  },
  summaryActionPressed: {
    opacity: 0.86,
    transform: [{ scale: PRESS_SCALE }],
  },
  summaryPrimaryLabel: {
    fontFamily: Fonts.outfit.bold,
    fontSize: TypeScale.body.fontSize,
    lineHeight: 20,
    textAlign: 'center',
  },
  summarySecondaryLabel: {
    fontFamily: Fonts.outfit.bold,
    fontSize: TypeScale.body.fontSize,
    lineHeight: 20,
    textAlign: 'center',
  },
  accountSheetScroll: {
    flexGrow: 1,
    flexShrink: 1,
    // Where the sheet cuts the form short, its last line stops clear of the footer.
    marginBottom: ThemeLayout.spacing.md,
    marginTop: ThemeLayout.spacing.md,
    minHeight: 0,
  },
  accountSheetScrollCapped: { maxHeight: 520 },
  accountSheetContent: {
    paddingBottom: ThemeLayout.spacing.sm,
  },
  cardTitle: {
    fontSize: TypeScale.h3.fontSize,
    fontFamily: Fonts.outfit.bold,
    marginBottom: ThemeLayout.spacing.xs,
  },
  cardDescription: {
    fontSize: TypeScale.bodySm.fontSize,
    fontFamily: Fonts.outfit.regular,
    marginBottom: ThemeLayout.spacing.md,
    lineHeight: 20,
  },
  embeddedDescription: {
    marginBottom: 18,
  },
  input: {
    borderWidth: 1,
    borderRadius: isLucidTrainer ? LucidRadius.lg : ThemeLayout.borderRadius.sm,
    paddingHorizontal: ThemeLayout.spacing.md,
    paddingVertical: 12,
    marginBottom: 10,
    fontSize: TypeScale.body.fontSize,
    fontFamily: Fonts.outfit.regular,
    width: '100%',
  },
  inputWithToggle: {
    position: 'relative',
    width: '100%',
    marginBottom: 10,
  },
  inputWithToggleField: {
    marginBottom: 0,
    paddingRight: ThemeLayout.spacing.xl + ThemeLayout.spacing.lg,
  },
  passwordToggle: {
    position: 'absolute',
    right: ThemeLayout.spacing.md,
    top: 0,
    bottom: 0,
    justifyContent: 'center',
  },
  passwordTogglePressed: {
    opacity: 0.7,
  },
  row: {
    flexDirection: 'row',
    gap: ThemeLayout.spacing.sm,
    marginTop: ThemeLayout.spacing.sm,
  },
  rowCompact: {
    gap: ThemeLayout.spacing.xs,
  },
  btn: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: ThemeLayout.spacing.md,
    borderRadius: isLucidTrainer ? LucidRadius.lg : ThemeLayout.borderRadius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  btnCompact: {
    paddingHorizontal: ThemeLayout.spacing.sm,
    paddingVertical: 10,
  },
  btnDisabled: {
    opacity: 0.5,
  },
  emailBtnDisabled: {
    opacity: 1,
  },
  btnText: {
    fontFamily: Fonts.outfit.bold,
    fontSize: TypeScale.body.fontSize,
  },
  btnTextSecondary: {
    fontFamily: Fonts.outfit.bold,
    fontSize: TypeScale.body.fontSize,
  },
  btnTextCompact: {
    fontSize: TypeScale.body.fontSize,
  },
  hint: {
    fontSize: TypeScale.bodySm.fontSize,
    fontFamily: Fonts.outfit.regular,
    marginTop: ThemeLayout.spacing.sm,
    lineHeight: TypeScale.bodySm.lineHeight,
  },
  userInfo: {
    borderRadius: isLucidTrainer ? LucidRadius.lg : ThemeLayout.borderRadius.sm,
    padding: ThemeLayout.spacing.md,
    marginBottom: ThemeLayout.spacing.sm,
  },
  userInfoCompact: {
    padding: ThemeLayout.spacing.sm,
  },
  userLabel: {
    fontSize: TypeScale.caption.fontSize,
    fontFamily: Fonts.outfit.medium,
    marginBottom: 4,
    textTransform: 'uppercase',
  },
  userEmail: {
    fontSize: TypeScale.body.fontSize,
    fontFamily: Fonts.outfit.regular,
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: ThemeLayout.spacing.md,
    gap: ThemeLayout.spacing.sm,
  },
  dividerEmbedded: {
    marginVertical: 18,
  },
  dividerLine: {
    flex: 1,
    height: 1,
  },
  dividerText: {
    fontSize: TypeScale.caption.fontSize,
    fontFamily: Fonts.outfit.medium,
    textTransform: 'uppercase',
  },
  danger: {
    flex: 0,
    marginTop: ThemeLayout.spacing.md,
  },
  errorText: {
    fontSize: TypeScale.caption.fontSize,
    fontFamily: Fonts.outfit.medium,
    marginBottom: ThemeLayout.spacing.xs,
  },
  mockSection: {
    borderRadius: isLucidTrainer ? LucidRadius.lg : ThemeLayout.borderRadius.md,
    padding: ThemeLayout.spacing.md,
  },
  mockSectionEmbedded: {
    backgroundColor: 'transparent',
    padding: 0,
  },
  mockSectionTitle: {
    fontFamily: Fonts.outfit.bold,
    fontSize: TypeScale.h3.fontSize,
    lineHeight: 22,
  },
  mockSectionSubtitle: {
    fontFamily: Fonts.outfit.regular,
    fontSize: TypeScale.bodySm.fontSize,
    marginTop: 4,
    lineHeight: TypeScale.bodySm.lineHeight,
  },
  mockButtonsColumn: {
    marginTop: 14,
    gap: 10,
  },
  mockButton: {
    borderRadius: isLucidTrainer ? LucidRadius.lg : ThemeLayout.borderRadius.sm,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  mockResetButton: {
    marginTop: 2,
  },
  mockButtonPressed: {
    opacity: 0.9,
  },
  mockButtonDisabled: {
    opacity: 0.6,
  },
  mockButtonTitle: {
    fontFamily: Fonts.outfit.bold,
    fontSize: TypeScale.body.fontSize,
    lineHeight: TypeScale.body.lineHeight,
  },
  mockButtonSubtitle: {
    fontFamily: Fonts.outfit.regular,
    fontSize: TypeScale.bodySm.fontSize,
    lineHeight: TypeScale.bodySm.lineHeight,
    marginTop: 2,
  },
  unverifiedBanner: {
    borderWidth: 1,
    borderRadius: isLucidTrainer ? LucidRadius.lg : ThemeLayout.borderRadius.md,
    padding: ThemeLayout.spacing.md,
    marginBottom: ThemeLayout.spacing.md,
  },
  unverifiedBannerCompact: {
    padding: ThemeLayout.spacing.sm,
  },
  unverifiedTitle: {
    fontSize: TypeScale.body.fontSize,
    fontFamily: Fonts.outfit.bold,
    marginBottom: ThemeLayout.spacing.xs,
  },
  unverifiedMessage: {
    fontSize: TypeScale.bodySm.fontSize,
    marginBottom: ThemeLayout.spacing.sm,
    fontFamily: Fonts.outfit.regular,
  },
  unverifiedAction: {
    borderRadius: isLucidTrainer ? LucidRadius.lg : ThemeLayout.borderRadius.sm,
    borderWidth: 1,
    paddingVertical: ThemeLayout.spacing.xs,
    paddingHorizontal: ThemeLayout.spacing.sm,
    alignSelf: 'flex-start',
  },
  unverifiedActionPressed: {
    opacity: 0.8,
  },
  unverifiedActionDisabled: {
    opacity: 0.6,
  },
  unverifiedActionText: {
    fontSize: TypeScale.bodySm.fontSize,
    fontFamily: Fonts.outfit.medium,
  },
  unverifiedStatus: {
    marginTop: ThemeLayout.spacing.xs,
    fontSize: TypeScale.caption.fontSize,
    fontFamily: Fonts.outfit.regular,
  },
  forgotPasswordLink: {
    alignSelf: 'flex-start',
    marginTop: ThemeLayout.spacing.sm,
    paddingVertical: ThemeLayout.spacing.xs,
  },
  forgotPasswordLinkText: {
    fontSize: TypeScale.bodySm.fontSize,
    fontFamily: Fonts.outfit.medium,
    textDecorationLine: 'underline',
  },
  forgotPasswordPanel: {
    borderWidth: 1,
    borderRadius: isLucidTrainer ? LucidRadius.lg : ThemeLayout.borderRadius.md,
    padding: ThemeLayout.spacing.md,
    marginTop: ThemeLayout.spacing.md,
  },
  forgotPasswordActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ThemeLayout.spacing.md,
  },
  forgotPasswordClose: {
    paddingVertical: ThemeLayout.spacing.xs,
  },
});

export default EmailAuthCard;

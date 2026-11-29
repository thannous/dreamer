import { LucidRadius } from '@/shared/design/lucidPalette';
import React, { useEffect, useMemo, useState } from 'react';
import { isAuthApiError } from '@supabase/auth-js';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, type Href } from 'expo-router';

import { DreamerArtworkWindow } from '@/shared/ui/DreamerBackground';
import { EyeIcon, EyeOffIcon } from '@/shared/ui/DreamIcons';
import { ThemeLayout } from '@/shared/design/journalTheme';
import { getAuthDesignTokens } from '@/shared/auth/ui/theme';
import { Fonts } from '@/shared/design/theme';
import { useAuth } from '@/shared/auth/AuthContext';
import { useTheme } from '@/shared/design/ThemeContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { isLucidTrainer } from '@/shared/platform/appVariant';
import { attempt } from '@/shared/platform/attempt';
import { getWebRecoveryLinkState, onPasswordRecovery, updatePassword, updatePasswordFromNativeRecovery, updatePasswordFromWebRecovery, webAuthCallbackPromise } from '@/shared/auth/auth';
import { isValidEmail, PASSWORD_MIN_LENGTH } from '@/shared/auth/validation';
import type { NativeRecoveryLink } from '@/shared/auth/nativeRecoveryLink';
import { TID } from '@/shared/platform/testIDs';
import { HeaderScrollView, useHeaderScroll } from '@/shared/ui/headerStretch';
import { withHeaderScroll } from '@/shared/ui/HeaderScrollScope';
import { TypeScale } from '@/shared/design/typeScale';

type Phase = 'checking' | 'ready' | 'success' | 'expired';

const getUpdateErrorKey = (error: unknown): string => {
  if (error instanceof Error && error.message === 'recovery_email_mismatch') {
    return 'auth.reset_password.email_mismatch';
  }
  if (isAuthApiError(error) && error.code === 'same_password') {
    return 'auth.reset_password.same_password';
  }
  return 'auth.reset_password.error';
};

/**
 * Landing screen for the password-recovery email link.
 *
 * Web token-hash and same-browser PKCE recovery links require account-email
 * confirmation and complete in isolated sessions. Native sessions use their
 * existing recovery events.
 */
export type ResetPasswordDestinations = {
  /** Where "continue" goes after a reset in the app's own session. */
  continueDestination: Href;
  /** The app's sign-in screen: "back to sign in", and "continue" after an isolated web reset. */
  signInDestination: Href;
};

const ResetPasswordScreen: React.FC<ResetPasswordDestinations & { nativeRecoveryLink?: NativeRecoveryLink }> = ({ nativeRecoveryLink, continueDestination, signInDestination }) => {
  // This screen's own scroll, published to its header painting and title.
  const onHeaderScroll = useHeaderScroll();
  const { colors, mode } = useTheme();
  const noctalia = useMemo(() => getAuthDesignTokens(colors, mode), [colors, mode]);
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const { user, loading: authLoading } = useAuth();
  const [webRecoveryLinkState, setWebRecoveryLinkState] = useState(getWebRecoveryLinkState);
  const recoveryLinkState = Platform.OS === 'web'
    ? webRecoveryLinkState : nativeRecoveryLink?.state ?? 'none';

  const [recoveryDetected, setRecoveryDetected] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [touched, setTouched] = useState({ password: false, confirm: false });
  const [submitting, setSubmitting] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [isolatedRecoveryCompleted, setIsolatedRecoveryCompleted] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    void webAuthCallbackPromise.then(() => {
      if (mounted) setWebRecoveryLinkState(getWebRecoveryLinkState());
    });
    const unsubscribe = onPasswordRecovery((event, session) => {
      if (
        event === 'PASSWORD_RECOVERY' ||
        (session && (event === 'INITIAL_SESSION' || event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED'))
      ) {
        setRecoveryDetected(true);
      }
    });
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const hasSession = recoveryLinkState === 'pending' ||
    (recoveryLinkState === 'none' && (recoveryDetected || Boolean(user)));
  const phase: Phase = completed
    ? 'success'
    : hasSession
      ? 'ready'
      : recoveryLinkState === 'checking' || (recoveryLinkState === 'none' && authLoading)
        ? 'checking'
        : 'expired';

  const passwordValid = password.length >= PASSWORD_MIN_LENGTH;
  const passwordsMatch = password === confirmPassword;
  const showPasswordError = touched.password && password.length > 0 && !passwordValid;
  const showMismatchError = touched.confirm && confirmPassword.length > 0 && !passwordsMatch;
  const submitDisabled = submitting || !passwordValid || !passwordsMatch ||
    (recoveryLinkState === 'pending' && !isValidEmail(email));

  const handleSubmit = async () => {
    setTouched({ password: true, confirm: true });
    if (submitDisabled) return;
    setSubmitting(true);
    setErrorKey(null);
    await attempt(async () => {
      if (recoveryLinkState === 'pending') {
        if (Platform.OS === 'web') {
          await updatePasswordFromWebRecovery(email, password);
        } else if (nativeRecoveryLink?.state === 'pending') {
          await updatePasswordFromNativeRecovery(nativeRecoveryLink.tokenHash, email, password);
        } else {
          throw new Error('Password recovery link is invalid.');
        }
        setIsolatedRecoveryCompleted(true);
      } else {
        await updatePassword(password);
      }
      setEmail('');
      setPassword('');
      setConfirmPassword('');
      setCompleted(true);
    }, {
      catch: (error) => {
        if (__DEV__) {
          console.warn('[ResetPasswordScreen] updatePassword failed', error);
        }
        setErrorKey(getUpdateErrorKey(error));
      },
      finally: () => { setSubmitting(false); },
    });
  };

  const handleContinue = () => {
    router.replace(isolatedRecoveryCompleted ? signInDestination : continueDestination);
  };

  const handleBackToSignIn = () => {
    router.replace(signInDestination);
  };

  const inputStyle = [
    styles.input,
    {
      backgroundColor: noctalia.surface.active,
      borderColor: noctalia.surface.border,
      color: noctalia.text.primary,
    },
  ];
  const passwordToggleLabel = passwordVisible ? t('auth.password.hide') : t('auth.password.show');
  const passwordToggleColor = passwordVisible ? noctalia.text.primary : noctalia.text.secondary;

  const renderPrimaryButton = (label: string, onPress: () => void, options?: { disabled?: boolean; loading?: boolean; testID?: string }) => {
    const disabled = options?.disabled ?? false;
    return (
      <Pressable
        accessibilityRole="button"
        disabled={disabled}
        onPress={onPress}
        style={({ pressed }) => [
          styles.primaryButton,
          {
            backgroundColor: disabled ? noctalia.action.disabled : noctalia.action.primary,
            borderColor: disabled ? noctalia.action.disabledBorder : noctalia.action.primaryBorder,
          },
          pressed && !disabled && styles.buttonPressed,
        ]}
        testID={options?.testID}
      >
        {options?.loading ? (
          <ActivityIndicator color={noctalia.action.primaryText} />
        ) : (
          <Text
            style={[
              styles.primaryButtonText,
              { color: disabled ? noctalia.action.disabledText : noctalia.action.primaryText },
            ]}
            numberOfLines={1}
          >
            {label}
          </Text>
        )}
      </Pressable>
    );
  };

  const renderSecondaryButton = (label: string, onPress: () => void, testID?: string) => (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.secondaryButton,
        { backgroundColor: noctalia.surface.active, borderColor: noctalia.surface.border },
        pressed && styles.buttonPressed,
      ]}
      testID={testID}
    >
      <Text style={[styles.secondaryButtonText, { color: noctalia.text.primary }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );

  let content: React.ReactNode;
  if (phase === 'checking') {
    content = (
      <View style={styles.centered}>
        <ActivityIndicator color={noctalia.accent.text} />
        <Text style={[styles.subtitle, styles.centeredText, { color: noctalia.text.secondary }]}>
          {t('auth.reset_password.checking')}
        </Text>
      </View>
    );
  } else if (phase === 'expired') {
    content = (
      <>
        <Text style={[styles.title, { color: noctalia.text.primary }]}>
          {t('auth.reset_password.expired_title')}
        </Text>
        <Text style={[styles.subtitle, { color: noctalia.text.secondary }]}>
          {t('auth.reset_password.expired_message')}
        </Text>
        {renderPrimaryButton(t('auth.reset_password.back_to_signin'), handleBackToSignIn, {
          testID: TID.Button.AuthResetBackToSignIn,
        })}
      </>
    );
  } else if (phase === 'success') {
    content = (
      <>
        <Text style={[styles.title, { color: noctalia.text.primary }]}>
          {t('auth.reset_password.success_title')}
        </Text>
        <Text style={[styles.subtitle, { color: noctalia.text.secondary }]}>
          {t(isolatedRecoveryCompleted
            ? 'auth.reset_password.success_signin_message'
            : 'auth.reset_password.success_message')}
        </Text>
        {renderPrimaryButton(t(isolatedRecoveryCompleted
          ? 'auth.reset_password.back_to_signin'
          : 'auth.reset_password.continue'), handleContinue, {
          testID: TID.Button.AuthResetContinue,
        })}
      </>
    );
  } else {
    content = (
      <>
        <Text style={[styles.title, { color: noctalia.text.primary }]}>
          {t('auth.reset_password.title')}
        </Text>
        <Text style={[styles.subtitle, { color: noctalia.text.secondary }]}>
          {t('auth.reset_password.subtitle')}
        </Text>

        {recoveryLinkState === 'pending' ? (
          <>
            <Text style={[styles.subtitle, { color: noctalia.text.secondary }]}>
              {t('auth.reset_password.confirm_email')}
            </Text>
            <TextInput
              testID={TID.Input.AuthRecoveryEmail}
              style={inputStyle}
              placeholder={t('auth.reset_password.email')}
              placeholderTextColor={noctalia.text.secondary}
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoComplete="email"
              textContentType="emailAddress"
              autoCapitalize="none"
              autoCorrect={false}
              editable={!submitting}
            />
          </>
        ) : null}

        <View style={styles.inputWithToggle}>
          <TextInput
            testID={TID.Input.AuthNewPassword}
            style={[inputStyle, styles.inputWithToggleField]}
            placeholder={t('auth.reset_password.new_password')}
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
            textContentType="newPassword"
            autoCapitalize="none"
            autoCorrect={false}
            editable={!submitting}
          />
          <Pressable
            testID={TID.Button.AuthTogglePassword}
            accessibilityRole="button"
            accessibilityLabel={passwordToggleLabel}
            hitSlop={8}
            onPress={() => setPasswordVisible((prev) => !prev)}
            style={({ pressed }) => [styles.passwordToggle, pressed && styles.buttonPressed]}
          >
            {passwordVisible ? (
              <EyeIcon size={18} color={passwordToggleColor} />
            ) : (
              <EyeOffIcon size={18} color={passwordToggleColor} slashColor={noctalia.surface.active} />
            )}
          </Pressable>
        </View>
        {showPasswordError ? (
          <Text style={[styles.errorText, { color: noctalia.status.danger.text }]}>
            {t('auth.password.too_short', { count: PASSWORD_MIN_LENGTH })}
          </Text>
        ) : null}

        <TextInput
          testID={TID.Input.AuthConfirmPassword}
          style={inputStyle}
          placeholder={t('auth.reset_password.confirm_password')}
          placeholderTextColor={noctalia.text.secondary}
          value={confirmPassword}
          onChangeText={(value) => {
            setConfirmPassword(value);
            if (!touched.confirm) {
              setTouched((prev) => ({ ...prev, confirm: true }));
            }
          }}
          onBlur={() => setTouched((prev) => ({ ...prev, confirm: true }))}
          secureTextEntry={!passwordVisible}
          textContentType="newPassword"
          autoCapitalize="none"
          autoCorrect={false}
          editable={!submitting}
          onSubmitEditing={handleSubmit}
        />
        {showMismatchError ? (
          <Text style={[styles.errorText, { color: noctalia.status.danger.text }]}>
            {t('auth.reset_password.mismatch')}
          </Text>
        ) : null}

        {errorKey ? (
          <Text
            style={[styles.errorText, styles.submitError, { color: noctalia.status.danger.text }]}
            testID={TID.Text.AuthResetPasswordError}
          >
            {t(errorKey)}
          </Text>
        ) : null}

        {renderPrimaryButton(t('auth.reset_password.submit'), handleSubmit, {
          disabled: submitDisabled,
          loading: submitting,
          testID: TID.Button.AuthUpdatePassword,
        })}
        {renderSecondaryButton(
          t('auth.reset_password.back_to_signin'),
          handleBackToSignIn,
          TID.Button.AuthResetBackToSignIn
        )}
      </>
    );
  }

  return (
    <View
      style={[styles.container, { backgroundColor: noctalia.screen.background }]}
      testID={TID.Screen.ResetPassword}
    >
      <HeaderScrollView onScroll={onHeaderScroll} scrollEventThrottle={16}
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: insets.top + ThemeLayout.spacing.xl,
            paddingBottom: insets.bottom + ThemeLayout.spacing.xl,
          },
        ]}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
      >
        {!isLucidTrainer ? <DreamerArtworkWindow scene="journal" style={{ marginHorizontal: -ThemeLayout.spacing.md, marginBottom: 24 }} bleedTop={insets.top + ThemeLayout.spacing.xl} /> : null}
        <View
          style={[
            styles.card,
            { backgroundColor: noctalia.surface.raised, borderColor: noctalia.surface.border },
          ]}
        >
          {content}
        </View>
      </HeaderScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: ThemeLayout.spacing.md,
  },
  card: {
    alignSelf: 'center',
    borderRadius: ThemeLayout.borderRadius.xl,
    borderWidth: 1,
    maxWidth: 440,
    padding: ThemeLayout.spacing.lg,
    width: '100%',
  },
  centered: {
    alignItems: 'center',
    gap: ThemeLayout.spacing.sm,
    paddingVertical: ThemeLayout.spacing.md,
  },
  centeredText: {
    marginBottom: 0,
    textAlign: 'center',
  },
  title: {
    fontFamily: isLucidTrainer ? 'Fraunces_600SemiBold' : Fonts.outfit.bold,
    fontSize: isLucidTrainer ? 34 : 22,
    lineHeight: isLucidTrainer ? 40 : 28,
    marginBottom: ThemeLayout.spacing.xs,
  },
  subtitle: {
    fontFamily: Fonts.outfit.regular,
    fontSize: TypeScale.bodySm.fontSize,
    lineHeight: 20,
    marginBottom: ThemeLayout.spacing.md,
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
  errorText: {
    fontSize: TypeScale.caption.fontSize,
    fontFamily: Fonts.outfit.medium,
    marginBottom: ThemeLayout.spacing.xs,
  },
  submitError: {
    fontSize: TypeScale.bodySm.fontSize,
    marginTop: ThemeLayout.spacing.xs,
  },
  primaryButton: {
    alignItems: 'center',
    borderRadius: isLucidTrainer ? LucidRadius.lg : ThemeLayout.borderRadius.sm,
    borderWidth: 1,
    justifyContent: 'center',
    marginTop: ThemeLayout.spacing.sm,
    minHeight: isLucidTrainer ? 52 : 48,
    paddingHorizontal: ThemeLayout.spacing.md,
    paddingVertical: 12,
  },
  primaryButtonText: {
    fontFamily: Fonts.outfit.bold,
    fontSize: TypeScale.body.fontSize,
  },
  secondaryButton: {
    alignItems: 'center',
    borderRadius: isLucidTrainer ? LucidRadius.lg : ThemeLayout.borderRadius.sm,
    borderWidth: 1,
    justifyContent: 'center',
    marginTop: ThemeLayout.spacing.sm,
    minHeight: isLucidTrainer ? 52 : 48,
    paddingHorizontal: ThemeLayout.spacing.md,
    paddingVertical: 12,
  },
  secondaryButtonText: {
    fontFamily: Fonts.outfit.bold,
    fontSize: TypeScale.body.fontSize,
  },
  buttonPressed: {
    opacity: 0.8,
  },
});

export default withHeaderScroll(ResetPasswordScreen, { veil: !isLucidTrainer });

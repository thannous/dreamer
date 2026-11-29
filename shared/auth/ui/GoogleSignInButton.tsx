import { LucidRadius } from '@/shared/design/lucidPalette';
import { isLucidTrainer } from '@/shared/platform/appVariant';
import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ActivityIndicator, Alert, Platform } from 'react-native';
import { attempt } from '@/shared/platform/attempt';
import { ACCOUNT_SWITCH_REQUIRED, cancelAccountSwitch, confirmAccountSwitch, signInWithGoogle, signInWithGoogleWeb } from '@/shared/auth/auth';
import { askAccountSwitch } from '@/shared/auth/ui/accountSwitch';
import { ThemeLayout } from '@/shared/design/journalTheme';
import { getAuthDesignTokens } from '@/shared/auth/ui/theme';
import { Fonts } from '@/shared/design/theme';
import { useTheme } from '@/shared/design/ThemeContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import {
  clearStayOnSettingsIntent,
  requestStayOnSettingsIntent,
  type AuthReturnDestination,
} from '@/shared/auth/navigationIntents';
import { createScopedLogger } from '@/shared/platform/logger';
import { TID } from '@/shared/platform/testIDs';
import { IoniconGlyph } from '@/shared/ui/IoniconGlyph';
import { TypeScale } from '@/shared/design/typeScale';

const log = createScopedLogger('[GoogleSignInButton]');

function getErrorCode(error: unknown): string | undefined {
  const code = (error as { code?: unknown })?.code;
  return typeof code === 'string' ? code : undefined;
}

function getErrorMessage(error: unknown): string | undefined {
  const message = (error as { message?: unknown })?.message;
  return typeof message === 'string' ? message : undefined;
}

export default function GoogleSignInButton({
  returnTo,
}: {
  /** Where the host app returns after this sign-in; null records no return. */
  returnTo: AuthReturnDestination | null;
}) {
  const [loading, setLoading] = useState(false);
  const { colors, mode } = useTheme();
  const noctalia = useMemo(() => getAuthDesignTokens(colors, mode), [colors, mode]);
  const { t } = useTranslation();

  const handleGoogleSignIn = async () => {
    setLoading(true);
    log.debug('User tapped "Continue with Google"');
    await attempt(async () => {
      if (Platform.OS === 'web') {
        log.debug('Platform is Web, using OAuth popup');
        if (returnTo) {
          requestStayOnSettingsIntent({ persist: true, destination: returnTo });
        }
        await signInWithGoogleWeb();
        // Supabase handles redirect/popup; session will be captured via onAuthChange
        return;
      }

      log.debug('Platform is Native, using Google Sign-In');
      if (returnTo) {
        requestStayOnSettingsIntent({ destination: returnTo });
      }
      try {
        await signInWithGoogle();
      } catch (error) {
        if (getErrorCode(error) !== ACCOUNT_SWITCH_REQUIRED) throw error;
        // That identity already has an account: leaving the silent one is the person's call.
        if (!await askAccountSwitch(t)) {
          cancelAccountSwitch();
          throw new Error('SIGN_IN_CANCELLED');
        }
        await confirmAccountSwitch();
      }
      log.debug('Sign-in successful');
      // Navigation is handled by auth state listener in settings screen
    }, {
      catch: (error) => {
        clearStayOnSettingsIntent();
        log.warn('Sign-in failed', error);
        const errorCode = getErrorCode(error);
        const errorMessage = getErrorMessage(error);

        // Don't show error if user cancelled
        if (errorMessage === 'SIGN_IN_CANCELLED' || errorCode === 'SIGN_IN_CANCELLED') {
          log.debug('User cancelled the sign-in dialog');
        } else if (errorMessage?.includes('Play Services') || errorCode === 'PLAY_SERVICES_NOT_AVAILABLE') {
          log.warn('Play Services error detected', error);
          Alert.alert(
            t('auth.google.play_services_title'),
            t('auth.google.play_services_message')
          );
        } else {
          log.warn('Showing generic error alert', { errorCode, errorMessage });
          Alert.alert(
            t('auth.google.error_title'),
            t('auth.google.error_generic')
          );
        }
      },
      finally: () => { setLoading(false); },
    });
  };

  return (
    <View style={styles.container}>
      <Pressable
        style={({ pressed }) => [
          styles.button,
          {
            backgroundColor: noctalia.surface.active,
            borderColor: noctalia.surface.borderStrong,
          },
          pressed && styles.buttonPressed,
          loading && styles.buttonDisabled,
        ]}
        onPress={handleGoogleSignIn}
        disabled={loading}
        testID={TID.Button.AuthGoogle}
      >
        {loading ? (
          <ActivityIndicator color={noctalia.text.primary} size="small" />
        ) : (
          <>
            <IoniconGlyph name="logo-google" size={20} color={noctalia.text.primary} />
            <Text style={[styles.buttonText, { color: noctalia.text.primary }]}>{t('auth.google.cta')}</Text>
          </>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: ThemeLayout.spacing.md,
    borderRadius: isLucidTrainer ? LucidRadius.lg : ThemeLayout.borderRadius.sm,
    borderWidth: 1,
    gap: ThemeLayout.spacing.sm,
  },
  buttonPressed: {
    opacity: 0.8,
    transform: [{ scale: 0.98 }],
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  buttonText: {
    fontFamily: Fonts.outfit.bold,
    fontSize: TypeScale.body.fontSize,
  },
});

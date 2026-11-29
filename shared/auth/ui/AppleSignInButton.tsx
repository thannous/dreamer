import { LucidRadius } from '@/shared/design/lucidPalette';
import { isLucidTrainer } from '@/shared/platform/appVariant';
import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ActivityIndicator, Alert, Platform } from 'react-native';

import { ThemeLayout } from '@/shared/design/journalTheme';
import { getAuthDesignTokens } from '@/shared/auth/ui/theme';
import { Fonts } from '@/shared/design/theme';
import { useTheme } from '@/shared/design/ThemeContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { attempt } from '@/shared/platform/attempt';
import { ACCOUNT_SWITCH_REQUIRED, cancelAccountSwitch, confirmAccountSwitch, signInWithApple } from '@/shared/auth/auth';
import { askAccountSwitch } from '@/shared/auth/ui/accountSwitch';
import { createScopedLogger } from '@/shared/platform/logger';
import {
  clearStayOnSettingsIntent,
  requestStayOnSettingsIntent,
  type AuthReturnDestination,
} from '@/shared/auth/navigationIntents';
import { TID } from '@/shared/platform/testIDs';
import { TypeScale } from '@/shared/design/typeScale';

const log = createScopedLogger('[AppleSignInButton]');

function getErrorCode(error: unknown): string | undefined {
  const code = (error as { code?: unknown })?.code;
  return typeof code === 'string' ? code : undefined;
}

function getErrorMessage(error: unknown): string | undefined {
  const message = (error as { message?: unknown })?.message;
  return typeof message === 'string' ? message : undefined;
}

export default function AppleSignInButton({
  returnTo,
}: {
  /** Where the host app returns after this sign-in; null records no return. */
  returnTo: AuthReturnDestination | null;
}) {
  const [loading, setLoading] = useState(false);
  const { colors, mode } = useTheme();
  const noctalia = useMemo(() => getAuthDesignTokens(colors, mode), [colors, mode]);
  const { t } = useTranslation();

  if (Platform.OS !== 'ios') {
    return null;
  }

  const handleAppleSignIn = async () => {
    setLoading(true);
    log.debug('User tapped "Continue with Apple"');
    await attempt(async () => {
      if (returnTo) {
        requestStayOnSettingsIntent({ destination: returnTo });
      }
      try {
        await signInWithApple();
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
    }, {
      catch: (error) => {
        clearStayOnSettingsIntent();
        log.warn('Sign-in failed', error);
        const errorCode = getErrorCode(error);
        const errorMessage = getErrorMessage(error);

        if (errorMessage === 'SIGN_IN_CANCELLED' || errorCode === 'ERR_REQUEST_CANCELED') {
          log.debug('User cancelled the sign-in dialog');
        } else if (errorMessage?.includes('not available')) {
          Alert.alert(t('auth.apple.unavailable_title'), t('auth.apple.unavailable_message'));
        } else {
          Alert.alert(t('auth.apple.error_title'), t('auth.apple.error_generic'));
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
        onPress={handleAppleSignIn}
        disabled={loading}
        testID={TID.Button.AuthApple}
      >
        {loading ? (
          <ActivityIndicator color={noctalia.text.primary} size="small" />
        ) : (
          <Text style={[styles.buttonText, { color: noctalia.text.primary }]}>{t('auth.apple.cta')}</Text>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: ThemeLayout.spacing.sm,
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

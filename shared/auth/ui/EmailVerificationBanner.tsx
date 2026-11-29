import { LucidRadius } from '@/shared/design/lucidPalette';
import { isLucidTrainer } from '@/shared/platform/appVariant';
import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/shared/auth/AuthContext';
import { useTheme } from '@/shared/design/ThemeContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { ThemeLayout } from '@/shared/design/journalTheme';
import { getAuthDesignTokens } from '@/shared/auth/ui/theme';
import { Fonts } from '@/shared/design/theme';
import { resendVerificationEmail } from '@/shared/auth/auth';
import { TID } from '@/shared/platform/testIDs';
import { TypeScale } from '@/shared/design/typeScale';

type Props = {
  isCompact?: boolean;
};

const EmailVerificationBanner: React.FC<Props> = ({ isCompact = false }) => {
  const { user } = useAuth();
  const { colors, mode } = useTheme();
  const noctalia = useMemo(() => getAuthDesignTokens(colors, mode), [colors, mode]);
  const { t } = useTranslation();
  const [status, setStatus] = useState<'idle' | 'sending' | 'success' | 'error'>('idle');

  const isVerified = Boolean(user?.email_confirmed_at);
  const email = user?.email;

  const statusMessage = useMemo(() => {
    if (status === 'success') {
      return t('settings.account.banner.unverified.success');
    }
    if (status === 'error') {
      return t('settings.account.banner.unverified.error');
    }
    return null;
  }, [status, t]);

  const statusColor = status === 'error' ? noctalia.status.danger.text : noctalia.text.secondary;

  const handleResend = useCallback(async () => {
    if (!email || status === 'sending') {
      return;
    }
    setStatus('sending');
    try {
      await resendVerificationEmail(email);
      setStatus('success');
    } catch (error) {
      if (__DEV__) {
        console.warn('[EmailVerificationBanner] resend failed', error);
      }
      setStatus('error');
    }
  }, [email, status]);

  if (!user || isVerified) {
    return null;
  }

  return (
    <View
      testID={TID.Component.EmailVerificationBanner}
      style={[
        styles.banner,
        isCompact && styles.bannerCompact,
        { backgroundColor: noctalia.surface.active, borderColor: noctalia.surface.border },
      ]}
    >
      <Text style={[styles.title, { color: noctalia.text.primary }]}>
        {t('settings.account.banner.unverified.title')}
      </Text>
      <Text style={[styles.message, { color: noctalia.text.secondary }]}>
        {t('settings.account.banner.unverified.message')}
      </Text>
      <Pressable
        style={({ pressed }) => [
          styles.action,
          pressed && styles.actionPressed,
          status === 'sending' && styles.actionDisabled,
          {
            borderColor: noctalia.action.primaryBorder,
            backgroundColor: noctalia.surface.raised,
          },
        ]}
        onPress={handleResend}
        disabled={status === 'sending'}
        testID={TID.Button.AuthResendVerification}
      >
        {status === 'sending' ? (
          <ActivityIndicator color={noctalia.text.primary} />
        ) : (
          <Text style={[styles.actionText, { color: noctalia.text.primary }]}>
            {t('settings.account.banner.unverified.action')}
          </Text>
        )}
      </Pressable>
      {statusMessage ? (
        <Text
          style={[styles.statusMessage, { color: statusColor }]}
          testID={TID.Text.AuthEmailVerificationStatus}
        >
          {statusMessage}
        </Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  banner: {
    borderWidth: 1,
    borderRadius: isLucidTrainer ? LucidRadius.lg : ThemeLayout.borderRadius.md,
    padding: ThemeLayout.spacing.md,
    marginBottom: ThemeLayout.spacing.md,
  },
  bannerCompact: {
    padding: ThemeLayout.spacing.sm,
  },
  title: {
    fontSize: TypeScale.body.fontSize,
    fontFamily: Fonts.outfit.bold,
    marginBottom: ThemeLayout.spacing.xs,
  },
  message: {
    fontSize: TypeScale.bodySm.fontSize,
    marginBottom: ThemeLayout.spacing.sm,
  },
  action: {
    borderRadius: isLucidTrainer ? LucidRadius.lg : ThemeLayout.borderRadius.sm,
    borderWidth: 1,
    paddingVertical: ThemeLayout.spacing.xs,
    paddingHorizontal: ThemeLayout.spacing.sm,
    alignSelf: 'flex-start',
  },
  actionPressed: {
    opacity: 0.8,
  },
  actionDisabled: {
    opacity: 0.6,
  },
  actionText: {
    fontSize: TypeScale.bodySm.fontSize,
    fontFamily: Fonts.outfit.medium,
  },
  statusMessage: {
    marginTop: ThemeLayout.spacing.xs,
    fontSize: TypeScale.caption.fontSize,
  },
});

export default EmailVerificationBanner;

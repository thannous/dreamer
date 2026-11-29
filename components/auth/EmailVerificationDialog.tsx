import { AuthBottomSheet } from './AuthBottomSheet';
import { LucidRadius } from '@/shared/design/lucidPalette';
import { isLucidTrainer } from '@/shared/platform/appVariant';
import React, { useMemo } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { BottomSheet } from '@/components/ui/BottomSheet';
import { BottomSheetActions, BottomSheetPrimaryAction, BottomSheetSecondaryAction } from '@/components/ui/BottomSheetActions';
import { EmailVerificationIcon } from '@/components/icons/EmailVerificationIcon';
import { ThemeLayout } from '@/shared/design/journalTheme';
import { getAuthDesignTokens } from '@/constants/authTheme';
import { Fonts } from '@/shared/design/theme';
import { useTheme } from '@/shared/design/ThemeContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { TID } from '@/shared/platform/testIDs';
import { TypeScale } from '@/shared/design/typeScale';

export type EmailVerificationPendingDialogProps = {
  visible: boolean;
  email: string;
  onClose: () => void;
  resend: {
    label: string;
    onPress: () => void;
    state?: 'enabled' | 'disabled' | 'loading';
    testID?: string;
  };
  statusMessage?: string | null;
  cooldownMessage?: string | null;
};

export const EmailVerificationPendingDialog: React.FC<EmailVerificationPendingDialogProps> = ({
  visible,
  email,
  onClose,
  resend,
  statusMessage,
  cooldownMessage,
}) => {
  const { colors, mode } = useTheme();
  const noctalia = useMemo(() => getAuthDesignTokens(colors, mode), [colors, mode]);
  const { t } = useTranslation();

  const title = t('settings.account.verification.title');
  if (isLucidTrainer) return <AuthBottomSheet visible={visible} onClose={onClose} title={title} subtitle={`${t('settings.account.verification.subtitle_prefix')} ${email}`} actions={{ primaryLabel: resend.label, primaryLoading: resend.state === 'loading', primaryDisabled: resend.state === 'disabled', onPrimary: resend.onPress, primaryTestID: resend.testID ?? TID.Button.AuthResendVerification, secondaryLabel: t('common.done'), onSecondary: onClose, secondaryTestID: TID.Button.AuthCloseVerification }}>
    {statusMessage ? <Text style={[styles.status, { color: noctalia.text.secondary }]} testID={TID.Text.AuthEmailVerificationStatus}>{statusMessage}</Text> : null}
    {cooldownMessage ? <Text style={[styles.cooldown, { color: noctalia.text.secondary }]}>{cooldownMessage}</Text> : null}
  </AuthBottomSheet>;


  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      style={[styles.sheet, { backgroundColor: noctalia.surface.raised }]}
      backdropColor={noctalia.surface.overlay}
      surfaceColor={isLucidTrainer ? noctalia.surface.raised : undefined}
    >
      <View style={styles.header}>
        {/* Hero icon */}
        <View style={styles.iconContainer}>
          <EmailVerificationIcon
            size={64}
            color={noctalia.accent.text}
            verified={false}
            successColor={noctalia.status.success.icon}
          />
        </View>

        {/* Title */}
        <Text style={[styles.title, { color: noctalia.text.primary }]}>
          {title}
        </Text>

        {/* Subtitle with email highlighted */}
        <Text style={[styles.subtitle, { color: noctalia.text.secondary }]}>
          <>
            {t('settings.account.verification.subtitle_prefix')}{' '}
            <Text style={[styles.emailHighlight, { color: noctalia.text.primary }]}>
              {email}
            </Text>
          </>
        </Text>

        {/* Status badge - only show when not verified */}
        <View style={[styles.badge, { backgroundColor: noctalia.surface.soft }]}>
          <ActivityIndicator color={noctalia.accent.text} size="small" />
          <Text style={[styles.badgeText, { color: noctalia.text.secondary }]}>
            {t('settings.account.verification.waiting_short')}
          </Text>
        </View>
      </View>

      {/* Actions */}
      <BottomSheetActions>
        <BottomSheetPrimaryAction
          label={resend.label}
          onPress={resend.onPress}
          state={resend.state}
          testID={resend.testID ?? TID.Button.AuthResendVerification}
        />
        <BottomSheetSecondaryAction
          label={t('common.done')}
          onPress={onClose}
          testID={TID.Button.AuthCloseVerification}
        />
      </BottomSheetActions>

      {/* Status messages */}
      {statusMessage ? (
        <Text style={[styles.status, { color: noctalia.text.secondary }]} testID={TID.Text.AuthEmailVerificationStatus}>
          {statusMessage}
        </Text>
      ) : null}
      {cooldownMessage ? (
        <Text style={[styles.cooldown, { color: noctalia.text.secondary }]}>{cooldownMessage}</Text>
      ) : null}
    </BottomSheet>
  );
};

export type EmailVerificationSuccessDialogProps = {
  visible: boolean;
  onClose: () => void;
};

export const EmailVerificationSuccessDialog: React.FC<EmailVerificationSuccessDialogProps> = ({
  visible,
  onClose,
}) => {
  const { colors, mode } = useTheme();
  const noctalia = useMemo(() => getAuthDesignTokens(colors, mode), [colors, mode]);
  const { t } = useTranslation();

  if (isLucidTrainer) return <AuthBottomSheet visible={visible} onClose={onClose} title={t('settings.account.verification.success_title')} subtitle={t('settings.account.verification.success_subtitle')} actions={{ primaryLabel: t('common.continue'), onPrimary: onClose, primaryTestID: TID.Button.AuthCloseVerification }} />;

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      style={[styles.sheet, { backgroundColor: noctalia.surface.raised }]}
      backdropColor={noctalia.surface.overlay}
      surfaceColor={isLucidTrainer ? noctalia.surface.raised : undefined}
    >
      <View style={styles.header}>
        <View style={styles.iconContainer}>
          <EmailVerificationIcon
            size={64}
            color={noctalia.accent.text}
            verified
            successColor={noctalia.status.success.icon}
          />
        </View>
        <Text style={[styles.title, { color: noctalia.text.primary }]}>
          {t('settings.account.verification.success_title')}
        </Text>
        <Text style={[styles.subtitle, { color: noctalia.text.secondary }]}>
          {t('settings.account.verification.success_subtitle')}
        </Text>
      </View>
      <BottomSheetActions>
        <BottomSheetPrimaryAction
          label={t('common.continue')}
          onPress={onClose}
          testID={TID.Button.AuthCloseVerification}
        />
      </BottomSheetActions>
    </BottomSheet>
  );
};

const styles = StyleSheet.create({
  sheet: {
    paddingHorizontal: ThemeLayout.spacing.lg,
    paddingVertical: ThemeLayout.spacing.lg,
  },
  header: {
    alignItems: 'center',
    gap: ThemeLayout.spacing.sm,
    marginBottom: ThemeLayout.spacing.lg,
  },
  iconContainer: {
    marginBottom: ThemeLayout.spacing.sm,
  },
  title: {
    fontSize: TypeScale.h2.fontSize,
    fontFamily: Fonts.outfit.bold,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: TypeScale.bodySm.fontSize,
    fontFamily: Fonts.outfit.regular,
    lineHeight: 20,
    textAlign: 'center',
  },
  emailHighlight: {
    fontFamily: Fonts.outfit.bold,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ThemeLayout.spacing.xs,
    paddingHorizontal: ThemeLayout.spacing.md,
    paddingVertical: ThemeLayout.spacing.sm,
    borderRadius: isLucidTrainer ? LucidRadius.lg : ThemeLayout.borderRadius.md,
    marginTop: ThemeLayout.spacing.sm,
  },
  badgeText: {
    fontSize: TypeScale.bodySm.fontSize,
    fontFamily: Fonts.outfit.regular,
  },
  status: {
    marginTop: ThemeLayout.spacing.sm,
    fontSize: TypeScale.bodySm.fontSize,
    fontFamily: Fonts.outfit.regular,
    textAlign: 'center',
  },
  cooldown: {
    marginTop: 4,
    fontSize: TypeScale.caption.fontSize,
    fontFamily: Fonts.outfit.regular,
    textAlign: 'center',
  },
});

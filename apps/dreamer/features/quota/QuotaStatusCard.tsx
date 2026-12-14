import { SubscriptionExpiryNotice } from '@/apps/dreamer/features/paywall/SubscriptionExpiryNotice';
import { manageSubscription } from '@/shared/subscription/store';
import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, Platform } from 'react-native';
import { PressableScale, ProgressFill } from '@/shared/ui/motion';
import { useAuth } from '@/shared/auth/AuthContext';
import { useTheme } from '@/shared/design/ThemeContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { useQuota } from '@/apps/dreamer/features/quota/useQuota';
import { useLocaleFormatting } from '@/apps/dreamer/core/hooks/useLocaleFormatting';
import { attempt } from '@/shared/platform/attempt';
import { TID } from '@/shared/platform/testIDs';
import { buildPaywallHref } from '@/apps/dreamer/features/paywall/route';
import { router } from 'expo-router';
import { ThemeLayout } from '@/shared/design/journalTheme';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { Fonts } from '@/shared/design/theme';
import { getGuestQuotaSummary, getGuestRemaining } from '@/apps/dreamer/features/quota/guestSummary';
import { SIGN_UP_ROUTE } from '@/apps/dreamer/features/settings/accountRoutes';
import { createScopedLogger } from '@/shared/platform/logger';
import { formatQuotaResetDate } from '@/apps/dreamer/features/quota/reset';
import { TypeScale } from '@/shared/design/typeScale';

const log = createScopedLogger('[QuotaStatusCard]');

type UsageEntry = {
  used: number;
  limit: number | null;
  remaining: number | null;
};

const isMeaningfulImageQuota = (usage?: UsageEntry): usage is UsageEntry =>
  Boolean(usage && (usage.limit === null || usage.limit > 0));

type Props = {
  onUpgradePress?: () => void;
  presentation?: 'card' | 'embedded';
  showTitle?: boolean;
  /** A free account's upgrade button. Settings turns it off: its Noctalia Plus row sits right below. */
  showFreeUpgrade?: boolean;
};

const formatUsage = (usage?: UsageEntry, unlimitedLabel?: string) => {
  if (!usage) return '—';
  if (usage.limit === null) {
    return unlimitedLabel ?? 'Unlimited';
  }
  const used = usage.used ?? 0;
  return `${Math.min(Math.max(used, 0), usage.limit)} / ${usage.limit}`;
};

const getProgress = (usage?: UsageEntry) => {
  if (!usage || usage.limit === null || usage.limit === 0) {
    return 0;
  }
  return Math.min(100, (usage.used / usage.limit) * 100);
};

const getProgressAccessibilityValue = (usage: UsageEntry, text: string) => ({
  min: 0,
  max: usage.limit ?? 0,
  now: Math.min(Math.max(usage.used, 0), usage.limit ?? 0),
  text,
});

const QUOTA_REASON_KEYS: Record<string, string> = {
  'Guest analysis is temporarily unavailable. You can still record dreams locally.':
    'settings.quota.reason.guest_unavailable',
  'Guest access expired. Please try again in a moment.':
    'settings.quota.reason.guest_expired',
  'Guest analysis is not available on this platform right now. You can still record dreams locally.':
    'settings.quota.reason.guest_platform_unsupported',
  'Guest quota is temporarily unavailable. You can still record dreams locally.':
    'settings.quota.reason.guest_quota_unavailable',
};

export const QuotaStatusCard: React.FC<Props> = ({
  onUpgradePress,
  presentation = 'card',
  showTitle = true,
  showFreeUpgrade = true,
}) => {
  const { user } = useAuth();
  const { colors, mode } = useTheme();
  const noctalia = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);
  const cardBg = noctalia.surface.raised;
  const { t, currentLang } = useTranslation();
  const {
    quotaStatus, loading, error, refetch, tier, subscriptionStatus, subscriptionLoading,
    subscriptionRefreshing, refreshSubscription,
  } = useQuota();
  const { locale } = useLocaleFormatting();
  const isDegradedGuest = !user && (quotaStatus?.guestBootstrapStatus === 'degraded'
    || quotaStatus?.guestBootstrapStatus === 'disabled');

  const rows = useMemo(() => {
    const next: {
      key: 'analysis' | 'image';
      label: string;
      usage: UsageEntry | undefined;
      testID: string;
    }[] = [
      {
        key: 'analysis',
        label: t('settings.quota.analysis_label'),
        usage: quotaStatus?.usage.analysis,
        testID: TID.Quota.AnalysisValue,
      },
    ];
    const imageUsage = quotaStatus?.usage.image;
    if (isMeaningfulImageQuota(imageUsage)) {
      next.push({
        key: 'image',
        label: t('settings.quota.image_label'),
        usage: imageUsage,
        testID: TID.Quota.ImageValue,
      });
    }
    return next;
  }, [quotaStatus?.usage.analysis, quotaStatus?.usage.image, t]);

  const isPaidTier = tier === 'plus';
  const subscriptionPending = subscriptionLoading || subscriptionRefreshing;
  const subscriptionKnown = tier === 'guest' || Boolean(subscriptionStatus);
  // Subscription actions must remain available even when usage cannot be loaded.
  const showCta = !subscriptionPending && !isPaidTier && subscriptionKnown && (tier === 'guest' || showFreeUpgrade);
  const ctaLabel = tier === 'guest'
    ? t('settings.quota.cta_guest')
    : t('settings.quota.cta_upgrade');
  const isGuest = tier === 'guest';
  const { resetDate } = getGuestQuotaSummary(quotaStatus, locale);
  const subtitle = subscriptionPending ? t('settings.quota.subscription_checking')
    : subscriptionKnown && !isGuest ? t('settings.quota.subtitle', { tier: t(`settings.quota.tier.${tier}`) }) : null;
  const firstQuotaReason = quotaStatus?.reasons?.[0];
  const localizedQuotaReason = firstQuotaReason
    ? t(QUOTA_REASON_KEYS[firstQuotaReason] ?? firstQuotaReason)
    : null;
  const freeResetMessage = useMemo(() => {
    if (tier !== 'free') return null;
    try {
      return t('settings.quota.free_reset_message', { date: formatQuotaResetDate(locale, { year: 'numeric' }) });
    } catch {
      return null;
    }
  }, [t, tier, locale]);

  const [managing, setManaging] = useState(false);
  const [manageError, setManageError] = useState(false);
  const canManageSubscription = isPaidTier && Platform.OS !== 'web';
  const handleManageSubscription = useCallback(async () => {
    if (managing) return;
    setManaging(true);
    setManageError(false);
    await attempt(async () => {
      await manageSubscription(user?.id ?? null);
      refetch();
    }, {
      catch: (error) => {
        log.warn('Subscription management unavailable', error);
        setManageError(true);
      },
      finally: () => { setManaging(false); },
    });
  }, [managing, refetch, user]);

  const handleUpgrade = () => {
    if (isGuest) {
      router.push(SIGN_UP_ROUTE);
      return;
    }
    if (onUpgradePress) {
      onUpgradePress();
      return;
    }
    router.push(buildPaywallHref('settings_quota'));
  };

  const handleRefreshSubscription = async () => {
    try {
      await refreshSubscription();
    } catch {
      // The subscription hook retains the error; keep the retry surface usable.
      log.warn('Subscription status refresh unavailable');
    }
  };

  return (
    <View
      style={[
        styles.card,
        presentation === 'embedded'
          ? styles.embedded
          : { backgroundColor: cardBg, borderColor: noctalia.surface.border },
      ]}
    >
      {(showTitle || subtitle || loading) && <View style={styles.headerRow}>
        <View style={styles.headerTextContainer}>
          {showTitle ? <Text style={[styles.title, { color: noctalia.text.primary }]}>
            {t('settings.quota.title')}
          </Text> : null}
          {subtitle ? (
            <Text style={[styles.subtitle, { color: noctalia.text.secondary }]}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {(loading || subscriptionPending) && <ActivityIndicator color={noctalia.accent.text} />}
      </View>}

      <SubscriptionExpiryNotice status={subscriptionStatus} loading={subscriptionPending} />

      {!subscriptionPending && !subscriptionKnown ? (
        <PressableScale accessibilityRole="button" onPress={() => void handleRefreshSubscription()}
          style={[styles.errorBanner, { backgroundColor: noctalia.status.danger.background, borderColor: noctalia.status.danger.border }]}>
          <Text style={[styles.errorText, { color: noctalia.status.danger.text }]}>
            {t('settings.quota.subscription_unavailable')}
          </Text>
        </PressableScale>
      ) : null}

      {error && (
        <PressableScale
          accessibilityRole="button"
          onPress={refetch}
          style={[
            styles.errorBanner,
            {
              backgroundColor: noctalia.status.danger.background,
              borderColor: noctalia.status.danger.border,
            },
          ]}
        >
          <Text style={[styles.errorText, { color: noctalia.status.danger.text }]}>
            {t('settings.quota.error')}
          </Text>
        </PressableScale>
      )}

      {isDegradedGuest && (
        <View style={[styles.notice, { backgroundColor: noctalia.surface.soft }]}>
          <Text style={[styles.noticeText, { color: noctalia.text.secondary }]}>
            {localizedQuotaReason ?? t('settings.quota.reason.guest_quota_unavailable')}
          </Text>
        </View>
      )}

      {!isDegradedGuest && rows.map((row) => {
        const usage = row.usage;
        const remaining = isGuest ? getGuestRemaining(usage) : null;
        if (remaining !== null && usage && usage.limit !== null && usage.limit > 0) {
          const singular = remaining === 1 || (remaining === 0 && (currentLang === 'fr' || currentLang === 'pt'));
          const label = t(`settings.quota.remaining_${row.key}${singular ? '_one' : ''}`, { count: remaining });
          return (
            <View key={row.key} style={styles.row}>
              <Text testID={row.testID} style={[styles.rowValue, { color: noctalia.text.primary }]}>
                {label}
              </Text>
              <View
                style={styles.segments}
                accessibilityRole="progressbar"
                accessibilityLabel={row.label}
                accessibilityValue={{ min: 0, max: usage.limit, now: remaining, text: label }}
              >
                {Array.from({ length: usage.limit }, (_, index) => (
                  <View key={index} style={[styles.segment, {
                    backgroundColor: index < remaining ? noctalia.accent.base : noctalia.surface.borderStrong,
                  }]} />
                ))}
              </View>
            </View>
          );
        }
        const formattedValue = formatUsage(row.usage, t('recording.quota.unlimited'));
        return (
          <View key={row.key} style={styles.row}>
            <View style={styles.rowHeader}>
              <Text style={[styles.rowLabel, { color: noctalia.text.secondary }]}>
                {row.label}
              </Text>
              <Text
                style={[styles.rowValue, { color: noctalia.text.primary }]}
                testID={row.testID}
                accessibilityLabel={`${row.label}: ${formattedValue}`}
              >
                {formattedValue}
              </Text>
            </View>
            {row.usage && row.usage.limit !== null && (
              <View
                style={[styles.progressTrack, { backgroundColor: noctalia.surface.soft }]}
                accessibilityRole="progressbar"
                accessibilityLabel={row.label}
                accessibilityValue={getProgressAccessibilityValue(row.usage, formattedValue)}
              >
                <ProgressFill
                  percent={getProgress(row.usage)}
                  style={[styles.progressFill, { backgroundColor: noctalia.accent.base }]}
                />
              </View>
            )}
          </View>
        );
      })}

      {isGuest && !isDegradedGuest && quotaStatus && (
        <Text style={[styles.noticeText, { color: noctalia.text.secondary }]}>
          {resetDate ? `${t('settings.quota.guest_reset', { date: resetDate })} · ` : ''}
          {t('settings.quota.guest_message')}
        </Text>
      )}

      {!subscriptionPending && subscriptionKnown && tier === 'plus' && (
        <View style={[styles.notice, { backgroundColor: noctalia.surface.soft }]}>
          <Text style={[styles.noticeText, { color: noctalia.text.primary }]}>
            {t('settings.quota.plus_message')}
          </Text>
        </View>
      )}

      {manageError ? (
        <Text accessibilityRole="alert" style={[styles.noticeText, { color: noctalia.status.danger.text }]}>
          {t('subscription.error.manage_failed')}
        </Text>
      ) : null}
      {canManageSubscription && (
        <PressableScale
          style={[styles.manageButton, { borderColor: noctalia.surface.borderStrong }]}
          accessibilityRole="button"
          accessibilityState={{ disabled: managing, busy: managing }}
          disabled={managing}
          onPress={() => void handleManageSubscription()}
          testID={TID.Button.ManageSubscription}
        >
          {managing ? (
            <ActivityIndicator size="small" color={noctalia.text.primary} />
          ) : (
            <Text style={[styles.manageText, { color: noctalia.text.primary }]}>
              {t('settings.quota.manage_subscription')}
            </Text>
          )}
        </PressableScale>
      )}

      {!subscriptionPending && subscriptionKnown && tier === 'free' && freeResetMessage && (
        <View style={[styles.notice, { backgroundColor: noctalia.surface.soft }]}>
          <Text style={[styles.noticeText, { color: noctalia.text.secondary }]}>
            {freeResetMessage}
          </Text>
        </View>
      )}

      {showCta && (
        <PressableScale
          style={[
            styles.ctaButton,
            {
              backgroundColor: noctalia.action.primary,
              borderColor: noctalia.action.primaryBorder,
            },
          ]}
          accessibilityRole="button"
          onPress={handleUpgrade}
        >
          <Text style={[styles.ctaText, { color: noctalia.action.primaryText }]}>{ctaLabel}</Text>
        </PressableScale>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: ThemeLayout.borderRadius.xl,
    padding: ThemeLayout.spacing.lg20,
    gap: 16,
  },
  embedded: {
    backgroundColor: 'transparent',
    borderRadius: 0,
    borderWidth: 0,
    marginBottom: 0,
    padding: 0,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 16,
  },
  headerTextContainer: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: TypeScale.h3.fontSize,
    fontFamily: Fonts.outfit.bold,
  },
  subtitle: {
    marginTop: 4,
    fontSize: TypeScale.bodySm.fontSize,
    fontFamily: Fonts.outfit.regular,
  },
  errorBanner: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  errorText: {
    fontFamily: Fonts.outfit.medium,
  },
  row: {
    gap: 8,
  },
  segments: {
    flexDirection: 'row',
    gap: 6,
  },
  segment: {
    flex: 1,
    height: 8,
    borderRadius: 4,
  },
  rowHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  rowLabel: {
    fontSize: TypeScale.bodySm.fontSize,
    textTransform: 'uppercase',
    fontFamily: Fonts.outfit.medium,
  },
  rowValue: {
    fontSize: TypeScale.body.fontSize,
    fontFamily: Fonts.outfit.bold,
  },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  notice: {
    borderRadius: 12,
    padding: 12,
  },
  noticeText: {
    fontFamily: Fonts.outfit.medium,
    fontSize: TypeScale.bodySm.fontSize,
  },
  manageButton: {
    marginTop: 12,
    minHeight: 44,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  manageText: {
    fontFamily: Fonts.outfit.bold,
    fontSize: TypeScale.bodySm.fontSize,
  },
  ctaButton: {
    borderWidth: 1,
    alignSelf: 'flex-start',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
  },
  ctaText: {
    fontFamily: Fonts.outfit.bold,
  },
});

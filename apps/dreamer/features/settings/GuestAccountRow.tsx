import { router } from 'expo-router';
import React from 'react';

import { NudgeRow } from '@/apps/dreamer/core/ui/NudgeRow';
import type { QuotaStatus } from '@/apps/dreamer/core/types';
import { getFormattingLocale } from '@/apps/dreamer/core/lib/locale';
import { getGuestQuotaSummary, guestBalanceText } from '@/apps/dreamer/features/quota/guestSummary';
import { SIGN_UP_ROUTE } from '@/apps/dreamer/features/settings/accountRoutes';
import { QUOTAS } from '@/apps/dreamer/features/quota/limits';
import { useAuth } from '@/shared/auth/AuthContext';
import { useDreamsData } from '@/apps/dreamer/features/journal/DreamsContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { isMockModeEnabled } from '@/shared/platform/env';
import { isSupabaseConfigured } from '@/shared/network/supabase';
import { TID } from '@/shared/platform/testIDs';

/** The screen asking, which decides what a free account is offered for there. */
export type GuestAccountReason = 'journal' | 'trends';

const ROWS: Record<GuestAccountReason, { icon: React.ComponentProps<typeof NudgeRow>['icon']; testID: string }> = {
  journal: { icon: 'lock.shield', testID: TID.Button.GuestAccountJournal },
  trends: { icon: 'sparkles', testID: TID.Button.GuestAccountTrends },
};

/** Once a guest has a dream, show what a free account adds on this screen. */
export function GuestAccountRow({ reason, quotaStatus, divider, className }: {
  reason: GuestAccountReason;
  quotaStatus?: QuotaStatus | null;
  divider?: boolean;
  className?: string;
}) {
  const { user } = useAuth();
  const { dreams, loaded } = useDreamsData();
  const { t, currentLang } = useTranslation();
  if (user || (!isSupabaseConfigured && !isMockModeEnabled())) return null;
  // Before a first dream there is nothing yet for an account to keep.
  if (!loaded || dreams.length === 0) return null;

  const balance = reason === 'trends'
    ? guestBalanceText(getGuestQuotaSummary(quotaStatus, getFormattingLocale(currentLang)), t)
    : null;
  const message = t(`guest.account.${reason}`, { count: QUOTAS.free.analysis ?? 0 });
  return (
    <NudgeRow
      icon={ROWS[reason].icon}
      message={balance ? `${balance}. ${message}` : message}
      cta={t('guest.account.cta')}
      onPress={() => router.push(SIGN_UP_ROUTE)}
      testID={ROWS[reason].testID}
      divider={divider}
      className={className}
    />
  );
}

import { formatLocaleDate } from '@/apps/dreamer/core/lib/dateUtils';
import type { QuotaMetric, QuotaStatus } from '@/apps/dreamer/core/types';
import type { getTranslator } from '@/shared/i18n/i18n';
import { withFirstDayOrdinal } from './reset';

export function getGuestRemaining(usage?: QuotaMetric) {
  if (!usage || usage.limit === null) return null;
  return Math.min(usage.limit, Math.max(0, usage.remaining ?? usage.limit - usage.used));
}

/** Only the guest provider can confirm a renewal. Older devices can have a local allowance. */
export function getGuestQuotaSummary(status: QuotaStatus | null | undefined, locale: string) {
  const guest = status?.tier === 'guest' && (!status.guestBootstrapStatus || status.guestBootstrapStatus === 'ready')
    ? status : null;
  const usage = guest?.usage.analysis;
  const renewal = Date.parse(guest?.guestQuotaResetsAt ?? '');
  const resetDate = renewal > Date.now()
    ? withFirstDayOrdinal(formatLocaleDate(new Date(renewal), locale, {
      day: 'numeric', month: 'long', timeZone: 'UTC',
    }), locale)
    : null;
  return { guestCount: usage?.limit, remaining: getGuestRemaining(usage), resetDate };
}

export function guestBalanceText(
  { guestCount, remaining, resetDate }: ReturnType<typeof getGuestQuotaSummary>,
  t: ReturnType<typeof getTranslator>,
) {
  if (guestCount == null || remaining === null) return null;
  const balance = t('settings.quota.guest_balance', { remaining, guestCount });
  return resetDate ? `${balance} · ${t('settings.quota.guest_reset', { date: resetDate })}` : balance;
}

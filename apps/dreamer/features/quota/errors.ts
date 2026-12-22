// Dreamer's quota errors: the included interpretations and exploration limits of its plans.
import { QUOTAS } from '@/apps/dreamer/features/quota/limits';
import type { SubscriptionTier } from '@/shared/subscription/types';
import { extractApiErrorInfo, getHttpErrorDetails } from '@/shared/network/errors';

/**
 * Quota error codes
 */
export enum QuotaErrorCode {
  ANALYSIS_LIMIT_REACHED = 'ANALYSIS_LIMIT_REACHED',
  EXPLORATION_LIMIT_REACHED = 'EXPLORATION_LIMIT_REACHED',
  MESSAGE_LIMIT_REACHED = 'MESSAGE_LIMIT_REACHED',
  GUEST_LIMIT_REACHED = 'GUEST_LIMIT_REACHED', // Backward compatibility
}

/**
 * Custom error for quota violations
 */
export class QuotaError extends Error {
  public readonly code: QuotaErrorCode;
  public readonly tier: SubscriptionTier;
  public readonly userMessage: string;
  public readonly canUpgrade: boolean;

  constructor(
    code: QuotaErrorCode,
    tier: SubscriptionTier,
    userMessage?: string
  ) {
    super(userMessage || QuotaError.getDefaultMessage(code, tier));
    this.name = 'QuotaError';
    this.code = code;
    this.tier = tier;
    this.userMessage = userMessage || QuotaError.getDefaultMessage(code, tier);
    // Only guests/free users can upgrade (top tier is "plus").
    this.canUpgrade = tier === 'guest' || tier === 'free';
  }

  private static getDefaultMessage(code: QuotaErrorCode, tier: SubscriptionTier): string {
    switch (code) {
      case QuotaErrorCode.ANALYSIS_LIMIT_REACHED:
        if (tier === 'guest') {
          return `You have used your ${QUOTAS.guest.analysis ?? 0} included guest interpretations. Create a free account to continue.`;
        } else if (tier === 'free') {
          return `You have used your ${QUOTAS.free.analysis ?? 0} included interpretations for this month. Upgrade to Noctalia Plus for unlimited interpretations.`;
        }
        return 'Included interpretations used.';

      case QuotaErrorCode.EXPLORATION_LIMIT_REACHED:
        return 'Chat access is temporarily unavailable for this interpretation.';

      case QuotaErrorCode.MESSAGE_LIMIT_REACHED:
        return 'This dream has reached its chat safety limit. Its interpretation remains available.';

      case QuotaErrorCode.GUEST_LIMIT_REACHED:
        return `You have used your ${QUOTAS.guest.analysis ?? 0} included guest interpretations. Create a free account to continue.`;

      default:
        return 'Quota limit reached.';
    }
  }
}

type CodedError = Error & { code?: string };

const getErrorMessage = (error: unknown): string => {
  if (typeof error === 'string') return error;
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in (error as Record<string, unknown>)) {
    const msg = (error as Record<string, unknown>).message;
    return typeof msg === 'string' ? msg : '';
  }
  return '';
};

/**
 * Converts a Postgres/PostgREST quota violation into a typed QuotaError.
 * Designed to work with errors coming from Supabase/PostgREST (e.g. `RAISE EXCEPTION`).
 */
export const coerceQuotaError = (
  error: unknown,
  tier: SubscriptionTier
): QuotaError | null => {
  const message = getErrorMessage(error);
  const httpDetails = getHttpErrorDetails(error);
  const apiError = httpDetails?.body ? extractApiErrorInfo(httpDetails.body) : null;
  const responseTier = httpDetails?.body?.tier;
  const effectiveTier: SubscriptionTier =
    responseTier === 'guest' || responseTier === 'free' || responseTier === 'plus'
      ? responseTier
      : tier;
  const usage = httpDetails?.body?.usage;
  const usageRecord = usage && typeof usage === 'object'
    ? (usage as Record<string, unknown>)
    : null;

  if (apiError?.code === 'QUOTA_EXPLORATION_LIMIT_REACHED') {
    return new QuotaError(QuotaErrorCode.EXPLORATION_LIMIT_REACHED, effectiveTier);
  }

  if (apiError?.code === 'QUOTA_EXCEEDED') {
    if (usageRecord?.analysis && typeof usageRecord.analysis === 'object') {
      return new QuotaError(QuotaErrorCode.ANALYSIS_LIMIT_REACHED, effectiveTier);
    }
    if (usageRecord?.exploration && typeof usageRecord.exploration === 'object') {
      return new QuotaError(QuotaErrorCode.EXPLORATION_LIMIT_REACHED, effectiveTier);
    }
  }

  if (message.includes('QUOTA_EXPLORATION_LIMIT_REACHED')) {
    return new QuotaError(QuotaErrorCode.EXPLORATION_LIMIT_REACHED, effectiveTier);
  }

  // A refused chat turn names its limit in `code` or, for signed-in accounts, only in `error`.
  if ([apiError?.code, apiError?.message, message].some((text) => text?.includes('QUOTA_MESSAGE_LIMIT_REACHED'))) {
    return new QuotaError(QuotaErrorCode.MESSAGE_LIMIT_REACHED, effectiveTier);
  }

  if (message.includes('QUOTA_ANALYSIS_LIMIT_REACHED')) {
    return new QuotaError(QuotaErrorCode.ANALYSIS_LIMIT_REACHED, effectiveTier);
  }

  // Fallback: some backends may only expose a generic Postgres error code.
  const coded = error as CodedError | null;
  if (coded?.code === 'P0001' && /quota/i.test(message)) {
    if (/analysis/i.test(message)) {
      return new QuotaError(QuotaErrorCode.ANALYSIS_LIMIT_REACHED, effectiveTier);
    }
    if (/exploration/i.test(message)) {
      return new QuotaError(QuotaErrorCode.EXPLORATION_LIMIT_REACHED, effectiveTier);
    }
  }

  return null;
};

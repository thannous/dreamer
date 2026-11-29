import type { SubscriptionTier } from '@/shared/subscription/types';

export type UserTier = SubscriptionTier;

/** Lifetime local recording allowance before an account is required. */
export const GUEST_DREAM_RECORDING_LIMIT = 5;

/**
 * Longest dream text the journal syncs, against abuse (Thanh, 2026-10-21). The
 * sync function refuses more (migration 20261021171000); a longer dream stored
 * before stays editable as long as it does not grow.
 */
export const DREAM_TRANSCRIPT_MAX_CHARS = 20_000;

/**
 * Longest title the edit field accepts: the length the server already allows for an
 * analysis title (analysis migrations refuse more than 500). A longer title stored
 * before stays editable as long as it does not grow.
 */
export const DREAM_TITLE_MAX_CHARS = 500;

/**
 * Plus abuse prevention: new analyses, and new illustrations, per rolling 24 hours.
 * The server enforces it (PLUS_DAILY_LIMITS in supabase/functions/api/lib/plusDailyLimits.ts);
 * the app only names it when the server's answer omits it.
 */
export const PLUS_DAILY_LIMIT = 10;

/**
 * Quota limits by user tier
 * null = unlimited
 */
export interface TierQuotas {
  analysis: number | null; // Number of interpreted dreams included
  exploration: number | null; // Compatibility metric; no longer a product entitlement
  messagesPerDream: number | null; // Safety ceiling for chat within one interpreted dream
  /**
   * Illustration allowance.
   * guest: existing device image_count pool (2).
   * free: 0 — no standalone monthly credits; server still bundles one image
   *   with a valid analysis request.
   * plus: null (unlimited).
   */
  image: number | null;
}

export const QUOTAS: Record<UserTier, TierQuotas> = {
  guest: {
    analysis: 2,
    exploration: null,
    messagesPerDream: 10,
    image: 2,
  },
  free: {
    analysis: 3,
    exploration: null,
    messagesPerDream: 10,
    image: 0,
  },
  plus: {
    analysis: null,
    exploration: null,
    messagesPerDream: 100,
    image: null,
  },
};

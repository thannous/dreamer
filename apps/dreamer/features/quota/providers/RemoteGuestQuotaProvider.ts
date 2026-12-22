import type { User } from '@supabase/supabase-js';

import { QUOTAS, type UserTier } from '@/apps/dreamer/features/quota/limits';
import { getApiBaseUrl } from '@/shared/network/config';
import { getDeviceFingerprint } from '@/shared/auth/deviceFingerprint';
import { GuestSessionError, GuestSessionErrorCode, isGuestSessionError } from '@/shared/network/errors';
import { getGuestBootstrapState, getGuestHeaders, invalidateGuestSession } from '@/shared/auth/guestSession';
import { fetchJSON } from '@/shared/network/http';
import { NETWORK_REQUEST_POLICIES } from '@/shared/network/networkPolicy';
import type { QuotaStatus } from '@/apps/dreamer/core/types';
import type { CacheEntry, QuotaDreamTarget, QuotaProvider } from '../types';
import { SharedRequests } from '../sharedRequests';
import { GuestQuotaProvider } from './GuestQuotaProvider';
import { syncWithServerCount } from './GuestAnalysisCounter';
import { buildQuotaMetric, isQuotaMetricAvailable } from '../metrics';

type RemoteQuotaMetric = { used?: number; limit?: number | null };

type RemoteQuotaUsage = {
  analysis?: RemoteQuotaMetric;
  exploration?: RemoteQuotaMetric;
  messages?: RemoteQuotaMetric;
  image?: RemoteQuotaMetric;
};

type RemoteQuotaResponse = {
  tier?: 'guest' | 'free' | 'plus';
  usage?: RemoteQuotaUsage;
  canAnalyze?: boolean;
  canExplore?: boolean;
  canGenerateImage?: boolean;
  riskScore?: number;
  riskLevel?: 'low' | 'elevated' | 'high';
  reasons?: string[];
  guestQuotaResetsAt?: string;
  guestFirstDreamBonusAvailable?: boolean;
  guestFirstDreamBonusImageRequestId?: string;
};

/**
 * Remote guest quota provider.
 * - Calls backend quota endpoint with a pseudonymous device fingerprint.
 * - Falls back to local GuestQuotaProvider if offline or endpoint fails.
 * - Only meant to be instantiated in non-mock mode (real backend).
 */
export class RemoteGuestQuotaProvider implements QuotaProvider {
  private cache: Map<string, CacheEntry<QuotaStatus>> = new Map();
  private readonly CACHE_TTL = 20000; // 20 seconds
  private readonly requests = new SharedRequests();
  private remoteUnavailable = false;

  constructor(private readonly fallback: GuestQuotaProvider) {}

  private resolveDreamId(target: QuotaDreamTarget | undefined): number | undefined {
    return target?.dream?.id ?? target?.dreamId;
  }

  private isEndpointUnavailable(error: unknown): boolean {
    const message = error instanceof Error ? error.message : String(error);
    return (
      message.includes('HTTP 401') ||
      message.includes('Unauthorized') ||
      message.includes('HTTP 403') ||
      message.includes('HTTP 404')
    );
  }

  private buildUsage(
    remote: RemoteQuotaUsage | undefined,
    fallback: QuotaStatus['usage'] | undefined,
    hasMonthlyQuota = false
  ): QuotaStatus['usage'] {
    const defaults = QUOTAS.guest;
    const fallbackAnalysisUsed = hasMonthlyQuota ? 0 : fallback?.analysis.used ?? 0;
    const fallbackExplorationUsed = fallback?.exploration.used ?? 0;
    const fallbackMessagesUsed = fallback?.messages.used ?? 0;
    const fallbackImageUsed = hasMonthlyQuota ? 0 : fallback?.image?.used ?? 0;

    const analysisUsed = Math.max(remote?.analysis?.used ?? 0, fallbackAnalysisUsed);
    const explorationUsed = Math.max(remote?.exploration?.used ?? 0, fallbackExplorationUsed);
    const messagesUsed = Math.max(remote?.messages?.used ?? 0, fallbackMessagesUsed);
    const imageUsed = Math.max(remote?.image?.used ?? 0, fallbackImageUsed);

    const analysisLimit = remote?.analysis?.limit ?? fallback?.analysis.limit ?? defaults.analysis ?? null;
    const explorationLimit =
      remote?.exploration?.limit ?? fallback?.exploration.limit ?? defaults.exploration ?? null;
    const messagesLimit =
      remote?.messages?.limit ?? fallback?.messages.limit ?? defaults.messagesPerDream ?? null;
    const imageLimit =
      remote?.image?.limit !== undefined
        ? remote.image.limit ?? null
        : (fallback?.image?.limit !== undefined ? fallback.image.limit : defaults.image ?? null);

    return {
      analysis: {
        used: analysisUsed,
        limit: analysisLimit,
        remaining: analysisLimit === null ? null : Math.max(analysisLimit - analysisUsed, 0),
      },
      exploration: {
        used: explorationUsed,
        limit: explorationLimit,
        remaining: explorationLimit === null ? null : Math.max(explorationLimit - explorationUsed, 0),
      },
      messages: {
        used: messagesUsed,
        limit: messagesLimit,
        remaining: messagesLimit === null ? null : Math.max(messagesLimit - messagesUsed, 0),
      },
      image: buildQuotaMetric(imageUsed, imageLimit),
    };
  }

  private mapResponseToStatus(
    remote: RemoteQuotaResponse,
    fallback: QuotaStatus,
    guestQuotaResetsAt: string | undefined
  ): QuotaStatus {
    const hasMonthlyQuota = guestQuotaResetsAt !== undefined;
    const usage = this.buildUsage(remote.usage, fallback.usage, hasMonthlyQuota);
    const canAnalyzeByLimit = usage.analysis.limit === null || usage.analysis.used < usage.analysis.limit;
    const canExploreByLimit =
      usage.exploration.limit === null || usage.exploration.used < usage.exploration.limit;
    const canGenerateImageByLimit = isQuotaMetricAvailable(usage.image);

    // Lifetime device totals remain the fallback for older backends. They do
    // not constrain a new month confirmed by the server.
    const canAnalyze = (remote.canAnalyze ?? true) && canAnalyzeByLimit
      && (hasMonthlyQuota || (fallback.canAnalyze ?? canAnalyzeByLimit));
    const fallbackCanExplore = fallback.canExplore ?? canExploreByLimit;
    const canExplore = (remote.canExplore ?? true) && (fallbackCanExplore || canExploreByLimit);
    const canGenerateImage =
      (remote.canGenerateImage ?? canGenerateImageByLimit) &&
      (hasMonthlyQuota || (fallback.canGenerateImage ?? canGenerateImageByLimit)) &&
      canGenerateImageByLimit;

    return {
      tier: remote.tier ?? 'guest',
      usage,
      canAnalyze,
      canExplore,
      canGenerateImage,
      ...(guestQuotaResetsAt ? { guestQuotaResetsAt } : {}),
      ...(typeof remote.guestFirstDreamBonusAvailable === 'boolean'
        ? { guestFirstDreamBonusAvailable: remote.guestFirstDreamBonusAvailable }
        : {}),
      ...(typeof remote.guestFirstDreamBonusImageRequestId === 'string'
        ? { guestFirstDreamBonusImageRequestId: remote.guestFirstDreamBonusImageRequestId }
        : {}),
      riskScore: remote.riskScore,
      riskLevel: remote.riskLevel,
      reasons: remote.reasons ?? fallback.reasons,
    };
  }

  private async fetchRemoteQuota(dreamId: number | undefined): Promise<RemoteQuotaResponse> {
    const fingerprint = await getDeviceFingerprint();
    const requestWithHeaders = async (headers: Record<string, string>) =>
      fetchJSON<RemoteQuotaResponse>(`${getApiBaseUrl()}/quota/status`, {
        method: 'POST',
        body: {
          fingerprint,
          targetDreamId: dreamId ?? null,
        },
        headers,
        ...NETWORK_REQUEST_POLICIES.quotaStatus,
        readOnly: true,
      });

    const initialHeaders = await getGuestHeaders({ requireSession: true });
    try {
      return await requestWithHeaders(initialHeaders);
    } catch (error) {
      if (error instanceof Error && isGuestSessionError(error)) {
        await invalidateGuestSession();
        const freshHeaders = await getGuestHeaders({ requireSession: true });
        try {
          return await requestWithHeaders(freshHeaders);
        } catch (retryError) {
          if (retryError instanceof Error && isGuestSessionError(retryError)) {
            throw new GuestSessionError(
              GuestSessionErrorCode.EXPIRED,
              'guest_session_expired'
            );
          }
          throw retryError;
        }
      }
      throw error;
    }
  }

  private buildDegradedStatus(
    fallback: QuotaStatus,
    reasonCode: GuestSessionErrorCode
  ): QuotaStatus {
    const usage = this.buildUsage(undefined, fallback.usage);
    const reasonsByCode: Record<GuestSessionErrorCode, string> = {
      [GuestSessionErrorCode.UNAVAILABLE]:
        'Guest analysis is temporarily unavailable. You can still record dreams locally.',
      [GuestSessionErrorCode.EXPIRED]:
        'Guest access expired. Please try again in a moment.',
      [GuestSessionErrorCode.PLATFORM_UNSUPPORTED]:
        'Guest analysis is not available on this platform right now. You can still record dreams locally.',
      [GuestSessionErrorCode.QUOTA_UNAVAILABLE]:
        'Guest quota is temporarily unavailable. You can still record dreams locally.',
    };

    return {
      tier: 'guest',
      usage,
      canAnalyze: false,
      canExplore: false,
      canGenerateImage: false,
      reasons: [reasonsByCode[reasonCode]],
      guestBootstrapStatus: 'degraded',
      guestBootstrapReasonCode: reasonCode,
    };
  }

  private getBootstrapReasonCode(): GuestSessionErrorCode | null {
    const state = getGuestBootstrapState();
    if (state.status === 'ready') {
      return null;
    }
    return state.reasonCode ?? GuestSessionErrorCode.UNAVAILABLE;
  }

  private async fetchQuota(target?: QuotaDreamTarget, tier: UserTier = 'guest'): Promise<QuotaStatus> {
    const dreamId = this.resolveDreamId(target);
    const cacheKey = dreamId ? `dream-${dreamId}` : 'global';
    const degradedReason = this.getBootstrapReasonCode();
    const sessionExpired = degradedReason === GuestSessionErrorCode.EXPIRED;
    if (degradedReason && !sessionExpired) {
      const fallbackStatus = await this.fallback.getQuotaStatus(null, tier, target);
      const degraded = this.buildDegradedStatus(fallbackStatus, degradedReason);
      return degraded;
    }

    // An expired session must renew before quota can authorize another request.
    const cached = sessionExpired ? undefined : this.cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }

    // A request that renews the session must not be answered by one sent with the old session.
    return this.requests.run(sessionExpired ? `${cacheKey}-renew` : cacheKey,
      (isCurrent) => this.loadQuota(cacheKey, dreamId, target, tier, isCurrent));
  }

  private async loadQuota(
    cacheKey: string,
    dreamId: number | undefined,
    target: QuotaDreamTarget | undefined,
    tier: UserTier,
    isCurrent: () => boolean
  ): Promise<QuotaStatus> {
    const remember = (value: QuotaStatus, expiresAt: number) => {
      if (isCurrent()) this.cache.set(cacheKey, { value, expiresAt });
    };
    const fallbackStatus = await this.fallback.getQuotaStatus(null, tier, target);

    if (this.remoteUnavailable) {
      const degraded = this.buildDegradedStatus(fallbackStatus, GuestSessionErrorCode.QUOTA_UNAVAILABLE);
      remember(degraded, Date.now() + this.CACHE_TTL);
      return degraded;
    }

    try {
      const response = await this.fetchRemoteQuota(dreamId);

      const resetTime = Date.parse(response.guestQuotaResetsAt ?? '');
      const guestQuotaResetsAt = Number.isFinite(resetTime) ? response.guestQuotaResetsAt : undefined;

      if (!guestQuotaResetsAt && typeof response.usage?.analysis?.used === 'number') {
        await syncWithServerCount(response.usage.analysis.used, 'analysis').catch((err) => {
          if (__DEV__) console.warn('[Quota] Failed to sync analysis count:', err);
        });
      }
      if (typeof response.usage?.exploration?.used === 'number') {
        await syncWithServerCount(response.usage.exploration.used, 'exploration').catch((err) => {
          if (__DEV__) console.warn('[Quota] Failed to sync exploration count:', err);
        });
      }
      if (!guestQuotaResetsAt && typeof response.usage?.image?.used === 'number') {
        await syncWithServerCount(response.usage.image.used, 'image').catch((err) => {
          if (__DEV__) console.warn('[Quota] Failed to sync image count:', err);
        });
      }

      const status = this.mapResponseToStatus(response, fallbackStatus, guestQuotaResetsAt);
      const cacheDeadline = Date.now() + this.CACHE_TTL;
      const expiresAt = guestQuotaResetsAt ? Math.min(cacheDeadline, resetTime) : cacheDeadline;
      remember(status, expiresAt);
      return status;
    } catch (error) {
      const reasonCode =
        error instanceof GuestSessionError
          ? error.code
          : this.isEndpointUnavailable(error)
            ? GuestSessionErrorCode.QUOTA_UNAVAILABLE
            : GuestSessionErrorCode.UNAVAILABLE;
      const endpointUnavailable = this.isEndpointUnavailable(error);
      const guestSessionError = error instanceof GuestSessionError;

      if (endpointUnavailable) {
        if (isCurrent()) this.remoteUnavailable = true;
        if (__DEV__) {
          console.log('[Quota] Remote guest quota unavailable, entering degraded guest mode');
        }
      } else if (guestSessionError && __DEV__) {
        console.log('[Quota] Guest session unavailable, waiting for bootstrap recovery');
      } else if (__DEV__) {
        console.warn('[Quota] Remote guest quota failed, entering degraded guest mode', error);
      }

      const degraded = this.buildDegradedStatus(fallbackStatus, reasonCode);
      // A lost connection says nothing about the next attempt: only a closed endpoint is remembered.
      if (endpointUnavailable && !guestSessionError) {
        remember(degraded, Date.now() + this.CACHE_TTL);
      }
      return degraded;
    }
  }

  async getUsedAnalysisCount(user: User | null): Promise<number> {
    if (user) return 0;
    const status = await this.fetchQuota();
    return status.usage.analysis.used;
  }

  async getUsedExplorationCount(user: User | null): Promise<number> {
    if (user) return 0;
    const status = await this.fetchQuota();
    return status.usage.exploration.used;
  }

  async getUsedMessagesCount(target: QuotaDreamTarget | undefined, user: User | null): Promise<number> {
    if (user) return 0;
    const status = await this.fetchQuota(target);
    return status.usage.messages.used;
  }

  async canAnalyzeDream(user: User | null, tier: UserTier = 'guest'): Promise<boolean> {
    if (user) return true;
    const status = await this.fetchQuota(undefined, tier);
    // A degraded status was not read from the server, so it cannot say that credits are spent.
    if (status.guestBootstrapStatus === 'degraded') {
      throw new GuestSessionError(
        (status.guestBootstrapReasonCode ?? GuestSessionErrorCode.UNAVAILABLE) as GuestSessionErrorCode
      );
    }
    return status.canAnalyze;
  }

  async canExploreDream(target: QuotaDreamTarget | undefined, user: User | null, tier: UserTier = 'guest'): Promise<boolean> {
    if (user) return true;
    const status = await this.fetchQuota(target, tier);
    return status.canExplore;
  }

  async canSendChatMessage(target: QuotaDreamTarget | undefined, user: User | null, tier: UserTier = 'guest'): Promise<boolean> {
    if (user) return true;
    const status = await this.fetchQuota(target, tier);
    if (status.guestBootstrapStatus && status.guestBootstrapStatus !== 'ready') {
      return false;
    }
    const { used, limit } = status.usage.messages;
    if (limit === null) return true;
    return used < limit;
  }

  async canGenerateImage(user: User | null, tier: UserTier = 'guest'): Promise<boolean> {
    if (user) return true;
    const status = await this.fetchQuota(undefined, tier);
    return status.canGenerateImage ?? isQuotaMetricAvailable(status.usage.image);
  }

  async getQuotaStatus(user: User | null, tier: UserTier, target?: QuotaDreamTarget): Promise<QuotaStatus> {
    if (user) {
      return {
        tier: 'guest',
        usage: {
          analysis: { used: 0, limit: null, remaining: null },
          exploration: { used: 0, limit: null, remaining: null },
          messages: { used: 0, limit: null, remaining: null },
          image: { used: 0, limit: null, remaining: null },
        },
        canAnalyze: true,
        canExplore: true,
        canGenerateImage: true,
      };
    }
    return this.fetchQuota(target, tier);
  }

  invalidate(): void {
    this.cache.clear();
    this.requests.clear();
    this.remoteUnavailable = false;
    this.fallback.invalidate();
  }
}

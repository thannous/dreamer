import { QUOTAS, type UserTier } from '@/apps/dreamer/features/quota/limits';
import { getDreamAnalysisState, getUserChatMessageCount } from '@/apps/dreamer/features/journal/usage';
import { getMonthlyQuotaPeriod } from '@/apps/dreamer/features/quota/reset';
import { getAccessToken } from '@/shared/auth/auth';
import { NETWORK_REQUEST_POLICIES } from '@/shared/network/networkPolicy';
import { supabase } from '@/shared/network/supabase';
import type { QuotaStatus } from '@/apps/dreamer/core/types';
import { getCachedRemoteDreams } from '@/apps/dreamer/features/journal/storage';
import { requireReadableDreams } from '@/apps/dreamer/features/journal/storage/storageRead';
import type { User } from '@supabase/supabase-js';
import type { CacheEntry, QuotaDreamTarget, QuotaProvider } from '../types';
import { SharedRequests } from '../sharedRequests';
import {
  authenticatedGenericImageUsage,
  resolveCanGenerateImage,
} from '../metrics';

type TierMonthlyLimits = {
  analysis: number | null;
  exploration: number | null;
  messagesPerDream: number | null;
};

type QuotaSnapshotPayload = {
  tier?: unknown;
  usage?: unknown;
  canAnalyze?: unknown;
  canExplore?: unknown;
  canGenerateImage?: unknown;
};

/** The server was not reached, did not recognise the session, was too busy or failed: it said nothing about credits. */
const isUnansweredStatus = (status: number | undefined): boolean =>
  status !== undefined && (status >= 500 || [0, 401, 403, 408, 429].includes(status));

const READ_POLICY = NETWORK_REQUEST_POLICIES.quotaStatus;

/** Supabase replays a lost GET by itself, but not this read, which is a POST. */
async function readSnapshot(remoteDreamId: number | null, retries = READ_POLICY.retries) {
  const response = await supabase.rpc('get_authenticated_quota_snapshot', { p_target_dream_id: remoteDreamId });
  const isLost = Boolean(response.error) && (response.status === 0 || response.status >= 500);
  if (!isLost || retries <= 0) return response;
  await new Promise((resolve) => setTimeout(resolve, READ_POLICY.retryDelay));
  return readSnapshot(remoteDreamId, retries - 1);
}

/**
 * Bounds the whole read, retry included, and the wait for a session token, which happens
 * before the request exists and which an abort signal could not cut short.
 */
async function withReadTimeout<T>(request: PromiseLike<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Quota request timeout')), READ_POLICY.timeoutMs);
  });
  try {
    return await Promise.race([request, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Supabase quota provider - counts quotas from Supabase database
 * Used for authenticated users with optimized COUNT queries
 */
export class SupabaseQuotaProvider implements QuotaProvider {
  private cache: Map<string, CacheEntry<any>> = new Map();
  private readonly CACHE_TTL = 30_000;
  private readonly requests = new SharedRequests();

  private async resolveDream(target: QuotaDreamTarget | undefined, user: User) {
    if (!target) return undefined;
    if (target.dream) return target.dream;
    if (!target.dreamId) return undefined;
    const cached = requireReadableDreams(await getCachedRemoteDreams(`user:${user.id}`));
    return cached.find((dream) => dream.id === target.dreamId);
  }

  private normalizeQuotaSnapshot(payload: QuotaSnapshotPayload): QuotaStatus | null {
    const tier = payload?.tier === 'plus' ? 'plus' : payload?.tier === 'free' ? 'free' : null;
    if (!tier || !payload.usage || typeof payload.usage !== 'object') return null;

    const normalizeUsage = (value: unknown) => {
      if (!value || typeof value !== 'object') return null;
      const metric = value as { used?: unknown; limit?: unknown; remaining?: unknown };
      if (typeof metric.used !== 'number' || !Number.isFinite(metric.used) || metric.used < 0) {
        return null;
      }
      if (metric.limit !== null && (typeof metric.limit !== 'number' || !Number.isFinite(metric.limit) || metric.limit < 0)) {
        return null;
      }
      const used = Math.floor(metric.used);
      const limit = metric.limit === null ? null : Math.floor(metric.limit as number);
      return {
        used,
        limit,
        remaining: limit === null ? null : Math.max(0, limit - used),
      };
    };

    const usage = payload.usage as Record<string, unknown>;
    const analysis = normalizeUsage(usage.analysis);
    const exploration = normalizeUsage(usage.exploration);
    const messages = normalizeUsage(usage.messages);
    if (!analysis || !exploration || !messages) return null;
    if (typeof payload.canAnalyze !== 'boolean' || typeof payload.canExplore !== 'boolean') {
      return null;
    }

    const reasons: string[] = [];
    if (!payload.canAnalyze && tier === 'free') {
      reasons.push('You have reached your free monthly analysis limit. Upgrade to Noctalia Plus for unlimited analyses!');
    }
    if (!payload.canExplore && tier === 'free') {
      reasons.push('You have reached your free monthly exploration limit. Upgrade to Noctalia Plus for unlimited exploration!');
    }

    const image = authenticatedGenericImageUsage(tier);
    const canGenerateImage = resolveCanGenerateImage({ tier, image });

    return {
      tier,
      usage: { analysis, exploration, messages, image },
      canAnalyze: payload.canAnalyze,
      canExplore: payload.canExplore,
      canGenerateImage,
      reasons: reasons.length > 0 ? reasons : undefined,
    };
  }

  /**
   * Resolves to null only when this server has no usable snapshot and the older reads must
   * count instead. Throws when the server gave no answer: those reads would fail too, and
   * their fallbacks would report spent credits that nobody spent.
   */
  private async getAuthenticatedQuotaSnapshot(
    user: User,
    target?: QuotaDreamTarget
  ): Promise<QuotaStatus | null> {
    if (typeof (supabase as any).rpc !== 'function') return null;

    const dream = await this.resolveDream(target, user);
    const remoteDreamId = dream?.remoteId ?? null;
    const cacheKey = this.getMonthlyCacheKey(
      `quota_snapshot_${remoteDreamId ?? 'none'}`,
      user
    );

    return this.getOrCache(cacheKey, async () => {
      const { data, error, status } = await withReadTimeout(readSnapshot(remoteDreamId));

      if (error) {
        if (isUnansweredStatus(status)) throw new Error(error.message || `HTTP ${status}`);
        if (__DEV__) {
          console.warn('[SupabaseQuotaProvider] Snapshot RPC unavailable, using compatibility reads', error);
        }
        return null;
      }

      const snapshot = this.normalizeQuotaSnapshot((data ?? {}) as QuotaSnapshotPayload);
      if (!snapshot && __DEV__) {
        console.warn('[SupabaseQuotaProvider] Invalid snapshot payload, using compatibility reads');
      }
      return snapshot;
    });
  }


  private getFallbackMonthlyLimits(tier: UserTier): TierMonthlyLimits {
    const config = QUOTAS[tier] ?? QUOTAS.free;
    return {
      analysis: config.analysis,
      exploration: config.exploration,
      messagesPerDream: config.messagesPerDream,
    };
  }

  private async getMonthlyLimitsFromDb(tier: UserTier): Promise<TierMonthlyLimits> {
    const cacheKey = `quota_limits_monthly_${tier}`;

    return this.getOrCache(cacheKey, async () => {
      const fallback = this.getFallbackMonthlyLimits(tier);

      const { data, error } = await supabase
        .from('quota_limits')
        .select('quota_type,quota_limit')
        .eq('tier', tier)
        .eq('period', 'monthly');

      if (error) {
        if (__DEV__) {
          console.warn('[SupabaseQuotaProvider] Failed to fetch quota_limits, using fallback', error);
        }
        return fallback;
      }

      const rows = Array.isArray(data) ? (data as { quota_type?: string; quota_limit?: number | null }[]) : [];

      const limits: TierMonthlyLimits = { ...fallback };
      rows.forEach((row) => {
        if (!row || typeof row.quota_type !== 'string') return;
        switch (row.quota_type) {
          case 'analysis':
            limits.analysis = row.quota_limit ?? null;
            break;
          case 'exploration':
            limits.exploration = row.quota_limit ?? null;
            break;
          case 'messages_per_dream':
            limits.messagesPerDream = row.quota_limit ?? null;
            break;
          default:
            break;
        }
      });

      return limits;
    });
  }

  /**
   * Rejects while the token of the account cannot be renewed. The older reads would all fail
   * then, and their fallback would tell the person that a limit is reached. The snapshot does
   * not need it: without an answer it throws by itself, within its own time limit.
   */
  private async requireAccountToken(): Promise<void> {
    await getAccessToken();
  }

  // If a count fails, a metered tier must not gain additional actions.
  private getMonthlyErrorFallback(tier: UserTier, quotaType: 'analysis' | 'exploration'): number {
    return QUOTAS[tier][quotaType] ?? 0;
  }

  /**
   * Get cached value or compute new one
   */
  private async getOrCache<T>(
    key: string,
    compute: () => Promise<T>
  ): Promise<T> {
    const cached = this.cache.get(key);

    if (cached && cached.expiresAt > Date.now()) {
      return cached.value as T;
    }

    return this.requests.run(key, async (isCurrent) => {
      const value = await compute();
      if (isCurrent()) {
        this.cache.set(key, {
          value,
          expiresAt: Date.now() + this.CACHE_TTL,
        });
      }

      return value;
    });
  }

  private getMonthlyCacheKey(prefix: string, user: User): string {
    const now = new Date();
    const monthKey = `${now.getUTCFullYear()}-${now.getUTCMonth() + 1}`;
    return `${prefix}_${user.id}_${monthKey}`;
  }

  private async getMonthlyAnalysisCount(user: User, tier: UserTier = 'free'): Promise<number> {
    const cacheKey = this.getMonthlyCacheKey('analysis_monthly_count', user);

    return this.getOrCache(cacheKey, async () => {
      const { periodStart, periodEnd } = getMonthlyQuotaPeriod();
      const periodStartIso = periodStart.toISOString();
      const periodEndIso = periodEnd.toISOString();

      const { count, error } = await supabase
        .from('quota_usage')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('quota_type', 'analysis')
        .gte('occurred_at', periodStartIso)
        .lt('occurred_at', periodEndIso);

      if (error) {
        console.error('Error counting monthly analyses:', error);
        return this.getMonthlyErrorFallback(tier, 'analysis');
      }

      const eventCount = count ?? 0;

      // Defensive: if triggers are missing/misconfigured, events may not be logged.
      // Fall back to counting analyzed dreams in the current month, then take the max
      // to preserve the anti-deletion property when events are present.
      try {
        const { count: dreamCount, error: dreamError } = await supabase
          .from('dreams')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', user.id)
          .eq('is_analyzed', true)
          .gte('analyzed_at', periodStartIso)
          .lt('analyzed_at', periodEndIso);

        if (dreamError) {
          console.error('Error counting monthly analyzed dreams:', dreamError);
          return eventCount;
        }

        return Math.max(eventCount, dreamCount ?? 0);
      } catch (fallbackError) {
        console.error('Error counting monthly analyzed dreams (fallback):', fallbackError);
        return eventCount;
      }
    });
  }

  private async getMonthlyExplorationCount(user: User, tier: UserTier = 'free'): Promise<number> {
    const cacheKey = this.getMonthlyCacheKey('exploration_monthly_count', user);

    return this.getOrCache(cacheKey, async () => {
      const { periodStart, periodEnd } = getMonthlyQuotaPeriod();
      const periodStartIso = periodStart.toISOString();
      const periodEndIso = periodEnd.toISOString();

      const { count, error } = await supabase
        .from('quota_usage')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('quota_type', 'exploration')
        .gte('occurred_at', periodStartIso)
        .lt('occurred_at', periodEndIso);

      if (error) {
        console.error('Error counting monthly explorations:', error);
        return this.getMonthlyErrorFallback(tier, 'exploration');
      }

      const eventCount = count ?? 0;

      // Defensive: if triggers are missing/misconfigured, events may not be logged.
      // Fall back to counting explored dreams in the current month, then take the max
      // to preserve the anti-deletion property when events are present.
      try {
        const { count: dreamCount, error: dreamError } = await supabase
          .from('dreams')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', user.id)
          .not('exploration_started_at', 'is', null)
          .gte('exploration_started_at', periodStartIso)
          .lt('exploration_started_at', periodEndIso);

        if (dreamError) {
          console.error('Error counting monthly explored dreams:', dreamError);
          return eventCount;
        }

        return Math.max(eventCount, dreamCount ?? 0);
      } catch (fallbackError) {
        console.error('Error counting monthly explored dreams (fallback):', fallbackError);
        return eventCount;
      }
    });
  }

  async getUsedAnalysisCount(user: User | null): Promise<number> {
    if (!user) return 0; // Guest, not handled here

    const cacheKey = `analysis_count_${user.id}`;

    return this.getOrCache(cacheKey, async () => {
      const { count, error } = await supabase
        .from('quota_usage')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('quota_type', 'analysis');

      if (error) {
        console.error('Error counting analysis usage events:', error);
        // Return 0 as safe fallback (provider will compute via defensive fallback in canAnalyzeDream)
        return 0;
      }

      return count ?? 0;
    });
  }

  async getUsedExplorationCount(user: User | null): Promise<number> {
    if (!user) return 0;

    const cacheKey = `exploration_count_${user.id}`;

    return this.getOrCache(cacheKey, async () => {
      const { count, error } = await supabase
        .from('quota_usage')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('quota_type', 'exploration');

      if (error) {
        console.error('Error counting exploration usage events:', error);
        // Return 0 as safe fallback (provider will compute via defensive fallback in canExploreDream)
        return 0;
      }

      return count ?? 0;
    });
  }

  async getUsedMessagesCount(target: QuotaDreamTarget | undefined, user: User | null): Promise<number> {
    if (!user || !target) return 0;

    const dream = await this.resolveDream(target, user);
    const cacheKey = `messages_count_${user.id}_${dream?.remoteId ?? dream?.id ?? target.dreamId}`;

    return this.getOrCache(cacheKey, async () => {
      if (dream?.remoteId) {
        const { data, error } = await supabase
          .from('dreams')
          .select('chat_history')
          .eq('user_id', user.id)
          .eq('id', dream.remoteId)
          .single();

        if (!error && data && Array.isArray(data.chat_history)) {
          return (data.chat_history as { role: string }[]).filter((msg) => msg.role === 'user').length;
        }
      }

      return getUserChatMessageCount(dream);
    });
  }

  async canAnalyzeDream(user: User | null, tier: UserTier = 'free'): Promise<boolean> {
    if (!user) return false;

    if (tier === 'free') {
      const snapshot = await this.getAuthenticatedQuotaSnapshot(user);
      if (snapshot) return snapshot.canAnalyze;
    }

    await this.requireAccountToken();
    const limits = await this.getMonthlyLimitsFromDb(tier);

    if (limits.analysis === null) return true;

    if (tier !== 'free') {
      const used = await this.getUsedAnalysisCount(user);
      return used < (limits.analysis ?? 0);
    }

    const monthlyUsed = await this.getMonthlyAnalysisCount(user, tier);
    return monthlyUsed < (limits.analysis ?? 0);
  }

  async canExploreDream(target: QuotaDreamTarget | undefined, user: User | null, tier: UserTier = 'free'): Promise<boolean> {
    if (!user) return false;
    await this.requireAccountToken();

    const limits = await this.getMonthlyLimitsFromDb(tier);

    if (limits.exploration === null) return true;

    const dream = await this.resolveDream(target, user);

    if (getDreamAnalysisState(dream).isExplored) {
      return true;
    }

    if (dream?.remoteId) {
      const { data, error } = await supabase
        .from('dreams')
        .select('exploration_started_at')
        .eq('user_id', user.id)
        .eq('id', dream.remoteId)
        .single();

      if (error) {
        console.error('Error checking exploration status:', error);
        return false;
      }

      if (data?.exploration_started_at !== null) {
        return true;
      }
    }

    if (tier !== 'free') {
      const used = await this.getUsedExplorationCount(user);
      return used < (limits.exploration ?? 0);
    }

    const monthlyUsed = await this.getMonthlyExplorationCount(user, tier);
    return monthlyUsed < (limits.exploration ?? 0);
  }

  async canSendChatMessage(target: QuotaDreamTarget | undefined, user: User | null, tier: UserTier = 'free'): Promise<boolean> {
    if (!user) return false;

    const { messagesPerDream: limit } = await this.getMonthlyLimitsFromDb(tier);

    if (limit === null) return true; // Unlimited

    const used = await this.getUsedMessagesCount(target, user);
    return used < limit;
  }

  async canGenerateImage(user: User | null, tier: UserTier = 'free'): Promise<boolean> {
    if (!user) return false;
    return resolveCanGenerateImage({ tier });
  }

  async getQuotaStatus(user: User | null, tier: UserTier, target?: QuotaDreamTarget): Promise<QuotaStatus> {
    if (!user) {
      // Guest, not handled here - return placeholder
      return {
        tier: 'guest',
        usage: {
          analysis: { used: 0, limit: null, remaining: null },
          exploration: { used: 0, limit: null, remaining: null },
          messages: { used: 0, limit: null, remaining: null },
          image: { used: 0, limit: null, remaining: null },
        },
        canAnalyze: false,
        canExplore: false,
        canGenerateImage: false,
      };
    }

    const snapshot = await this.getAuthenticatedQuotaSnapshot(user, target);
    if (snapshot) return snapshot;
    await this.requireAccountToken();

    const messagesUsed = target ? await this.getUsedMessagesCount(target, user) : 0;

    const limits = await this.getMonthlyLimitsFromDb(tier);
    const messagesLimit = limits.messagesPerDream;

    const [analysisUsed, explorationUsed] = await Promise.all(
      tier === 'free'
        ? [this.getMonthlyAnalysisCount(user, tier), this.getMonthlyExplorationCount(user, tier)]
        : [this.getUsedAnalysisCount(user), this.getUsedExplorationCount(user)]
    );

    const analysisLimit = tier === 'free' ? limits.analysis : QUOTAS[tier].analysis;
    const explorationLimit = tier === 'free' ? limits.exploration : QUOTAS[tier].exploration;

    const canAnalyze = await this.canAnalyzeDream(user, tier);
    const canExplore = await this.canExploreDream(target, user, tier);

    const reasons: string[] = [];
    if (!canAnalyze) {
      if (tier === 'free') {
        reasons.push('You have reached your free monthly analysis limit. Upgrade to Noctalia Plus for unlimited analyses!');
      }
    }
    if (!canExplore && target) {
      if (tier === 'free') {
        reasons.push('You have reached your free monthly exploration limit. Upgrade to Noctalia Plus for unlimited exploration!');
      }
    }

    const image = authenticatedGenericImageUsage(tier);
    const canGenerateImage = resolveCanGenerateImage({ tier, image });

    return {
      tier,
      usage: {
        analysis: {
          used: analysisUsed,
          limit: analysisLimit,
          remaining: analysisLimit !== null ? analysisLimit - analysisUsed : null,
        },
        exploration: {
          used: explorationUsed,
          limit: explorationLimit,
          remaining: explorationLimit !== null ? explorationLimit - explorationUsed : null,
        },
        messages: {
          used: messagesUsed,
          limit: messagesLimit,
          remaining: messagesLimit !== null ? messagesLimit - messagesUsed : null,
        },
        image,
      },
      canAnalyze,
      canExplore,
      canGenerateImage,
      reasons: reasons.length > 0 ? reasons : undefined,
    };
  }

  invalidate(): void {
    this.cache.clear();
    this.requests.clear();
  }
}

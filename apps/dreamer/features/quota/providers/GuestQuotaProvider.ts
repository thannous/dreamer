import type { User } from '@supabase/supabase-js';
import type { QuotaProvider, CacheEntry, QuotaDreamTarget } from '../types';
import type { QuotaStatus, DreamAnalysis } from '@/apps/dreamer/core/types';
import type { UserTier } from '@/apps/dreamer/features/quota/limits';
import { QUOTAS } from '@/apps/dreamer/features/quota/limits';
import {
  getAnalyzedDreamCount,
  getExploredDreamCount,
  getUserChatMessageCount,
} from '@/apps/dreamer/features/journal/usage';
import { getSavedDreams } from '@/apps/dreamer/features/journal/storage/real';
import { requireReadableDreams } from '@/apps/dreamer/features/journal/storage/storageRead';
import { getLocalAnalysisCount, getLocalExplorationCount, getLocalImageCount } from './GuestAnalysisCounter';
import { countAiGeneratedImages } from './imageUsage';
import { buildQuotaMetric, resolveCanGenerateImage } from '../metrics';

/**
 * Guest quota provider - counts quotas from local AsyncStorage
 * Used for non-authenticated users
 */
export class GuestQuotaProvider implements QuotaProvider {
  private cache: Map<string, CacheEntry<any>> = new Map();
  private readonly CACHE_TTL = 30000; // 30 seconds

  /**
   * Get all guest dreams from local storage
   */
  private async getGuestDreams(): Promise<DreamAnalysis[]> {
    const cacheKey = 'guest_dreams';
    const cached = this.cache.get(cacheKey);

    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }

    const dreams = requireReadableDreams(await getSavedDreams());
    this.cache.set(cacheKey, {
      value: dreams,
      expiresAt: Date.now() + this.CACHE_TTL,
    });

    return dreams;
  }

  async getUsedAnalysisCount(user: User | null): Promise<number> {
    if (user) return 0; // Not a guest

    const [localCount, dreams] = await Promise.all([
      getLocalAnalysisCount(),
      this.getGuestDreams(),
    ]);
    const derivedCount = getAnalyzedDreamCount(dreams);

    // Use the higher of the persistent counter or current analyzed dreams
    return Math.max(localCount, derivedCount);
  }

  async getUsedExplorationCount(user: User | null): Promise<number> {
    if (user) return 0; // Not a guest

    const [localCount, dreams] = await Promise.all([
      getLocalExplorationCount(),
      this.getGuestDreams(),
    ]);
    const derivedCount = getExploredDreamCount(dreams);

    return Math.max(localCount, derivedCount);
  }

  async getUsedImageCount(user: User | null): Promise<number> {
    if (user) return 0;

    const [localCount, dreams] = await Promise.all([
      getLocalImageCount(),
      this.getGuestDreams(),
    ]);
    const derivedCount = countAiGeneratedImages(dreams);

    return Math.max(localCount, derivedCount);
  }

  private resolveDreamId(target: QuotaDreamTarget | undefined): number | undefined {
    return target?.dream?.id ?? target?.dreamId;
  }

  async getUsedMessagesCount(target: QuotaDreamTarget | undefined, user: User | null): Promise<number> {
    if (user) return 0; // Not a guest

    const dreamId = this.resolveDreamId(target);
    if (!dreamId) return 0;

    const dreams = await this.getGuestDreams();
    const dream = dreams.find((d) => d.id === dreamId);

    return getUserChatMessageCount(dream);
  }

  async canAnalyzeDream(user: User | null, tier: UserTier = 'guest'): Promise<boolean> {
    if (user) return true; // Not a guest, handled by SupabaseQuotaProvider

    // Always use 'guest' tier for guests, ignore tier parameter
    const used = await this.getUsedAnalysisCount(null);
    const limit = QUOTAS.guest.analysis;

    if (limit === null) return true; // Unlimited
    return used < limit;
  }

  async canExploreDream(target: QuotaDreamTarget | undefined, user: User | null, tier: UserTier = 'guest'): Promise<boolean> {
    if (user) return true; // Not a guest
    return true;
  }

  async canSendChatMessage(target: QuotaDreamTarget | undefined, user: User | null, tier: UserTier = 'guest'): Promise<boolean> {
    if (user) return true; // Not a guest

    // Always use 'guest' tier for guests, ignore tier parameter
    const used = await this.getUsedMessagesCount(target, null);
    const limit = QUOTAS.guest.messagesPerDream;

    if (limit === null) return true;
    return used < limit;
  }

  async canGenerateImage(user: User | null, _tier: UserTier = 'guest'): Promise<boolean> {
    if (user) return true;

    const used = await this.getUsedImageCount(null);
    const limit = QUOTAS.guest.image;
    if (limit === null) return true;
    return used < limit;
  }

  async getQuotaStatus(user: User | null, tier: UserTier, target?: QuotaDreamTarget): Promise<QuotaStatus> {
    if (user) {
      // Not a guest, return placeholder
      return {
        tier: 'free',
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

    const analysisUsed = await this.getUsedAnalysisCount(null);
    const explorationUsed = await this.getUsedExplorationCount(null);
    const imageUsed = await this.getUsedImageCount(null);
    const messagesUsed = target ? await this.getUsedMessagesCount(target, null) : 0;

    const analysisLimit = QUOTAS.guest.analysis!;
    const explorationLimit = QUOTAS.guest.exploration;
    const messagesLimit = QUOTAS.guest.messagesPerDream!;
    const imageLimit = QUOTAS.guest.image;
    const image = buildQuotaMetric(imageUsed, imageLimit);

    const canAnalyze = await this.canAnalyzeDream(null);
    const canExplore = true;
    const canGenerateImage = resolveCanGenerateImage({
      tier: 'guest',
      image,
    });

    const reasons: string[] = [];
    if (!canAnalyze) {
      reasons.push(`Guest analysis limit reached (${analysisUsed}/${analysisLimit}). Create a free account to continue!`);
    }
    if (!canGenerateImage && imageLimit !== null) {
      reasons.push(`Guest illustration limit reached (${imageUsed}/${imageLimit}).`);
    }

    return {
      tier: 'guest',
      usage: {
        analysis: {
          used: analysisUsed,
          limit: analysisLimit,
          remaining: analysisLimit - analysisUsed,
        },
        exploration: {
          used: explorationUsed,
          limit: explorationLimit,
          remaining: null,
        },
        messages: {
          used: messagesUsed,
          limit: messagesLimit,
          remaining: messagesLimit - messagesUsed,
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
  }
}

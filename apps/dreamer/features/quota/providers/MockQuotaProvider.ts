import type { User } from '@supabase/supabase-js';

import { QUOTAS, type UserTier } from '@/apps/dreamer/features/quota/limits';
import { getUserChatMessageCount, isDreamExplored } from '@/apps/dreamer/features/journal/usage';
import type { DreamAnalysis, QuotaStatus } from '@/apps/dreamer/core/types';
import { getSavedDreams } from '@/apps/dreamer/features/journal/storage';
import { requireReadableDreams } from '@/apps/dreamer/features/journal/storage/storageRead';
import {
  getMockAnalysisCount,
  getMockExplorationCount,
  getMockImageCount,
  isDreamExploredMock,
  invalidateMockQuotaCache,
} from './MockQuotaEventStore';
import { buildQuotaMetric, resolveCanGenerateImage } from '../metrics';

import type { CacheEntry, QuotaProvider, QuotaDreamTarget } from '../types';

const CACHE_KEY = 'mock_dreams';

export class MockQuotaProvider implements QuotaProvider {
  private cache: Map<string, CacheEntry<any>> = new Map();
  private readonly CACHE_TTL = 15000; // 15 seconds

  private async getDreams(): Promise<DreamAnalysis[]> {
    const cached = this.cache.get(CACHE_KEY);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value as DreamAnalysis[];
    }

    const dreams = requireReadableDreams(await getSavedDreams());
    this.cache.set(CACHE_KEY, {
      value: dreams,
      expiresAt: Date.now() + this.CACHE_TTL,
    });

    return dreams;
  }


  async getUsedAnalysisCount(user: User | null): Promise<number> {
    return getMockAnalysisCount(!user);
  }

  async getUsedExplorationCount(_user: User | null): Promise<number> {
    return getMockExplorationCount();
  }

  async getUsedMessagesCount(target: QuotaDreamTarget | undefined, _user: User | null): Promise<number> {
    const dreams = await this.getDreams();
    const dreamId = target?.dream?.id ?? target?.dreamId;
    const dream = dreamId ? dreams.find((item) => item.id === dreamId) : undefined;
    return getUserChatMessageCount(dream);
  }

  async canAnalyzeDream(_user: User | null, tier: UserTier = 'free'): Promise<boolean> {
    const limit = QUOTAS[tier].analysis;
    if (limit === null) return true;
    const used = await getMockAnalysisCount(tier === 'guest');
    return used < limit;
  }

  async canExploreDream(target: QuotaDreamTarget | undefined, user: User | null, tier: UserTier = 'free'): Promise<boolean> {
    const limit = QUOTAS[tier].exploration;
    if (limit === null) return true;

    // If this specific dream is already explored (event store), always allow continuing the chat
    if (target) {
      const dreams = await this.getDreams();
      const dreamId = target?.dream?.id ?? target?.dreamId;
      const dream = dreamId ? dreams.find((d) => d.id === dreamId) : undefined;
      if (await isDreamExploredMock(dreamId) || isDreamExplored(dream)) {
        return true;
      }
    }

    const used = await this.getUsedExplorationCount(user);
    return used < limit;
  }

  async canSendChatMessage(target: QuotaDreamTarget | undefined, user: User | null, tier: UserTier = 'free'): Promise<boolean> {
    const limit = QUOTAS[tier].messagesPerDream;
    if (limit === null) return true;
    const used = await this.getUsedMessagesCount(target, user);
    return used < limit;
  }

  async canGenerateImage(_user: User | null, tier: UserTier = 'free'): Promise<boolean> {
    if (tier === 'plus') return true;
    if (tier === 'free') return false;
    const used = await getMockImageCount(true);
    return resolveCanGenerateImage({
      tier,
      image: buildQuotaMetric(used, QUOTAS[tier].image),
    });
  }

  async getQuotaStatus(user: User | null, tier: UserTier, target?: QuotaDreamTarget): Promise<QuotaStatus> {
    const limits = QUOTAS[tier];

    const [analysisUsed, explorationUsed, messagesUsed, imageUsed] = await Promise.all([
      getMockAnalysisCount(tier === 'guest'),
      this.getUsedExplorationCount(user),
      target ? this.getUsedMessagesCount(target, user) : Promise.resolve(0),
      getMockImageCount(tier === 'guest'),
    ]);

    const canAnalyze = await this.canAnalyzeDream(user, tier);
    const canExplore = target ? await this.canExploreDream(target, user, tier) : limits.exploration === null || explorationUsed < (limits.exploration ?? 0);
    const image = tier === 'free'
      ? buildQuotaMetric(0, 0)
      : buildQuotaMetric(imageUsed, limits.image);
    const canGenerateImage = resolveCanGenerateImage({ tier, image });

    const reasons: string[] = [];
    if (!canAnalyze && limits.analysis !== null) {
      reasons.push(`Analysis limit reached (${analysisUsed}/${limits.analysis}).`);
    }
    if (!canExplore && target && limits.exploration !== null) {
      reasons.push(`Exploration limit reached (${explorationUsed}/${limits.exploration}).`);
    }
    if (!canGenerateImage && tier === 'guest' && limits.image !== null) {
      reasons.push(`Illustration limit reached (${imageUsed}/${limits.image}).`);
    }

    return {
      tier,
      usage: {
        analysis: {
          used: analysisUsed,
          limit: limits.analysis,
          remaining: limits.analysis === null ? null : Math.max(limits.analysis - analysisUsed, 0),
        },
        exploration: {
          used: explorationUsed,
          limit: limits.exploration,
          remaining: limits.exploration === null ? null : Math.max(limits.exploration - explorationUsed, 0),
        },
        messages: {
          used: messagesUsed,
          limit: limits.messagesPerDream,
          remaining: limits.messagesPerDream === null ? null : Math.max(limits.messagesPerDream - messagesUsed, 0),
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
    invalidateMockQuotaCache();
  }
}

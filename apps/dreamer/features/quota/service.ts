import type { User } from '@supabase/supabase-js';
import type { QuotaProvider, QuotaDreamTarget } from './types';
import type { QuotaStatus } from '@/apps/dreamer/core/types';
import type { UserTier } from '@/apps/dreamer/features/quota/limits';
import { GuestQuotaProvider } from './providers/GuestQuotaProvider';
import { MockQuotaProvider } from './providers/MockQuotaProvider';
import { RemoteGuestQuotaProvider } from './providers/RemoteGuestQuotaProvider';
import { SupabaseQuotaProvider } from './providers/SupabaseQuotaProvider';
import { isMockModeEnabled } from '@/shared/platform/env';

const isMockMode = isMockModeEnabled();

/**
 * Quota service - unified interface for quota checking
 * Automatically selects the correct provider based on user authentication status
 */
class QuotaService {
  private guestProvider: GuestQuotaProvider;
  private remoteGuestProvider: QuotaProvider | null;
  private supabaseProvider: QuotaProvider;
  private mockProvider: QuotaProvider | null;
  private subscribers: Set<() => void> = new Set();

  constructor() {
    this.guestProvider = new GuestQuotaProvider();
    this.remoteGuestProvider = isMockMode ? null : new RemoteGuestQuotaProvider(this.guestProvider);
    this.supabaseProvider = new SupabaseQuotaProvider();
    this.mockProvider = isMockMode ? new MockQuotaProvider() : null;
  }

  subscribe(listener: () => void): () => void {
    this.subscribers.add(listener);
    return () => {
      this.subscribers.delete(listener);
    };
  }

  private notifySubscribers() {
    this.subscribers.forEach((listener) => {
      try {
        listener();
      } catch (error) {
        console.error('Quota subscriber error', error);
      }
    });
  }

  /**
   * Get the appropriate provider for the user
   */
  private getProvider(user: User | null): QuotaProvider {
    if (this.mockProvider) {
      return this.mockProvider;
    }
    if (user === null && this.remoteGuestProvider) {
      return this.remoteGuestProvider;
    }
    return user === null ? this.guestProvider : this.supabaseProvider;
  }

  /**
   * Get number of analyses performed by user
   */
  async getUsedAnalysisCount(user: User | null): Promise<number> {
    const provider = this.getProvider(user);
    return provider.getUsedAnalysisCount(user);
  }

  /**
   * Get number of dreams explored (chat started) by user
   */
  async getUsedExplorationCount(user: User | null): Promise<number> {
    const provider = this.getProvider(user);
    return provider.getUsedExplorationCount(user);
  }

  /**
   * Get number of user messages sent for a specific dream
   */
  async getUsedMessagesCount(target: QuotaDreamTarget | undefined, user: User | null): Promise<number> {
    const provider = this.getProvider(user);
    return provider.getUsedMessagesCount(target, user);
  }

  /**
   * Check if user can perform a new analysis
   */
  async canAnalyzeDream(user: User | null, tier: UserTier): Promise<boolean> {
    const provider = this.getProvider(user);
    return provider.canAnalyzeDream(user, tier);
  }

  /**
   * Check if user can explore a specific dream (start/continue chat)
   */
  async canExploreDream(target: QuotaDreamTarget | undefined, user: User | null, tier: UserTier): Promise<boolean> {
    const provider = this.getProvider(user);
    return provider.canExploreDream(target, user, tier);
  }

  /**
   * Check if user can send another chat message for a specific dream
   */
  async canSendChatMessage(target: QuotaDreamTarget | undefined, user: User | null, tier: UserTier): Promise<boolean> {
    const provider = this.getProvider(user);
    return provider.canSendChatMessage(target, user, tier);
  }

  /**
   * Get complete quota status for user
   * @param user - Supabase user (null for guests)
   * @param tier - User's subscription tier from RevenueCat (source of truth)
   * @param target - Optional dream target for chat-specific quota checks
   */
  async getQuotaStatus(user: User | null, tier: UserTier, target?: QuotaDreamTarget): Promise<QuotaStatus> {
    const provider = this.getProvider(user);
    return provider.getQuotaStatus(user, tier, target);
  }

  /**
   * Invalidate quota cache
   * Should be called after any quota-consuming action
   * (analysis completed, exploration started, message sent)
   */
  invalidate(user: User | null): void {
    const provider = this.getProvider(user);
    provider.invalidate();
    this.notifySubscribers();
  }

  /**
   * Invalidate all caches (guest + authenticated)
   * Useful when user signs in/out
   */
  invalidateAll(): void {
    this.guestProvider.invalidate();
    this.remoteGuestProvider?.invalidate();
    this.supabaseProvider.invalidate();
    this.mockProvider?.invalidate();
  }
}

// Export singleton instance
export const quotaService = new QuotaService();
